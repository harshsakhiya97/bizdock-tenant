import { ScheduleFields } from '@/components/ScheduleFields'
import { db } from '@/lib/supabase'
import { ParticipantsSection, type CsvPick } from './ParticipantsSection'
import { useEffect, useRef, useState } from 'react'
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
import { DEFAULT_CATEGORIES, joinLink, registerAudienceNow, saveWebinar, slugify, type WebinarInput, type WebinarRegMode, type WebinarRepeat, type WebinarRow } from './api'
import { createWebinarWorkflows, syncCategoryPaths } from './workflows'
import { CategoriesEditor, cleanCategories } from './CategoriesEditor'
import { WebinarGroupsSection } from './WebinarGroupsSection'
import { useLinkCheck, type LinkCheck } from './useLinkCheck'
import { RegQuestions } from '@/meetings/RegQuestions'

const NEW_FUNNEL = '__new'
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
  const [f, setF] = useState<WebinarInput>(() => ({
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
    reg_questions: webinar?.reg_questions ?? [],
  }))
  // Participants → Upload CSV: the file picked (saved with the webinar)
  const [csv, setCsv] = useState<CsvPick | null>(null)
  // a webinar on picked dates (older ones): the date being added
  const [newDate, setNewDate] = useState('')
  // what saving is doing now (shown on the button)
  const [stage, setStage] = useState<string | null>(null)
  const set = <K extends keyof WebinarInput>(k: K, v: WebinarInput[K]) => setF((d) => ({ ...d, [k]: v }))
  // the join link follows the title until it's typed in (a saved webinar keeps its link)
  const [slugTyped, setSlugTyped] = useState(!!webinar?.slug)
  const slug = slugTyped ? (f.slug ?? '') : slugify(f.title)
  const [copied, setCopied] = useState<'' | 'join' | 'wa'>('')
  // the WhatsApp group link follows the join link (<join>-wa) until it's typed in
  const [waTyped, setWaTyped] = useState(!!webinar?.wa_slug)
  const waSlug = waTyped ? (f.wa_slug ?? '') : slug ? `${slugify(slug)}-wa` : ''
  const [tab, setTab] = useState<'details' | 'wa' | 'cats'>('details')
  // typed links: checked as you type (already used by another webinar → try another)
  const joinCheck = useLinkCheck(tenant.id, slug, webinar?.slug, webinar?.id ?? null, waSlug)
  const waCheck = useLinkCheck(tenant.id, waSlug, webinar?.wa_slug, webinar?.id ?? null, slug)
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

  async function save() {
    if (!f.business_id) return setError('No business to save the webinar under: add one in Masters → Businesses.')
    if (!f.title.trim()) return setError('Enter the webinar’s title.')
    if (joinCheck === 'taken' || joinCheck === 'short') return setError('Pick another join link: this one is already used or too short.')
    if (waCheck === 'taken' || waCheck === 'short') {
      setTab('wa')
      return setError('Pick another WhatsApp group link: this one is already used or too short.')
    }
    const cats = cleanCategories(f.categories)
    if (typeof cats === 'string') {
      setTab('cats')
      return setError(cats)
    }
    const badGroup = checkGroupsRef.current?.() ?? null
    if (badGroup) {
      setTab('wa')
      return setError(badGroup)
    }
    if (joinCheck === 'checking' || waCheck === 'checking') return setError('Checking the link… try again in a moment.')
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
      let funnelId = f.funnel_id
      let webhookId: string | null = null
      // a new webinar always gets its own funnel (Webinar stages), named after it; its leads come in through its webhook
      if (!funnelId || funnelId === NEW_FUNNEL) {
        funnelId = await saveFunnel(
          tenant.id,
          null,
          { business_id: f.business_id, sub_business_id: '', name: f.title.trim(), type: 'webinar', description: '', tags: [], event_id: '', assign_mode: 'none', assign_members: [] },
          templateStages('webinar'),
        )
        // and the registration form's webhook in it: each post adds the lead, and the registration workflow starts from it
        webhookId = await addWebhook(tenant.id, funnelId, { name: `${f.title.trim()} – registration form`, action: 'create_lead', match_by: 'phone' })
      }
      const input = {
        ...f,
        categories: cats,
        slug: slugify(slug) || null,
        wa_slug: slugify(waSlug) || null,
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
      if (f.audience === 'csv' || (f.audience === 'courses' && (f.audience_courses ?? []).length)) {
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
      if (webinar && saveGroupsRef.current) await saveGroupsRef.current(id)
      // the after-webinar workflow's paths follow the categories
      if (webinar && JSON.stringify(cats) !== JSON.stringify(webinar.categories)) await syncCategoryPaths(id, cats)
      if (webinar) return onSaved(`${input.title.trim()} saved. Its coming date follows the changes.${csvNote}`)
      // the webinar is saved: a problem with its workflows is told, not retried (that would add the webinar twice)
      let wfError = ''
      try {
        await createWebinarWorkflows(tenant.id, membership?.id, { id, title: input.title, funnel_id: funnelId, webhook_id: webhookId, categories: cats })
      } catch (e) {
        wfError = (e as Error).message
      }
      // its WhatsApp groups (the links filled in for its dates)
      let grError = ''
      try {
        if (saveGroupsRef.current) await saveGroupsRef.current(id)
      } catch (e) {
        grError = ` Its WhatsApp groups weren’t saved: ${(e as Error).message}`
      }
      onSaved(
        (wfError
          ? `${input.title.trim()} added, but its workflows couldn’t be made: ${wfError}`
          : `${input.title.trim()} added with its funnel and workflows (registration, reminders, after webinar). Pick their WhatsApp templates and switch them on in Workflows.`) +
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
              {canEdit && (
                <Button onClick={() => void save()} disabled={busy}>
                  {busy ? (stage ?? 'Saving…') : webinar ? 'Save changes' : 'Create webinar'}
                </Button>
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
            <Hint>A webinar: its dates, Zoom, WhatsApp groups and lead categories.</Hint>
          </div>
        )}
        <div className="tabs">
          {(
            [
              ['details', 'Details'],
              ['wa', 'WhatsApp groups'],
              ['cats', 'Lead categories'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" className={cn('tab', tab === k && 'is-active')} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
        <div className="stack" style={{ display: tab === 'wa' ? 'flex' : 'none' }}>
          <FormSection>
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
              <Hint>Opens the WhatsApp group of the date open for registration: it moves to the next date when registration closes (the groups are added below).</Hint>
            </div>
          </FormSection>
          {webinar ? (
            // editing: the dates as set in Details now (before saving), each with its group link
            <WebinarGroupsSection
              webinar={{ ...webinar, ...(f as unknown as WebinarRow), id: webinar.id, tenant_id: webinar.tenant_id, skipped_dates: webinar.skipped_dates, moved_dates: webinar.moved_dates, stop_date: f.repeat === 'weekly' ? f.stop_date : null } as WebinarRow}
              canEdit={canEdit}
              saveRef={saveGroupsRef}
              checkRef={checkGroupsRef}
            />
          ) : (
            // a new webinar: the dates set in Details, each with its group link (can stay empty for now)
            <WebinarGroupsSection
              isNew
              webinar={{ ...(f as unknown as WebinarRow), id: 'new', tenant_id: tenant.id, skipped_dates: [], moved_dates: [], stop_date: f.repeat === 'weekly' ? f.stop_date : null } as WebinarRow}
              canEdit={canEdit}
              saveRef={saveGroupsRef}
              checkRef={checkGroupsRef}
            />
          )}
        </div>
        <div className="stack" style={{ display: tab === 'cats' ? 'flex' : 'none' }}>
          <CategoriesEditor value={f.categories} canEdit={canEdit} onChange={(v) => set('categories', v)} />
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

          {(
            <FormSection
              title="Registration questions"
              description="Asked on each date's Zoom registration form (first name, last name, email and phone are always asked). Whoever registers there is added as a lead and registered for that date, with their answers."
            >
              <RegQuestions value={(f.reg_questions ?? []).filter((q) => q.field !== 'phone')} onChange={(v) => set('reg_questions', v)} disabled={!canEdit} alwaysPhone optionalOnly />
              <Hint>Name, email and phone are required. Your other questions are optional, so the CRM can always register people on Zoom (workflows, students of courses).</Hint>
            </FormSection>
          )}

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
            {f.repeat !== 'once' && (
              <div>
                <Label htmlFor="wb-regmode">Who joins each date?</Label>
                <Select id="wb-regmode" value={f.reg_mode ?? 'each'} disabled={!canEdit} onChange={(e) => set('reg_mode', e.target.value as WebinarRegMode)}>
                  <option value="each">Only new registrations</option>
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
          />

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
