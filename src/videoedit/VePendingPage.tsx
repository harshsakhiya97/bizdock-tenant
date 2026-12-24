import { useMemo } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardList, Clock, Hourglass, Loader, RotateCcw } from 'lucide-react'
import { DateRangePicker, presetRange, type Range } from '@/components/DateRange'
import { Empty, PageHead, StatCard } from '@/components/ui'
import { useKept } from '@/lib/useKept'
import { useTenant } from '@/tenant/useTenant'
import { addDays, fmtDay, isOverdue, PRIO, todayIso, type VeVideo } from './api'
import { useVe } from './useVe'

/**
 * Pending work and workload: what's assigned, not started, in progress, waiting to be submitted, sent back, approved and
 * overdue — for the team and each editor — and who has room for more.
 */
export function VePendingPage() {
  const tenant = useTenant()
  const ve = useVe()
  const d = ve.data
  const [range, setRange] = useKept<Range>(`ve.${tenant.id}.prange`, () => presetRange('thisMonth'))
  const today = todayIso()
  // assigned in the period, plus every video still open (whenever it was given)
  const inRange = (v: VeVideo) => range.key === 'all' || !range.from || (v.assigned_on >= range.from && v.assigned_on <= (range.to || today))
  const vids = useMemo(() => (d?.videos ?? []).filter((v) => inRange(v) || v.editing_status !== 'completed'), [d, range]) // eslint-disable-line react-hooks/exhaustive-deps

  const cats: { key: string; label: string; icon: typeof Clock; tone: 'brand' | 'ink' | 'info' | 'warning' | 'danger' | 'success'; test: (v: VeVideo) => boolean }[] = [
    { key: 'all', label: 'Total assigned', icon: ClipboardList, tone: 'brand', test: () => true },
    { key: 'ns', label: 'Not started', icon: Clock, tone: 'ink', test: (v) => v.editing_status === 'not_started' },
    { key: 'ip', label: 'In progress', icon: Loader, tone: 'info', test: (v) => v.editing_status === 'in_progress' },
    { key: 'ps', label: 'Pending submission', icon: Hourglass, tone: 'warning', test: (v) => v.submission_status === 'pending' },
    { key: 'rv', label: 'Revision required', icon: RotateCcw, tone: 'danger', test: (v) => v.approval_status === 'revision' },
    { key: 'ap', label: 'Approved', icon: CheckCircle2, tone: 'success', test: (v) => v.approval_status === 'approved' },
    { key: 'od', label: 'Overdue', icon: AlertTriangle, tone: 'danger', test: (v) => isOverdue(v, today) },
  ]

  const editors = ve.editors
  const per = editors.map((e) => {
    const mine = vids.filter((v) => v.assigned_to === e.id)
    const active = mine.filter((v) => v.editing_status !== 'completed').length
    return { e, mine, active, done: mine.filter((v) => v.editing_status === 'completed').length }
  })
  const avg = per.length ? per.reduce((s, x) => s + x.active, 0) / per.length : 0
  const load = (n: number) => (n === 0 ? { label: 'Free', badge: 'badge-success' } : n > avg * 1.25 && n - avg >= 1 ? { label: 'High load', badge: 'badge-danger' } : n < avg * 0.75 ? { label: 'Has room', badge: 'badge-info' } : { label: 'Normal', badge: 'badge-muted' })
  const maxActive = Math.max(1, ...per.map((x) => x.active))
  const upcoming = (d?.videos ?? [])
    .filter((v) => v.deadline && v.editing_status !== 'completed' && v.deadline >= today && v.deadline <= addDays(today, 7))
    .sort((a, b) => (a.deadline ?? '').localeCompare(b.deadline ?? '') || a.priority.localeCompare(b.priority))
  const overdue = (d?.videos ?? []).filter((v) => isOverdue(v, today)).sort((a, b) => (a.deadline ?? '').localeCompare(b.deadline ?? ''))

  return (
    <>
      <PageHead title="Pending work" subtitle={ve.isLead ? 'Each editor’s work and how it stands; who has room for more.' : 'Your work and how it stands.'} actions={<DateRangePicker value={range} onChange={setRange} allDates />} />
      {ve.error && <div className="alert alert-error">{ve.error}</div>}
      {!d ? (
        <div className="empty">Loading…</div>
      ) : (
        <>
          <p className="muted small" style={{ margin: '0 0 12px' }}>Videos given in the period, plus every video still open.</p>
          <div className="stat-grid">
            {cats.map((c) => (
              <StatCard key={c.key} icon={c.icon} tone={c.tone} value={vids.filter(c.test).length} label={c.label} />
            ))}
          </div>
          <section className="panel" style={{ marginTop: 16 }}>
            <div className="panel-head">
              <h3>{ve.isLead ? 'Editor-wise' : 'Your work'}</h3>
            </div>
            {!per.length ? (
              <Empty icon={ClipboardList}>No editors to show.</Empty>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Editor</th>
                      {cats.map((c) => (
                        <th key={c.key}>{c.label}</th>
                      ))}
                      <th>Completed / assigned</th>
                      <th>Active tasks</th>
                      <th>Workload</th>
                    </tr>
                  </thead>
                  <tbody>
                    {per.map((x) => (
                      <tr key={x.e.id}>
                        <td>
                          <b>{x.e.name}</b>
                        </td>
                        {cats.map((c) => (
                          <td key={c.key}>{x.mine.filter(c.test).length}</td>
                        ))}
                        <td>
                          {x.done} / {x.mine.length}
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 120 }}>
                            <span>{x.active}</span>
                            <span style={{ flex: 1, height: 6, borderRadius: 4, background: 'var(--surface-muted)' }}>
                              <span style={{ display: 'block', height: 6, borderRadius: 4, width: `${(x.active / maxActive) * 100}%`, background: 'var(--brand)' }} />
                            </span>
                          </div>
                        </td>
                        <td>{ve.isLead ? <span className={`badge ${load(x.active).badge}`}>{load(x.active).label}</span> : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                  {per.length > 1 && (
                    <tfoot>
                      <tr>
                        <td>
                          <b>Team</b>
                        </td>
                        {cats.map((c) => (
                          <td key={c.key}>{vids.filter(c.test).length}</td>
                        ))}
                        <td>
                          {vids.filter((v) => v.editing_status === 'completed').length} / {vids.length}
                        </td>
                        <td>{per.reduce((s, x) => s + x.active, 0)}</td>
                        <td>avg {Math.round(avg * 10) / 10}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </section>
          <div className="mg-grid-2">
            <DeadlineList title="Overdue" rows={overdue} ve={ve} empty="Nothing overdue." danger />
            <DeadlineList title="Deadlines in the next 7 days" rows={upcoming} ve={ve} empty="No deadlines in the next 7 days." />
          </div>
        </>
      )}
    </>
  )
}

function DeadlineList({ title, rows, ve, empty, danger }: { title: string; rows: VeVideo[]; ve: ReturnType<typeof useVe>; empty: string; danger?: boolean }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h3>
          {title} {rows.length > 0 && <span className={`badge ${danger ? 'badge-danger' : 'badge-info'}`}>{rows.length}</span>}
        </h3>
      </div>
      {!rows.length ? (
        <div className="muted small ve-pad">{empty}</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <tbody>
              {rows.slice(0, 50).map((v) => (
                <tr key={v.id}>
                  <td>
                    <b>
                      #{v.task_no} {v.title}
                    </b>
                    <div className="small muted">
                      {ve.nameOf(v.assigned_to)} · {ve.typeName(v.type_id)}
                    </div>
                  </td>
                  <td>
                    <span className={`badge ${PRIO[v.priority].badge}`}>{PRIO[v.priority].label}</span>
                  </td>
                  <td className={danger ? 'danger-text' : undefined}>{fmtDay(v.deadline)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
