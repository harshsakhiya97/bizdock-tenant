import { useMemo } from 'react'
import { CalendarDays, CalendarRange, Film, Target, TrendingDown } from 'lucide-react'
import { ALL_DATES, DateRangePicker, rangeLabel, type Range } from '@/components/DateRange'
import { MultiSelect } from '@/components/MultiSelect'
import { Empty, PageHead, StatCard } from '@/components/ui'
import { useKept } from '@/lib/useKept'
import { useTenant } from '@/tenant/useTenant'
import { addDays, APPR, EDIT, expected, fmtDay, fmtShort, isWeekend, midOf, monthOf, PRIO, pts, targetOn, todayIso, weekOf, type VeVideo } from './api'
import { useVe } from './useVe'

type Status = 'ok' | 'below' | 'off'
const statusOf = (got: number, exp: number): Status => (exp <= 0 ? 'off' : got >= exp ? 'ok' : 'below')
function StatusBadge({ s }: { s: Status }) {
  if (s === 'off') return <span className="badge badge-muted">Off</span>
  return s === 'ok' ? <span className="badge badge-success">Target achieved</span> : <span className="badge badge-danger">Below target</span>
}

const FILTERS = { editors: [] as string[], types: [] as string[], projects: [] as string[], priority: [] as string[], edit: [] as string[], appr: [] as string[], perf: [] as string[] }

/**
 * Video Editing dashboard: every editor's points for the day, its week (Mon–Fri), the 1st–15th and its month, against the
 * targets (less for holidays and approved leave), red / green. Filters change every figure and the team total.
 */
export function VeDashboardPage() {
  const tenant = useTenant()
  const ve = useVe()
  const [day, setDay] = useKept(`ve.${tenant.id}.day`, todayIso())
  const [range, setRange] = useKept<Range>(`ve.${tenant.id}.range`, ALL_DATES)
  const [f, setF] = useKept(`ve.${tenant.id}.dashf`, FILTERS)
  const set = <K extends keyof typeof FILTERS>(k: K, v: string[]) => setF((x) => ({ ...x, [k]: v }))
  const d = ve.data
  const today = todayIso()

  const week = weekOf(day)
  const mid = midOf(day)
  const month = monthOf(day)
  const target = d ? targetOn(d.targets, day) : null

  // the videos the filters keep (points count on the day the work was done)
  const kept = useMemo(() => {
    if (!d) return [] as VeVideo[]
    return d.videos.filter(
      (v) =>
        (!f.types.length || f.types.includes(v.type_id)) &&
        (!f.projects.length || f.projects.includes(v.project ?? '')) &&
        (!f.priority.length || f.priority.includes(v.priority)) &&
        (!f.edit.length || f.edit.includes(v.editing_status)) &&
        (!f.appr.length || f.appr.includes(v.approval_status)),
    )
  }, [d, f])
  const sum = (member: string, from: string, to: string) =>
    kept.filter((v) => v.assigned_to === member && v.editing_status === 'completed' && v.done_on && v.done_on >= from && v.done_on <= to).reduce((s, v) => s + (v.points ?? 0), 0)

  const rows = useMemo(() => {
    if (!d || !target) return []
    return ve.editors
      .filter((e) => !f.editors.length || f.editors.includes(e.id))
      .map((e) => {
        const dayExp = isWeekend(day) ? 0 : expected(target.daily, day, day, e.id, d.off)
        const r = {
          id: e.id,
          name: e.name,
          day: sum(e.id, day, day),
          dayExp,
          week: sum(e.id, week.from, week.to),
          weekExp: expected(target.weekly, week.from, week.to, e.id, d.off),
          mid: sum(e.id, mid.from, mid.to),
          midExp: expected(target.mid_month, mid.from, mid.to, e.id, d.off),
          month: sum(e.id, month.from, month.to),
          monthExp: expected(target.monthly, month.from, month.to, e.id, d.off),
          range: range.key !== 'all' && range.from ? sum(e.id, range.from, range.to || today) : null,
        }
        return { ...r, sDay: statusOf(r.day, r.dayExp), sWeek: statusOf(r.week, r.weekExp), sMid: statusOf(r.mid, r.midExp), sMonth: statusOf(r.month, r.monthExp) }
      })
      .filter((r) => !f.perf.length || f.perf.includes(r.sMonth === 'ok' ? 'ok' : 'below'))
  }, [d, target, ve.editors, f, day, kept, range]) // eslint-disable-line react-hooks/exhaustive-deps

  const tot = (k: 'day' | 'dayExp' | 'week' | 'weekExp' | 'mid' | 'midExp' | 'month' | 'monthExp') => rows.reduce((s, r) => s + r[k], 0)
  const projects = useMemo(() => [...new Set((d?.videos ?? []).map((v) => v.project).filter((p): p is string => !!p))].sort(), [d])
  const anyFilter = Object.values(f).some((x) => x.length) || range.key !== 'all'
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—')
  const cell = (got: number, exp: number) => (
    <>
      <b>{pts(got)}</b>
      <span className="muted"> / {pts(exp)}</span>
      {exp > got && <div className="small muted">{pts(exp - got)} to go</div>}
    </>
  )

  return (
    <>
      <PageHead
        title="Video Editing"
        subtitle={ve.isLead ? 'Every editor’s points against the targets. Points count on the day a video is marked completed.' : 'Your points against your targets. Points count on the day a video is marked completed.'}
      />
      {ve.error && <div className="alert alert-error">{ve.error}</div>}
      {!d ? (
        <div className="empty">Loading…</div>
      ) : !target ? (
        <Empty icon={Target}>No targets set yet. A team lead sets them in Video Editing → Settings.</Empty>
      ) : (
        <>
          <div className="stat-grid">
            <StatCard icon={Film} tone="brand" value={`${pts(tot('day'))} / ${pts(tot('dayExp'))}`} label={day === today ? 'Points today' : `Points on ${fmtShort(day)}`} hint={`target ${pts(target.daily)} a day per editor`} />
            <StatCard icon={CalendarDays} tone="info" value={`${pts(tot('week'))} / ${pts(tot('weekExp'))}`} label="This week" hint={`${fmtShort(week.from)} – ${fmtShort(week.to)} · target ${pts(target.weekly)}`} />
            <StatCard icon={CalendarRange} tone="teal" value={`${pts(tot('month'))} / ${pts(tot('monthExp'))}`} label="This month" hint={`${pct(tot('month'), tot('monthExp'))} done · mid-month ${pts(tot('mid'))} / ${pts(tot('midExp'))}`} />
            <StatCard icon={TrendingDown} tone="danger" value={rows.filter((r) => r.sMonth === 'below').length} label="Below the monthly target" hint={`of ${rows.length} editor${rows.length === 1 ? '' : 's'}`} />
          </div>
          <section className="panel">
            <div className="panel-filters">
              <div className="seg seg-sm" role="group" aria-label="Day">
                <button type="button" className={day === today ? 'is-active' : undefined} onClick={() => setDay(today)}>
                  Today
                </button>
                <button type="button" className={day === addDays(today, -1) ? 'is-active' : undefined} onClick={() => setDay(addDays(today, -1))}>
                  Yesterday
                </button>
              </div>
              <input type="date" className="input input-sm" style={{ width: 150 }} value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Day" />
              <DateRangePicker value={range} onChange={setRange} allDates />
              {ve.isLead && (
                <div style={{ width: 190 }}>
                  <MultiSelect value={f.editors} onChange={(v) => set('editors', v)} placeholder="All editors" noun="editors" options={ve.editors.map((e) => ({ value: e.id, label: e.name }))} />
                </div>
              )}
              <div style={{ width: 190 }}>
                <MultiSelect value={f.types} onChange={(v) => set('types', v)} placeholder="All video types" noun="types" options={d.types.map((t) => ({ value: t.id, label: t.name }))} />
              </div>
              {projects.length > 0 && (
                <div style={{ width: 180 }}>
                  <MultiSelect value={f.projects} onChange={(v) => set('projects', v)} placeholder="All projects" noun="projects" options={projects.map((p) => ({ value: p, label: p }))} />
                </div>
              )}
              <div style={{ width: 160 }}>
                <MultiSelect value={f.priority} onChange={(v) => set('priority', v)} placeholder="Any priority" noun="priorities" options={Object.entries(PRIO).map(([k, x]) => ({ value: k, label: x.label }))} />
              </div>
              <div style={{ width: 170 }}>
                <MultiSelect value={f.edit} onChange={(v) => set('edit', v)} placeholder="Any task status" noun="statuses" options={Object.entries(EDIT).map(([k, x]) => ({ value: k, label: x.label }))} />
              </div>
              <div style={{ width: 190 }}>
                <MultiSelect value={f.appr} onChange={(v) => set('appr', v)} placeholder="Any approval" noun="approvals" options={Object.entries(APPR).map(([k, x]) => ({ value: k, label: x.label }))} />
              </div>
              <div style={{ width: 190 }}>
                <MultiSelect
                  value={f.perf}
                  onChange={(v) => set('perf', v)}
                  placeholder="Any performance"
                  noun="results"
                  options={[
                    { value: 'below', label: 'Below target (month)' },
                    { value: 'ok', label: 'Target achieved (month)' },
                  ]}
                />
              </div>
              {anyFilter && (
                <button
                  type="button"
                  className="clear-btn"
                  onClick={() => {
                    setF(FILTERS)
                    setRange(ALL_DATES)
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
            <p className="muted small ve-note">
              Day {fmtDay(day)} · week {fmtShort(week.from)} – {fmtShort(week.to)} · mid-month {fmtShort(mid.from)} – {fmtShort(mid.to)} · month {fmtShort(month.from)} – {fmtShort(month.to)}. Targets are
              lowered for holidays and approved leave; weekends don’t count.
            </p>
            {!rows.length ? (
              <Empty icon={Film}>{ve.editors.length ? 'No editor for these filters.' : 'You’re not a tracked editor. A team lead adds editors in Video Editing → Settings.'}</Empty>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Editor</th>
                      <th>Today’s points</th>
                      <th>Weekly points</th>
                      <th>Mid-month (1–15)</th>
                      <th>Monthly points</th>
                      <th>Month done</th>
                      {range.key !== 'all' && range.from && <th>{rangeLabel(range)}</th>}
                      <th>Daily status</th>
                      <th>Weekly status</th>
                      <th>Mid-month status</th>
                      <th>Monthly status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <b>{r.name}</b>
                        </td>
                        <td>{cell(r.day, r.dayExp)}</td>
                        <td>{cell(r.week, r.weekExp)}</td>
                        <td>{cell(r.mid, r.midExp)}</td>
                        <td>{cell(r.month, r.monthExp)}</td>
                        <td>{pct(r.month, r.monthExp)}</td>
                        {range.key !== 'all' && range.from && <td>{pts(r.range)}</td>}
                        <td>
                          <StatusBadge s={r.sDay} />
                        </td>
                        <td>
                          <StatusBadge s={r.sWeek} />
                        </td>
                        <td>
                          <StatusBadge s={r.sMid} />
                        </td>
                        <td>
                          <StatusBadge s={r.sMonth} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  {rows.length > 1 && (
                    <tfoot>
                      <tr>
                        <td>
                          <b>Total team points</b>
                        </td>
                        <td>{cell(tot('day'), tot('dayExp'))}</td>
                        <td>{cell(tot('week'), tot('weekExp'))}</td>
                        <td>{cell(tot('mid'), tot('midExp'))}</td>
                        <td>{cell(tot('month'), tot('monthExp'))}</td>
                        <td>{pct(tot('month'), tot('monthExp'))}</td>
                        {range.key !== 'all' && range.from && <td>{pts(rows.reduce((s, r) => s + (r.range ?? 0), 0))}</td>}
                        <td>—</td>
                        <td>—</td>
                        <td>—</td>
                        <td>—</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  )
}
