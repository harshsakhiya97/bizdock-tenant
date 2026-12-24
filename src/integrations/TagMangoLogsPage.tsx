import { fetchAll } from '@/lib/fetchAll'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { MultiSelect } from '@/components/MultiSelect'
import { Link } from 'react-router'
import { AlertTriangle, ArrowLeft, CheckCircle2, GraduationCap, RefreshCw, ShoppingCart } from 'lucide-react'
import { Drawer } from '@/components/Drawer'
import { Empty, PageHead, Paged, SearchInput, StatCard } from '@/components/ui'
import { money } from '@/leads/labels'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

type Ev = {
  id: string
  event: string
  status: 'ok' | 'skipped' | 'error'
  name: string | null
  email: string | null
  phone: string | null
  course: string | null
  order_id: string | null
  amount: number | null
  lead_id: string | null
  purchase_id: string | null
  result: string | null
  payload: Record<string, unknown>
  received_at: string
}

/** what each TagMango event means, in plain words */
const EVENT: Record<string, string> = {
  import: 'Import (everything)',
  sync: 'Sync (every 15 min)',
  'order.completed': 'Purchase',
  'order.initiated': 'Checkout started',
  'order.failed': 'Payment failed',
  'order.created.all': 'Order',
  'order.recurring.created': 'Renewal',
  'order.refund.initiated': 'Refund started',
  'user.signup': 'Sign-up',
  'account.free-mango-subscribed': 'Free course joined',
  'lead.capture': 'Lead form',
  'course.progress': 'Course progress',
  'course.completed.all': 'Course completed',
  'webinar.attended': 'Webinar attended',
  'subscription.expired': 'Subscription expired',
}
const label = (e: string) => EVENT[e] ?? e
const STATUS: Record<Ev['status'], [string, string]> = { ok: ['badge-success', 'Done'], skipped: ['badge-muted', 'Skipped'], error: ['badge-danger', 'Error'] }
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** System Connections → TagMango → Logs: every event TagMango sent and what BizDock did with it. */
export function TagMangoLogsPage() {
  const tenant = useTenant()
  const [rows, setRows] = useState<Ev[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<string[]>([])
  const [status, setStatus] = useState<string[]>([])
  const [open, setOpen] = useState<Ev | null>(null)

  const load = useCallback(() => {
    setError(null)
    // every event, past the 1,000-rows-per-request cap
    void fetchAll(() =>
      db()
        .from('tagmango_events')
        .select('id, event, status, name, email, phone, course, order_id, amount, lead_id, purchase_id, result, payload, received_at')
        .eq('tenant_id', tenant.id)
        .order('received_at', { ascending: false })
        .order('id') as never,
    ).then(
      (data) => setRows(data as Ev[]),
      (e: Error) => setError(e.message),
    )
  }, [tenant.id])
  useEffect(load, [load])
  // the cards: exact counts on the server (the list below shows the latest 1,000 rows)
  const [stats, setStats] = useState<{ events: number; syncs: number; purchases: number; errors: number; lastEvent: string | null } | null>(null)
  const loadStats = useCallback(() => {
    const base = () => db().from('tagmango_events').select('id', { count: 'exact', head: true }).eq('tenant_id', tenant.id)
    void Promise.all([
      base().like('event', '%.%'),
      base().in('event', ['sync', 'import']),
      base().or('and(event.eq.order.created.all,result.like.order_completed*),event.eq.order.recurring.created'),
      base().eq('status', 'error'),
      db().from('tagmango_events').select('received_at').eq('tenant_id', tenant.id).like('event', '%.%').order('received_at', { ascending: false }).limit(1),
    ]).then(([ev, sy, pu, er, last]) =>
      setStats({ events: ev.count ?? 0, syncs: sy.count ?? 0, purchases: pu.count ?? 0, errors: er.count ?? 0, lastEvent: (last.data?.[0] as { received_at: string } | undefined)?.received_at ?? null }),
    )
  }, [tenant.id])
  useEffect(loadStats, [loadStats])

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (rows ?? []).filter(
      (r) =>
        (!kind.length || kind.includes(r.event)) && (!status.length || status.includes(r.status)) && (!t || [r.name, r.email, r.phone, r.course, r.order_id].some((x) => x?.toLowerCase().includes(t))),
    )
  }, [rows, q, kind, status])
  const all = rows ?? []
  const lastSync = all.find((r) => r.event === 'sync' || r.event === 'import')

  return (
    <>
      <PageHead
        title="TagMango logs"
        subtitle="Events TagMango sends as they happen (each purchase, sign-up …, and the workflows they started), and each 15-minute sync with what it brought in."
        actions={
          <div className="row">
            <Link to="/integrations" className="btn btn-outline btn-sm">
              <ArrowLeft size={14} /> System Connections
            </Link>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                load()
                loadStats()
              }}
            >
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        }
      />
      {error && <div className="alert alert-error">{error}</div>}
      <div className="stat-grid">
        <StatCard icon={GraduationCap} tone="brand" value={stats?.events ?? '…'} label="Events from TagMango" hint={stats?.lastEvent ? `last ${when(stats.lastEvent)}` : 'none yet'} onClick={() => setKind([])} />
        <StatCard icon={ShoppingCart} tone="success" value={stats?.purchases ?? '…'} label="Purchases" hint="new orders and renewals" />
        <StatCard icon={RefreshCw} tone="info" value={stats?.syncs ?? '…'} label="Syncs" hint={lastSync ? `last ${when(lastSync.received_at)}` : 'every 15 min'} />
        <StatCard
          icon={AlertTriangle}
          tone="danger"
          value={stats?.errors ?? '…'}
          label="Errors"
          onClick={() => setStatus(status.length === 1 && status[0] === 'error' ? [] : ['error'])}
        />
      </div>
      <section className="panel">
        <div className="panel-filters row">
          <SearchInput placeholder="Search name, phone, email, course, order" value={q} onChange={setQ} width={320} />
          <div style={{ width: 200 }}>
            <MultiSelect placeholder="All events" noun="events" value={kind} onChange={setKind} options={[...new Set(all.map((r) => r.event))].map((e) => ({ value: e, label: label(e) }))} />
          </div>
          <div style={{ width: 160 }}>
            <MultiSelect
              placeholder="Any result"
              noun="results"
              value={status}
              onChange={setStatus}
              options={[
                { value: 'ok', label: 'Done' },
                { value: 'skipped', label: 'Skipped' },
                { value: 'error', label: 'Error' },
              ]}
            />
          </div>
        </div>
        {rows === null ? (
          <div className="empty">Loading…</div>
        ) : !list.length ? (
          <Empty icon={GraduationCap}>{all.length ? 'Nothing matches these filters.' : 'No events yet. They appear here as soon as someone signs up, buys or learns on your TagMango site.'}</Empty>
        ) : (
          <Paged rows={list} reset={[q, kind, status]}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Event</th>
                      <th>Person</th>
                      <th>Course</th>
                      <th style={{ textAlign: 'right' }}>Amount</th>
                      <th>Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((r) => (
                      <tr key={r.id} className="is-clickable" onClick={() => setOpen(r)}>
                        <td className="nowrap">{when(r.received_at)}</td>
                        <td>{label(r.event)}</td>
                        <td>
                          {r.lead_id ? (
                            <Link to={`/leads/${r.lead_id}`} onClick={(e) => e.stopPropagation()}>
                              <b>{r.name ?? '—'}</b>
                            </Link>
                          ) : (
                            <b>{r.name ?? '—'}</b>
                          )}
                          <div className="muted small">{[r.phone, r.email].filter(Boolean).join(' · ')}</div>
                        </td>
                        <td>{r.course ?? '—'}</td>
                        <td style={{ textAlign: 'right' }}>{r.amount != null ? money(r.amount) : '—'}</td>
                        <td>
                          <span className={`badge ${STATUS[r.status][0]}`}>{STATUS[r.status][1]}</span>
                          <div className="muted small">{r.result}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Paged>
        )}
      </section>
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? `${label(open.event)} · ${open.name ?? ''}` : ''} width={560}>
        {open && (
          <div className="stack">
            <div className="row">
              <span className={`badge ${STATUS[open.status][0]}`}>{STATUS[open.status][1]}</span>
              <span className="muted small">{when(open.received_at)}</span>
              {open.status === 'ok' && <CheckCircle2 size={14} className="text-success" />}
            </div>
            <div>{open.result}</div>
            {open.order_id && <div className="muted small">TagMango order {open.order_id}</div>}
            <div>
              <div className="field-label">What TagMango sent</div>
              <pre className="code-block" style={{ whiteSpace: 'pre-wrap', fontSize: 12, maxHeight: 420, overflow: 'auto', background: 'var(--surface-muted)', padding: 12, borderRadius: 8 }}>
                {JSON.stringify(open.payload, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Drawer>
    </>
  )
}
