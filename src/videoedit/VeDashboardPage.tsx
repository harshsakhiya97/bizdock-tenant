import { useMemo } from 'react'
import { CalendarDays, CalendarRange, Film, Minus, Target, TrendingDown, TrendingUp } from 'lucide-react'
import { MultiSelect } from '@/components/MultiSelect'
import { Empty, PageHead, StatCard } from '@/components/ui'
import { useKept } from '@/lib/useKept'
import { useTenant } from '@/tenant/useTenant'
import { APPR, EDIT, expected, fmtShort, isWeekend, midOf, monthOf, PRIO, pts, targetOn, todayIso, weekOf, type VeVideo } from './api'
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
export function VeDashboardPage() {
  const tenant = useTenant()
  const ve = useVe()
  // one date (default today, never in the future): the day, week and month columns are those of this date
  const [picked, setPicked] = useKept<string>(`ve.${tenant.id}.day`, () => todayIso())
  const [f, setF] = useKept(`ve.${tenant.id}.dashf`, FILTERS)
  const set = <K extends keyof typeof FILTERS>(k: K, v: string[]) => setF((x) => ({ ...x, [k]: v }))
  const d = ve.data
  const today = todayIso()
  const day = !picked || picked > today ? today : picked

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
        }
        return { ...r, sDay: statusOf(r.day, r.dayExp), sWeek: statusOf(r.week, r.weekExp), sMid: statusOf(r.mid, r.midExp), sMonth: statusOf(r.month, r.monthExp) }
      })
      .filter((r) => !f.perf.length || f.perf.includes(r.sMonth === 'ok' ? 'ok' : 'below'))
  }, [d, target, ve.editors, f, day, kept]) // eslint-disable-line react-hooks/exhaustive-deps

  const tot = (k: 'day' | 'dayExp' | 'week' | 'weekExp' | 'mid' | 'midExp' | 'month' | 'monthExp') => rows.reduce((s, r) => s + r[k], 0)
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
            {!rows.length ? (
              <Empty icon={Film}>{ve.editors.length ? 'No editor for these filters.' : 'You’re not a tracked editor. A team lead adds editors in Video Editing → Settings.'}</Empty>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Editor</th>
                      <th>
                        {day === today ? 'Today’s points' : 'Day’s points'}
                        <span className="ve-th-date">{fmtShort(day)}</span>
                      </th>
                      <th>
                        Weekly points
                        <span className="ve-th-date">{fmtShort(week.from)} – {fmtShort(week.to)}</span>
                      </th>
                      <th>
                        Mid-month points
                        <span className="ve-th-date">{fmtShort(mid.from)} – {fmtShort(mid.to)}</span>
                      </th>
                      <th>
                        Monthly points
                        <span className="ve-th-date">{fmtShort(month.from)} – {fmtShort(month.to)}</span>
                      </th>
                      <th>Month done</th>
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
