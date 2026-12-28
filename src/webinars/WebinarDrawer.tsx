import { ScheduleFields } from '@/components/ScheduleFields'
import { db } from '@/lib/supabase'
import { ParticipantsSection, type CsvPick } from './ParticipantsSection'
import { useEffect, useRef, useState } from 'react'
import { getDraft, setDraft, withDraft } from '@/lib/drafts'
import { Check, Copy, Plus, X } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Checkbox, FormSection, Hint, Label, Select, TextArea, TextInput } from '@/components/Field'
import { addWebhook, saveFunnel } from '@/funnels/api'
import { templateStages } from '@/funnels/templates'
import { cn } from '@/lib/cn'
import { listMemberOptions } from '@/leads/api'
import type { MemberOption } from '@/leads/types'
import { useTenant } from '@/tenant/useTenant'
import { listZoomOptions, type ZoomOption } from '@/zoom/api'
import { DEFAULT_CATEGORIES, joinLink, registerAudienceNow, WA_GROUP_LINK, saveWebinar, slugify, type WebinarInput, type WebinarRegMode, type WebinarRepeat, type WebinarRow } from './api'
import { createWebinarWorkflows, setWebinarWorkflowsFunnel, switchOffWorkflows, syncCategoryPaths } from './workflows'
import { checkWfConfig, loadWfMade, readWfConfig, WorkflowConfig, type WfConfig, type WfMade } from './WorkflowConfig'
import { cleanCategories } from './CategoriesEditor'
import { WebinarGroupsSection } from './WebinarGroupsSection'
import { useLinkCheck, type LinkCheck } from './useLinkCheck'
import { RegQuestions } from '@/meetings/RegQuestions'

const NEW_FUNNEL = '__new'
/** the tabs in order (a new webinar's Next / Back follow it) */
const TAB_ORDER = ['details', 'cats', 'wa'] as const
const today = () => new Date().toLocaleDateString('en-CA')
const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

/**
 * Add / edit a webinar: one-time or every week on some days until an end date, its time, host,
 * description and Zoom account, and the funnel its leads come from. Each date gets its own Zoom webinar (the next one when
 * the one before ends). A new webinar also gets its registration, reminder and after-webinar workflows.
 */
export function WebinarDrawer({
  webinar,
  businesses,
  defaultBusinessId,
  defaults,
  defaultHostId,
  onSwitch,
  still,
  onClose,
  onSaved,
}: {
  webinar: WebinarRow | null
  /** the Webinar businesses this person can use */
  businesses: { id: string; name: string }[]
  defaultBusinessId: string | null
  /** a new one from the calendar: the day / time dragged over */
  defaults?: { date?: string; start?: string; end?: string }
  /** the host picked first (My Calendar: the team member whose calendar it is) */
  defaultHostId?: string | null
  /** My Calendar → Schedule: back to a Lead / Team (internal) meeting */
  onSwitch?: (kind: 'lead' | 'team') => void
  /** opened in place of the meeting panel (Schedule): no slide-in */
  still?: boolean
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const tenant = useTenant()
  const { membership, can } = useAuth()
  const canEdit = can('webinars', 'edit')
  // Schedule (new, with Lead / Team beside it): switching away and back keeps what was filled in
  const draftKey = onSwitch && !webinar ? 'schedule:webinar' : null
  const [f, setF] = useState<WebinarInput>(() => withDraft(draftKey, {
    // webinars aren't tied to a business here: saved under the default one (no field)
    business_id: webinar?.business_id ?? defaultBusinessId ?? businesses[0]?.id ?? '',
    title: webinar?.title ?? '',
    slug: webinar?.slug ?? null,
    wa_slug: webinar?.wa_slug ?? null,
    categories: webinar?.categories?.length ? webinar.categories : DEFAULT_CATEGORIES,
    description: webinar?.description ?? '',
    host_id: webinar?.host_id ?? null,
    host_member_id: webinar?.host_member_id ?? defaultHostId ?? membership?.id ?? '',
    zoom_account_id: webinar?.zoom_account_id ?? '',
    funnel_id: webinar?.funnel_id ?? NEW_FUNNEL,
    repeat: webinar?.repeat ?? 'once',
    first_date: webinar?.first_date ?? defaults?.date ?? today(),
    dates: webinar?.dates ?? [],
    weekdays: webinar?.weekdays ?? [],
    stop_date: webinar?.stop_date ?? null,
    start_time: webinar?.start_time ?? defaults?.start ?? '19:00',
    end_time: webinar?.end_time ?? defaults?.end ?? '20:30',
    is_active: webinar?.is_active ?? true,
    reg_close_minutes: webinar?.reg_close_minutes ?? 15,
    audience: webinar?.audience ?? 'anyone',
    audience_courses: webinar?.audience_courses ?? [],
    reg_mode: webinar?.reg_mode ?? 'each',
    reg_add_leads: webinar?.reg_add_leads ?? true,
    needs_registration: webinar?.needs_registration ?? true,
    wa_kind: webinar?.wa_kind ?? 'group',
    wa_link: webinar?.wa_link ?? '',
    reg_questions: webinar?.reg_questions ?? [],
  }, ['first_date', 'start_time', 'end_time']))
  useEffect(() => setDraft(draftKey, f), [draftKey, f])
  // Participants → Upload CSV: the file picked (saved with the webinar)
  const [csv, setCsv] = useState<CsvPick | null>(() => getDraft<CsvPick>(draftKey ? `${draftKey}:csv` : null) ?? null)
  useEffect(() => setDraft(draftKey ? `${draftKey}:csv` : null, csv), [draftKey, csv])
  // a webinar on picked dates (older ones): the date being added
  const [newDate, setNewDate] = useState('')
  // one WhatsApp link for the webinar: a channel always; a group when the same people are on every date
  const waOne = f.wa_kind === 'channel' || f.reg_mode === 'day1' || f.reg_mode === 'carry'
  // what saving is doing now (shown on the button)
  const [stage, setStage] = useState<string | null>(null)
  const set = <K extends keyof WebinarInput>(k: K, v: WebinarInput[K]) => setF((d) => ({ ...d, [k]: v }))
  // "Need registration?" off with Participants (courses): only for new webinars, and the ones saved that way; older ones stay as they were
  const noRegCourses = f.needs_registration === false && (!webinar || (webinar.needs_registration === false && webinar.audience === 'courses'))
  // the join link follows the title until it's typed in (a saved webinar keeps its link)
  const [slugTyped, setSlugTyped] = useState(!!webinar?.slug || !!f.slug)
  const slug = slugTyped ? (f.slug ?? '') : slugify(f.title)
  const [copied, setCopied] = useState<'' | 'join' | 'wa'>('')
  // the WhatsApp group link follows the join link (<join>-wa) until it's typed in
  const [waTyped, setWaTyped] = useState(!!webinar?.wa_slug || !!f.wa_slug)
  const waSlug = waTyped ? (f.wa_slug ?? '') : slug ? `${slugify(slug)}-wa` : ''
  const [tab, setTab] = useState<'details' | 'wa' | 'cats'>('details')
  // Workflow config: a saved webinar's (an older one without it: its funnel), a draft, or a new one's defaults
  const [cfg, setCfg] = useState<WfConfig>(() => {
    const d = getDraft<WfConfig>(draftKey ? `${draftKey}:cfg` : null)
    if (d) return d
    const c = readWfConfig(webinar?.wf_config)
    // a saved webinar whose config is from before "Connect to a funnel": connected when it has a funnel
    if (webinar && (webinar.wf_config as { funnel_on?: boolean } | null)?.funnel_on === undefined) c.funnel_on = !!webinar.funnel_id
    if (webinar && !webinar.wf_config) {
      c.funnel_on = !!webinar.funnel_id
      c.funnel_mode = webinar.funnel_id ? 'existing' : 'new'
      c.funnel_id = webinar.funnel_id ?? ''
      c.webhook = false
    }
    return c
  })
  useEffect(() => setDraft(draftKey ? `${draftKey}:cfg` : null, cfg), [draftKey, cfg])
  const [made, setMade] = useState<WfMade | null>(null)
  useEffect(() => {
    if (!webinar) return
    void loadWfMade(webinar.id).then((m) => {
      setMade(m)
      // an older webinar: what it has made is ticked
      if (!webinar.wf_config) setCfg((c) => ({ ...c, reg: !!m.reg, reminders: !!m.reminders, after: !!m.after }))
    })
    // an older webinar: its funnel's lead owner
    if (!webinar.wf_config && webinar.funnel_id)
      void db()
        .from('funnels')
        .select('assign_mode, assign_members')
        .eq('id', webinar.funnel_id)
        .maybeSingle()
        .then(({ data }) => data && setCfg((c) => ({ ...c, assign_mode: data.assign_mode ?? 'none', assign_members: data.assign_members ?? [] })))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webinar?.id])
  // typed links: checked as you type (already used by another webinar → try another)
  // WhatsApp tab: a group / channel for the webinar at all (a saved one that has its short link or one link: yes)
  const [waOn, setWaOn] = useState(() => !!webinar?.wa_slug || !!webinar?.wa_link)
  const joinCheck = useLinkCheck(tenant.id, slug, webinar?.slug, webinar?.id ?? null, waOn ? waSlug : '')
  const waCheck = useLinkCheck(tenant.id, waOn ? waSlug : '', webinar?.wa_slug, webinar?.id ?? null, slug)
  const saveGroupsRef = useRef<((webinarId: string) => Promise<void>) | null>(null)
  const checkGroupsRef = useRef<(() => string | null) | null>(null)
  const copy = (k: 'join' | 'wa', url: string) => {
    void navigator.clipboard.writeText(url)
    setCopied(k)
    window.setTimeout(() => setCopied(''), 1500)
  }
  const [hosts, setHosts] = useState<MemberOption[]>([])
  const [zooms, setZooms] = useState<ZoomOption[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void listMemberOptions(tenant.id).then(setHosts, () => setHosts([]))
    void listZoomOptions(tenant.id).then(
      (z) => {
        setZooms(z)
        // a new webinar: the default Zoom account
        if (!webinar) setF((d) => (d.zoom_account_id ? d : { ...d, zoom_account_id: (z.find((x) => x.is_default) ?? z[0])?.id ?? '' }))
      },
      () => setZooms([]),
    )
  }, [tenant.id, webinar])

  // a new webinar, step by step: what's still missing in Details (step 1) and Workflow config (step 2); a step can be
  // opened only once the ones before it are complete, and a complete step gets a tick
  const detailsProblem = (): string | null => {
    if (!f.title.trim()) return 'Enter the webinar’s title.'
    if (joinCheck === 'taken' || joinCheck === 'short') return 'Pick another join link: this one is already used or too short.'
    if (!f.host_member_id) return 'Pick the host.'
    if (!f.zoom_account_id) return 'Pick the Zoom account the webinars are made on.'
    if (!/^\d{2}:\d{2}$/.test(f.start_time) || !/^\d{2}:\d{2}$/.test(f.end_time) || f.end_time <= f.start_time) return 'The end time must be after the start time.'
    if (f.repeat === 'once' && !f.first_date) return 'Pick the date.'
    if (f.repeat === 'weekly') {
      if (!f.weekdays.length) return 'Pick the day(s) of the week.'
      if (!f.first_date) return 'Pick the date it starts from.'
      if (!f.stop_date || f.stop_date < f.first_date) return 'Pick the end date (on or after the start date).'
    }
    if (f.needs_registration !== false) {
      if (f.audience === 'courses' && !(f.audience_courses ?? []).length) return 'Participants: pick the courses whose students it is for.'
      if (f.audience === 'csv' && !csv) return 'Participants: upload the CSV of people.'
      if (f.audience === 'csv' && csv && !csv.rows.length) return 'Participants: no one in this list.'
    }
    return null
  }
  const configProblem = (): string | null => {
    const c = cleanCategories(f.categories)
    if (typeof c === 'string') return c
    return checkWfConfig(cfg, c, made)
  }
  const stepDone = [!detailsProblem(), !detailsProblem() && !configProblem(), false]
  /** go to a step of a new webinar: only once every step before it is complete (else: what's missing, on that step) */
  const goStep = (k: (typeof TAB_ORDER)[number]) => {
    if (webinar) return setTab(k)
    const want = TAB_ORDER.indexOf(k)
    for (let i = 0; i < want; i++) {
      const problem = i === 0 ? detailsProblem() : configProblem()
      if (problem) {
        setTab(TAB_ORDER[i])
        return setError(problem)
      }
    }
    setError(null)
    setTab(k)
  }

  async function save() {
    if (!f.business_id) return setError('No business to save the webinar under: add one in Masters → Businesses.')
    if (!f.title.trim()) {
      setTab('details')
      return setError('Enter the webinar’s title.')
    }
    if (joinCheck === 'taken' || joinCheck === 'short') return setError('Pick another join link: this one is already used or too short.')
    if (waOn && (waCheck === 'taken' || waCheck === 'short')) {
      setTab('wa')
      return setError('Pick another WhatsApp group link: this one is already used or too short.')
    }
    const cats = cleanCategories(f.categories)
    if (typeof cats === 'string') {
      setTab('cats')
      return setError(cats)
    }
    const wfBad = checkWfConfig(cfg, cats, made)
    if (wfBad) {
      setTab('cats')
      return setError(wfBad)
    }
    const waBad = waOne && (f.wa_link ?? '').trim() && !WA_GROUP_LINK.test((f.wa_link ?? '').trim())
    const badGroup = !waOn
      ? null
      : waBad
      ? `WhatsApp: that isn’t a WhatsApp ${f.wa_kind === 'channel' ? 'channel link (https://whatsapp.com/channel/…)' : 'group invite link (https://chat.whatsapp.com/…)'}.`
      : waOne
        ? null
        : (checkGroupsRef.current?.() ?? null)
    if (badGroup) {
      setTab('wa')
      return setError(badGroup)
    }
    if (joinCheck === 'checking' || (waOn && waCheck === 'checking')) return setError('Checking the link… try again in a moment.')
    if (!f.host_member_id) return setError('Pick the host.')
    if (!f.zoom_account_id) return setError('Pick the Zoom account the webinars are made on.')
    if (!/^\d{2}:\d{2}$/.test(f.start_time) || !/^\d{2}:\d{2}$/.test(f.end_time) || f.end_time <= f.start_time) return setError('The end time must be after the start time.')
    if (f.audience === 'courses' && !(f.audience_courses ?? []).length) return setError('Participants: pick the courses whose students it is for.')
    if (f.audience === 'csv' && !csv && !webinar) return setError('Participants: upload the CSV of people.')
    if (f.repeat === 'once' && !f.first_date) return setError('Pick the date.')
    if (f.repeat === 'weekly') {
      if (!f.weekdays.length) return setError('Pick the day(s) of the week.')
      if (!f.first_date) return setError('Pick the date it starts from.')
      if (!f.stop_date || f.stop_date < f.first_date) return setError('Pick the end date (on or after the start date).')
    }
    setBusy(true)
    setError(null)
    try {
      // Workflow config: the funnel (an existing one, or a new one with the Webinar stages), its lead owner, the webhook
      let funnelId: string | null = webinar?.funnel_id ?? null
      let webhookId: string | null = made?.hookId ?? null
      // not connected to a funnel: none (its workflows aren't linked to one), and no webhook
      if (cfg.funnel_on !== true) {
        funnelId = null
        webhookId = null
      } else if (cfg.funnel_mode === 'existing' && cfg.funnel_id) {
        funnelId = cfg.funnel_id
        const { error: fe } = await db().from('funnels').update({ assign_mode: cfg.assign_mode, assign_members: cfg.assign_members }).eq('id', funnelId)
        if (fe) throw new Error(fe.message)
      } else if (cfg.funnel_mode === 'new') {
        funnelId = await saveFunnel(
          tenant.id,
          null,
          { business_id: f.business_id, sub_business_id: '', name: cfg.funnel_name.trim() || f.title.trim(), type: 'webinar', description: '', tags: [], event_id: '', assign_mode: cfg.assign_mode, assign_members: cfg.assign_members },
          templateStages('webinar'),
        )
      }
      // the registration form's webhook in it (its URL was shown before saving): each post adds the lead
      if (cfg.funnel_on === true && cfg.webhook && !webhookId && funnelId)
        webhookId = await addWebhook(tenant.id, funnelId, { name: `${f.title.trim()} – registration form`, action: 'create_lead', match_by: 'phone', webhook_key: cfg.webhook_key } as Parameters<typeof addWebhook>[2])
      // saved as made: editing it later doesn't make the funnel again
      const savedCfg: WfConfig = { ...cfg, funnel_mode: funnelId ? 'existing' : cfg.funnel_mode, funnel_id: funnelId ?? '', funnel_name: '' }
      const input = {
        ...f,
        wf_config: savedCfg,
        categories: cats,
        slug: slugify(slug) || null,
        wa_slug: waOn ? slugify(waSlug) || null : null, wa_link: waOn ? f.wa_link : '',
        funnel_id: funnelId,
        stop_date: f.repeat === 'weekly' ? f.stop_date : null,
        host_id: f.host_id || null,
        host_member_id: f.host_member_id || null,
        zoom_account_id: f.zoom_account_id || null,
      }
      const id = await saveWebinar(tenant.id, membership?.id, webinar?.id ?? null, input)
      // the uploaded people: matched to leads / students, the others added as leads when ticked
      let csvNote = ''
      if (f.audience === 'csv' && csv) {
        // the webinar is saved: a problem with the list is told, not thrown (its workflows are still made)
        const { data, error: e } = await db().rpc('webinar_audience_csv_save', { p_webinar: id, p_rows: csv.rows, p_add_leads: csv.addLeads })
        if (e) csvNote = ` The participant list wasn’t saved: ${e.message}`
        else {
          const r = data as { added: number; matched: number; new_leads: number; skipped: number }
          csvNote = ` Participants: ${r.added} added (${r.matched} already leads / students${csv.addLeads ? `, ${r.new_leads} new leads` : ''}${r.skipped ? `, ${r.skipped} skipped as already on the list or without email and phone` : ''}).`
        }
      }
      // its participants registered on Zoom now (the date's Zoom meeting is made first), not by the every-minute jobs
      if (f.needs_registration !== false && (f.audience === 'csv' || (f.audience === 'courses' && (f.audience_courses ?? []).length))) {
        setStage('Making it on Zoom and registering the participants…')
        try {
          const r = await registerAudienceNow(id)
          if (r.registered) csvNote += ` ${r.registered} registered on Zoom${r.left ? `; ${r.left} more in a few minutes` : ''}.`
          else if (r.note) csvNote += ` Participants: ${r.note}; they’re registered in a few minutes.`
          if (r.errors?.length) csvNote += ` Not registered: ${r.errors[0]}`
        } catch (e) {
          csvNote += ` The participants are registered in a few minutes (${(e as Error).message}).`
        }
        setStage(null)
      }
      if (waOn && webinar && saveGroupsRef.current) await saveGroupsRef.current(id)
      // the after-webinar workflow's paths follow the categories
      if (webinar && JSON.stringify(cats) !== JSON.stringify(webinar.categories)) await syncCategoryPaths(id, cats)
      if (webinar) {
        let wfNote = ''
        try {
          if (funnelId !== (webinar.funnel_id ?? null)) await setWebinarWorkflowsFunnel(id, funnelId)
          const plan = { reg: cfg.reg && !made?.reg, reminders: cfg.reminders && !made?.reminders, after: cfg.after && !made?.after }
          if (plan.reg || plan.reminders || plan.after) {
            await createWebinarWorkflows(tenant.id, membership?.id, { id, title: input.title, funnel_id: funnelId, webhook_id: webhookId, categories: cats }, { ...plan, reminder_times: cfg.reminder_times, wa_account: cfg.wa_account, tpl: cfg.tpl, live: cfg.live })
            wfNote = ' New workflows made.'
          }
          const off = [!cfg.reg && made?.reg, !cfg.reminders && made?.reminders, !cfg.after && made?.after].filter(Boolean) as string[]
          if (off.length) {
            await switchOffWorkflows(off)
            wfNote += ` ${off.length} workflow${off.length === 1 ? '' : 's'} switched off.`
          }
        } catch (e) {
          wfNote = ` Its workflows couldn’t be updated: ${(e as Error).message}`
        }
        return onSaved(`${input.title.trim()} saved. Its coming date follows the changes.${wfNote}${csvNote}`)
      }
      // the webinar is saved: a problem with its workflows is told, not retried (that would add the webinar twice)
      let wfError = ''
      try {
        if (cfg.reg || cfg.reminders || cfg.after)
          await createWebinarWorkflows(tenant.id, membership?.id, { id, title: input.title, funnel_id: funnelId, webhook_id: webhookId, categories: cats }, { reg: cfg.reg, reminders: cfg.reminders, after: cfg.after, reminder_times: cfg.reminder_times, wa_account: cfg.wa_account, tpl: cfg.tpl, live: cfg.live })
      } catch (e) {
        wfError = (e as Error).message
      }
      // its WhatsApp groups (the links filled in for its dates)
      let grError = ''
      try {
        if (waOn && saveGroupsRef.current) await saveGroupsRef.current(id)
      } catch (e) {
        grError = ` Its WhatsApp groups weren’t saved: ${(e as Error).message}`
      }
      onSaved(
        (wfError
          ? `${input.title.trim()} added, but its workflows couldn’t be made: ${wfError}`
          : `${input.title.trim()} added${[cfg.reg && 'registration', cfg.reminders && 'reminders', cfg.after && 'after webinar'].filter(Boolean).length ? ` with its workflows (${[cfg.reg && 'registration', cfg.reminders && 'reminders', cfg.after && 'after webinar'].filter(Boolean).join(', ')})${cfg.live ? ', switched on' : '. Finish their templates and switch them on in Workflows'}` : ''}.`) +
          csvNote +
          grError,
      )
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }


  return (
    <>
      <Drawer
        open
        width={onSwitch && !webinar ? 620 : 640}
        still={still}
        onClose={onClose}
        title={webinar ? `Webinar · ${webinar.title}` : onSwitch ? 'Schedule' : 'New webinar'}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              {canEdit ? 'Cancel' : 'Close'}
            </Button>
            <div className="foot-end">
              {error && <p className="err-text">{error}</p>}
              {/* a new webinar: step by step (Details → Workflow config → WhatsApp), created on the last tab */}
              {canEdit && !webinar && tab !== 'details' && (
                <Button variant="outline" disabled={busy} onClick={() => setTab(TAB_ORDER[TAB_ORDER.indexOf(tab) - 1])}>
                  Back
                </Button>
              )}
              {canEdit && !webinar && tab !== TAB_ORDER[TAB_ORDER.length - 1] ? (
                <Button
                  onClick={() => goStep(TAB_ORDER[TAB_ORDER.indexOf(tab) + 1])}
                >
                  Next
                </Button>
              ) : (
                canEdit && (
                  <Button onClick={() => void save()} disabled={busy}>
                    {busy ? (stage ?? 'Saving…') : webinar ? 'Save changes' : 'Create webinar'}
                  </Button>
                )
              )}
            </div>
          </>
        }
      >
        {!webinar && onSwitch && (
          <div>
            <Label>Meeting with</Label>
            <div className="seg" role="radiogroup" aria-label="Meeting with">
              <button type="button" role="radio" aria-checked={false} onClick={() => onSwitch('lead')}>
                1-1 consultation
              </button>
              <button type="button" role="radio" aria-checked={false} onClick={() => onSwitch('team')}>
                Team (internal)
              </button>
              <button type="button" role="radio" aria-checked className="is-active">
                Webinar
              </button>
            </div>
            <Hint>A webinar: its dates, Zoom, workflows and WhatsApp.</Hint>
          </div>
        )}
        <div className="tabs">
          {(
            [
              ['details', 'Details'],
              ['cats', 'Workflow config'],
              ['wa', 'WhatsApp'],
            ] as const
          ).map(([k, label], i) => (
            <button key={k} type="button" className={cn('tab', tab === k && 'is-active')} onClick={() => goStep(k)}>
              {/* a new webinar is made step by step: the tabs are numbered, a complete step ticked */}
              {!webinar && (
                <span className={cn('wb-step-no', (tab === k || stepDone[i]) && 'is-on')}>{stepDone[i] && tab !== k ? <Check size={13} strokeWidth={3} /> : i + 1}</span>
              )}
              {label}
            </button>
          ))}
        </div>
        <div className="stack" style={{ display: tab === 'wa' ? 'flex' : 'none' }}>
          <FormSection>
            <Checkbox
              id="wb-wa-on"
              checked={waOn}
              onChange={setWaOn}
              label="WhatsApp group / channel"
              description="A WhatsApp group or channel for the webinar’s people, opened with a short link."
            />
            {waOn && (
            <>
            <div>
              <Label>WhatsApp</Label>
              <div className="seg" role="radiogroup" aria-label="WhatsApp">
                {(
                  [
                    ['group', 'WA Group'],
                    ['channel', 'WA Channel'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={(f.wa_kind ?? 'group') === k}
                    className={(f.wa_kind ?? 'group') === k ? 'is-active' : ''}
                    disabled={!canEdit}
                    onClick={() => set('wa_kind', k)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label htmlFor="wb-wa-slug">Short link</Label>
              <div className={cn('wb-link', (waCheck === 'taken' || waCheck === 'short') && 'is-bad')}>
                <span className="wb-link-base">{joinLink('')}</span>
                <input
                  id="wb-wa-slug"
                  className="wb-link-slug"
                  value={waSlug}
                  maxLength={60}
                  disabled={!canEdit}
                  placeholder="ai-income-wa"
                  onChange={(e) => {
                    setWaTyped(true)
                    set('wa_slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-'))
                  }}
                  onBlur={() => waTyped && set('wa_slug', slugify(f.wa_slug ?? ''))}
                />
                <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Copy link" disabled={!waSlug} onClick={() => copy('wa', joinLink(slugify(waSlug)))}>
                  {copied === 'wa' ? <Check size={15} /> : <Copy size={15} />}
                </button>
              </div>
              <LinkStatus state={waCheck} />
              <Hint>
                {f.wa_kind === 'channel'
                  ? 'Opens the webinar’s WhatsApp channel: one link for every date.'
                  : waOne
                  ? 'Opens the webinar’s WhatsApp group (the same people are on every date, so one link for all of them).'
                  : 'Opens the WhatsApp group of the date open for registration: it moves to the next date when registration closes (the groups are added below).'}
              </Hint>
            </div>
            {waOne && (
              <div>
                <Label htmlFor="wb-wa-link">{f.wa_kind === 'channel' ? 'WhatsApp channel link' : 'WhatsApp group link'}</Label>
                <TextInput
                  id="wb-wa-link"
                  value={f.wa_link ?? ''}
                  disabled={!canEdit}
                  placeholder={f.wa_kind === 'channel' ? 'https://whatsapp.com/channel/…' : 'https://chat.whatsapp.com/…'}
                  onChange={(e) => set('wa_link', e.target.value)}
                />
                <Hint>One link for every date: the short link above opens it.</Hint>
              </div>
            )}
            </>
            )}
          </FormSection>
          {waOn && (webinar ? (
            // editing: the dates as set in Details now (before saving), each with its group link
            <WebinarGroupsSection
              webinar={{ ...webinar, ...(f as unknown as WebinarRow), id: webinar.id, tenant_id: webinar.tenant_id, skipped_dates: webinar.skipped_dates, moved_dates: webinar.moved_dates, stop_date: f.repeat === 'weekly' ? f.stop_date : null } as WebinarRow}
              canEdit={canEdit}
              single={waOne}
              kind={f.wa_kind ?? 'group'}
              saveRef={saveGroupsRef}
              checkRef={checkGroupsRef}
            />
          ) : (
            // a new webinar: the dates set in Details, each with its group link (can stay empty for now)
            <WebinarGroupsSection
              isNew
              webinar={{ ...(f as unknown as WebinarRow), id: 'new', tenant_id: tenant.id, skipped_dates: [], moved_dates: [], stop_date: f.repeat === 'weekly' ? f.stop_date : null } as WebinarRow}
              canEdit={canEdit}
              single={waOne}
              kind={f.wa_kind ?? 'group'}
              saveRef={saveGroupsRef}
              checkRef={checkGroupsRef}
            />
          ))}
        </div>
        <div className="stack" style={{ display: tab === 'cats' ? 'flex' : 'none' }}>
          <WorkflowConfig
            value={cfg}
            onChange={setCfg}
            categories={f.categories}
            onCategories={(v) => set('categories', v)}
            title={f.title}
            members={hosts}
            webinarId={webinar?.id ?? null}
            made={made}
            canEdit={canEdit}
          />
        </div>
        <div className="stack" style={{ display: tab === 'details' ? undefined : 'none' }}>
          <FormSection>
            <div className="form-grid">
              <div className="span-2">
                <Label htmlFor="wb-title" required>
                  Title
                </Label>
                <TextInput
                  id="wb-title"
                  value={f.title}
                  maxLength={200}
                  autoFocus={!webinar}
                  disabled={!canEdit}
                  placeholder="e.g. AI Income Masterclass"
                  onChange={(e) => set('title', e.target.value)}
                />
              </div>
              <div className="span-2">
                <Label htmlFor="wb-slug">Join link</Label>
                <div className={cn('wb-link', (joinCheck === 'taken' || joinCheck === 'short') && 'is-bad')}>
                  <span className="wb-link-base">{joinLink('')}</span>
                  <input
                    id="wb-slug"
                    className="wb-link-slug"
                    value={slug}
                    maxLength={60}
                    disabled={!canEdit}
                    placeholder="ai-income-mastery"
                    onChange={(e) => {
                      setSlugTyped(true)
                      set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-'))
                    }}
                    onBlur={() => slugTyped && set('slug', slugify(f.slug ?? ''))}
                  />
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Copy link" disabled={!slug} onClick={() => copy('join', joinLink(slugify(slug)))}>
                    {copied === 'join' ? <Check size={15} /> : <Copy size={15} />}
                  </button>
                </div>
                <LinkStatus state={joinCheck} />
                <Hint>One link for every date: it opens the Zoom meeting of the date that’s on now, else the next one, and moves to each new date by itself.</Hint>
              </div>
              <div>
                <Label htmlFor="wb-host" required>
                  Host
                </Label>
                <Select id="wb-host" value={f.host_member_id ?? ''} disabled={!canEdit} onChange={(e) => set('host_member_id', e.target.value)}>
                  <option value="">— select —</option>
                  {hosts.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="wb-zoom" required>
                  Zoom account
                </Label>
                <Select id="wb-zoom" value={f.zoom_account_id ?? ''} disabled={!canEdit} onChange={(e) => set('zoom_account_id', e.target.value)}>
                  <option value="">— select —</option>
                  {zooms.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                      {z.is_default ? ' (default)' : ''}
                    </option>
                  ))}
                </Select>
                {!zooms.length && <Hint>No Zoom account yet: add one in System Connections.</Hint>}
              </div>
              <div className="span-2">
                <Label htmlFor="wb-desc">Description</Label>
                <TextArea id="wb-desc" rows={3} value={f.description ?? ''} disabled={!canEdit} onChange={(e) => set('description', e.target.value)} />
              </div>
            </div>
          </FormSection>

          <FormSection title="Registration" description="Whether people register on Zoom for each date (their own join link) or just join with the link.">
            <Checkbox
              id="wb-needs-reg"
              checked={f.needs_registration !== false}
              onChange={(v) => {
                set('needs_registration', v)
                // no registration: no CSV list (people would have to be registered on Zoom); an older webinar keeps no participants
                const keepsCourses = !webinar || (webinar.needs_registration === false && webinar.audience === 'courses')
                if (!v && (f.audience === 'csv' || (f.audience === 'courses' && !keepsCourses))) set('audience', 'anyone')
              }}
              label="Need registration?"
              description={
                f.needs_registration !== false
                  ? 'Yes: each date has a Zoom registration form. Whoever registers is added as a lead and registered for that date, with their answers, and their attendance comes back after it.'
                  : 'No: people join with the plain link, without registering. Nobody is added as a lead and no attendance is kept.'
              }
            />
            {f.needs_registration === false && (
              <p className="small" style={{ margin: '6px 0 0', fontWeight: 600 }}>
                You won’t get anyone’s attendance for this webinar: nobody registers, so Zoom can’t tell who joined.
              </p>
            )}
            {f.needs_registration !== false && (
              <>
                <RegQuestions value={(f.reg_questions ?? []).filter((q) => q.field !== 'phone')} onChange={(v) => set('reg_questions', v)} disabled={!canEdit} alwaysPhone optionalOnly />
                <Hint>Name, email and phone are always asked. Your other questions are optional, so people can always be registered on Zoom (workflows, students of courses).</Hint>
              </>
            )}
          </FormSection>

          <FormSection
            title="When"
            description={
              f.repeat === 'weekly' && (tenant.extra_pages ?? []).includes('webinar-recurring')
                ? 'One recurring Zoom meeting: each date is one of its sessions, with its own registrations.'
                : 'Each date gets its own Zoom webinar; the next date is made when the one before ends.'
            }
          >
            {f.repeat === 'dates' ? (
              <>
                <div className="form-grid">
                  <div className="span-2 stack" style={{ gap: 8 }}>
                    <Label htmlFor="wb-add-date" required>
                      Dates
                    </Label>
                    {f.dates.length > 0 && (
                      <div className="pf-chips">
                        {[...f.dates].sort().map((d) => (
                          <span key={d} className="pf-chip">
                            {day(d)}
                            {canEdit && (
                              <button type="button" aria-label={`Remove ${d}`} onClick={() => set('dates', f.dates.filter((x) => x !== d))}>
                                <X size={12} />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                    {canEdit && (
                      <div className="pf-option-add">
                        <TextInput id="wb-add-date" type="date" value={newDate} min={today()} onChange={(e) => setNewDate(e.target.value)} />
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={!newDate}
                          onClick={() => {
                            if (newDate && !f.dates.includes(newDate)) set('dates', [...f.dates, newDate])
                            setNewDate('')
                          }}
                        >
                          <Plus size={14} /> Add date
                        </button>
                      </div>
                    )}
                  </div>
                  <div>
                    <Label htmlFor="wb-start" required>
                      Start time
                    </Label>
                    <TextInput id="wb-start" type="time" value={f.start_time} disabled={!canEdit} onChange={(e) => set('start_time', e.target.value)} />
                  </div>
                  <div>
                    <Label htmlFor="wb-end" required>
                      End time
                    </Label>
                    <TextInput id="wb-end" type="time" value={f.end_time} disabled={!canEdit} onChange={(e) => set('end_time', e.target.value)} />
                  </div>
                </div>
                <Hint>A webinar on picked dates (made before Once / Recurring came in). India time; every date has the same start and end time.</Hint>
              </>
            ) : (
              <ScheduleFields
                idPrefix="wb"
                value={{ recurring: f.repeat === 'weekly', date: f.first_date, start: f.start_time, end: f.end_time, days: f.weekdays, until: f.stop_date ?? '' }}
                onChange={(p) => {
                  setF((x) => ({
                    ...x,
                    ...(p.recurring !== undefined ? { repeat: (p.recurring ? 'weekly' : 'once') as WebinarRepeat } : {}),
                    ...(p.date !== undefined ? { first_date: p.date } : {}),
                    ...(p.start !== undefined ? { start_time: p.start } : {}),
                    ...(p.end !== undefined ? { end_time: p.end } : {}),
                    ...(p.days !== undefined ? { weekdays: p.days } : {}),
                    ...(p.until !== undefined ? { stop_date: p.until || null } : {}),
                  }))
                }}
                disabled={!canEdit}
                minDate={webinar ? undefined : today()}
                hint="India time. Every date has the same start and end time."
              />
            )}
            <div>
              <Label htmlFor="wb-close">Registration closes before start</Label>
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <TextInput
                  id="wb-close"
                  type="number"
                  min={0}
                  max={1440}
                  style={{ width: 110 }}
                  value={String(f.reg_close_minutes)}
                  disabled={!canEdit}
                  onChange={(e) => set('reg_close_minutes', e.target.value === '' ? 0 : Number(e.target.value))}
                />
                <span className="muted small">minutes</span>
              </div>
              <Hint>
                {f.reg_mode === 'day1' && f.repeat !== 'once'
                  ? 'From then on, registration is closed (it stops after Day 1). The join link keeps opening the date that’s on until it ends.'
                  : 'From then on, new leads are registered for the next date, and the date widget and the WhatsApp group link show the next date. The join link keeps opening the date that’s on until it ends.'}
              </Hint>
            </div>
            {f.repeat !== 'once' && f.needs_registration !== false && (
              <div>
                <Label htmlFor="wb-regmode">Who joins each date?</Label>
                <Select id="wb-regmode" value={f.reg_mode ?? 'each'} disabled={!canEdit} onChange={(e) => set('reg_mode', e.target.value as WebinarRegMode)}>
                  <option value="each">Everyday new registrations</option>
                  <option value="day1">Day 1’s people only</option>
                  <option value="carry">Day 1’s people + new registrations</option>
                </Select>
                <Hint>
                  {f.reg_mode === 'day1'
                    ? 'Everyone registered for Day 1 is put on all the later dates too. Registration closes after Day 1, so no new people join.'
                    : f.reg_mode === 'carry'
                      ? 'Everyone registered so far is put on all the later dates too. Registration stays open: new people join from the coming date on.'
                      : 'Every date has its own new participants. People register for the coming date only.'}
                </Hint>
              </div>
            )}
          </FormSection>

          {(f.needs_registration !== false || noRegCourses) && (
          <ParticipantsSection
            tenantId={tenant.id}
            webinarId={webinar?.id ?? null}
            canEdit={canEdit}
            audience={f.audience ?? 'anyone'}
            courses={f.audience_courses ?? []}
            csv={csv}
            onAudience={(v) => set('audience', v)}
            onCourses={(v) => set('audience_courses', v)}
            onCsv={setCsv}
            regAddLeads={f.reg_add_leads !== false}
            onRegAddLeads={(v) => set('reg_add_leads', v)}
            noRegistration={f.needs_registration === false}
          />
          )}

          {webinar && (
            <div className="check-box">
              <Checkbox id="wb-active" checked={f.is_active} onChange={(v) => set('is_active', v)} label="Active" description="Off: no new dates are made (a date already coming up stays)." />
            </div>
          )}
        </div>
      </Drawer>
    </>
  )
}

/** under a link being typed: Checking… / Available / already used */
function LinkStatus({ state }: { state: LinkCheck }) {
  if (state === 'idle') return null
  return (
    <div className={cn('link-status', state === 'ok' && 'is-ok', (state === 'taken' || state === 'short') && 'is-bad')}>
      {state === 'checking' ? 'Checking…' : state === 'ok' ? '✓ Available' : state === 'short' ? 'Too short: use at least 3 letters or numbers.' : '✗ This link is already used. Try something else.'}
    </div>
  )
}
