import { useMemo } from 'react'
import { CalendarDays, CalendarRange, Film, List, Minus, Target, TrendingDown, TrendingUp } from 'lucide-react'
import { MultiSelect } from '@/components/MultiSelect'
import { Empty, PageHead, StatCard } from '@/components/ui'
import { useKept } from '@/lib/useKept'
import { useTenant } from '@/tenant/useTenant'
import { APPR, EDIT, expected, pastSum, whoList, yearTarget, fmtShort, isWeekend, midOf, monthOf, PRIO, pts, targetOn, todayIso, weekOf, type VeVideo } from './api'
import { useVe } from './useVe'

type Status = 'ok' | 'below' | 'off'
const statusOf = (got: number, exp: number): Status => (exp <= 0 ? 'off' : got >= exp ? 'ok' : 'below')
/** like a stock ticker: green up when the target is met, red down when below, grey when there's no target (off) */
function Trend({ s }: { s: Status }) {
  if (s === 'off') return <Minus size={15} className="muted" aria-label="Off" />
  return s === 'ok' ? (
    <TrendingUp size={16} className="success-text" aria-label="Target achieved" />
  ) : (
    <TrendingDown size={16} className="danger-text" aria-label="Below target" />
  )
}

const FILTERS = { editors: [] as string[], types: [] as string[], projects: [] as string[], priority: [] as string[], edit: [] as string[], appr: [] as string[], perf: [] as string[] }

/**
 * Video Editing dashboard: every editor's points for the day, its week (Mon–Fri), the 1st–15th and its month, against the
 * targets (less for holidays and approved leave), red / green. Filters change every figure and the team total.
 */
/** Month view cell: points / target and the up / down arrow (no colours on the numbers) */
export function VeDashboardPage() {
  const tenant = useTenant()
  const ve = useVe()
  // one date (default today, never in the future): the day, week and month columns are those of this date
  const [picked, setPicked] = useKept<string>(`ve.${tenant.id}.day`, () => todayIso())
  const [f, setF] = useKept(`ve.${tenant.id}.dashf`, FILTERS)
  // List (the chosen day, week, month and year) or Month view (each month of that year side by side)
  const [view, setView] = useKept<'list' | 'months'>(`ve.${tenant.id}.dashview`, 'list')
  const set = <K extends keyof typeof FILTERS>(k: K, v: string[]) => setF((x) => ({ ...x, [k]: v }))
  const d = ve.data
  const today = todayIso()
  const day = !picked || picked > today ? today : picked

  const week = weekOf(day)
  const mid = midOf(day)
  const month = monthOf(day)
  const year = { from: `${day.slice(0, 4)}-01-01`, to: `${day.slice(0, 4)}-12-31` }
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
    // the sheet's months count only with no video filter (they have no videos behind them)
    const useOld = !f.types.length && !f.projects.length && !f.priority.length && !f.edit.length && !f.appr.length
    // a day / week / 1st–15th wholly before tracking started has no target (the sheet has month totals only)
    const tracked = (to: string) => !d.startedOn || to >= d.startedOn
    return whoList(ve.editors, d.past)
      .map((w) => {
        const mem = w.id ?? ''
        const got = (from: string, to: string) => (w.id ? sum(w.id, from, to) : 0) + (useOld ? pastSum(d.past, w, from, to) : 0)
        const exp = (t: number, from: string, to: string) => expected(t, from, to, mem, d.off, w.start, w.end)
        const r = {
          id: w.key,
          name: w.name,
          left: w.left,
          day: got(day, day),
          dayExp: isWeekend(day) || !tracked(day) ? 0 : exp(target.daily, day, day),
          week: got(week.from, week.to),
          weekExp: tracked(week.to) ? exp(target.weekly, week.from, week.to) : 0,
          mid: got(mid.from, mid.to),
          midExp: tracked(mid.to) ? exp(target.mid_month, mid.from, mid.to) : 0,
          month: got(month.from, month.to),
          monthExp: exp(target.monthly, month.from, month.to),
          year: got(year.from, year.to),
          yearExp: yearTarget(target.yearly ?? 0, day.slice(0, 4), w),
        }
        return { ...r, sDay: statusOf(r.day, r.dayExp), sWeek: statusOf(r.week, r.weekExp), sMid: statusOf(r.mid, r.midExp), sMonth: statusOf(r.month, r.monthExp) }
      })
      // someone who left shows only in a period they have points in (or a target, i.e. they were still here)
      .filter((r) => !r.left || r.month > 0 || r.monthExp > 0 || ((target.yearly ?? 0) > 0 && (r.year > 0 || r.yearExp > 0)))
      .filter((r) => !f.perf.length || f.perf.includes(r.sMonth === 'ok' ? 'ok' : 'below'))
  }, [d, target, ve.editors, f, day, kept]) // eslint-disable-line react-hooks/exhaustive-deps

  // Month view: every month of the chosen date's year, like the client's sheet
  const yearGrid = useMemo(() => {
    if (!d) return { months: [] as string[], rows: [] as { id: string; name: string; left: boolean; cells: { got: number; exp: number }[]; total: number; totalExp: number; avg: number | null }[] }
    const y = day.slice(0, 4)
    const months = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}-01`)
    const useOld = !f.types.length && !f.projects.length && !f.priority.length && !f.edit.length && !f.appr.length
    const list = whoList(ve.editors, d.past).map((w) => {
      const cells = months.map((m) => {
        const mo = monthOf(m)
        const t = targetOn(d.targets, mo.to)
        const got = (w.id ? sum(w.id, mo.from, mo.to) : 0) + (useOld ? pastSum(d.past, w, mo.from, mo.to) : 0)
        // no target for a month still to come, or before they joined / after they left
        const exp = !t || mo.from > today ? 0 : expected(t.monthly, mo.from, mo.to, w.id ?? '', d.off, w.start, w.end)
        return { got, exp }
      })
      const counted = cells.filter((c) => c.exp > 0 || c.got > 0)
      const total = cells.reduce((s2, c) => s2 + c.got, 0)
      const ty = targetOn(d.targets, `${y}-12-31`)
      const totalExp = ty && (ty.yearly ?? 0) > 0 ? yearTarget(ty.yearly, y, w) : 0
      return { id: w.key, name: w.name, left: w.left, cells, total, totalExp, avg: counted.length ? Math.round((total / counted.length) * 10) / 10 : null }
    })
    return { months, rows: list.filter((r) => !r.left || r.total > 0) }
  }, [d, ve.editors, f, day, kept, today]) // eslint-disable-line react-hooks/exhaustive-deps

  type Col = { got: 'day' | 'week' | 'mid' | 'month' | 'year'; exp: 'dayExp' | 'weekExp' | 'midExp' | 'monthExp' | 'yearExp'; label: string; dates: string }
  // one column per target in Settings: a target set to 0 (not used) has no column
  const cols: Col[] = !target
    ? []
    : (
        [
          [target.daily, { got: 'day', exp: 'dayExp', label: day === today ? 'Today’s points' : 'Day’s points', dates: fmtShort(day) }],
          [target.weekly, { got: 'week', exp: 'weekExp', label: 'Weekly points', dates: `${fmtShort(week.from)} – ${fmtShort(week.to)}` }],
          [target.mid_month, { got: 'mid', exp: 'midExp', label: 'Mid-month points', dates: `${fmtShort(mid.from)} – ${fmtShort(mid.to)}` }],
          [target.monthly, { got: 'month', exp: 'monthExp', label: 'Monthly points', dates: `${fmtShort(month.from)} – ${fmtShort(month.to)}` }],
          [target.yearly ?? 0, { got: 'year', exp: 'yearExp', label: 'Yearly points', dates: day.slice(0, 4) }],
        ] as [number, Col][]
      )
        .filter(([t]) => t > 0)
        .map(([, c]) => c)
  const tot = (k: Col['got'] | Col['exp']) => rows.reduce((s, r) => s + r[k], 0)
  const projects = useMemo(() => [...new Set((d?.videos ?? []).map((v) => v.project).filter((p): p is string => !!p))].sort(), [d])
  const anyFilter = Object.values(f).some((x) => x.length) || day !== today
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—')
  const cell = (got: number, exp: number) => {
    const st = statusOf(got, exp)
    return (
      <>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <b className={st === 'ok' ? 'success-text' : st === 'below' ? 'danger-text' : undefined}>{pts(got)}</b>
          <span className="muted">/ {pts(exp)}</span>
          {exp > 0 && <span className={st === 'ok' ? 'success-text' : st === 'below' ? 'danger-text' : 'muted'}>({pct(got, exp)})</span>}
          <Trend s={st} />
        </span>
        {exp > got && <div className="small muted">{pts(exp - got)} to go</div>}
      </>
    )
  }

  return (
    <>
      <PageHead
        title="Video Editing"
        subtitle={`${ve.isLead ? 'Every editor’s points against the targets' : 'Your points against your targets'}. Points count on the day a video is marked completed; weekends don’t count, and holidays and approved leave lower the targets.`}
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
              <input type="date" className="input" style={{ width: 170 }} max={today} value={day} onChange={(e) => setPicked(e.target.value || today)} aria-label="Date" />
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
              <div className="seg" role="group" aria-label="View">
                <button type="button" className={view === 'list' ? 'is-active' : undefined} onClick={() => setView('list')} title="List">
                  <List size={15} /> List
                </button>
                <button type="button" className={view === 'months' ? 'is-active' : undefined} onClick={() => setView('months')} title="Month view">
                  <CalendarRange size={15} /> Month view
                </button>
              </div>
              {anyFilter && (
                <button
                  type="button"
                  className="clear-btn"
                  onClick={() => {
                    setF(FILTERS)
                    setPicked(today)
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
            {view === 'months' ? (
              !yearGrid.rows.length ? (
                <Empty icon={Film}>No editor for these filters.</Empty>
              ) : (
                <div className="table-wrap">
                  <table className="table ve-year">
                    <thead>
                      <tr>
                        <th>Editor</th>
                        {yearGrid.months.map((m) => (
                          <th key={m}>
                            {new Date(`${m}T00:00:00`).toLocaleDateString('en-IN', { month: 'short' })}
                          </th>
                        ))}
                        <th>Avg</th>
                        <th>Total {day.slice(0, 4)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {yearGrid.rows.map((r) => (
                        <tr key={r.id}>
                          <td>
                            <b>{r.name}</b>
                            {r.left && <span className="badge badge-muted" style={{ marginLeft: 6 }}>Left</span>}
                          </td>
                          {r.cells.map((c, i) => (
                            <td key={i}>
                              {c.exp <= 0 && c.got <= 0 ? <span className="muted">—</span> : cell(c.got, c.exp)}
                            </td>
                          ))}
                          <td>{r.avg == null ? '—' : pts(r.avg)}</td>
                          <td>{cell(r.total, r.totalExp)}</td>
                        </tr>
                      ))}
                    </tbody>
                    {yearGrid.rows.length > 1 && (
                      <tfoot>
                        <tr>
                          <td>
                            <b>Total team points</b>
                          </td>
                          {yearGrid.months.map((m, i) => {
                            const got = yearGrid.rows.reduce((s2, r) => s2 + r.cells[i].got, 0)
                            const exp = yearGrid.rows.reduce((s2, r) => s2 + r.cells[i].exp, 0)
                            return <td key={m}>{exp <= 0 && got <= 0 ? <span className="muted">—</span> : cell(got, exp)}</td>
                          })}
                          <td />
                          <td>{cell(yearGrid.rows.reduce((s2, r) => s2 + r.total, 0), yearGrid.rows.reduce((s2, r) => s2 + r.totalExp, 0))}</td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              )
            ) : !rows.length ? (
              <Empty icon={Film}>{ve.editors.length ? 'No editor for these filters.' : 'You’re not a tracked editor. A team lead adds editors in Video Editing → Settings.'}</Empty>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Editor</th>
                      {cols.map((c) => (
                        <th key={c.got}>
                          {c.label}
                          <span className="ve-th-date">{c.dates}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <b>{r.name}</b>
                          {r.left && <span className="badge badge-muted" style={{ marginLeft: 6 }}>Left</span>}
                        </td>
                        {cols.map((c) => (
                          <td key={c.got}>{cell(r[c.got], r[c.exp])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  {rows.length > 1 && (
                    <tfoot>
                      <tr>
                        <td>
                          <b>Total team points</b>
                        </td>
                        {cols.map((c) => (
                          <td key={c.got}>{cell(tot(c.got), tot(c.exp))}</td>
                        ))}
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
