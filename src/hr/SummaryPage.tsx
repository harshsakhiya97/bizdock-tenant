import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { PageHead, Paged, SearchInput } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useTenant } from '@/tenant/useTenant'
import { monthLabel, shiftYm } from './calc'
import { useHrMonth } from './useHrMonth'

const n = (v: number) => (v ? (Number.isInteger(v) ? String(v) : v.toFixed(1)) : '—')

/** HR → Monthly summary: one row per staff member for the month */
export function SummaryPage() {
  const tenant = useTenant()
  const [ym, setYm] = useState(new Date().toISOString().slice(0, 7))
  const [q, setQ] = useState('')
  const { data, error } = useHrMonth(tenant.id, ym, false)

  const list = useMemo(() => {
    if (!data) return []
    const t = q.trim().toLowerCase()
    return data.people.filter((p) => !t || p.name.toLowerCase().includes(t)).map((p) => ({ p, s: data.stats.get(p.id)! }))
  }, [data, q])

  const tot = list.reduce(
    (a, { s }) => ({ present: a.present + s.present, absent: a.absent + s.absent, half: a.half + s.half, late: a.late + s.late, extra: a.extra + s.extra, leave: a.leave + s.leave }),
    { present: 0, absent: 0, half: 0, late: 0, extra: 0, leave: 0 },
  )

  return (
    <>
      <PageHead title="Monthly summary" subtitle="Each staff member’s month: working days, present, absent, half days, late marks, extra days, holidays and leave." />
      {error && <div className="alert alert-error">{error}</div>}

      <div className="hr-cards">
        {(
          [
            ['Present', tot.present, 'present'],
            ['Absent', tot.absent, 'absent'],
            ['Half days', tot.half, 'half'],
            ['Late marks', tot.late, 'late'],
            ['Extra days', tot.extra, 'extra'],
            ['Approved leave', tot.leave, 'leave'],
          ] as const
        ).map(([label, v, k]) => (
          <div key={label} className="card hr-card">
            <span className="small muted">
              <span className={cn('att-dot', `dot-${k}`)} /> {label}
            </span>
            <b>{n(v) === '—' ? 0 : n(v)}</b>
          </div>
        ))}
      </div>

      <div className="panel">
        <div className="panel-bar">
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <div className="att-month">
              <button type="button" onClick={() => setYm(shiftYm(ym, -1))} aria-label="Previous month">
                <ChevronLeft size={16} />
              </button>
              <span>{monthLabel(ym)}</span>
              <button type="button" onClick={() => setYm(shiftYm(ym, 1))} aria-label="Next month">
                <ChevronRight size={16} />
              </button>
            </div>
            <SearchInput placeholder="Search staff" value={q} onChange={setQ} width={220} />
          </div>
          <span className="muted small">{data ? `${list.length} staff` : 'Loading…'}</span>
        </div>
        <Paged rows={list}>
          {(paged) => (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th className="right">Working days</th>
                    <th className="right">Present</th>
                    <th className="right">Absent</th>
                    <th className="right">Half day</th>
                    <th className="right">Late marks</th>
                    <th className="right">Extra days</th>
                    <th className="right">Holidays</th>
                    <th className="right">Leave (approved)</th>
                    <th className="right">Absent · leave asked</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map(({ p, s }) => (
                    <tr key={p.id}>
                      <td>
                        <b>{p.name}</b>
                      </td>
                      <td className="right">{s.totalDays}</td>
                      <td className="right">{n(s.present)}</td>
                      <td className={cn('right', s.absent > 0 && 'text-danger')}>{n(s.absent)}</td>
                      <td className="right">{n(s.half)}</td>
                      <td className={cn('right', s.late > 0 && 'text-warning')}>{n(s.late)}</td>
                      <td className="right">{n(s.extra)}</td>
                      <td className="right">{n(s.holidays)}</td>
                      <td className="right">{n(s.leave)}</td>
                      <td className="right">{n(s.absentAsked)}</td>
                    </tr>
                  ))}
                  {data && !list.length && (
                    <tr>
                      <td colSpan={10} className="muted center">
                        No staff.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </Paged>
        <p className="muted small att-foot">
          Working days leave out the weekly off and holidays. Absent = a working day without check-in or approved leave (“leave asked” = a request was made but not approved). Half day = checked out under the half-day hours.
        </p>
      </div>
    </>
  )
}
