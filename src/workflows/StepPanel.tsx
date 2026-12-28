import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { db } from '@/lib/supabase'
import { listErpReports, type ErpReport } from '@/erp/reports'
import { ReportCountHint } from '@/erp/ReportCountHint'
import { RefreshCw } from 'lucide-react'
import { cn } from '@/lib/cn'
import { ArrowUp, Braces, ExternalLink, Eye, EyeOff, GripVertical, Plus, Save, Trash2, X } from 'lucide-react'
import { Checkbox, Hint, Label, Select, TextInput } from '@/components/Field'
import { HookTrigger } from './HookTrigger'
import { useTenant } from '@/tenant/useTenant'
import { hx as hxCall } from '@/aicalls/api'
import { WaBubble } from '@/integrations/WaBubble'
import { DateVarsContext, ERP_REPORT_KEYS, HasEventContext, HookLabelContext, HookVarsContext, LeadLookupContext, STEP_VAR_LABEL, StepOrderContext, fieldLabel, orderedGroups, stepGroups, VarOptions, useVarGroups } from './varGroups'
import { SearchSelect } from '@/components/SearchSelect'
import { pickWaAccount, useWaAccounts, waAccountName, WaAccountSelect } from '@/whatsapp/accounts'
import { MediaCheck, TemplateCheck, TemplateParams, needsMedia, previewMedia, useMediaReady, useMediaUrls, WhatsAppFields, findTemplate, pickTemplate, sameTemplateIn, templateOptions, templateVars, useWatiTemplates, watiVars } from './WhatsAppFields'
import { ALL_TRIGGERS, STEP_META, WEEKDAYS, weeklyRowMin, aiGap, aiTries, anchorText, bulkAnchor, rowDir, rowOffset, meetingHooks, TRIGGERS, casesOf, problem, rowsOf } from './steps'
import { LEAD_FIELDS, OP_LABEL, choicesFor, fieldDef, listValues, needsValue, normalize, opsFor } from './conditions'
import { TRIGGER_DEFAULTS, VARIABLES, newBulkRow, type BulkRow, type ConditionData, type SwitchCase, type FlowContext, type StepKind, type StepNode, type TriggerData, type TriggerEvent, type Unit, varKey } from './types'

const UNITS: Unit[] = ['minutes', 'hours', 'days']

/** Settings of the selected box (right side of the builder). */
export function StepPanel({
  node,
  ctx,
  canEdit,
  onChange,
  onDelete,
  onClose,
  onSave,
  onOpenWorkflow,
  saving = false,
  dirty = false,
}: {
  node: StepNode
  ctx: FlowContext
  canEdit: boolean
  onChange: (data: Record<string, unknown>) => void
  onDelete: () => void
  onClose: () => void
  onSave?: () => void
  /** Go to workflow: save this one and open the picked workflow */
  onOpenWorkflow?: (id: string) => void
  saving?: boolean
  dirty?: boolean
}) {
  const kind = node.type as StepKind
  // extra fields + earlier steps' variables (grouped in every variable picker)
  // a webhook-call workflow has only its webhook's fields (no lead, so no lead / extra fields)
  // a "From a report" (ERP) workflow: no lead either; the person's ERP details are its fields
  const erpOnly = ctx.triggerEvent === 'erp_report'
  // "Every day at a time": no lead either (only the earlier steps' values)
  const hookOnly = ctx.triggerEvent === 'webhook_call' || ctx.triggerEvent === 'schedule' || erpOnly
  const hookKeys = erpOnly ? ERP_REPORT_KEYS : hookOnly ? ctx.fieldKeys : null
  // Get lead details: also the found lead's extra fields
  const lookupExtras = (ctx.lookupExtraKeys ?? []).map(varKey)
  const extras = hookOnly
    ? [...new Set([...(erpOnly ? ERP_REPORT_KEYS : ctx.fieldKeys), ...lookupExtras.filter((k) => !VARIABLES.some(([v]) => v === k)), ...ctx.linkVars])]
    : [...new Set(['purpose', ...ctx.fieldKeys, ...(ctx.extraKeys ?? []), ...lookupExtras].map(varKey)), ...ctx.linkVars].filter((k) => k && !VARIABLES.some(([v]) => v === k))
  const d = node.data
  const meta = STEP_META[kind]
  const Icon = meta.icon
  const set = (k: string, v: unknown) => onChange({ ...d, [k]: v })
  const issue = problem(kind, d, ctx)
  const ro = !canEdit

  return (
    <HookVarsContext.Provider value={hookKeys}>
    <HookLabelContext.Provider value={erpOnly ? 'Report person (ERP)' : ctx.triggerEvent === 'schedule' ? 'Trigger' : 'Webhook fields'}>
    <DateVarsContext.Provider value={ctx.dateVars ?? []}>
    <HasEventContext.Provider value={!!ctx.event}>
    <LeadLookupContext.Provider value={!!ctx.leadLookup}>
    <StepOrderContext.Provider value={ctx.upstream ?? null}>
    <aside className={kind === 'bulk_whatsapp' ? 'cb-panel is-wide' : 'cb-panel'}>
      <div className="cb-panel-head">
        <span className="cb-icon" style={{ ['--c' as string]: meta.color }}>
          <Icon size={16} />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <b>{kind === 'trigger' ? 'Trigger' : meta.label}</b>
          <div className="muted small">{meta.hint}</div>
        </div>
        <button type="button" className="btn btn-ghost btn-icon" aria-label="Close" onClick={onClose}>
          <X size={16} />
        </button>
      </div>

      <div className="cb-panel-body">
        <div>
          <Label htmlFor="cb-name">
            Name <span className="muted small">(optional)</span>
          </Label>
          <TextInput id="cb-name" value={String(d.name ?? '')} onChange={(e) => set('name', e.target.value)} placeholder={kind === 'trigger' ? 'e.g. New webinar signup' : `e.g. ${meta.label} – welcome`} maxLength={60} disabled={ro} />
        </div>
        {kind === 'trigger' && <TriggerFields t={d as unknown as TriggerData} ctx={ctx} onChange={onChange} disabled={ro} />}

        {kind === 'bulk_whatsapp' && (
          <BulkFields
            d={d}
            ctx={ctx}
            onChange={onChange}
            disabled={ro}
            extraFields={extras}
          />
        )}
        {kind === 'lead_lookup' && <LeadLookupFields d={d} set={set} put={(p) => onChange({ ...d, ...p })} disabled={ro} hookOnly={hookOnly} fieldKeys={ctx.fieldKeys} />}
        {kind === 'generate_link' && <GenerateLinkFields d={d} ctx={ctx} set={set} disabled={ro} />}
        {kind === 'register_webinar' && <RegisterWebinarFields d={d} ctx={ctx} set={set} disabled={ro} />}
        {kind === 'crm_report' && (
          <Hint>
            Gets yesterday’s CRM numbers (India time) and the 15 days ending on it: new leads by funnel and FB / Google, follow-ups (talked = not Not answered /
            Switched off / Busy / Wrong number), Callyzer calls, meetings, leads by category, closings (Closed or a payment received) and the ads action plan (an
            ad set / campaign with ₹10,000+ spend in 15 days and no closing → stop). Later messages use them.
          </Hint>
        )}
        {kind === 'ads_report' && (
          <Hint>
            Gets yesterday’s numbers (India time) from every connected Meta ad account: total spend and with GST, spend per funnel (the funnels’ linked campaigns /
            ad sets), CPL per funnel (spend ÷ the funnel’s leads of that day) and what changed in Meta’s history. Later messages use them: Report day, Total spend,
            Spend with GST, Spend per funnel, CPL per funnel, What changed in 24 hrs.
          </Hint>
        )}
        {kind === 'wait_zoom' && (
          <Hint>
            After the webinar date ends, Zoom’s report (who joined and for how long, Q&amp;A, chat, polls) is fetched 5 minutes later and tried again every 5
            minutes. This step waits until it’s in, then carries on. If Zoom has nothing 2 hours after the end, it carries on without it.
          </Hint>
        )}
        {kind === 'wait_recording' && (
          <Hint>
            After the webinar date ends, Zoom finishes its cloud recording (usually 30–60 minutes). This step waits until it’s in, then gives{' '}
            {'{{webinar_recording_link}}'}: a link anyone can open to watch it (it plays from Admin Drive, or from Zoom while it’s being copied). If
            there’s no recording 6 hours after the end, it carries on with the link empty.
          </Hint>
        )}
        {kind === 'webinar_analytics' && (
          <Hint>
            The lead’s minutes in the webinar (and % of it), their questions, chat messages and poll answers, and their category: Super Hot, Hot, Warm or
            Cold (kept on the lead’s Webinars tab). Later steps (e.g. a Switch on “Webinar category”) use them. For now: didn’t join → Cold; stayed 75%+ and
            asked / chatted / answered a poll → Super Hot; stayed 50%+ → Hot; else Warm (to be replaced by your rules).
          </Hint>
        )}
        {kind === 'zoom_meeting' && (
          <>
            <ZoomFields d={d} ctx={ctx} set={set} disabled={ro} />
            <MessageField extras={extras} id="cb-zm-topic" label="Meeting topic" value={String(d.topic ?? '')} onChange={(v) => set('topic', v)} disabled={ro} rows={2} />
            <ZoomShortLink d={d} set={set} disabled={ro} />
            <Hint>
              The meeting is added to the lead’s Meetings (a test run only creates the Zoom meeting).
            </Hint>
          </>
        )}
        {(kind === 'whatsapp' || kind === 'email') && <RecipientField d={d} ctx={ctx} set={set} disabled={ro} custom={kind === 'whatsapp'} />}
        {kind === 'ai_call' && (
          <>
            <RecipientField d={d} ctx={ctx} set={set} disabled={ro} custom label="Call" />
            <AiCallTemplate d={d} onChange={onChange} disabled={ro} />
            <div className="row" style={{ gap: 12, alignItems: 'flex-end' }}>
              <div>
                <Label htmlFor="cb-ai-gap">If not received, try again after</Label>
                <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
                  <input id="cb-ai-gap" className="input" type="number" min={5} max={1440} style={{ width: 90 }} value={aiGap(d)} onChange={(e) => set('retry_every', Math.max(5, Math.min(1440, Number(e.target.value) || 30)))} disabled={ro} />
                  <span className="muted small">min</span>
                </div>
              </div>
              <div>
                <Label htmlFor="cb-ai-tries">Calls in all</Label>
                <input id="cb-ai-tries" className="input" type="number" min={1} max={10} style={{ width: 90 }} value={aiTries(d)} onChange={(e) => set('tries', Math.max(1, Math.min(10, Number(e.target.value) || 3)))} disabled={ro} />
              </div>
            </div>
            <Hint>
              The AI calls (within the calling hours of System Connections → AI Calling; a retry outside them waits for them). Paths: <b>Received</b> — right
              when the lead picks up and the call ends; <b>Received &amp; lead updated</b> — a few seconds later, once the lead’s category and note, the
              call’s transcript and AI Insights are updated (it goes on as its own run); <b>Not received</b> — no answer, busy, failed or no result in 3
              hours on every call. Later steps can use {'{{ai_call_outcome}}'}, {'{{ai_call_summary}}'} and each answer as {'{{ai_<field>}}'}.
            </Hint>
          </>
        )}
        {kind === 'whatsapp' && (
          <WhatsAppFields
            d={d}
            extraFields={extras}
            set={set}
            onChange={onChange}
            disabled={ro}
            messageField={<MessageField extras={extras} id="cb-wa-m" label="Message" value={String(d.message ?? '')} onChange={(v) => set('message', v)} disabled={ro} rows={6} hint="A free message only reaches leads who messaged you in the last 24 hours." />}
          />
        )}

        {kind === 'email' && (
          <>
            <div>
              <Label htmlFor="cb-em-s" required>
                Subject
              </Label>
              <TextInput id="cb-em-s" value={String(d.subject ?? '')} onChange={(e) => set('subject', e.target.value)} disabled={ro} />
            </div>
            <MessageField extras={extras} id="cb-em-b" label="Message" value={String(d.body ?? '')} onChange={(v) => set('body', v)} disabled={ro} rows={8} />
          </>
        )}

        {kind === 'call' && (
          <MessageField extras={extras} id="cb-call" label="What the call says" value={String(d.script ?? '')} onChange={(v) => set('script', v)} disabled={ro} rows={5} hint="A one-way call plays this message (text-to-speech or a recording) once a calling provider is connected." />
        )}

        {(kind === 'wait' || kind === 'wait_event') && (
          <>
            <div>
              <span className="field-label">{kind === 'wait' ? 'Wait for' : 'Continue'}</span>
              <TimeRow
                amount={Number(d.amount) || 0}
                unit={d.unit as Unit}
                onAmount={(v) => set('amount', v)}
                onUnit={(v) => set('unit', v)}
                disabled={ro}
                extra={
                  kind === 'wait_event' && (
                    <Select aria-label="Before or after" value={d.when === 'after' ? 'after' : 'before'} onChange={(e) => set('when', e.target.value)} disabled={ro}>
                      <option value="before">before</option>
                      <option value="after">after</option>
                    </Select>
                  )
                }
              />
            </div>
            {kind === 'wait_event' && <WaitEventFrom d={d} ctx={ctx} onChange={onChange} disabled={ro} />}
          </>
        )}

        {kind === 'condition' && <ConditionFields d={d} ctx={ctx} set={set} disabled={ro} />}
        {kind === 'switch' && <SwitchFields d={d} ctx={ctx} set={set} disabled={ro} />}
        {kind === 'goto' && (
          <div>
            <Label htmlFor="cb-goto" required>
              Workflow
            </Label>
            <Select id="cb-goto" value={String(d.workflow_id ?? '')} onChange={(e) => set('workflow_id', e.target.value)} disabled={ro}>
              <option value="">— select —</option>
              {ctx.workflows
                .filter((w) => w.id !== ctx.selfId)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                    {w.is_active ? '' : ' (off)'}
                  </option>
                ))}
            </Select>
            <Hint>The lead leaves this workflow here and starts the chosen one from its first step (its trigger is skipped).</Hint>
            {!!d.workflow_id && onOpenWorkflow && (
              <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 8 }} disabled={saving} onClick={() => onOpenWorkflow(String(d.workflow_id))}>
                <ExternalLink size={14} /> {canEdit && dirty ? 'Save & open workflow' : 'Open workflow'}
              </button>
            )}
          </div>
        )}
        {kind === 'goto' && (
          <GotoFields d={d} set={set} disabled={ro} extras={extras} />
        )}

        {issue && <div className="alert alert-warning small">{issue}</div>}
      </div>

      {canEdit && (
        <div className="cb-panel-foot">
          {kind !== 'trigger' ? (
            <button type="button" className="btn btn-ghost danger-text" onClick={onDelete}>
              <Trash2 size={15} /> Delete step
            </button>
          ) : <span />}
          {onSave && (
            <button type="button" className="btn btn-primary" onClick={onSave} disabled={saving || !dirty}>
              <Save size={15} /> {saving ? 'Saving…' : dirty ? 'Save' : 'Saved'}
            </button>
          )}
        </div>
      )}
    </aside>
    </StepOrderContext.Provider>
    </LeadLookupContext.Provider>
    </HasEventContext.Provider>
    </DateVarsContext.Provider>
    </HookLabelContext.Provider>
    </HookVarsContext.Provider>
  )
}

/** the trigger fields that usually hold the phone / the email (picked for you when Match by changes) */
const PHONE_KEYS = ['phone', 'mobile', 'phone_number', 'mobile_number', 'whatsapp', 'whatsapp_number', 'contact', 'contact_number']
const EMAIL_KEYS = ['email', 'email_address', 'email_id', 'mail']

/** Get lead details: match the lead's phone / email with a field from the trigger or an earlier step */
function LeadLookupFields({
  d,
  set,
  put,
  disabled,
  fieldKeys,
}: {
  d: Record<string, unknown>
  set: (k: string, v: unknown) => void
  put: (patch: Record<string, unknown>) => void
  disabled: boolean
  hookOnly?: boolean
  fieldKeys: string[]
}) {
  const by = d.match === 'email' ? 'email' : d.match === 'any' ? 'any' : 'phone'
  const groups = [
    { label: 'Step 1: Trigger', items: [...new Set(fieldKeys.map(varKey))].filter(Boolean).map((k) => [k, k] as [string, string]) },
  ].filter((g) => g.items.length)
  const keys = [...new Set(fieldKeys.map(varKey))].filter(Boolean)
  const guess = (names: string[]) => names.find((n) => keys.includes(n)) ?? ''
  const pick = (id: string, label: string, key: string, fallback = '') => {
    const v = String(d[key] ?? fallback)
    return (
      <div>
        <Label htmlFor={id} required>
          {label}
        </Label>
        <Select id={id} value={v} onChange={(e) => set(key, e.target.value)} disabled={disabled}>
          <option value="">— select —</option>
          <VarOptions groups={groups} />
          {!!v && !groups.some((g) => g.items.some(([k]) => k === v)) && <option value={v}>{v}</option>}
        </Select>
      </div>
    )
  }
  return (
    <>
      <div>
        <Label htmlFor="cb-ll-by">Match by</Label>
        <Select
          id="cb-ll-by"
          value={by}
          onChange={(e) => {
            const m = e.target.value
            // the trigger's phone / email field is picked for you (when it has one)
            const phone = guess(PHONE_KEYS)
            const email = guess(EMAIL_KEYS)
            const cur = String(d.value_var ?? '')
            if (m === 'any') put({ match: m, phone_var: d.phone_var || phone || 'phone', email_var: d.email_var || email || 'email' })
            else {
              const want = m === 'email' ? email : phone
              const other = m === 'email' ? phone : email
              put({ match: m, value_var: !cur || cur === other ? want : cur })
            }
          }}
          disabled={disabled}
        >
          <option value="phone">Phone</option>
          <option value="email">Email</option>
          <option value="any">Phone or email (either one)</option>
        </Select>
      </div>
      {by === 'any' ? (
        <div className="form-grid">
          {pick('cb-ll-ph', 'Phone field', 'phone_var', 'phone')}
          {pick('cb-ll-em', 'Email field', 'email_var', 'email')}
        </div>
      ) : (
        pick('cb-ll-var', 'With the field', 'value_var')
      )}
      <label className="check">
        <input type="checkbox" checked={!!d.create_missing} disabled={disabled} onChange={(e) => set('create_missing', e.target.checked)} />
        <span>
          <b>If not found, add the lead</b>
        </span>
      </label>
    </>
  )
}

/** AI call: the template (HelloRix), its name kept for the box */
function AiCallTemplate({ d, onChange, disabled }: { d: Record<string, unknown>; onChange: (d: Record<string, unknown>) => void; disabled: boolean }) {
  const tenant = useTenant()
  const [list, setList] = useState<{ id: string; name: string }[] | null>(null)
  const [msg, setMsg] = useState('Loading templates…')
  useEffect(() => {
    hxCall<{ templates: { id: string; name: string }[] }>(tenant.id, { action: 'templates' }).then(
      (r) => {
        setList(r.templates)
        if (!r.templates.length) setMsg('No templates yet: make one in AI Calling → Templates.')
      },
      (e: Error) => {
        setList([])
        setMsg(e.message)
      },
    )
  }, [tenant.id])
  const id = String(d.objective_id ?? '')
  return (
    <div>
      <Label htmlFor="cb-ai-tpl" required>
        Template
      </Label>
      <SearchSelect
        id="cb-ai-tpl"
        value={id || null}
        disabled={disabled || !list?.length}
        placeholder={list?.length ? '— select —' : msg}
        searchPlaceholder="Search templates…"
        options={[...(list ?? []).map((t) => ({ value: t.id, label: t.name })), ...(id && list && !list.some((t) => t.id === id) ? [{ value: id, label: String(d.objective_name || id) }] : [])]}
        onChange={(v) => onChange({ ...d, objective_id: v ?? '', objective_name: list?.find((t) => t.id === v)?.name ?? '' })}
      />
    </div>
  )
}

function RecipientField({ d, ctx, set, disabled, custom, label = 'Send to' }: { d: Record<string, unknown>; ctx: FlowContext; set: (k: string, v: unknown) => void; disabled: boolean; custom?: boolean; label?: string }) {
  const to = (d.to as string) || 'lead'
  return (
    <div className="form-grid" style={{ gridTemplateColumns: to === 'team' || to === 'custom' ? '120px 1fr' : '1fr' }}>
      <div>
        <Label htmlFor="cb-to">{label}</Label>
        <Select id="cb-to" value={to} onChange={(e) => set('to', e.target.value)} disabled={disabled}>
          <option value="lead">Lead</option>
          <option value="team">Team</option>
          {(custom || to === 'custom') && <option value="custom">Custom</option>}
        </Select>
      </div>
      {to === 'team' && (
        <div>
          <Label htmlFor="cb-member" required>
            Team member
          </Label>
          <Select id="cb-member" value={String(d.member_id ?? '')} onChange={(e) => set('member_id', e.target.value)} disabled={disabled}>
            <option value="">— select —</option>
            {ctx.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </div>
      )}
      {to === 'custom' && (
        <div>
          <Label htmlFor="cb-custom" required>
            Mobile number
          </Label>
          <div className="input-prefix">
            <span>+91</span>
            <TextInput
              id="cb-custom"
              inputMode="numeric"
              maxLength={10}
              placeholder="10 digits"
              value={String(d.custom_phone ?? '')}
              onChange={(e) => set('custom_phone', e.target.value.replace(/\D/g, '').slice(0, 10))}
              disabled={disabled}
            />
          </div>
        </div>
      )}
    </div>
  )
}

/** Bulk WhatsApp: a table of templates, each sent a set time after the workflow started; one optional stop condition. */
/** fields a time can come from: only the trigger's webhook / form fields and earlier steps' values (e.g. the Zoom meeting's start) */
function dateFieldGroups(ctx: FlowContext) {
  if (ctx.upstream?.length) return orderedGroups(ctx.upstream, { hook: [...new Set(ctx.fieldKeys.map(varKey))].filter(Boolean), lead: [], fields: [] })
  const fromSteps = [...new Set(ctx.linkVars)]
  return [
    { label: ctx.triggerEvent === 'webhook_call' ? 'Webhook (trigger)' : 'Form fields (trigger)', items: [...new Set(ctx.fieldKeys.map(varKey))].filter((k) => k && !fromSteps.includes(k)).map((k) => [k, k] as [string, string]) },
    ...stepGroups(fromSteps, (k) => STEP_VAR_LABEL[k] ?? k),
  ].filter((g) => g.items.length)
}

/** Wait for event: the date-time it counts from (a field such as the Zoom meeting's start, or the workflow's webinar / event) */
function WaitEventFrom({ d, ctx, onChange, disabled }: { d: Record<string, unknown>; ctx: FlowContext; onChange: (d: Record<string, unknown>) => void; disabled: boolean }) {
  const groups = dateFieldGroups(ctx)
  const value = d.anchor === 'var' ? `v:${String(d.anchor_var ?? '')}` : ctx.event ? 'event' : ''
  return (
    <div>
      <Label htmlFor="cb-we-from">Of</Label>
      <Select
        id="cb-we-from"
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const v = e.target.value
          if (!v) return
          onChange(v === 'event' ? { ...d, anchor: 'event', anchor_var: '' } : { ...d, anchor: 'var', anchor_var: v.slice(2) })
        }}
      >
        {!value && <option value="">— pick a date-time —</option>}
        {d.anchor === 'var' && !d.anchor_var && <option value="v:">— pick a date-time —</option>}
        {ctx.event && (
          <optgroup label="Webinar / event">
            <option value="event">{ctx.event.title}</option>
          </optgroup>
        )}
        {groups.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.items.map(([k, l]) => (
              <option key={k} value={`v:${k}`}>
                {fieldLabel(l)}
              </option>
            ))}
          </optgroup>
        ))}
      </Select>
      <Hint>
        {d.anchor !== 'var' && ctx.event
          ? `${ctx.event.title} · ${new Date(`${ctx.event.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}${ctx.event.time ? `, ${ctx.event.time.slice(0, 5)}` : ''}. `
          : 'A date-time such as the Zoom meeting’s start or a webhook field (e.g. 2026-11-02 16:00, India time). '}
        The workflow waits until that moment, then carries on. If it has already passed, it carries on right away.
      </Hint>
    </div>
  )
}

function BulkFields({
  d,
  ctx,
  onChange,
  disabled,
  extraFields,
}: {
  d: Record<string, unknown>
  ctx: FlowContext
  onChange: (data: Record<string, unknown>) => void
  disabled: boolean
  extraFields: string[]
}) {
  // one WhatsApp account for all the step's messages (none saved = the default account)
  const account = pickWaAccount(useWaAccounts(), d.wa_account as string | undefined)
  const { list, error, loading, reload } = useWatiTemplates(account?.id ?? null)
  const ready = useMediaReady(account?.id ?? null)
  const media = useMediaUrls(account?.id ?? null)
  const [open, setOpen] = useState<string | null>(null)
  // after switching account: every message keeps its place and time; its template is matched by name in the new
  // account's list once it has loaded (green = found, red = not found)
  const [remap, setRemap] = useState<string | null>(null)
  // green / the "all found" line show only right after switching account (not when the step is opened again)
  const [switched, setSwitched] = useState(false)
  useEffect(() => {
    if (!remap || remap !== account?.id || !list) return
    setRemap(null)
    const next = rowsOf(d).map((r) => {
      const t = sameTemplateIn(list, r as unknown as Record<string, unknown>, extraFields)
      return t ? { ...r, template: t.template, template_language: t.template_language, template_body: t.template_body, template_vars: t.template_vars, params: t.params } : r
    })
    onChange({ ...d, rows: next })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remap, account?.id, list])
  // the row whose message preview is shown
  const [peek, setPeek] = useState<string | null>(null)
  // drag to reorder (only how the list looks: each message still goes at its own time)
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)
  const rows = rowsOf(d)
  const put = (next: BulkRow[]) => onChange({ ...d, rows: next })
  const setRow = (id: string, patch: Partial<BulkRow>) => put(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const stop = (d.stop ?? { field: 'tag', op: 'is', value: '' }) as ConditionData
  const anchor = bulkAnchor(d)
  // messages go in time order (a "before" one ahead of an "after" one)
  const outOfOrder = rows.some((r, i) => i > 0 && rowOffset(r, d) < rowOffset(rows[i - 1], d))
  const dateGroups = dateFieldGroups(ctx)
  const label = (k: string) => STEP_VAR_LABEL[k] ?? dateGroups.flatMap((g) => g.items).find(([v]) => v === k)?.[1] ?? k
  const anchorName = anchorText(d, ctx, label)

  function moveTo(targetId: string) {
    if (!dragId || dragId === targetId) return
    const from = rows.findIndex((r) => r.id === dragId)
    const to = rows.findIndex((r) => r.id === targetId)
    if (from < 0 || to < 0) return
    const next = [...rows]
    const [m] = next.splice(from, 1)
    next.splice(to, 0, m)
    put(next)
  }
  const dropProps = (id: string) =>
    disabled
      ? {}
      : {
          onDragOver: (e: React.DragEvent) => {
            if (!dragId) return
            e.preventDefault()
            if (overId !== id) setOverId(id)
          },
          onDrop: (e: React.DragEvent) => {
            e.preventDefault()
            moveTo(id)
            setDragId(null)
            setOverId(null)
          },
        }

  function add() {
    const last = rows[rows.length - 1]
    // the next one a day after the last
    const dir = last ? rowDir(last, d) : 'after'
    put([...rows, { ...(last ? newBulkRow(last.unit === 'days' ? (Number(last.amount) || 0) + 1 : 1, last.unit === 'days' ? 'days' : 'days') : newBulkRow(0, 'minutes')), dir }])
  }

  return (
    <>
      <WaAccountSelect
        id="cb-bulk-acc"
        value={account?.id ?? null}
        disabled={disabled}
        // the messages stay as they are: each template is looked up by name in the new account
        onChange={(v) => {
          if (v === account?.id) return
          onChange({ ...d, wa_account: v })
          setRemap(v)
          setSwitched(true)
        }}
      />
      {!error && list && (switched || rows.some((r) => r.template && !findTemplate(list, r as unknown as Record<string, unknown>))) && (
        <TemplateCheck
          found={rows.filter((r) => r.template && findTemplate(list, r as unknown as Record<string, unknown>)).length}
          total={rows.filter((r) => r.template).length}
          account={account ? waAccountName(account) : 'this account'}
        />
      )}
      {!error && list && (
        <MediaCheck
          count={rows.filter((r) => r.template && needsMedia(account?.vendor, findTemplate(list, r as unknown as Record<string, unknown>), r.params, ready)).length}
          account={account ? waAccountName(account) : 'this account'}
        />
      )}
      <div>
        <div className="row-between">
          <span className="field-label">Messages</span>
          <button type="button" className="link-btn small" onClick={reload} disabled={loading}>
            <RefreshCw size={12} className={loading ? 'spin' : undefined} /> Refresh templates
          </button>
        </div>
        {error && <Hint>Couldn’t load templates: {error}</Hint>}
        <div className="bulk-anchor">
          <span className="muted small">Times count from</span>
          <Select
            className="input input-sm"
            aria-label="Times count from"
            value={anchor === 'var' ? `v:${String(d.anchor_var ?? '')}` : anchor}
            onChange={(e) => {
              const v = e.target.value
              onChange(
                v === 'start'
                  ? { ...d, anchor: 'start', anchor_var: '' }
                  : v === 'weekly'
                    ? { ...d, anchor: 'weekly', anchor_var: '', week_day: d.week_day ?? 0, week_time: d.week_time || '14:00', week_repeat: d.week_repeat ?? true, skip_past: true }
                    : { ...d, anchor: 'var', anchor_var: v.slice(2) },
              )
            }}
            disabled={disabled}
          >
            <option value="start">The start (trigger)</option>
            <option value="weekly">A weekly session (same day & time every week)</option>
            {anchor === 'var' && !d.anchor_var && <option value="v:">— pick a field —</option>}
            {dateGroups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.items.map(([k, l]) => (
                  <option key={k} value={`v:${k}`}>
                    {fieldLabel(l)}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </div>
        {anchor === 'weekly' && (
          <div className="bulk-anchor" style={{ flexWrap: 'wrap' }}>
            <span className="muted small">Session every</span>
            <Select className="input input-sm" aria-label="Session day" value={String(d.week_day ?? 0)} onChange={(e) => onChange({ ...d, week_day: Number(e.target.value) })} disabled={disabled} style={{ width: 130 }}>
              {WEEKDAYS.map((w, i) => (
                <option key={w} value={i}>
                  {w}
                </option>
              ))}
            </Select>
            <span className="muted small">at</span>
            <input className="input input-sm" type="time" aria-label="Session time" value={String(d.week_time || '')} onChange={(e) => onChange({ ...d, week_time: e.target.value })} disabled={disabled} style={{ width: 120 }} />
            <span className="muted small">(India time)</span>
          </div>
        )}
        <div className="table-wrap bulk-wrap">
          <table className="table bulk-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Send to</th>
                <th>Template</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const picked = findTemplate(list, r as unknown as Record<string, unknown>)
                const vars = templateVars(r as unknown as Record<string, unknown>, picked)
                const missing = vars.filter((v) => !String(r.params?.[v] ?? '').trim()).length
                return (
                  <Fragment key={r.id}>
                    <tr className={cn(dragId === r.id && 'is-dragging', overId === r.id && dragId !== r.id && 'is-drop-over')} {...dropProps(r.id)}>
                      <td className="muted">
                        {!disabled && rows.length > 1 ? (
                          <span
                            className="bulk-grip"
                            draggable
                            title="Drag to reorder"
                            onDragStart={(e) => {
                              e.dataTransfer.effectAllowed = 'move'
                              e.dataTransfer.setData('text/plain', r.id)
                              const tr = (e.currentTarget as HTMLElement).closest('tr')
                              if (tr) e.dataTransfer.setDragImage(tr, 20, 20)
                              setDragId(r.id)
                            }}
                            onDragEnd={() => {
                              setDragId(null)
                              setOverId(null)
                            }}
                          >
                            <GripVertical size={14} />
                            {i + 1}
                          </span>
                        ) : (
                          i + 1
                        )}
                      </td>
                      <td>
                        <Select className="input input-sm" aria-label="Send to" value={r.to} onChange={(e) => setRow(r.id, { to: e.target.value as BulkRow['to'] })} disabled={disabled}>
                          <option value="lead">Lead</option>
                          <option value="team">Team</option>
                          <option value="custom">Custom</option>
                        </Select>
                        {r.to === 'team' && (
                          <Select className="input input-sm" aria-label="Team member" value={r.member_id} onChange={(e) => setRow(r.id, { member_id: e.target.value })} disabled={disabled}>
                            <option value="">— member —</option>
                            {ctx.members.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                          </Select>
                        )}
                        {r.to === 'custom' && (
                          <div className="input-prefix input-prefix-sm">
                            <span>+91</span>
                            <input
                              className="input input-sm"
                              inputMode="numeric"
                              maxLength={10}
                              placeholder="10 digits"
                              aria-label="Mobile number"
                              value={r.custom_phone}
                              onChange={(e) => setRow(r.id, { custom_phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                              disabled={disabled}
                            />
                          </div>
                        )}
                      </td>
                      <td>
                        {error ? (
                          <input className="input input-sm" placeholder="Template name" value={r.template} onChange={(e) => setRow(r.id, { template: e.target.value })} disabled={disabled} />
                        ) : (
                          <SearchSelect
                            className={cn(list && r.template && (picked && !needsMedia(account?.vendor, picked, r.params, ready) ? switched && 'tpl-ok' : 'tpl-missing'))}
                            value={picked ? `${picked.elementName}|${picked.language?.value ?? ''}` : r.template ? '__missing' : ''}
                            onChange={(v) => {
                              if (v === '__missing') return
                              const t = v ? pickTemplate(list, v, r.params ?? {}, extraFields) : null
                              setRow(r.id, t ? { template: t.template, template_language: t.template_language, template_body: t.template_body, template_vars: t.template_vars, params: t.params } : { template: '', template_language: '', template_body: '', template_vars: [], params: {} })
                              if (t && Object.keys(t.params).length) setOpen(r.id)
                            }}
                            disabled={disabled || !list}
                            placeholder={list ? '— pick —' : 'Loading…'}
                            searchPlaceholder="Search templates…"
                            emptyText="No template matches"
                            options={templateOptions(list, r.template && !picked ? `${r.template} (not found)` : null, '— pick —')}
                          />
                        )}
                      </td>
                      <td>
                        {anchor === 'weekly' ? (
                          <div className="bulk-when">
                            <Select className="input input-sm" aria-label="Day" value={String(r.wday ?? d.week_day ?? 0)} onChange={(e) => setRow(r.id, { wday: Number(e.target.value) })} disabled={disabled}>
                              {WEEKDAYS.map((w, j) => (
                                <option key={w} value={j}>
                                  {w}
                                </option>
                              ))}
                            </Select>
                            <input className="input input-sm" type="time" aria-label="Time" value={r.wtime || String(d.week_time || '')} onChange={(e) => setRow(r.id, { wtime: e.target.value })} disabled={disabled} style={{ width: 110 }} />
                          </div>
                        ) : (
                        <div className="bulk-when">
                          <input className="input input-sm" type="number" min={0} aria-label="Amount" value={r.amount} onChange={(e) => setRow(r.id, { amount: Math.max(0, Number(e.target.value) || 0) })} disabled={disabled} />
                          <Select className="input input-sm" aria-label="Unit" value={r.unit} onChange={(e) => setRow(r.id, { unit: e.target.value as Unit })} disabled={disabled}>
                            {UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </Select>
                          <Select className="input input-sm" aria-label="Before or after" value={rowDir(r, d)} onChange={(e) => setRow(r.id, { dir: e.target.value as 'before' | 'after' })} disabled={disabled || anchor === 'start'}>
                            <option value="after">after</option>
                            {anchor !== 'start' && <option value="before">before</option>}
                          </Select>
                        </div>
                        )}
                        <span className="bulk-when-label">
                          {anchor === 'weekly'
                            ? (() => {
                                const m = weeklyRowMin(r, d)
                                const a = Math.abs(m)
                                const t = a >= 1440 ? `${Math.floor(a / 1440)}d ${Math.round((a % 1440) / 60)}h` : a >= 60 ? `${Math.floor(a / 60)}h${a % 60 ? ` ${a % 60}m` : ''}` : `${a} min`
                                return m === 0 ? 'at the session' : `${t} ${m < 0 ? 'before' : 'after'} the session`
                              })()
                            : anchor === 'start'
                              ? 'the start'
                              : anchorName}
                        </span>
                      </td>
                      <td className="nowrap" style={{ textAlign: 'right' }}>
                        {vars.length > 0 && (
                          <button type="button" className={cn('btn btn-ghost btn-sm', missing > 0 && 'danger-text')} title="Template variables" onClick={() => setOpen(open === r.id ? null : r.id)}>
                            <Braces size={14} /> {vars.length}
                          </button>
                        )}
                        {picked && (
                          <button
                            type="button"
                            className={cn('btn btn-ghost btn-icon btn-sm', peek === r.id && 'is-on')}
                            title={peek === r.id ? 'Hide preview' : 'Preview'}
                            aria-label={`Preview message ${i + 1}`}
                            onClick={() => setPeek(peek === r.id ? null : r.id)}
                          >
                            {peek === r.id ? <EyeOff size={14} /> : <Eye size={14} />}
                          </button>
                        )}
                        {!disabled && (
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove message ${i + 1}`} onClick={() => put(rows.filter((x) => x.id !== r.id))}>
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                    {peek === r.id && picked && (
                      <tr className="bulk-vars" {...dropProps(r.id)}>
                        <td />
                        <td colSpan={4}>
                          <div className="wa-phone">
                            <WaBubble
                              headerType={picked.header?.typeString ?? picked.header?.headerTypeString ?? 'none'}
                              headerText={picked.header?.text ?? null}
                              mediaUrl={previewMedia(media, String(r.template ?? ''), r.params)}
                              body={picked.bodyOriginal || picked.body || r.template_body || ''}
                              footer={picked.footer}
                              buttons={(picked.buttons ?? []).map((b) => ({ type: b.type, text: b.parameter?.text ?? '' }))}
                            />
                          </div>
                        </td>
                      </tr>
                    )}
                    {open === r.id && vars.length > 0 && (
                      <tr className="bulk-vars" {...dropProps(r.id)}>
                        <td />
                        <td colSpan={4}>
                          <TemplateParams vars={vars} where={picked ? watiVars(picked).where : {}} params={r.params ?? {}} onChange={(p) => setRow(r.id, { params: p })} disabled={disabled} extraFields={extraFields} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
        {!rows.length && <div className="muted small" style={{ padding: '8px 2px' }}>No messages yet.</div>}
        {!disabled && (
          <button type="button" className="add-chip" style={{ marginTop: 8 }} onClick={add}>
            <Plus size={13} /> Add message
          </button>
        )}
        <Hint>
          {anchor === 'weekly'
            ? `Each message goes on its day and time before the session (e.g. Thursday 6:00 PM, then Sunday 11:00 AM for 3 hours before). Someone who joins later gets only the messages still ahead: joining on Saturday, Thursday's and Friday's are skipped.${d.week_repeat === false ? '' : ' After the session it starts again for next week’s.'}`
            : anchor === 'start'
            ? 'Each message goes this long after the workflow started for the lead (0 = right away).'
            : 'Each message goes this long before or after (set on each row) the date-time in the picked field (e.g. 2026-11-02 16:00, India time).'}{' '}
          {d.skip_past ? 'A time already passed is skipped.' : 'If a time has already passed, it goes right away.'} After the last one the workflow carries on to the next step.
        </Hint>
        {outOfOrder && <Hint>The list order is only for you: each message goes at its own time.</Hint>}
      </div>

      {anchor === 'weekly' && (
        <label className="check-inline">
          <input type="checkbox" checked={d.week_repeat !== false} onChange={(e) => onChange({ ...d, week_repeat: e.target.checked })} disabled={disabled} /> Repeat every week (after the session, the
          same messages go again for next week’s session)
        </label>
      )}
      {anchor === 'var' && (
        <label className="check-inline">
          <input type="checkbox" checked={!!d.skip_past} onChange={(e) => onChange({ ...d, skip_past: e.target.checked })} disabled={disabled} /> Skip messages whose time has
          already passed when the lead reaches this step (e.g. “1 day before” for someone who registers an hour before)
        </label>
      )}
      <div className="stack" style={{ gap: 10 }}>
        <label className="check-inline">
          <input type="checkbox" checked={!!d.stop_on} onChange={(e) => onChange({ ...d, stop_on: e.target.checked, stop })} disabled={disabled} /> Stop sending when…
        </label>
        {!!d.stop_on && <CondEditor id="cb-bulk-stop" c={stop} ctx={ctx} disabled={disabled} onChange={(c) => onChange({ ...d, stop: c })} />}
        {!!d.stop_on && <Hint>Checked before every message; once it matches, the rest aren’t sent and the workflow ends for that lead.</Hint>}
      </div>
    </>
  )
}

/** Generate link: a long URL with the lead's fields as {field} → <app>/<code> (new code for every lead), used later as {{generated_link}}. */

/** Create Zoom meeting: also make a short link of the Zoom link ({{zoom_short_link}}, {{zoom_short_link_code}}) */
type PassField = { id: string; name: string; value: string }
/** Go to workflow: fields passed to the next workflow (its steps use them as {{name}}) */
function GotoFields({ d, set, disabled, extras }: { d: Record<string, unknown>; set: (k: string, v: unknown) => void; disabled: boolean; extras: string[] }) {
  const groups = useVarGroups(extras)
  const rows = (d.fields ?? []) as PassField[]
  const put = (next: PassField[]) => set('fields', next)
  return (
    <div>
      <span className="field-label">Pass data to the workflow</span>
      <Hint>Name each field and pick the variable it carries (e.g. the Zoom short link); the next workflow’s steps use it as {'{{name}}'}.</Hint>
      <div className="goto-rows">
        {rows.map((r, i) => (
          <div key={r.id} className="goto-row">
            <TextInput
              aria-label="Field name"
              placeholder="Name, e.g. meeting_link"
              value={r.name}
              disabled={disabled}
              onChange={(e) => put(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
            />
            <Select
              className="input"
              aria-label="Variable"
              value={/^\{\{\w+\}\}$/.test(r.value) ? r.value.slice(2, -2) : ''}
              disabled={disabled}
              onChange={(e) => {
                const k = e.target.value
                put(rows.map((x, j) => (j === i ? { ...x, value: k ? `{{${k}}}` : '', name: x.name || k } : x)))
              }}
            >
              <option value="">— variable —</option>
              <VarOptions groups={groups} />
            </Select>
            {!disabled && (
              <button type="button" className="btn btn-ghost btn-sm" aria-label="Remove" onClick={() => put(rows.filter((_, j) => j !== i))}>
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
      {!disabled && (
        <button
          type="button"
          className="btn btn-outline btn-sm"
          style={{ marginTop: 6 }}
          onClick={() => put([...rows, { id: `f${Date.now().toString(36)}`, name: '', value: '' }])}
        >
          <Plus size={14} /> Add field
        </button>
      )}
      {rows.some((r) => r.name.trim()) && (
        <Hint>
          The next workflow can use{' '}
          {rows
            .filter((r) => r.name.trim())
            .map((r) => `{{${varKey(r.name)}}}`)
            .join(', ')}
          .
        </Hint>
      )}
    </div>
  )
}

function ZoomShortLink({ d, set, disabled }: { d: Record<string, unknown>; set: (k: string, v: unknown) => void; disabled: boolean }) {
  return (
    <>
      <Checkbox
        id="cb-zm-short"
        checked={!!d.short_link}
        onChange={(v) => !disabled && set('short_link', v)}
        label="Convert the Zoom link to a short link"
        description="A new code for each lead on your CRM address; it opens the Zoom meeting. Clicks are counted."
      />
    </>
  )
}

function ZoomFields({ d, ctx, set, disabled }: { d: Record<string, unknown>; ctx: FlowContext; set: (k: string, v: unknown) => void; disabled: boolean }) {
  const zooms = ctx.zoomAccounts ?? []
  const members = ((d.meet_members ?? []) as string[]).filter(Boolean)
  // only when the trigger is a meeting webhook: the fields it saves with each post
  const hooks = meetingHooks(ctx)
  const fromForm = hooks.length > 0 || (ctx.hookVars ?? []).length > 0
  // the trigger isn't a meeting webhook (any more): the step uses its own date and time
  useEffect(() => {
    if (!fromForm && d.use_webhook && !disabled) set('use_webhook', false)
  }, [fromForm, d.use_webhook, disabled, set])
  const fieldOpts: [string, string][] = []
  for (const f of hooks.flatMap((p) => p.saved ?? [])) if (!fieldOpts.some(([k]) => k === f.key)) fieldOpts.push([f.key, f.label])
  for (const [k, l] of ctx.hookVars ?? []) if (!fieldOpts.some(([x]) => x === k)) fieldOpts.push([k, l])
  if (!fieldOpts.length) fieldOpts.push(['meeting_start', 'Meeting Start time'], ['meeting_end', 'Meeting End time'])
  return (
    <>
      <div>
        <Label htmlFor="cb-zm-acc">Zoom account</Label>
        <Select id="cb-zm-acc" value={String(d.account ?? '')} onChange={(e) => set('account', e.target.value)} disabled={disabled}>
          <option value="">Default account{zooms.find((z) => z.is_default) ? ` (${zooms.find((z) => z.is_default)!.name})` : ''}</option>
          {zooms.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name}
            </option>
          ))}
        </Select>
        {!zooms.length && <Hint>No Zoom account yet: add one in System Connections.</Hint>}
      </div>
      {fromForm && (
        <Checkbox
          id="cb-zm-hook"
          checked={!!d.use_webhook}
          onChange={(v) => set('use_webhook', v)}
          label="Use the date & time the webhook sent"
          description="The booking tool’s start (and end) date-time from the form post."
        />
      )}
      {fromForm && d.use_webhook ? (
        <div className="form-grid">
          <div>
            <Label htmlFor="cb-zm-sv">Start date &amp; time</Label>
            <Select id="cb-zm-sv" value={String(d.start_var || 'meeting_start')} onChange={(e) => set('start_var', e.target.value)} disabled={disabled}>
              {fieldOpts.map(([k, l]) => (
                <option key={k} value={k}>
                  {fieldLabel(l)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="cb-zm-ev">End date &amp; time</Label>
            <Select id="cb-zm-ev" value={String(d.end_var ?? 'meeting_end')} onChange={(e) => set('end_var', e.target.value)} disabled={disabled}>
              {fieldOpts.map(([k, l]) => (
                <option key={k} value={k}>
                  {fieldLabel(l)}
                </option>
              ))}
            </Select>
          </div>
        </div>
      ) : (
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="cb-zm-date" required>
              Date
            </Label>
            <TextInput id="cb-zm-date" type="date" value={String(d.date ?? '')} onChange={(e) => set('date', e.target.value)} disabled={disabled} />
          </div>
          <div>
            <Label htmlFor="cb-zm-st" required>
              Start time
            </Label>
            <TextInput id="cb-zm-st" type="time" step={900} value={String(d.time ?? '11:00')} onChange={(e) => set('time', e.target.value)} disabled={disabled} />
          </div>
          <div>
            <Label htmlFor="cb-zm-et" required>
              End time
            </Label>
            <TextInput id="cb-zm-et" type="time" step={900} value={String(d.end_time ?? '12:00')} onChange={(e) => set('end_time', e.target.value)} disabled={disabled} />
          </div>
          <div className="span-2">
            <Hint>India time.</Hint>
          </div>
        </div>
      )}
      <div>
        <Label htmlFor="cb-zm-meet">Meet with</Label>
        <Select id="cb-zm-meet" value={String(d.meet_mode ?? 'owner')} onChange={(e) => set('meet_mode', e.target.value)} disabled={disabled}>
          <option value="owner">Owner of the lead</option>
          <option value="single">One person</option>
          <option value="round_robin">Round robin (take turns)</option>
          {((ctx.hookVars ?? []).length > 0 || d.meet_mode === 'webhook') && <option value="webhook">Team member from the webhook</option>}
        </Select>
        {(d.meet_mode ?? 'owner') === 'owner' && <Hint>The meeting goes to whoever owns the lead (none if the lead is unassigned).</Hint>}
      </div>
      {/* the team member comes from the webhook's member_email (found by email); nothing to pick */}
      {d.meet_mode === 'single' && (
        <div>
          <Label htmlFor="cb-zm-one" required>
            Team member
          </Label>
          <Select id="cb-zm-one" value={members[0] ?? ''} onChange={(e) => set('meet_members', e.target.value ? [e.target.value] : [])} disabled={disabled}>
            <option value="">— select —</option>
            {ctx.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </div>
      )}
      {d.meet_mode === 'round_robin' && (
        <div>
          <span className="field-label">Team members (in turn)</span>
          <div className="check-list">
            {ctx.members.map((m) => (
              <label key={m.id} className="check">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={members.includes(m.id)}
                  onChange={(e) => set('meet_members', e.target.checked ? [...members, m.id] : members.filter((x) => x !== m.id))}
                />
                {m.name}
              </label>
            ))}
          </div>
          <Hint>Each new meeting goes to the next ticked person, in this order. Inactive people are skipped.</Hint>
        </div>
      )}
    </>
  )
}

function GenerateLinkFields({ d, ctx, set, disabled }: { d: Record<string, unknown>; ctx: FlowContext; set: (k: string, v: unknown) => void; disabled: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const url = String(d.url ?? '')
  const fields = [
    ['full_name', 'Full name'] as const,
    ...VARIABLES.filter(([k]) => k !== 'name').map(([k, l]) => [k, l] as const),
    ...(ctx.triggerEvent === 'webhook_call' ? [] : [...new Set(['purpose', ...ctx.fieldKeys, ...(ctx.extraKeys ?? [])].map(varKey))].filter((k) => k && !VARIABLES.some(([v]) => v === k)).map((k) => [k, k] as const)),
  ]
  // adds "&field={field}" ("?" for the first one) at the cursor, or at the end
  function insert(k: string) {
    const el = ref.current
    const a = el?.selectionStart ?? url.length
    const b = el?.selectionEnd ?? url.length
    const before = url.slice(0, a)
    const sep = before.includes('?') ? (/[?&]$/.test(before) ? '' : '&') : '?'
    const tag = `${sep}${k}={${k}}`
    set('url', before + tag + url.slice(b))
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(a + tag.length, a + tag.length)
    })
  }
  const linkGroups = useVarGroups(fields.slice(VARIABLES.length).map(([k]) => k), fields.slice(0, VARIABLES.length))
  return (
    <>
      <div>
        <Label htmlFor="cb-gl-url" required>
          Your URL
        </Label>
        <textarea
          ref={ref}
          id="cb-gl-url"
          className="input"
          rows={3}
          placeholder="https://vsl.viralsakhiya.com/fdf-vsl?fname={full_name}&phone={phone}&email={email}"
          value={url}
          onChange={(e) => set('url', e.target.value)}
          disabled={disabled}
        />
        {!disabled && (
          <Select className="input input-sm" style={{ marginTop: 6 }} aria-label="Insert a lead field" value="" onChange={(e) => e.target.value && insert(e.target.value)}>
            <option value="">Insert a field…</option>
            <VarOptions groups={linkGroups} />
          </Select>
        )}
        <Hint>Each {'{field}'} is replaced with the lead’s value (e.g. {'{full_name}'}, {'{phone}'}, {'{email}'}, {'{city}'} or a form field like {'{role}'}).</Hint>
      </div>
      <div>
        <Label htmlFor="cb-gl-var">Use it in later steps as</Label>
        <TextInput id="cb-gl-var" placeholder="generated_link" value={String(d.var ?? '')} onChange={(e) => set('var', e.target.value)} disabled={disabled} />
      </div>
    </>
  )
}

function MessageField({
  id,
  label,
  value,
  onChange,
  disabled,
  rows,
  hint,
  extras = [],
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  disabled: boolean
  rows: number
  hint?: string
  /** extra fields and earlier steps' variables */
  extras?: string[]
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const groups = useVarGroups(extras)
  function insert(v: string) {
    const el = ref.current
    const tag = `{{${v}}}`
    if (!el) return onChange(value + tag)
    const a = el.selectionStart ?? value.length
    const b = el.selectionEnd ?? value.length
    onChange(value.slice(0, a) + tag + value.slice(b))
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(a + tag.length, a + tag.length)
    })
  }
  return (
    <div>
      <Label htmlFor={id} required>
        {label}
      </Label>
      <textarea ref={ref} id={id} className="input" rows={rows} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} />
      {!disabled && (
        <Select className="input input-sm" style={{ marginTop: 6 }} aria-label="Insert a field" value="" onChange={(e) => e.target.value && insert(e.target.value)}>
          <option value="">Insert a field…</option>
          <VarOptions groups={groups} />
        </Select>
      )}
      {hint && <Hint>{hint}</Hint>}
    </div>
  )
}

function ConditionFields({
  d,
  ctx,
  set,
  disabled,
}: {
  d: Record<string, unknown>
  ctx: FlowContext
  set: (k: string, v: unknown) => void
  disabled: boolean
}) {
  return (
    <>
      <CondEditor id="cb-c" c={d as unknown as ConditionData} ctx={ctx} disabled={disabled} onChange={(c) => (set('field', c.field), set('op', c.op), set('value', c.value))} />
      <Hint>Leads that match go down the Yes line, the rest down the No line. A line left empty ends the workflow for them.</Hint>
    </>
  )
}

/** "If the lead's [field] [equals / is empty / > …] [value]" */
function CondEditor({ id, c: raw, ctx, disabled, onChange }: { id: string; c: ConditionData; ctx: FlowContext; disabled: boolean; onChange: (c: ConditionData) => void }) {
  const c = normalize(raw)
  const def = fieldDef(c.field)
  const ops = opsFor(def.kind, c.field)
  const choices = choicesFor(c.field, ctx)
  const extras = [...new Set([...ctx.fieldKeys, ...(ctx.extraKeys ?? [])])].filter((k) => k && !LEAD_FIELDS.some((f) => f.value === k)).sort((a, b) => a.localeCompare(b))
  const isExtra = c.field.startsWith('x:') || c.field.startsWith('v:')
  const put = (n: Partial<{ field: string; op: string; value: string }>) => onChange({ ...raw, field: c.field, op: c.op, value: c.value, ...n })
  // "On webhook call": no lead — the webhook's fields and the earlier steps' values
  const hookOnly = ctx.triggerEvent === 'webhook_call' || ctx.triggerEvent === 'schedule'
  const hookFields = [...new Set(ctx.fieldKeys)]
  const stepVars = [...new Set(ctx.linkVars)].filter((k) => !hookFields.includes(k))
  // with a Get lead details step the run has a lead: its fields can be checked too
  const withLead = hookOnly && !!ctx.leadLookup
  const lookupExtras = withLead ? [...new Set(ctx.lookupExtraKeys ?? [])].filter((k) => k && !LEAD_FIELDS.some((f) => f.value === k)).sort((a, b) => a.localeCompare(b)) : []
  const hookValue = c.field.startsWith('v:') ? c.field : withLead && raw.field ? (c.field.startsWith('x:') && !lookupExtras.includes(c.field.slice(2)) ? 'x:' : c.field) : ''
  function pickField(f: string) {
    const k = fieldDef(f).kind
    put({ field: f, op: opsFor(k, f)[0], value: '' })
  }
  return (
    <>
      {hookOnly ? (
        <div>
          <Label htmlFor={`${id}-f`}>If</Label>
          <Select id={`${id}-f`} value={hookValue} disabled={disabled} onChange={(e) => e.target.value && pickField(e.target.value)}>
            <option value="">— pick a field —</option>
            {ctx.upstream?.length ? (
              // by step: Step 1: Trigger, Step 2: Get lead details, Step 3: Generate link…
              ctx.upstream.map((st) =>
                st.type === 'trigger' ? (
                  <optgroup key={st.id} label={`Step ${st.n}: Trigger`}>
                    {[...hookFields, ...st.keys.filter((k) => !hookFields.includes(k))].map((k) => (
                      <option key={k} value={`v:${k}`}>
                        {fieldLabel(STEP_VAR_LABEL[k] ?? k)}
                      </option>
                    ))}
                  </optgroup>
                ) : st.type === 'lead_lookup' ? (
                  <optgroup key={st.id} label={`Step ${st.n}: ${st.label}`}>
                    {LEAD_FIELDS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {fieldLabel(f.label)}
                      </option>
                    ))}
                    {lookupExtras.map((k) => (
                      <option key={k} value={`x:${k}`}>
                        {fieldLabel(k)}
                      </option>
                    ))}
                    <option value="x:">Other field (type its name)…</option>
                  </optgroup>
                ) : st.keys.length ? (
                  <optgroup key={st.id} label={`Step ${st.n}: ${st.label}`}>
                    {st.keys.map((k) => (
                      <option key={k} value={`v:${k}`}>
                        {fieldLabel(STEP_VAR_LABEL[k] ?? k)}
                      </option>
                    ))}
                  </optgroup>
                ) : null,
              )
            ) : (
              <>
            {hookFields.length > 0 && (
              <optgroup label="Webhook fields">
                {hookFields.map((k) => (
                  <option key={k} value={`v:${k}`}>
                    {fieldLabel(k)}
                  </option>
                ))}
              </optgroup>
            )}
            {stepGroups(stepVars, (k) => STEP_VAR_LABEL[k] ?? k).map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.items.map(([k, l]) => (
                  <option key={k} value={`v:${k}`}>
                    {fieldLabel(l)}
                  </option>
                ))}
              </optgroup>
            ))}
            {withLead && (
              <>
                <optgroup label="Lead (from Get lead details)">
                  {LEAD_FIELDS.filter((f) => f.group === 'Lead').map((f) => (
                    <option key={f.value} value={f.value}>
                      {fieldLabel(f.label)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Lead activity">
                  {LEAD_FIELDS.filter((f) => f.group === 'Activity').map((f) => (
                    <option key={f.value} value={f.value}>
                      {fieldLabel(f.label)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Lead extra fields">
                  {lookupExtras.map((k) => (
                    <option key={k} value={`x:${k}`}>
                      {fieldLabel(k)}
                    </option>
                  ))}
                  <option value="x:">Other field (type its name)…</option>
                </optgroup>
              </>
            )}
              </>
            )}
          </Select>
          {withLead && c.field.startsWith('x:') && !lookupExtras.includes(c.field.slice(2)) && (
            <TextInput aria-label="Field name" placeholder="e.g. annual_revenue" value={c.field.slice(2)} onChange={(e) => put({ field: `x:${e.target.value.trim()}` })} disabled={disabled} style={{ marginTop: 6 }} />
          )}
          {!hookFields.length && !withLead && <Hint>Send a test post to the trigger’s webhook to pick its fields here.</Hint>}
        </div>
      ) : (
      <div>
        <Label htmlFor={`${id}-f`}>If the lead’s</Label>
        <Select id={`${id}-f`} value={c.field.startsWith('x:') && !extras.includes(c.field.slice(2)) ? 'x:' : c.field} disabled={disabled} onChange={(e) => pickField(e.target.value)}>
          <optgroup label="Lead">
            {LEAD_FIELDS.filter((f) => f.group === 'Lead').map((f) => (
              <option key={f.value} value={f.value}>
                {fieldLabel(f.label)}
              </option>
            ))}
          </optgroup>
          <optgroup label="Activity">
            {LEAD_FIELDS.filter((f) => f.group === 'Activity').map((f) => (
              <option key={f.value} value={f.value}>
                {fieldLabel(f.label)}
              </option>
            ))}
            {c.field === 'attendance' && <option value="attendance">Webinar / event attendance</option>}
          </optgroup>
          <optgroup label="Extra fields (form / sheet)">
            {extras.map((k) => (
              <option key={k} value={`x:${k}`}>
                {fieldLabel(k)}
              </option>
            ))}
            <option value="x:">Other field (type its name)…</option>
          </optgroup>
        </Select>
        {c.field.startsWith('x:') && !extras.includes(c.field.slice(2)) && (
          <TextInput aria-label="Field name" placeholder="e.g. annual_revenue" value={c.field.slice(2)} onChange={(e) => put({ field: `x:${e.target.value.trim()}` })} disabled={disabled} style={{ marginTop: 6 }} />
        )}
      </div>
      )}
      <div className="form-grid" style={{ gridTemplateColumns: needsValue(c.op) && c.op !== 'in' ? '170px minmax(0, 1fr)' : 'minmax(0, 1fr)' }}>
        <Select
          aria-label="How to compare"
          value={c.op}
          onChange={(e) => {
            const op = e.target.value
            // one value ↔ a list of values
            put({ op, value: op === 'in' ? c.value : (listValues(c.value)[0] ?? '') })
          }}
          disabled={disabled}
        >
          {ops.map((o) => (
            <option key={o} value={o}>
              {def.kind === 'tag' && o === 'eq' ? 'has' : def.kind === 'tag' && o === 'neq' ? 'doesn’t have' : def.kind === 'tag' && o === 'empty' ? 'has no tags' : def.kind === 'tag' && o === 'not_empty' ? 'has any tag' : def.kind === 'presence' ? (o === 'exists' ? (c.field === 'meeting' ? 'has a meeting' : 'has paid / purchased') : c.field === 'meeting' ? 'has no meeting' : 'hasn’t paid') : OP_LABEL[o]}
            </option>
          ))}
        </Select>
        {needsValue(c.op) &&
          (c.op === 'in' ? (
            choices ? (
              <div className="cond-multi">
                {choices.map((o) => {
                  const on = listValues(c.value).includes(o.value)
                  return (
                    <label key={o.value} className="check-inline">
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={disabled}
                        onChange={() => put({ value: (on ? listValues(c.value).filter((v) => v !== o.value) : [...listValues(c.value), o.value]).join('\n') })}
                      />{' '}
                      {o.label}
                    </label>
                  )
                })}
              </div>
            ) : (
              <ValueChips values={listValues(c.value)} onChange={(vs) => put({ value: vs.join('\n') })} disabled={disabled} />
            )
          ) : def.kind === 'tag' ? (
            <>
              <TextInput aria-label="Tag" list={`${id}-tags`} placeholder="Pick or type a tag" value={c.value} onChange={(e) => put({ value: e.target.value })} disabled={disabled} />
              <datalist id={`${id}-tags`}>
                {ctx.tags.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </>
          ) : choices ? (
            <Select aria-label="Value" value={c.value} onChange={(e) => put({ value: e.target.value })} disabled={disabled}>
              <option value="">— select —</option>
              {choices.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          ) : (
            <TextInput
              aria-label="Value"
              type={def.kind === 'date' ? 'date' : 'text'}
              inputMode={def.kind === 'number' && !isExtra ? 'decimal' : undefined}
              placeholder={def.kind === 'number' ? 'e.g. 50000' : 'e.g. Mumbai'}
              value={c.value}
              onChange={(e) => put({ value: e.target.value })}
              disabled={disabled}
            />
          ))}
      </div>
      {c.field === 'meeting' && <Hint>Any meeting of the lead that isn’t cancelled (Meetings, Paid Podcast).</Hint>}
      {c.field === 'payment' && <Hint>A payment received on any of the lead’s bookings, a paid part of a purchase (Purchases tab), or a purchase logged by a webhook.</Hint>}
      {isExtra && <Hint>Text is compared without case; with &gt; / &lt; the value must be a number.</Hint>}
    </>
  )
}

/** "includes any of": the typed values as chips (Enter or comma adds one) */
function ValueChips({ values, onChange, disabled }: { values: string[]; onChange: (v: string[]) => void; disabled: boolean }) {
  const [draft, setDraft] = useState('')
  const add = (raw: string) => {
    const v = raw.trim()
    if (v && !values.some((x) => x.toLowerCase() === v.toLowerCase())) onChange([...values, v])
    setDraft('')
  }
  return (
    <div className="cond-chips">
      {values.map((v) => (
        <span key={v} className="tag-chip">
          {v}
          {!disabled && (
            <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}>
              <X size={11} />
            </button>
          )}
        </span>
      ))}
      <input
        className="input input-sm"
        aria-label="Add a value"
        placeholder={values.length ? 'Add another…' : 'Type a value, press Enter'}
        value={draft}
        disabled={disabled}
        onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value.slice(0, -1)) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            add(draft)
          } else if (e.key === 'Backspace' && !draft && values.length) onChange(values.slice(0, -1))
        }}
        onBlur={() => draft.trim() && add(draft)}
      />
    </div>
  )
}

/** Switch: several paths, each with its own condition, checked top to bottom. */
function SwitchFields({ d, ctx, set, disabled }: { d: Record<string, unknown>; ctx: FlowContext; set: (k: string, v: unknown) => void; disabled: boolean }) {
  const all = casesOf(d)
  const cases = all.filter((c) => !c.else)
  const other = all.find((c) => c.else) ?? null
  // the Else path always stays last
  const put = (next: SwitchCase[], els: SwitchCase | null = other) => set('cases', els ? [...next, els] : next)
  return (
    <>
      {cases.map((c, i) => (
        <div key={c.id} className="cb-case">
          <div className="row-between">
            <b className="small">Path {i + 1}</b>
            <div className="row" style={{ gap: 2 }}>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Move up" disabled={disabled || i === 0} onClick={() => put(cases.map((x, j) => (j === i - 1 ? cases[i] : j === i ? cases[i - 1] : x)))}>
                <ArrowUp size={13} />
              </button>
              <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" aria-label="Remove path" disabled={disabled || cases.length <= 1} onClick={() => put(cases.filter((x) => x.id !== c.id))}>
                <Trash2 size={13} />
              </button>
            </div>
          </div>
          <TextInput aria-label="Path name" placeholder={`Name (optional), e.g. ${i === 0 ? 'Hot leads' : 'From Facebook'}`} value={c.label} onChange={(e) => put(cases.map((x) => (x.id === c.id ? { ...x, label: e.target.value } : x)))} disabled={disabled} />
          <CondEditor id={`cb-${c.id}`} c={c} ctx={ctx} disabled={disabled} onChange={(n) => put(cases.map((x) => (x.id === c.id ? { ...x, ...n } : x)))} />
        </div>
      ))}
      {other && (
        <div className="cb-case">
          <div className="row-between">
            <b className="small">Else</b>
            <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" aria-label="Remove the Else path" disabled={disabled} onClick={() => put(cases, null)}>
              <Trash2 size={13} />
            </button>
          </div>
          <TextInput aria-label="Else path name" placeholder="Name (optional), e.g. Everyone else" value={other.label} onChange={(e) => put(cases, { ...other, label: e.target.value })} disabled={disabled} />
          <Hint>Leads that match none of the paths above go down this path.</Hint>
        </div>
      )}
      {!disabled && (
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="add-chip" onClick={() => put([...cases, { id: `c${Date.now().toString(36)}`, label: '', field: 'stage', op: 'is', value: '' }])}>
            <Plus size={14} /> Add path
          </button>
          {!other && (
            <button type="button" className="add-chip" onClick={() => put(cases, { id: `else${Date.now().toString(36)}`, label: '', field: '', op: 'is', value: '', else: true })}>
              <Plus size={14} /> Add Else (none of the above)
            </button>
          )}
        </div>
      )}
      <Hint>
        Each lead goes down the first path it matches{other ? '; one matching none goes down Else' : '; a lead matching none ends the workflow there'}. A path with no line ends the workflow there.
      </Hint>
    </>
  )
}

function TimeRow({
  amount,
  unit,
  onAmount,
  onUnit,
  disabled,
  extra,
}: {
  amount: number
  unit: Unit
  onAmount: (v: number) => void
  onUnit: (v: Unit) => void
  disabled: boolean
  extra?: ReactNode
}) {
  return (
    <div className="row" style={{ flexWrap: 'nowrap' }}>
      <input
        className="input"
        type="number"
        min={0}
        style={{ width: 90 }}
        aria-label="Amount"
        value={Number.isFinite(amount) ? amount : ''}
        disabled={disabled}
        onChange={(e) => onAmount(Math.max(0, Number(e.target.value)))}
      />
      <Select aria-label="Unit" value={unit} onChange={(e) => onUnit(e.target.value as Unit)} disabled={disabled}>
        {UNITS.map((u) => (
          <option key={u} value={u}>
            {u}
          </option>
        ))}
      </Select>
      {extra}
    </div>
  )
}

/** what starts the workflow, and its settings */
/** Register for webinar: which webinar, and a short link of the lead's joining link */
function RegisterWebinarFields({ d, ctx, set, disabled }: { d: Record<string, unknown>; ctx: FlowContext; set: (k: string, v: unknown) => void; disabled: boolean }) {
  const list = ctx.webinars ?? []
  return (
    <>
      <div>
        <Label htmlFor="cb-rw" required>
          Webinar
        </Label>
        <Select id="cb-rw" value={String(d.webinar_id ?? '')} disabled={disabled} onChange={(e) => set('webinar_id', e.target.value)}>
          <option value="">{ctx.webinar ? `The funnel’s webinar (${ctx.webinar.title})` : '— select —'}</option>
          {list.map((w) => (
            <option key={w.id} value={w.id}>
              {w.title}
            </option>
          ))}
        </Select>
        {!list.length && <Hint>No webinars yet: create one in My Calendar → Schedule → Webinar.</Hint>}
      </div>
      <label className="check-inline">
        <input type="checkbox" checked={d.short_link !== false} disabled={disabled} onChange={(e) => set('short_link', e.target.checked)} /> Also make a short link of the joining link
      </label>
      <Hint>
        The lead is registered on Zoom for the webinar’s coming date (if one is on right now, the one after), with their own joining link; it needs the
        lead’s email. Someone registering again for the same date gets the same link. Later steps use Webinar joining short link, Webinar start, Webinar
        date &amp; time…
      </Hint>
    </>
  )
}

function TriggerFields({
  t,
  ctx,
  onChange,
  disabled,
}: {
  t: TriggerData
  ctx: FlowContext
  onChange: (data: Record<string, unknown>) => void
  disabled: boolean
}) {
  const set = (patch: Partial<TriggerData>) => onChange({ ...t, ...patch })
  const funnel = ctx.funnels.find((f) => f.id === t.funnel_id)
  const pages = ctx.pages.filter((p) => p.funnel_id === t.funnel_id)
  const ev = ctx.events.find((e) => e.id === t.event_id)
  const linkedFunnels = ctx.funnels.filter((f) => f.event_id && f.event_id === t.event_id)
  const funnelSelect = (optional: boolean) => (
    <div>
      <Label htmlFor="tr-funnel" required={!optional}>
        Funnel
      </Label>
      <Select id="tr-funnel" value={t.funnel_id ?? ''} disabled={disabled} onChange={(e) => set({ funnel_id: e.target.value, pages: [], stage_id: '' })}>
        <option value="">{optional ? 'Any funnel' : '— select —'}</option>
        {ctx.funnels.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </Select>
    </div>
  )

  return (
    <>
      <div>
        <Label htmlFor="tr-event" required>
          Start this workflow when
        </Label>
        <Select
          id="tr-event"
          value={t.event}
          disabled={disabled}
          onChange={(e) => {
            const next = e.target.value as TriggerEvent
            // keep the funnel when switching between funnel triggers
            onChange({ ...TRIGGER_DEFAULTS[next], ...(t.name ? { name: t.name } : {}), ...(next !== 'before_event' && next !== 'after_event' && t.funnel_id ? { funnel_id: t.funnel_id } : {}) })
          }}
        >
          {ALL_TRIGGERS.filter((x) => TRIGGERS.includes(x) || x.value === t.event).map((x) => (
            <option key={x.value} value={x.value}>
              {x.label}
            </option>
          ))}
        </Select>
        <Hint>{ALL_TRIGGERS.find((x) => x.value === t.event)?.hint}</Hint>
      </div>

      {t.event === 'webhook_call' && (
        <>
          <div>
            <Label htmlFor="tr-used-in">Used in funnel</Label>
            <Select id="tr-used-in" value={t.funnel_id ?? ''} disabled={disabled} onChange={(e) => set({ funnel_id: e.target.value })}>
              <option value="">— not set —</option>
              {ctx.funnels.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
            <Hint>Only to keep things tidy: the workflow shows under this funnel (its Workflows tab). Posts don’t add leads to it.</Hint>
          </div>
          <HookTrigger workflowId={ctx.selfId} disabled={disabled} />
        </>
      )}

      {t.event === 'form_submitted' && (
        <>
          {funnelSelect(false)}
          {funnel && (
            <div className="stack" style={{ gap: 8 }}>
              <span className="field-label">Forms (webhooks)</span>
              <label className="check-inline">
                <input type="checkbox" disabled={disabled} checked={!(t.pages ?? []).length} onChange={() => set({ pages: [] })} /> Any form
              </label>
              {pages.map((p) => {
                const on = (t.pages ?? []).includes(p.id)
                return (
                  <label key={p.id} className="check-inline">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={on}
                      onChange={() => set({ pages: on ? (t.pages ?? []).filter((x) => x !== p.id) : [...(t.pages ?? []), p.id] })}
                    />{' '}
                    {p.name}
                  </label>
                )
              })}
              {!pages.length && <Hint>This funnel has no webhooks yet.</Hint>}
            </div>
          )}
        </>
      )}

      {t.event === 'erp_report' && <ErpReportFields reportId={t.report_id ?? ''} startAt={t.start_at} disabled={disabled} onPick={(id, name) => set({ report_id: id, report_name: name })} onStartAt={(iso) => set({ start_at: iso || undefined })} />}
      {t.event === 'schedule' && (
        <div>
          <Label htmlFor="tr-time" required>
            Every day at (India time)
          </Label>
          <TextInput id="tr-time" type="time" value={t.time ?? ''} disabled={disabled} onChange={(e) => set({ time: e.target.value })} style={{ maxWidth: 160 }} />
          <Hint>One run a day at this time, with no lead. Save and turn the workflow On; it starts at the next time.</Hint>
        </div>
      )}
      {t.event === 'existing_leads' && <PickedLeadsStart workflowId={ctx.selfId} count={t.lead_ids?.length ?? 0} disabled={disabled} />}

      {t.event === 'lead_added' && (
        <>
          {funnelSelect(true)}
          <div>
            <Label htmlFor="tr-source">Added</Label>
            <Select id="tr-source" value={t.source ?? 'any'} disabled={disabled} onChange={(e) => set({ source: e.target.value as TriggerData['source'] })}>
              <option value="any">Any way</option>
              <option value="manual">By hand (Add lead)</option>
              <option value="import">By import</option>
              <option value="form">By a webhook form</option>
            </Select>
          </div>
        </>
      )}

      {t.event === 'stage_changed' && (
        <>
          {funnelSelect(false)}
          {funnel && (
            <div>
              <Label htmlFor="tr-stage" required>
                Stage
              </Label>
              <Select id="tr-stage" value={t.stage_id ?? ''} disabled={disabled} onChange={(e) => set({ stage_id: e.target.value })}>
                <option value="">— select —</option>
                {funnel.stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </>
      )}

      {t.event === 'tag_added' && (
        <div>
          <Label htmlFor="tr-tag" required>
            Tag
          </Label>
          <TextInput id="tr-tag" list="tr-tags" placeholder="e.g. Hot lead" value={t.tag ?? ''} disabled={disabled} onChange={(e) => set({ tag: e.target.value })} />
          <datalist id="tr-tags">
            {ctx.tags.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </div>
      )}

      {(t.event === 'before_event' || t.event === 'after_event') && (
        <>
          <div>
            <Label htmlFor="tr-ev" required>
              Webinar
            </Label>
            <Select
              id="tr-ev"
              value={t.webinar_id ? `w:${t.webinar_id}` : t.event_id ? `e:${t.event_id}` : ''}
              disabled={disabled}
              onChange={(e) => {
                const v = e.target.value
                // a webinar: the workflow is linked to its funnel too
                const w = (ctx.webinars ?? []).find((x) => x.id === v.slice(2))
                set(
                  v.startsWith('w:')
                    ? { webinar_id: v.slice(2), event_id: '', funnel_id: w?.funnel_id ?? '' }
                    : v.startsWith('e:')
                      ? { event_id: v.slice(2), webinar_id: '', funnel_id: '' }
                      : { webinar_id: '', event_id: '', funnel_id: '' },
                )
              }}
            >
              <option value="">— select —</option>
              {(ctx.webinars ?? []).map((w) => (
                <option key={w.id} value={`w:${w.id}`}>
                  {w.title}
                </option>
              ))}
              {/* older workflows: one calendar event */}
              {t.event_id && ev && (
                <option value={`e:${ev.id}`}>
                  {ev.title} · {new Date(`${ev.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                </option>
              )}
            </Select>
            {!(ctx.webinars ?? []).length && <Hint>No webinars yet: create one in My Calendar → Schedule → Webinar.</Hint>}
          </div>
          {/* Before a webinar starts: from registration (the messages' own times are on the Bulk WhatsApp step) */}
          {!(t.event === 'before_event' && t.webinar_id) && (
          <div>
            <span className="field-label">{t.event === 'before_event' ? 'How long before it starts' : 'How long after it ends'}</span>
            <TimeRow
              amount={Number(t.amount) || 0}
              unit={t.unit ?? 'hours'}
              onAmount={(v) => set({ amount: v })}
              onUnit={(v) => set({ unit: v })}
              disabled={disabled}
            />
          </div>
          )}
          {t.webinar_id && (
            <Hint>
              Runs for every date of the webinar, for each lead registered for that date (Register for webinar){t.event === 'before_event' ? ' and every person of the webinar’s saved list (Participants: List of people), even if Zoom didn’t register them' : ''}, {t.event === 'before_event' ? 'from the moment they’re registered (list: 8 days before the date) until it starts (set each message’s time on the next step, e.g. 1 day before Webinar start)' : 'this long after it ends'}.
              Later steps have the date’s values (Webinar start, the lead’s joining link…).
            </Hint>
          )}
          {t.event === 'before_event' && t.webinar_id && (
            <Checkbox
              id="cb-tr-bulk"
              checked={t.send_mode === 'bulk'}
              onChange={(v) => !disabled && set({ send_mode: v ? 'bulk' : '' })}
              label="Send as bulk (one campaign per message)"
              description="Each message of the Bulk WhatsApp step goes to everyone of that date at once, as a campaign (WhatsApp → Campaigns shows sent / delivered / read). Much faster for big lists. Variables: name, first name and phone only. Messages whose time has passed are not sent."
            />
          )}
          {t.webinar_id && <WebinarAudienceInfo webinarId={t.webinar_id} />}
          {!t.webinar_id && ev && (
            <Hint>
              {linkedFunnels.length
                ? `Runs for the leads of ${linkedFunnels.map((f) => f.name).join(', ')} (the funnel${linkedFunnels.length > 1 ? 's' : ''} linked to this ${'event'}).`
                : 'No funnel is linked to this webinar / event yet: link one in Funnels → Edit funnel so the workflow knows whose leads to message.'}
            </Hint>
          )}
        </>
      )}
    </>
  )
}

/** "Selected leads" trigger: how many, how many already had it, and Start (once per lead) */
function PickedLeadsStart({ workflowId, count, disabled }: { workflowId?: string; count: number; disabled?: boolean }) {
  const [n, setN] = useState<{ total: number; started: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({})
  const load = useCallback(async () => {
    if (!workflowId) return
    const { data } = await db().rpc('workflow_existing_count', { p_workflow: workflowId, p_audience: 'picked', p_course: null })
    setN((data as { total: number; started: number }) ?? null)
  }, [workflowId])
  useEffect(() => {
    void load()
  }, [load, count])
  async function start() {
    if (!workflowId) return
    setBusy(true)
    setMsg({})
    const { data, error } = await db().rpc('workflow_start_existing', { p_workflow: workflowId })
    setBusy(false)
    if (error) return setMsg({ error: error.message })
    const c = Number(data) || 0
    setMsg({ ok: c ? `Started for ${c.toLocaleString('en-IN')} lead${c === 1 ? '' : 's'}. Follow it under Runs.` : 'All these leads have had it already.' })
    void load()
  }
  const total = n?.total ?? count
  const left = n ? Math.max(0, n.total - n.started) : count
  return (
    <div className="stack" style={{ gap: 8 }}>
      <Hint>
        {total.toLocaleString('en-IN')} selected lead{total === 1 ? '' : 's'}
        {n?.started ? ` · ${n.started.toLocaleString('en-IN')} already had it` : ''}. To change who gets it, tick the leads on the Leads page and use Create workflow again.
      </Hint>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => void start()} disabled={disabled || busy || !workflowId || left === 0}>
        {busy ? 'Starting…' : `Start for ${left.toLocaleString('en-IN')} lead${left === 1 ? '' : 's'}`}
      </button>
      <Hint>Add the steps, Save and turn the workflow On first. Each lead gets it once.</Hint>
      {msg.ok && <p className="small tone-success">{msg.ok}</p>}
      {msg.error && <p className="err-text">{msg.error}</p>}
    </div>
  )
}

/** "From a report" trigger: the ERP report (searchable), how many people are in it now, and Start */
/** a date-time in India time for a datetime-local box ("2026-12-21T17:00"), from a UTC ISO time */
const istLocal = (iso?: string) => (iso ? new Date(new Date(iso).getTime() + 330 * 60000).toISOString().slice(0, 16) : '')
/** the box's India time back to UTC ISO */
const fromIstLocal = (v: string) => (v ? new Date(`${v}:00+05:30`).toISOString() : '')

function ErpReportFields({ reportId, startAt, disabled, onPick, onStartAt }: { reportId: string; startAt?: string; disabled: boolean; onPick: (id: string, name: string) => void; onStartAt: (iso: string) => void }) {
  const tenant = useTenant()
  const [reports, setReports] = useState<ErpReport[] | null>(null)
  useEffect(() => {
    listErpReports(tenant.id).then(setReports, () => setReports([]))
  }, [tenant.id])
  const when = startAt ? new Date(startAt) : null
  const nice = when?.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  const ahead = when ? when.getTime() - Date.now() : 0
  const preset = (mins: number) => {
    // the next whole 5 minutes, plus mins
    const d = new Date(Math.ceil((Date.now() + mins * 60000) / 300000) * 300000)
    onStartAt(d.toISOString())
  }
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div>
        <Label htmlFor="tr-report" required>
          Report
        </Label>
        <SearchSelect
          id="tr-report"
          value={reportId}
          disabled={disabled}
          placeholder={reports ? 'Pick a report' : 'Loading reports…'}
          onChange={(v) => {
            const r = (reports ?? []).find((x) => x.id === v)
            if (r) onPick(r.id, r.name)
          }}
          options={(reports ?? []).map((r) => ({ value: r.id, label: r.name, group: r.kind === 'students' ? 'Students' : r.kind === 'enquiries' ? 'Enquiries' : 'Students + Enquiries' }))}
        />
        <Hint>Default reports fill themselves from the ERP; make your own by ticking people on Enquiry / Student.</Hint>
      </div>
      <ReportCountHint reportId={reportId} canEdit={!disabled} />
      {reportId && <Hint>Those without a phone number are left out.</Hint>}
      <div>
        <Label htmlFor="tr-start" required>
          Start at (India time)
        </Label>
        <TextInput id="tr-start" type="datetime-local" value={istLocal(startAt)} disabled={disabled} onChange={(e) => onStartAt(fromIstLocal(e.target.value))} />
        {!disabled && (
          <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => preset(10)}>
              In 10 min
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => preset(60)}>
              In 1 hour
            </button>
          </div>
        )}
        {when && (
          <p className={ahead > 0 ? 'small' : 'small muted'} style={{ marginTop: 6 }}>
            {ahead > 0 ? (
              <>
                Starts <b>{nice}</b>. Every step after it counts from this time (a 10 min Wait sends at start + 10 min).
              </>
            ) : (
              <>Start time {nice} has passed: it has started (or starts within 5 minutes if it was just saved).</>
            )}
          </p>
        )}
      </div>
      <Hint>Add the steps, Save and turn the workflow On before the start time (set it at least 5 minutes ahead). Each person gets it once. After the start, it checks every 5 minutes: new people in the report (or with its tags) get it at once, and it stops for those who leave.</Hint>
    </div>
  )
}

/** the webinar's people (its Participants setting) and how many are registered for its next dates: who the messages go to */
function WebinarAudienceInfo({ webinarId }: { webinarId: string }) {
  type Info = {
    audience: string
    courses: number
    list: { people: number; leads: number; with_email: number }
    dates: { date: string; start: string; registered: number; with_phone: number; total: number; total_phone: number }[]
  }
  const [info, setInfo] = useState<Info | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setInfo(null)
    db()
      .rpc('webinar_trigger_info', { p_webinar: webinarId })
      .then(({ data, error }) => live && (error ? setErr(error.message) : setInfo(data as Info)))
    return () => {
      live = false
    }
  }, [webinarId])
  if (err) return <p className="err-text small">{err}</p>
  if (!info) return <p className="muted small">Loading who it goes to…</p>
  const n = (x: number) => x.toLocaleString('en-IN')
  const who =
    info.audience === 'csv'
      ? `List of people (Pride Student / CSV): ${n(info.list.people)} saved · ${n(info.list.leads)} are leads · ${n(info.list.with_email)} with an email (Zoom)`
      : info.audience === 'courses'
        ? `Course buyers (${info.courses} course${info.courses === 1 ? '' : 's'}), registered by themselves`
        : 'Only the people who register (form / link)'
  const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
  return (
    <div className="wf-info">
      <div>
        <b>Who:</b> {who}
      </div>
      {info.dates.length ? (
        info.dates.map((x) => (
          <div key={x.date}>
            <b>{day(x.date)}:</b> reminders go to <b>{n(x.total_phone)}</b> people{info.audience === 'csv' ? ` (the whole list + registered, once each; ${n(x.registered)} registered on Zoom)` : ` (registered, with a phone number)`}
          </div>
        ))
      ) : (
        <div className="muted">No coming date.</div>
      )}
      <div className="muted small">Counts as of now: people saved or registered later are added too.</div>
    </div>
  )
}
