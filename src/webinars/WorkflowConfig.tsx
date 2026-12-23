import { useEffect, useState } from 'react'
import { Check, Copy, ExternalLink } from 'lucide-react'
import { Link } from 'react-router'
import { Checkbox, FormSection, Hint, Label, Select, TextInput } from '@/components/Field'
import { MultiSelect } from '@/components/MultiSelect'
import { listFunnels, webhookUrl } from '@/funnels/api'
import type { AssignMode } from '@/funnels/types'
import type { MemberOption } from '@/leads/types'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { CategoriesEditor } from './CategoriesEditor'
import { DEFAULT_CATEGORIES, type WebinarCategory } from './api'

/** a WhatsApp template picked for one message (as on a WhatsApp / Bulk WhatsApp step) */
export type WaTpl = { template: string; template_language: string; template_body: string; template_vars?: string[]; params: Record<string, string> }
export type ReminderTime = { amount: number; unit: 'days' | 'hours' | 'minutes' }
/**
 * A webinar's Workflow config: what is made for it (saved on the webinar as wf_config, so another webinar can copy it).
 * tpl keys: 'joining' (Registration), 'reminder' (every reminder time), 'cat:<category key>' (After webinar).
 */
export type WfConfig = {
  /** connect the webinar to a funnel at all (no: no funnel, no webhook; its workflows aren't linked to one) */
  funnel_on: boolean
  funnel_mode: 'new' | 'existing'
  funnel_id: string
  funnel_name: string
  assign_mode: AssignMode
  assign_members: string[]
  webhook: boolean
  /** the new webhook's key, made when the form opens so its URL shows before saving */
  webhook_key: string
  reg: boolean
  reminders: boolean
  after: boolean
  reminder_times: ReminderTime[]
  wa_account: string
  tpl: Record<string, WaTpl | undefined>
  /** the workflows are switched on as they're made */
  live: boolean
}

export const newHookKey = () => crypto.randomUUID().replace(/-/g, '')
export const defaultWfConfig = (): WfConfig => ({
  funnel_on: false,
  funnel_mode: 'new',
  funnel_id: '',
  funnel_name: '',
  assign_mode: 'none',
  assign_members: [],
  webhook: true,
  webhook_key: newHookKey(),
  reg: true,
  reminders: true,
  after: true,
  reminder_times: [
    { amount: 1, unit: 'days' },
    { amount: 1, unit: 'hours' },
    { amount: 10, unit: 'minutes' },
  ],
  wa_account: '',
  tpl: {},
  live: false,
})
/** a saved config (or none) with today's fields filled in; a copied one gets its own new webhook key */
export const readWfConfig = (v: unknown, fresh = false): WfConfig => {
  const c = { ...defaultWfConfig(), ...((v ?? {}) as Partial<WfConfig>) }
  if (fresh || !c.webhook_key) c.webhook_key = newHookKey()
  c.tpl = {}
  c.live = false
  c.wa_account = ''
  return c
}

/** what's already made for a saved webinar: its workflows (by kind) and its registration webhook */
export type WfMade = { reg?: string; reminders?: string; after?: string; hookId?: string | null; hookKey?: string | null }
export async function loadWfMade(webinarId: string): Promise<WfMade> {
  const { data } = await db().from('workflows').select('id, trigger_type, nodes').eq('webinar_id', webinarId).is('archived_at', null)
  const out: WfMade = {}
  let hookId: string | null = null
  for (const w of (data ?? []) as { id: string; trigger_type: string; nodes: { id: string; data: Record<string, unknown> }[] }[]) {
    if (w.trigger_type === 'form_submitted' && !out.reg) {
      out.reg = w.id
      const pages = (w.nodes ?? []).find((n) => n.id === 'trigger')?.data.pages
      if (Array.isArray(pages) && pages[0]) hookId = String(pages[0])
    } else if (w.trigger_type === 'before_event' && !out.reminders) out.reminders = w.id
    else if (w.trigger_type === 'after_event' && !out.after) out.after = w.id
  }
  if (hookId) {
    const { data: h } = await db().from('funnel_webhooks').select('webhook_key').eq('id', hookId).maybeSingle()
    out.hookKey = (h?.webhook_key as string | undefined) ?? null
    out.hookId = out.hookKey ? hookId : null
  }
  return out
}

/**
 * Webinar → Workflow config: the funnel its leads go into (new / existing, and who owns them), its registration webhook,
 * which of its three workflows are made (Registration, Before webinar reminders, After webinar by category), their
 * WhatsApp account and templates, and whether they start switched on.
 */
export function WorkflowConfig({
  value,
  onChange,
  categories,
  onCategories,
  title,
  members,
  webinarId,
  made,
  canEdit,
}: {
  value: WfConfig
  onChange: (v: WfConfig) => void
  categories: WebinarCategory[]
  onCategories: (v: WebinarCategory[]) => void
  title: string
  members: MemberOption[]
  webinarId: string | null
  made: WfMade | null
  canEdit: boolean
}) {
  const tenant = useTenant()
  const c = value
  const set = <K extends keyof WfConfig>(k: K, v: WfConfig[K]) => onChange({ ...c, [k]: v })
  const [funnels, setFunnels] = useState<{ id: string; name: string; assign_mode: AssignMode; assign_members: string[] }[]>([])
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    void listFunnels(tenant.id).then(
      (fs) => setFunnels(fs.map((f) => ({ id: f.id, name: f.name, assign_mode: f.assign_mode, assign_members: f.assign_members ?? [] }))),
      () => setFunnels([]),
    )
  }, [tenant.id, webinarId])

  const hookKey = made?.hookKey ?? null
  const url = webhookUrl(hookKey ?? c.webhook_key)
  const madeTag = (id?: string) =>
    id ? (
      <span className="muted small">
        {' '}
        · ✓ Made ·{' '}
        <Link to={`/workflows/${id}`} target="_blank" rel="noreferrer" className="link-btn">
          Open <ExternalLink size={11} />
        </Link>
      </span>
    ) : null
  const memberOpts = members.map((m) => ({ value: m.id, label: m.name }))

  return (
    <div className="stack">
      <FormSection title="Funnel" description="The funnel the webinar’s leads go into, and their lead owner.">
        <Checkbox
          id="wfc-funnel-on"
          checked={c.funnel_on === true}
          onChange={(v) => set('funnel_on', v)}
          label="Connect to a funnel"
          description="The webinar’s leads go into a funnel (a new one or one you have), with its stages."
        />
        {c.funnel_on === true && (
        <>
        <div className="seg" role="radiogroup" aria-label="Funnel">
          {(
            [
              ['new', 'New funnel'],
              ['existing', 'Existing funnel'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={c.funnel_mode === k} className={c.funnel_mode === k ? 'is-active' : ''} disabled={!canEdit} onClick={() => set('funnel_mode', k)}>
              {label}
            </button>
          ))}
        </div>
        {c.funnel_mode === 'new' ? (
          <div>
            <Label htmlFor="wfc-funnel-name">Funnel name</Label>
            <TextInput id="wfc-funnel-name" value={c.funnel_name} placeholder={title.trim() || 'The webinar’s title'} disabled={!canEdit} onChange={(e) => set('funnel_name', e.target.value)} />
            <Hint>With the Webinar stages. Empty = the webinar’s title.</Hint>
          </div>
        ) : (
          <div>
            <Label htmlFor="wfc-funnel">Funnel</Label>
            <Select
              id="wfc-funnel"
              value={c.funnel_id}
              disabled={!canEdit}
              onChange={(e) => {
                const f = funnels.find((x) => x.id === e.target.value)
                onChange({ ...c, funnel_id: e.target.value, ...(f ? { assign_mode: f.assign_mode, assign_members: f.assign_members } : {}) })
              }}
            >
              <option value="">Pick a funnel…</option>
              {funnels.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </div>
        )}
        </>
        )}
        <div className="form-grid">
          <div>
            <Label htmlFor="wfc-owner">Lead owner</Label>
            <Select id="wfc-owner" value={c.assign_mode} disabled={!canEdit} onChange={(e) => onChange({ ...c, assign_mode: e.target.value as AssignMode, assign_members: e.target.value === 'none' ? [] : c.assign_members })}>
              <option value="none">Nobody</option>
              <option value="single">One person</option>
              <option value="round_robin">Round robin</option>
            </Select>
          </div>
          {c.assign_mode === 'single' && (
            <div>
              <Label htmlFor="wfc-owner-one">Person</Label>
              <Select id="wfc-owner-one" value={c.assign_members[0] ?? ''} disabled={!canEdit} onChange={(e) => set('assign_members', e.target.value ? [e.target.value] : [])}>
                <option value="">Pick…</option>
                {memberOpts.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {c.assign_mode === 'round_robin' && (
            <div>
              <Label>Team members</Label>
              <MultiSelect value={c.assign_members} onChange={(v) => set('assign_members', v)} options={memberOpts} placeholder="Pick team members" noun="members" noAll />
            </div>
          )}
        </div>
        <Hint>{c.funnel_on === true ? 'The funnel’s own setting: new leads of this funnel get this owner.' : 'Leads who register for this webinar and have no owner yet get this owner.'}</Hint>
      </FormSection>

      {c.funnel_on === true && (
      <FormSection title="Webhook" description="Your registration form posts here.">
        <Checkbox
          id="wfc-webhook"
          checked={c.webhook || !!hookKey}
          onChange={(v) => !hookKey && set('webhook', v)}
          label={hookKey ? 'Webhook made' : 'Create webhook'}
          description="Every post adds the person as a lead (matched by phone) and starts the Registration workflow. Leads are tagged with the webinar’s name."
        />
        {(c.webhook || hookKey) && (
          <div className="hook-url">
            <code>{url}</code>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                void navigator.clipboard.writeText(url)
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1500)
              }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}
        {c.webhook && !hookKey && <Hint>It works once the webinar is saved.</Hint>}
      </FormSection>
      )}

      <FormSection title="Workflows" description="Which workflows are made with the webinar (linked to its funnel, switched off). Configure each one in the Workflows tab (its WhatsApp templates, timings and messages), then switch it on there. Unticking one that’s made switches it off (nothing is deleted).">

        <div className="stack" style={{ gap: 8 }}>
          <Checkbox id="wfc-reg" checked={c.reg} onChange={(v) => set('reg', v)} label="Registration" description="Someone registers → registered on Zoom → WhatsApp with their joining link." />
          {madeTag(made?.reg)}
        </div>

        <div className="stack" style={{ gap: 8 }}>
          <Checkbox id="wfc-rem" checked={c.reminders} onChange={(v) => set('reminders', v)} label="Before webinar reminders" description="WhatsApp reminders before every date (1 day, 1 hour and 10 minutes before; ones already past are skipped)." />
          {madeTag(made?.reminders)}
        </div>

        <div className="stack" style={{ gap: 8 }}>
          <Checkbox
            id="wfc-after"
            checked={c.after}
            onChange={(v) => set('after', v)}
            label="After webinar (by category)"
            description="After every date: the lead’s category from the minutes they attended, then a WhatsApp per category."
          />
          {madeTag(made?.after)}
        </div>

      </FormSection>

      {c.after && (
        <FormSection title="Participant categories">
          <CategoriesEditor value={categories.length ? categories : DEFAULT_CATEGORIES} canEdit={canEdit} onChange={onCategories} />
        </FormSection>
      )}
    </div>
  )
}

/** what's missing before saving: an existing funnel to pick, a template for a workflow switched on now */
export function checkWfConfig(c: WfConfig, _categories: WebinarCategory[], _made: WfMade | null): string | null {
  if (c.funnel_on === true && c.funnel_mode === 'existing' && !c.funnel_id) return 'Workflow config: pick the funnel.'
  if (c.assign_mode === 'single' && !c.assign_members.length) return 'Workflow config: pick the lead owner.'
  if (c.assign_mode === 'round_robin' && !c.assign_members.length) return 'Workflow config: pick the team members for round robin.'
  return null
}
