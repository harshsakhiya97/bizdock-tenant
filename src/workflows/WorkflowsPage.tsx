import { fetchAll } from '@/lib/fetchAll'
import { useKept } from '@/lib/useKept'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Act, Acts } from '@/components/Acts'
import { useNavigate, useSearchParams } from 'react-router'
import { Activity, Network, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { useBusiness } from '@/business/useBusiness'
import { Button } from '@/components/Button'
import { Hint, Label, Select, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { Modal } from '@/components/Modal'
import { ConfirmModal, Empty, PageHead, SearchInput, Paged } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useTenant } from '@/tenant/useTenant'
import { archiveWorkflow, createWorkflow, listWorkflows, loadRefData, setWorkflowActive, updateWorkflowMeta } from './api'
import { STEP_META, flowContext, triggerLabel, triggerSummary } from './steps'
import type { RefData, ReportList, TriggerData, TriggerEvent, WorkflowRow } from './types'
import { Flash } from '@/components/Flash'
import { db } from '@/lib/supabase'
import { RunsList } from './RunsPanel'
import { listWidgets } from '@/widgets/api'
import { TestRunModal } from './TestRunModal'

/**
 * Sidebar → Workflows: every workflow with its trigger, steps and on / off.
 * With a funnel (its Workflows tab): the same list for that funnel — new workflows start in it, and Back returns there.
 */
export function WorkflowsPage({ funnelId, eventId }: { funnelId?: string; eventId?: string | null } = {}) {
  const tenant = useTenant()
  const navigate = useNavigate()
  const { can, membership } = useAuth()
  const [rows, setRows] = useState<WorkflowRow[] | null>(null)
  const [refData, setRefData] = useState<RefData | null>(null)
  const [query, setQuery] = useKept(`workflows.${tenant.id}.q`, '')
  const [filter, setFilter] = useKept<'all' | 'on' | 'off'>(`workflows.${tenant.id}.filter`, 'all')
  const [creating, setCreating] = useState(false)
  // opened from a report ("Create workflow" on a report number): ?list=<the list, JSON> opens New workflow with that list
  const [params, setParams] = useSearchParams()
  const [fromList, setFromList] = useState<ReportList | null>(null)
  useEffect(() => {
    const raw = params.get('list')
    if (!raw) return
    try {
      const l = JSON.parse(raw) as ReportList
      if (l && (l.key || l.kind)) {
        setFromList(l)
        setCreating(true)
      }
    } catch {
      // not a list: ignore
    }
    params.delete('list')
    setParams(params, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const hasReports = (tenant.extra_pages ?? []).some((p) => p.startsWith('/mgmt/'))
  const [deleting, setDeleting] = useState<WorkflowRow | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})
  const [runCounts, setRunCounts] = useState<Map<string, { total: number; waiting: number; failed: number }>>(new Map())
  const [viewing, setViewing] = useState<WorkflowRow | null>(null)
  const [testing, setTesting] = useState<WorkflowRow | null>(null)
  const [editing, setEditing] = useState<WorkflowRow | null>(null)

  const [widgetOf, setWidgetOf] = useState<Map<string, string>>(new Map())
  const load = useCallback(() => {
    listWorkflows(tenant.id)
      .then(setRows)
      .catch((e: Error) => setNotice({ error: e.message }))
    // workflows a widget sends its bookings to (shown in the Funnel column)
    listWidgets(tenant.id).then(
      (ws) => setWidgetOf(new Map(ws.flatMap((x) => (x.config.webhook?.type === 'workflow' && x.config.webhook.workflow_id ? [[x.config.webhook.workflow_id, x.name] as [string, string]] : [])))),
      () => setWidgetOf(new Map()),
    )
    // every run, past the 1,000-rows-per-request cap
    void fetchAll(() => db().from('workflow_runs').select('id, workflow_id, status').eq('tenant_id', tenant.id).order('id') as never)
      .then((data) => ({ data }), () => ({ data: [] }))
      .then(({ data }) => {
        const m = new Map<string, { total: number; waiting: number; failed: number }>()
        for (const r of (data ?? []) as { workflow_id: string; status: string }[]) {
          const c = m.get(r.workflow_id) ?? { total: 0, waiting: 0, failed: 0 }
          c.total++
          if (r.status === 'waiting' || r.status === 'queued' || r.status === 'running') c.waiting++
          if (r.status === 'failed') c.failed++
          m.set(r.workflow_id, c)
        }
        setRunCounts(m)
      })
    loadRefData(tenant.id).then(setRefData).catch(() => setRefData({ funnels: [], pages: [], events: [], members: [], workflows: [] }))
  }, [tenant.id])
  useEffect(load, [load])

  // follows the business picked in the top bar through the workflow's funnel; workflows without a funnel show everywhere
  const { inScope } = useBusiness()
  const funnelOf = useMemo(() => new Map((refData?.funnels ?? []).map((f) => [f.id, f])), [refData])
  // the workflow's funnel: its trigger's (or the one it's marked as used in), or the funnel of its webinar / event
  const funnelLabel = (w: { funnel_id: string | null; event_id: string | null }) =>
    (w.funnel_id ? funnelOf.get(w.funnel_id)?.name : null) ??
    (w.event_id ? (refData?.funnels ?? []).filter((f) => f.event_id === w.event_id).map((f) => f.name).join(', ') || null : null)
  const scoped = useMemo(
    () =>
      // until the funnels are in, nothing is shown (else every workflow would flash before the business filter applies)
      (refData ? (rows ?? []) : []).filter((w) => {
        if (funnelId) return w.funnel_id === funnelId || (!!eventId && w.event_id === eventId)
        if (!w.funnel_id) return true
        const f = funnelOf.get(w.funnel_id)
        return !f || inScope(f.business_id, f.sub_business_id)
      }),
    [rows, refData, funnelOf, inScope, funnelId, eventId],
  )
  const visible = useMemo(
    () =>
      scoped
        .filter((w) => filter === 'all' || (filter === 'on') === w.is_active)
        .filter((w) => !query.trim() || w.name.toLowerCase().includes(query.trim().toLowerCase())),
    [scoped, filter, query],
  )
  const count = (f: 'all' | 'on' | 'off') => scoped.filter((w) => f === 'all' || (f === 'on') === w.is_active).length

  async function toggle(w: WorkflowRow) {
    try {
      await setWorkflowActive(w.id, !w.is_active)
      setNotice({ ok: `${w.name} turned ${w.is_active ? 'off' : 'on'}.` })
      load()
    } catch (e) {
      setNotice({ error: (e as Error).message })
    }
  }

  async function remove() {
    if (!deleting) return
    setBusy(true)
    try {
      await archiveWorkflow(deleting.id)
      setNotice({ ok: `${deleting.name} deleted.` })
      load()
    } catch (e) {
      setNotice({ error: (e as Error).message })
    } finally {
      setBusy(false)
      setDeleting(null)
    }
  }

  // opened from a funnel: Back / Cancel in the builder return to its Workflows tab
  const open = (id: string) =>
    navigate(`/workflows/${id}`, funnelId ? { state: { back: { to: `/funnels/${funnelId}?tab=workflows`, label: 'Back to workflows' } } } : undefined)
  const newButton = can('workflows', 'add') && (
    <button type="button" className={cn('btn btn-primary', funnelId && 'btn-sm')} onClick={() => setCreating(true)}>
      <Plus size={16} /> New workflow
    </button>
  )

  return (
    <>
      {!funnelId && (
      <PageHead
        title="Workflows"
        subtitle="Messages and calls that go out on their own: after a form, before or after a webinar, when a lead moves stage…"
        actions={newButton}
      />
      )}
      {notice.error && <div className="alert alert-error">{notice.error}</div>}
      <Flash msg={notice.ok} dep={notice} />

      <div className={funnelId ? undefined : 'panel'}>
        <div className="panel-bar">
          <div className="tabs">
            {(['all', 'on', 'off'] as const).map((f) => (
              <button key={f} type="button" className={cn('tab', filter === f && 'is-active')} onClick={() => setFilter(f)}>
                {{ all: 'All', on: 'On', off: 'Off' }[f]} <span className="muted small">{count(f)}</span>
              </button>
            ))}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <SearchInput placeholder="Search workflows" value={query} onChange={setQuery} width={220} />
            {funnelId && newButton}
          </div>
        </div>

        {!rows || !refData ? (
          <div className="empty">Loading workflows…</div>
        ) : visible.length === 0 ? (
          <Empty icon={Network}>
            {scoped.length
              ? 'No workflows match.'
              : funnelId
                ? 'No workflows for this funnel yet. A workflow shows here when its trigger uses this funnel, or when it’s marked “Used in funnel”.'
                : 'No workflows yet. Create one: pick what starts it, then add the steps.'}
          </Empty>
        ) : (
          <Paged rows={visible}>
{(paged) => (
<div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Workflow</th>
                  <th>Starts when</th>
                  {!funnelId && <th>Funnel</th>}
                  <th>Steps</th>
                  <th>Runs</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {paged.map((w) => {
                  const t = (w.nodes.find((n) => n.type === 'trigger')?.data ?? { event: w.trigger_type }) as unknown as TriggerData
                  const ctx = refData ? flowContext(refData, w.nodes) : null
                  const steps = w.nodes.filter((n) => n.type !== 'trigger')
                  const kinds = [...new Set(steps.map((n) => n.type!))]
                  return (
                    <tr key={w.id} className="is-clickable" onClick={() => open(w.id)}>
                      <td className="strong">{w.name}</td>
                      <td>
                        <div>{triggerLabel(t.event)}</div>
                        <div className="muted small">{ctx ? triggerSummary(t, ctx) : '…'}</div>
                      </td>
                      {!funnelId && (
                        <td>
                          {funnelLabel(w) ?? (!widgetOf.has(w.id) && <span className="muted">—</span>)}
                          {widgetOf.has(w.id) && (
                            <div className={funnelLabel(w) ? 'muted small' : undefined}>
                              {widgetOf.get(w.id)}
                              <div className="muted small">Booking Calendar widget</div>
                            </div>
                          )}
                        </td>
                      )}
                      <td>
                        <div className="wf-kinds">
                          {kinds.map((k) => {
                            const m = STEP_META[k]
                            const Icon = m.icon
                            return (
                              <span key={k} className="cb-icon" style={{ ['--c' as string]: m.color, width: 24, height: 24 }} title={m.label}>
                                <Icon size={13} />
                              </span>
                            )
                          })}
                          <span className="muted small">{steps.length}</span>
                        </div>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <button type="button" className="btn btn-outline btn-sm wf-runs-btn" onClick={() => setViewing(w)} title="View runs">
                          <Activity size={14} /> {runCounts.get(w.id)?.total ?? 0}
                        </button>
                        {(runCounts.get(w.id)?.waiting || runCounts.get(w.id)?.failed) ? (
                          <div className="muted small">
                            {runCounts.get(w.id)?.waiting ? `${runCounts.get(w.id)?.waiting} in progress` : ''}
                            {runCounts.get(w.id)?.waiting && runCounts.get(w.id)?.failed ? ' · ' : ''}
                            {runCounts.get(w.id)?.failed ? <span className="text-danger">{runCounts.get(w.id)?.failed} failed</span> : ''}
                          </div>
                        ) : null}
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        {can('workflows', 'edit') ? (
                          <label className={cn('tgl', w.is_active && 'is-on')} title={w.is_active ? 'Turn off' : 'Turn on'}>
                            <input type="checkbox" role="switch" checked={w.is_active} onChange={() => void toggle(w)} aria-label={`${w.name} active`} />
                            <span className="tgl-track" aria-hidden="true">
                              <span className="tgl-knob" />
                            </span>
                            {w.is_active ? 'Active' : 'Inactive'}
                          </label>
                        ) : (
                          <span className={cn('badge', w.is_active ? 'badge-success' : 'badge-muted')}>{w.is_active ? 'On' : 'Off'}</span>
                        )}
                      </td>
                      <td className="muted nowrap">{new Date(w.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</td>
                      <td className="nowrap">
                        <Acts>
                          {can('workflows', 'edit') && <Act icon={Pencil} label={`Edit ${w.name}: name & funnel`} onClick={() => setEditing(w)} />}
                          {can('workflows', 'edit') && <Act icon={Play} label={`Test run ${w.name}`} onClick={() => setTesting(w)} />}
                          {can('workflows', 'delete') && <Act icon={Trash2} tone="danger" label={`Delete ${w.name}`} onClick={() => setDeleting(w)} />}
                        </Acts>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
)}
</Paged>
        )}
      </div>

      {testing && (
        <TestRunModal
          workflow={testing}
          refData={refData}
          onClose={() => setTesting(null)}
          onStarted={() => {
            setNotice({ ok: 'Test run started.' })
            setViewing(testing)
            setTesting(null)
            load()
          }}
        />
      )}
      {viewing && (
        <Modal open title={`Runs · ${viewing.name}`} width={1100} onClose={() => setViewing(null)}>
          <RunsList workflow={viewing} />
        </Modal>
      )}
      {editing && (
        <EditWorkflowModal
          workflow={editing}
          funnels={(refData?.funnels ?? []).filter((f) => inScope(f.business_id, f.sub_business_id) || f.id === editing.funnel_id)}
          onClose={() => setEditing(null)}
          onSave={async (name, funnel) => {
            await updateWorkflowMeta(editing, name, funnel)
            setEditing(null)
            setNotice({ ok: 'Workflow saved.' })
            load()
          }}
        />
      )}
      {creating && (
        <NewWorkflowModal
          refData={refData && { ...refData, funnels: refData.funnels.filter((f) => inScope(f.business_id, f.sub_business_id)) }}
          onClose={() => {
            setCreating(false)
            setFromList(null)
          }}
          initialFunnel={funnelId}
          initialList={fromList}
          hasReports={hasReports}
          onCreate={async (name, trigger, pickedFunnel, extra) => {
            const id = await createWorkflow(tenant.id, membership?.id, name, trigger, pickedFunnel, undefined, extra)
            open(id)
          }}
        />
      )}

      <ConfirmModal
        open={!!deleting}
        icon={Trash2}
        danger
        title={`Delete ${deleting?.name ?? ''}?`}
        message="It stops and is removed from the list. It is kept, so it can be restored later if needed."
        confirmLabel={busy ? 'Deleting…' : 'Delete'}
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={remove}
      />
    </>
  )
}

/** the pencil in the list: name, and the funnel (the trigger's funnel, or "Used in funnel" for On webhook call) */
function EditWorkflowModal({
  workflow,
  funnels,
  onClose,
  onSave,
}: {
  workflow: WorkflowRow
  funnels: RefData['funnels']
  onClose: () => void
  onSave: (name: string, funnelId: string | null) => Promise<void>
}) {
  const [name, setName] = useState(workflow.name)
  const [funnelId, setFunnelId] = useState(workflow.funnel_id ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const t = workflow.trigger_type
  const eventTrigger = t === 'before_event' || t === 'after_event'
  const needsFunnel = t === 'form_submitted' || t === 'stage_changed'
  const moved = (workflow.funnel_id ?? '') !== funnelId

  async function go() {
    if (!name.trim()) return setError('Give the workflow a name.')
    if (needsFunnel && !funnelId) return setError('Pick the funnel.')
    setBusy(true)
    setError(null)
    try {
      await onSave(name, eventTrigger ? (workflow.funnel_id ?? null) : funnelId || null)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      width={520}
      title="Edit workflow"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={go} disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </>
      }
    >
      <div className="stack">
        <div>
          <Label htmlFor="wf-edit-name" required>
            Name
          </Label>
          <TextInput id="wf-edit-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        {eventTrigger ? (
          <Hint>This workflow follows its webinar / event, so its funnel comes from there.</Hint>
        ) : (
          <div>
            <Label htmlFor="wf-edit-funnel" required={needsFunnel}>
              {t === 'webhook_call' ? 'Used in funnel' : 'Funnel'}
            </Label>
            <Select id="wf-edit-funnel" value={funnelId} onChange={(e) => setFunnelId(e.target.value)}>
              <option value="">{t === 'lead_added' ? 'Any funnel' : t === 'webhook_call' ? '— not set —' : '— select —'}</option>
              {funnels.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
            {moved && t === 'form_submitted' && <Hint>The trigger’s picked forms are cleared: pick the new funnel’s forms in the builder.</Hint>}
            {t === 'webhook_call' && <Hint>Only to keep things tidy: the workflow shows under this funnel. Posts don’t add leads to it.</Hint>}
          </div>
        )}
      </div>
    </Modal>
  )
}

function NewWorkflowModal({
  refData,
  initialFunnel,
  initialList,
  hasReports,
  onClose,
  onCreate,
}: {
  refData: RefData | null
  initialFunnel?: string
  /** opened from a report number: that list */
  initialList?: ReportList | null
  /** the workspace has the Reports section: offer "From a report list" */
  hasReports?: boolean
  onClose: () => void
  onCreate: (name: string, trigger: TriggerEvent, funnelId?: string, extra?: Partial<TriggerData>) => Promise<void>
}) {
  const tenant = useTenant()
  const [name, setName] = useState(initialList?.title ?? '')
  // Existing leads / New leads / Webinar (then Before or After) / a Reports list
  const [kind, setKind] = useState<'existing' | 'new' | 'webinar' | 'report' | 'tagmango'>(initialList ? 'report' : 'existing')
  const [list, setList] = useState<ReportList | null>(initialList ?? null)
  const [catalog, setCatalog] = useState<{ key: string; group: string; name: string }[]>([])
  useEffect(() => {
    if (!hasReports && !initialList) return
    void db()
      .rpc('mgmt_list_catalog', { p_tenant: tenant.id })
      .then(({ data }) => setCatalog((data as { key: string; group: string; name: string }[]) ?? []))
  }, [tenant.id, hasReports, initialList])
  // how many people are in the picked list now
  const [count, setCount] = useState<number | null>(null)
  const listKey = JSON.stringify(list ?? null)
  useEffect(() => {
    setCount(null)
    if (!list) return
    let live = true
    void db()
      .rpc('mgmt_list_count', { p_tenant: tenant.id, p_list: list })
      .then(({ data }) => live && setCount(typeof data === 'number' ? data : null))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant.id, listKey])
  const [audience, setAudience] = useState<'students' | 'leads'>('leads')
  const [when, setWhen] = useState<'before_event' | 'after_event'>('before_event')
  const trigger: TriggerEvent = kind === 'existing' ? 'existing_leads' : kind === 'new' ? 'lead_added' : kind === 'report' ? 'report_list' : kind === 'tagmango' ? 'tagmango' : when
  const [funnelId, setFunnelId] = useState(initialFunnel ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const funnelTrigger = trigger === 'lead_added'

  async function go() {
    if (!name.trim()) return setError('Give the workflow a name.')
    if (kind === 'report' && !list) return setError('Pick the report list.')
    setBusy(true)
    setError(null)
    try {
      await onCreate(name, trigger, funnelTrigger ? funnelId || undefined : undefined, trigger === 'existing_leads' ? { audience } : trigger === 'report_list' ? { list } : undefined)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      width={600}
      title="New workflow"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={go} disabled={busy}>
              {busy ? 'Creating…' : 'Create & open builder'}
            </Button>
          </div>
        </>
      }
    >
      <div className="stack">
        <div>
          <Label htmlFor="wf-name" required>
            Name
          </Label>
          <TextInput id="wf-name" placeholder="e.g. Webinar reminders" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div>
          <span className="field-label">Starts when</span>
          <div className="choice-grid">
            {(
              [
                ['existing', 'Existing leads', 'Once, for the leads you already have'],
                ['new', 'New leads', 'Each new lead, as it comes in'],
                ['webinar', 'Webinar', 'Before a webinar starts or after it ends, for the leads registered'],
                ['tagmango', 'TagMango', 'A purchase, payment, sign-up, welcome … on TagMango, as it happens'],
                ...(hasReports || initialList ? ([['report', 'From a report list', 'People in a Reports list; stops for anyone who leaves it']] as const) : []),
              ] as const
            ).map(([k, label, hint]) => (
              <button key={k} type="button" className={cn('choice', kind === k && 'is-active')} onClick={() => setKind(k)}>
                <b>{label}</b>
                <small>{hint}</small>
              </button>
            ))}
          </div>
        </div>
        {kind === 'existing' && (
          <div>
            <span className="field-label">Which leads</span>
            <div className="choice-grid">
              <button type="button" className={cn('choice', audience === 'students' && 'is-active')} onClick={() => setAudience('students')}>
                <b>Purchased any course</b>
                <small>Students</small>
              </button>
              <button type="button" className={cn('choice', audience === 'leads' && 'is-active')} onClick={() => setAudience('leads')}>
                <b>Not purchased any course</b>
                <small>Leads</small>
              </button>
            </div>
          </div>
        )}
        {kind === 'report' && (
          <div>
            <Label htmlFor="wf-list" required>
              Report list
            </Label>
            <SearchSelect
              id="wf-list"
              value={list ? (list.key ?? '__own') : null}
              placeholder="Pick who it goes to"
              searchPlaceholder="Search lists…"
              options={[
                ...(list && !list.key ? [{ value: '__own', label: list.title ?? 'List from a report', group: 'From a report' }] : []),
                ...catalog.map((c) => ({ value: c.key, label: `${c.group} · ${c.name}`, group: c.group })),
              ]}
              onChange={(v) => {
                if (!v || v === '__own') return
                const c = catalog.find((x) => x.key === v)
                const title = c ? `${c.group} · ${c.name}` : v
                setList({ key: v, title })
                if (!name.trim() || name === list?.title) setName(title)
              }}
            />
            {list && (
              <p className="small muted" style={{ marginTop: 6 }}>
                {count == null ? 'Counting who is in this list…' : <><b>{count.toLocaleString('en-IN')}</b> {count === 1 ? 'person is' : 'people are'} in this list now.</>}
              </p>
            )}
          </div>
        )}
        {kind === 'webinar' && (
          <div>
            <span className="field-label">When</span>
            <div className="choice-grid">
              <button type="button" className={cn('choice', when === 'before_event' && 'is-active')} onClick={() => setWhen('before_event')}>
                <b>Before it starts</b>
                <small>e.g. reminders on the day</small>
              </button>
              <button type="button" className={cn('choice', when === 'after_event' && 'is-active')} onClick={() => setWhen('after_event')}>
                <b>After it ends</b>
                <small>e.g. a thank-you or the recording</small>
              </button>
            </div>
          </div>
        )}
        {funnelTrigger && (
          <div>
            <Label htmlFor="wf-funnel">Funnel</Label>
            <Select id="wf-funnel" value={funnelId} onChange={(e) => setFunnelId(e.target.value)}>
              <option value="">Any funnel</option>
              {(refData?.funnels ?? []).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </div>
        )}
        <Hint>
          {kind === 'report'
            ? 'Add the steps in the builder and turn the workflow On: everyone in the list starts it once, people who join the list later start within 5 minutes, and anyone who leaves the list is stopped.'
            : kind === 'existing'
            ? 'Add the steps in the builder, turn the workflow On, then press Start on the trigger box. Each lead gets it once.'
            : kind === 'webinar'
              ? 'Pick the webinar and the timing on the trigger box in the builder.'
              : kind === 'tagmango'
                ? 'Pick the TagMango event (and a course, if you like) on the trigger box in the builder.'
              : 'It runs for every lead added from now on.'}
        </Hint>
      </div>
    </Modal>
  )
}
