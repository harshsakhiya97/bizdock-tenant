import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { DateRangePicker, defaultRange, type Range } from '@/components/DateRange'
import { Flash } from '@/components/Flash'
import { PageHead, Paged } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useTenant } from '@/tenant/useTenant'
import {
  clock,
  dayStatus,
  getSettings,
  hm,
  isoDay,
  listAttendance,
  listDaysOff,
  listPeople,
  longBreaks,
  shiftPlan,
  STATUS_LABEL,
  WEEKDAY_SHORT,
  type AttRow,
  type AttSettings,
  type DayOff,
  type Person,
} from '@/attendance/api'
import { WeeklyOffModal } from '@/attendance/AttendancePage'
import { daysBetween } from './calc'

/** HR → Attendance report: each person's discipline for the dates picked, and who is in today. */
export function AttendanceReportPage() {
  const tenant = useTenant()
  const { can } = useAuth()
  const canEdit = can('attendance', 'edit')
  const today = isoDay(new Date())
  const [range, setRange] = useState<Range>(defaultRange)
  const [settings, setSettings] = useState<AttSettings | null>(null)
  const [people, setPeople] = useState<Person[]>([])
  const [rows, setRows] = useState<AttRow[]>([])
  const [offs, setOffs] = useState<DayOff[]>([])
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})
  const [weeklyFor, setWeeklyFor] = useState<Person | null>(null)
  // Team table: any one day (today to start)
  const [day, setDay] = useState(today)

  const from = range.from || `${today.slice(0, 7)}-01`
  const to = range.to || today
  const load = useCallback(() => {
    // the dates picked, plus the day in the Team table
    const a = from < day ? from : day
    const b = to > day ? to : day
    Promise.all([getSettings(tenant.id), listPeople(tenant.id), listAttendance(tenant.id, a, b), listDaysOff(tenant.id, a, b)])
      .then(([s, p, r, o]) => {
        setSettings(s)
        setPeople(p)
        setRows(r)
        setOffs(o)
      })
      .catch((e: Error) => setNotice({ error: e.message }))
  }, [tenant.id, from, to, day])
  useEffect(load, [load])

  const rowOf = useCallback((member: string, day: string) => rows.find((r) => r.member_id === member && r.work_date === day), [rows])
  const days = useMemo(() => daysBetween(from, to), [from, to])
  const stats = useMemo(() => {
    if (!settings) return []
    return people.map((p) => {
      let working = 0, present = 0, late = 0, lateMin = 0, half = 0, leave = 0, absent = 0, breaksBad = 0
      for (const d of days) {
        if (d > today) break
        const r = rowOf(p.id, d)
        const st = dayStatus(d, today, p, r, offs, settings)
        if (st === 'holiday' || st === 'off') continue
        working++
        if (st === 'leave') leave++
        else if (st === 'absent') absent++
        else {
          present++
          if (r?.is_late) {
            late++
            lateMin += r.late_minutes
          }
          if (st === 'half') half++
          if (r) breaksBad += longBreaks(r, settings)
        }
      }
      const base = working - leave
      const score = base > 0 ? Math.max(0, Math.round(((present - late / 2 - breaksBad / 4 - half / 2) / base) * 100)) : null
      return { p, working, present, late, lateMin, half, leave, absent, breaksBad, score }
    })
  }, [people, days, today, rowOf, offs, settings])

  const calHref = (id: string, ym = from.slice(0, 7)) => `/attendance?member=${id}&month=${ym}`

  return (
    <>
      <PageHead
        title="Attendance report"
        subtitle="Each person’s working days, late marks, breaks and score, and who is in today."
        actions={<DateRangePicker value={range} onChange={setRange} />}
      />
      {notice.error && <div className="alert alert-error">{notice.error}</div>}
      <Flash msg={notice.ok} dep={notice} />
      {!settings ? (
        <div className="empty">Loading…</div>
      ) : (
        <div className="stack">
          <div className="panel">
            <div className="panel-bar">
              <b>Discipline</b>
              <span className="muted small">{people.length} staff</span>
            </div>
            <Paged rows={stats}>
              {(paged) => (
                <div className="table-wrap">
                  <table className="table disc-table">
                    <thead>
                      <tr>
                        <th>Member</th>
                        <th className="right">Working days</th>
                        <th className="right">Present</th>
                        <th className="right">On time</th>
                        <th className="right">Late</th>
                        <th className="right">Late min</th>
                        <th className="right">Half days</th>
                        <th className="right">Leave</th>
                        <th className="right">Absent</th>
                        <th className="right">Break issues</th>
                        <th className="right">Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paged.map((x) => (
                        <tr key={x.p.id}>
                          <td>
                            <Link className="task-title-btn" to={calHref(x.p.id)} title="Open attendance">
                              <b>{x.p.name}</b>
                            </Link>
                            <div className="muted small">
                              Off: {x.p.weekly_off.map((d) => WEEKDAY_SHORT[d]).join(', ') || 'none'}
                              {canEdit && (
                                <button type="button" className="link-btn small" style={{ marginLeft: 6 }} onClick={() => setWeeklyFor(x.p)}>
                                  change
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="right">{x.working}</td>
                          <td className="right">{x.present}</td>
                          <td className="right">{x.present - x.late}</td>
                          <td className={cn('right', x.late > 0 && 'text-warning')}>{x.late}</td>
                          <td className="right">{x.lateMin || '—'}</td>
                          <td className="right">{x.half || '—'}</td>
                          <td className="right">{x.leave || '—'}</td>
                          <td className={cn('right', x.absent > 0 && 'text-danger')}>{x.absent || '—'}</td>
                          <td className="right">{x.breaksBad || '—'}</td>
                          <td className="right">
                            <b className={x.score == null ? 'muted' : x.score >= 90 ? 'text-success' : x.score >= 75 ? 'text-warning' : 'text-danger'}>
                              {x.score == null ? '—' : `${x.score}%`}
                            </b>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Paged>
            <p className="muted small att-foot">
              Working days skip each person’s weekly off and holidays. Half day = worked under {settings.half_day_hours} h. Break issue = a tea break over{' '}
              {settings.tea_break_min + 5} min or lunch over {settings.lunch_break_min + 5} min. Score = (present − ½ late − ¼ break issues − ½ half days) ÷ working
              days excluding leave.
            </p>
          </div>

          <div className="panel">
            <div className="panel-bar">
              <b>{day === today ? 'Team today' : `Team · ${new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`}</b>
              <div className="row" style={{ gap: 12, alignItems: 'center' }}>
                <span className="muted small">
                  {people.filter((p) => rowOf(p.id, day)?.check_in).length} of {people.length} in · {people.filter((p) => rowOf(p.id, day)?.is_late).length} late
                </span>
                <input type="date" className="input input-sm" style={{ width: 160 }} max={today} value={day} onChange={(e) => setDay(e.target.value || today)} aria-label="Day" />
              </div>
            </div>
            <Paged rows={people}>
              {(paged) => (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Member</th>
                        <th>Login</th>
                        <th>Logout</th>
                        {!!settings.shift_hours && <th>Leave at</th>}
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paged.map((p) => {
                        const r = rowOf(p.id, day)
                        const st = dayStatus(day, today, p, r, offs, settings)
                        const onBreak = r?.attendance_breaks.some((b) => !b.ended_at)
                        return (
                          <tr key={p.id}>
                            <td>
                              <Link className="task-title-btn" to={calHref(p.id, day.slice(0, 7))} title="Open attendance">
                                <b>{p.name}</b>
                              </Link>
                            </td>
                            <td className={cn('nowrap', r?.is_late && 'text-danger')}>{clock(r?.check_in ?? null)}</td>
                            <td className="nowrap">{clock(r?.check_out ?? null)}</td>
                            {!!settings.shift_hours && (
                              <td className="nowrap">
                                {(() => {
                                  const pl = shiftPlan(r, settings)
                                  if (!pl) return '—'
                                  if (r?.check_out) return pl.short ? <span className="text-danger">Short {hm(pl.short)}</span> : <span className="text-success">Done</span>
                                  if (day !== today) return clock(pl.leaveAt)
                                  return (
                                    <>
                                      {clock(pl.leaveAt)}
                                      <div className="muted small">{pl.left ? `${hm(pl.left)} left` : 'shift done'}</div>
                                    </>
                                  )
                                })()}
                              </td>
                            )}
                            <td>
                              {onBreak ? (
                                <span className="badge badge-warning">On break</span>
                              ) : st === 'absent' ? (
                                <span className="badge badge-muted">{day === today ? 'Not in' : 'Absent'}</span>
                              ) : (
                                <span className={cn('badge', st === 'in' && r?.is_late ? 'badge-warning' : STATUS_LABEL[st].tone)}>
                                  {st === 'in' ? (r?.is_late ? 'Logged in · late' : 'Logged in') : r?.check_out ? 'Logged out' : STATUS_LABEL[st].label}
                                </span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Paged>
          </div>
        </div>
      )}

      {weeklyFor && settings && (
        <WeeklyOffModal
          person={weeklyFor}
          fallback={settings.weekly_off}
          onClose={() => setWeeklyFor(null)}
          onSaved={(msg) => {
            setWeeklyFor(null)
            setNotice({ ok: msg })
            load()
          }}
          onError={(m) => setNotice({ error: m })}
        />
      )}
    </>
  )
}
