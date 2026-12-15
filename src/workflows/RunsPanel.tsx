import { hideVendor } from '@/lib/brand'
import { Fragment, useCallback, useEffect, useState } from 'react'
import { ConfirmModal, Paged } from '@/components/ui'
import { Select } from '@/components/Field'
import { Link } from 'react-router'
import { Ban, Check, Circle, Clock, Minus, RefreshCw, RotateCcw, X } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { cn } from '@/lib/cn'
import { db } from '@/lib/supabase'
import { STEP_META, unitText } from './steps'
import type { StepKind, StepNode, Unit, WorkflowRow } from './types'

/** times in a step's note ("2026-10-30T15:11:41.005Z") as "30 Oct 2026, 8:41:41 pm" */
const readable = (s: string) =>
  s.replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})\b/g, (iso) =>
    new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }),
  )
type LogLine = { at: string; node_id: string; kind: string; status: string; detail: string }
export type Run = {
  id: string
  status: 'queued' | 'waiting' | 'running' | 'done' | 'failed' | 'stopped'
  node_id: string
  next_at: string
  error: string | null
  log: LogLine[]
  created_at: string
  updated_at: string
  lead_id: string | null
  leads: { first_name: string; last_name: string | null; phone: string } | null
  is_test: boolean
  test_data: Record<string, string> | null
  /** started by a post to the workflow's own webhook */
  payload: Record<string, unknown> | null
  /** a branch (several lines out of one exit): family = the run it branched from, start = its first step */
  state?: { family?: string | null; start?: string | null } | null
  /** a branch: the step it branched from (its node_id when made) */
  /** the branch runs shown inside this run's row */
  branches?: Run[]
}

const STATUS: Record<Run['status'], { label: string; tone: string }> = {
  queued: { label: 'Starting', tone: 'badge-info' },
  running: { label: 'Running', tone: 'badge-info' },
  waiting: { label: 'Waiting', tone: 'badge-warning' },
  done: { label: 'Completed', tone: 'badge-success' },
  failed: { label: 'Failed', tone: 'badge-danger' },
  stopped: { label: 'Stopped', tone: 'badge-muted' },
}
type StepState = 'done' | 'current' | 'failed' | 'skipped' | 'stopped' | 'pending'
const STATE_ICON: Record<StepState, typeof Check> = { done: Check, current: Clock, failed: X, skipped: Minus, stopped: X, pending: Circle }
const STATE_LABEL: Record<StepState, string> = { done: 'Done', current: 'Held here', failed: 'Failed', skipped: 'Skipped (not running yet)', stopped: 'Stopped here', pending: 'Pending' }

/** the status filter: Running = starting, running a step or waiting */
type Filter = 'all' | 'running' | 'done' | 'failed' | 'stopped'
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'running', label: 'Running' },
  { value: 'done', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
  { value: 'stopped', label: 'Stopped / cancelled' },
]
const inFilter = (r: Run, f: Filter) => (f === 'all' ? true : f === 'running' ? r.status === 'queued' || r.status === 'running' || r.status === 'waiting' : r.status === f)
const isOpen = (r: Run) => r.status === 'queued' || r.status === 'waiting' || r.status === 'running'

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const time = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
/** a wait's end, to the second */
const timeSec = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', second: '2-digit' })

/** the steps in order, following the main line from the trigger (stops at a Switch / Yes-No box) */
export function stepPath(w: Pick<WorkflowRow, 'nodes' | 'edges'>, from?: string): StepNode[] {
  const byId = new Map(w.nodes.map((n) => [n.id, n]))
  const out: StepNode[] = []
  const seen = new Set<string>()
  let at = 'trigger'
  // a branch: from its own first step
  let first: StepNode | undefined = from ? byId.get(from) : undefined
  for (let i = 0; i < 50; i++) {
    const e = first ? null : (w.edges.find((x) => x.source === at && !x.sourceHandle) ?? w.edges.find((x) => x.source === at))
    const n = first ?? (e ? byId.get(e.target) : undefined)
    first = undefined
    if (!n || seen.has(n.id)) break
    out.push(n)
    seen.add(n.id)
    if (n.type === 'switch' || n.type === 'condition' || n.type === 'ai_call') break
    at = n.id
  }
  return out
}

const stepText = (n: StepNode) => {
  const d = n.data ?? {}
  if (n.type === 'whatsapp') return String(d.template || (d.template === '' ? '' : 'no template'))
  if (n.type === 'wait') return unitText(Number(d.amount) || 1, (d.unit as Unit) ?? 'days')
  return ''
}

/** what happened to each step in one run */
function states(run: Run, path: StepNode[]): StepState[] {
  const last = new Map(run.log.map((l) => [l.node_id, l]))
  let currentGiven = false
  return path.map((n) => {
    const e = last.get(n.id)
    if (e) {
      if (e.status === 'waiting') return run.status === 'waiting' && run.node_id === n.id ? 'current' : 'done'
      if (e.status === 'ok') return 'done'
      if (e.status === 'skipped') return 'skipped'
      if (e.status === 'failed') return 'failed'
      return 'stopped'
    }
    if ((run.status === 'queued' || run.status === 'running') && !currentGiven) {
      currentGiven = true
      return 'current'
    }
    return 'pending'
  })
}

/** Every run of one workflow: when, for whom, and each step done / held / pending. */
export function RunsList({ workflow }: { workflow: WorkflowRow }) {
  const [runs, setRuns] = useState<Run[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [rerunning, setRerunning] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({})
  const [filter, setFilter] = useState<Filter>('all')
  const [cancelRun, setCancelRun] = useState<Run | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [confirmRerun, setConfirmRerun] = useState<Run | null>(null)
  const [refreshing, setRefreshing] = useState<string | null>(null)
  const { can } = useAuth()
  const canRun = can('workflows', 'edit')
  const path = stepPath(workflow)

  const RUN_COLS = 'id, status, node_id, next_at, error, log, created_at, updated_at, lead_id, is_test, test_data, payload, state, leads(first_name, last_name, phone)'
  const load = useCallback(() => {
    setLoading(true)
    void db()
      .from('workflow_runs')
      .select(RUN_COLS)
      .eq('workflow_id', workflow.id)
      .order('created_at', { ascending: false })
      .limit(100)
      .then(({ data }) => {
        // branches go inside the row of the run they branched from (one row per lead's run)
        const all = (data ?? []) as unknown as Run[]
        const byId = new Map(all.map((r) => [r.id, { ...r, branches: [] as Run[] }]))
        const rows: Run[] = []
        for (const r of [...byId.values()]) {
          const fam = r.state?.family
          const parent = fam ? byId.get(fam) : undefined
          if (parent && parent.id !== r.id) parent.branches!.push(r)
          else rows.push(r)
        }
        for (const r of rows) r.branches?.sort((a, b) => a.created_at.localeCompare(b.created_at))
        setRuns(rows)
        setLoading(false)
      })
  }, [workflow.id])
  useEffect(load, [load])
  // while a run is starting, check again every few seconds
  const busy = (runs ?? []).some((r) => r.status === 'queued' || r.status === 'running')
  useEffect(() => {
    if (!busy) return
    const t = setTimeout(load, 4000)
    return () => clearTimeout(t)
  }, [busy, runs, load])

  // one run's latest status and steps (the rest of the list stays as it is)
  async function refreshRun(r: Run, quiet = false) {
    if (!quiet) setRefreshing(r.id)
    const { data, error } = await db().from('workflow_runs').select(RUN_COLS).eq('id', r.id).maybeSingle()
    if (!quiet) setRefreshing(null)
    if (error) return quiet ? undefined : setMsg({ error: error.message })
    if (data) setRuns((list) => (list ?? []).map((x) => (x.id === r.id ? { ...(data as unknown as Run), branches: x.branches } : x)))
  }

  // a waiting run: refreshed by itself ~2 s after its "until" time, then every few seconds until it moves on
  // (the runner picks it up within ~10 s; given up 45 s after the time, e.g. when the workflow is off)
  useEffect(() => {
    const now = Date.now()
    const next = (runs ?? [])
      .filter((r) => r.status === 'waiting' && r.next_at && new Date(r.next_at).getTime() > now - 45_000)
      .sort((a, b) => a.next_at!.localeCompare(b.next_at!))[0]
    if (!next) return
    const at = new Date(next.next_at!).getTime()
    const t = setTimeout(() => void refreshRun(next, true), Math.max(at + 2000 - now, 3000))
    return () => clearTimeout(t)
  }, [runs]) // eslint-disable-line react-hooks/exhaustive-deps

  // run the workflow again from its first step, for the same lead (or the same test details)
  async function rerun(r: Run) {
    setRerunning(r.id)
    setMsg({})
    const { error } = await db().rpc('workflow_rerun', { p_run: r.id })
    setRerunning(null)
    if (error) return setMsg({ error: error.message })
    const who = r.leads ? [r.leads.first_name, r.leads.last_name].filter(Boolean).join(' ') : (r.test_data?.name ?? (r.payload ? 'the webhook post' : 'the test'))
    setMsg({ ok: `Started again for ${who}.${workflow.is_active || r.is_test ? '' : ' The workflow is off, so it stops at once — turn it on first.'}` })
    load()
  }

  const who = (r: Run) => (r.leads ? [r.leads.first_name, r.leads.last_name].filter(Boolean).join(' ') : (r.test_data?.name ?? String(r.payload?.name ?? r.payload?.first_name ?? 'this run')))

  // stop a run that hasn't finished: nothing after it runs
  async function cancel() {
    if (!cancelRun) return
    setCancelling(true)
    setMsg({})
    const { error } = await db().rpc('workflow_cancel', { p_run: cancelRun.id })
    setCancelling(false)
    if (error) {
      setCancelRun(null)
      return setMsg({ error: error.message })
    }
    setMsg({ ok: `Cancelled the run for ${who(cancelRun)}.` })
    setCancelRun(null)
    load()
  }

  const shown = (runs ?? []).filter((r) => inFilter(r, filter))
  const counts = (runs ?? []).reduce<Record<string, number>>((m, r) => ({ ...m, [r.status]: (m[r.status] ?? 0) + 1 }), {})

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row-between">
        <span className="small muted">
          {runs ? `${runs.length} run${runs.length === 1 ? '' : 's'}` : 'Loading…'}
          {runs?.length ? ` · ${counts.done ?? 0} completed · ${counts.waiting ?? 0} waiting · ${counts.failed ?? 0} failed` : ''}
        </span>
        <div className="row" style={{ gap: 8 }}>
          <Select aria-label="Status" value={filter} onChange={(e) => setFilter(e.target.value as Filter)} style={{ width: 'auto' }}>
            {FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
                {runs && f.value !== 'all' ? ` (${(runs ?? []).filter((r) => inFilter(r, f.value)).length})` : ''}
              </option>
            ))}
          </Select>
          <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : undefined} /> Refresh
          </button>
        </div>
      </div>
      {msg.error && <div className="alert alert-error small">{msg.error}</div>}
      {msg.ok && <div className="alert alert-success small">{msg.ok}</div>}
      <div className="run-legend small muted">
        {(['done', 'current', 'pending', 'failed', 'skipped'] as StepState[]).map((s) => {
          const Icon = STATE_ICON[s]
          return (
            <span key={s} className={`run-dot is-${s}`}>
              <Icon size={11} /> {STATE_LABEL[s]}
            </span>
          )
        })}
      </div>
      {!runs ? null : !runs.length ? (
        <div className="empty">No runs yet. When the workflow is on, each form submission of its funnel starts one.</div>
      ) : !shown.length ? (
        <div className="empty">No {FILTERS.find((f) => f.value === filter)?.label.toLowerCase()} runs.</div>
      ) : (
        <Paged rows={shown} reset={filter}>
{(paged) => (
<div className="table-wrap run-scroll">
          <table className="table run-table">
            <thead>
              <tr>
                <th>Started</th>
                <th>Lead</th>
                <th>Status</th>
                <th>Steps</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {paged.map((r) => {
                const st = STATUS[r.status]
                const ss = states(r, path)
                return (
                  <Fragment key={r.id}>
                    <tr className="is-clickable" onClick={() => setOpen(open === r.id ? null : r.id)}>
                      <td className="nowrap">{when(r.created_at)}</td>
                      <td className="nowrap">
                        {r.leads ? (
                          <Link to={`/leads/${r.lead_id}`} onClick={(e) => e.stopPropagation()} className="strong">
                            {[r.leads.first_name, r.leads.last_name].filter(Boolean).join(' ')}
                          </Link>
                        ) : r.is_test ? (
                          <span className="strong">{r.test_data?.name ?? 'Test'}</span>
                        ) : r.payload ? (
                          <span className="strong">{String(r.payload.name ?? r.payload.first_name ?? 'Webhook post')}</span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                        {r.is_test && <span className="badge badge-purple" style={{ marginLeft: 6 }}>Test</span>}
                        {r.payload && <span className="badge badge-muted" style={{ marginLeft: 6 }}>Webhook</span>}
                        {(r.leads?.phone ?? r.test_data?.phone ?? (r.payload?.phone as string | undefined)) && (
                          <div className="muted small">{r.leads?.phone ?? r.test_data?.phone ?? String(r.payload?.phone)}</div>
                        )}
                      </td>
                      <td className="nowrap">
                        <span className={cn('badge', st.tone)}>{st.label}</span>
                        {r.status === 'waiting' && <div className="muted small">until {timeSec(r.next_at)}</div>}
                      </td>
                      <td>
                        <Track run={r} path={path} states={ss} />
                        {(r.branches ?? []).map((b) => {
                          // its first step (older branches: the first step in its log after the branch line)
                          const first = b.state?.start ?? b.log.find((l, k) => k > 0 && l.node_id !== b.log[0]?.node_id)?.node_id
                          // that step taken off the workflow since: the steps it ran, from its log
                          const bp =
                            first && workflow.nodes.some((n) => n.id === first)
                              ? stepPath(workflow, first)
                              : [
                                  ...new Map(
                                    b.log
                                      .slice(1)
                                      .map((l) => [l.node_id, { id: l.node_id, type: l.kind, data: { template: /"([^"]+)"/.exec(l.detail)?.[1] ?? '' } } as unknown as StepNode]),
                                  ).values(),
                                ]
                          // the branch starts under the step after the one it branched from
                          const from = b.log[0]?.node_id
                          const at = from === 'trigger' ? 0 : path.findIndex((n) => n.id === from) + 1
                          return (
                            <div key={b.id} title={`Branch · ${STATUS[b.status].label}`}>
                              <Track run={b} path={bp} states={states(b, bp)} lead={at > 0 ? path.slice(0, at) : []} />
                              {b.error && <div className="small text-danger">{b.error}</div>}
                            </div>
                          )
                        })}
                        {r.error && <div className="small text-danger" style={{ marginTop: 4 }}>{hideVendor(r.error)}</div>}
                      </td>
                      <td className="nowrap" style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                        {r.status === 'waiting' && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          title="Refresh this run"
                          disabled={refreshing === r.id}
                          onClick={() => void refreshRun(r)}
                          style={{ marginRight: 6 }}
                        >
                          <RefreshCw size={13} className={refreshing === r.id ? 'spin' : undefined} /> Refresh
                        </button>
                        )}
                      {canRun && (
                        <>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            title="Run the workflow again from the start for this lead"
                            disabled={rerunning === r.id || (!r.lead_id && !r.is_test && !r.payload)}
                            onClick={() => setConfirmRerun(r)}
                          >
                            <RotateCcw size={13} className={rerunning === r.id ? 'spin' : undefined} /> Re-run
                          </button>
                          {isOpen(r) && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm danger-text"
                              style={{ marginLeft: 6 }}
                              title="Stop this run here: none of its next steps run"
                              disabled={r.status === 'running'}
                              onClick={() => setCancelRun(r)}
                            >
                              <Ban size={13} /> Cancel
                            </button>
                          )}
                        </>
                      )}
                      </td>
                    </tr>
                    {open === r.id && (
                      <tr className="run-detail">
                        <td colSpan={5}>
                          {r.log.length ? (
                            <ol className="run-log">
                              {r.log.map((l, i) => (
                                <li key={i} className={`is-${l.status}`}>
                                  <span className="muted small">{time(l.at)}</span> <b>{STEP_META[l.kind as StepKind]?.label ?? l.kind}</b> · {hideVendor(readable(l.detail))}
                                </li>
                              ))}
                            </ol>
                          ) : (
                            <span className="muted small">No step has run yet.</span>
                          )}
                          {(r.branches ?? []).map((b, bi) => (
                            <div key={b.id} className="run-branch-log">
                              <div className="small strong">
                                ↳ Branch {(r.branches ?? []).length > 1 ? bi + 1 : ''} · {STATUS[b.status].label}
                              </div>
                              <ol className="run-log">
                                {b.log.map((l, i) => (
                                  <li key={i} className={`is-${l.status}`}>
                                    <span className="muted small">{time(l.at)}</span> <b>{STEP_META[l.kind as StepKind]?.label ?? l.kind}</b> · {hideVendor(readable(l.detail))}
                                  </li>
                                ))}
                              </ol>
                              {b.error && <div className="small text-danger">{b.error}</div>}
                            </div>
                          ))}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
)}
</Paged>
      )}
      <ConfirmModal
        open={!!confirmRerun}
        icon={RotateCcw}
        title="Re-run this workflow?"
        message={
          confirmRerun
            ? `It starts again from the first step for ${who(confirmRerun)}: every message and step runs again (they may get the same messages twice).${isOpen(confirmRerun) ? ' This run is still going and keeps going too; cancel it first if you only want the new one.' : ''}`
            : ''
        }
        confirmLabel={rerunning ? 'Starting…' : 'Re-run'}
        busy={!!rerunning}
        onCancel={() => setConfirmRerun(null)}
        onConfirm={() => {
          const r = confirmRerun
          setConfirmRerun(null)
          if (r) void rerun(r)
        }}
      />
      <ConfirmModal
        open={!!cancelRun}
        icon={Ban}
        danger
        title="Cancel this run?"
        message={cancelRun ? `The run for ${who(cancelRun)} stops here; none of its next steps (messages, meetings…) run. You can start it again with Re-run.` : ''}
        confirmLabel={cancelling ? 'Cancelling…' : 'Cancel run'}
        busy={cancelling}
        onCancel={() => setCancelRun(null)}
        onConfirm={() => void cancel()}
      />
    </div>
  )
}

/** On the workflow page, under the builder */
export function RunsPanel({ workflow }: { workflow: WorkflowRow }) {
  return (
    <div className="panel" style={{ marginTop: 16 }}>
      <div className="panel-bar">
        <div>
          <b>Runs</b>
          <div className="muted small">Each form submission starts a run when the workflow is on. Click a run for the time of each step.</div>
        </div>
      </div>
      <div className="panel-body">
        <RunsList workflow={workflow} />
      </div>
    </div>
  )
}

/** one run's steps in a line: Trigger → step → step (a branch starts at its own first step) */
function Track({ path, states: ss, lead }: { run: Run; path: StepNode[]; states: StepState[]; lead?: StepNode[] }) {
  const branch = !!lead
  return (
    <div className={cn('run-track', branch && 'is-branch')}>
      {/* a branch: the main line's steps before it, kept invisible, so it starts right under where it branches off */}
      <span className={cn('run-step is-done', branch && 'run-ghost')} aria-hidden={branch || undefined} title={branch ? undefined : 'Trigger · started'}>
        <Check size={11} />
        <b>Trigger</b>
      </span>
      {(lead ?? []).map((n) => {
        const meta = STEP_META[n.type as StepKind]
        const extra = stepText(n)
        return (
          <Fragment key={n.id}>
            <span className="run-arrow run-ghost">→</span>
            <span className="run-step run-ghost" aria-hidden>
              <Circle size={11} />
              <b>{meta?.label ?? n.type}</b>
              {extra && <span className="run-extra">{extra}</span>}
            </span>
          </Fragment>
        )
      })}
      {path.map((n, i) => {
        const s = ss[i]
        const Icon = STATE_ICON[s]
        const meta = STEP_META[n.type as StepKind]
        const extra = stepText(n)
        return (
          <Fragment key={n.id}>
            <span className="run-arrow">{branch && i === 0 ? '↳' : '→'}</span>
            <span className={`run-step is-${s}`} title={`${meta?.label ?? n.type}${extra ? ` · ${extra}` : ''} — ${STATE_LABEL[s]}`}>
              <Icon size={11} />
              <b>{meta?.label ?? n.type}</b>
              {extra && <span className="run-extra">{extra}</span>}
            </span>
          </Fragment>
        )
      })}
      {!path.length && <span className="muted small">No steps after the trigger.</span>}
    </div>
  )
}
