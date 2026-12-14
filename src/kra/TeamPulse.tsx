import { useEffect, useMemo, useState } from 'react'
import { Award, CalendarCheck, CheckCircle2, Clock, TrendingDown, TrendingUp, Users } from 'lucide-react'
import { Avatar } from '@/components/Avatar'
import { listAttendance, type AttRow } from '@/attendance/api'
import type { MemberRow } from '@/team/types'
import { useTenant } from '@/tenant/useTenant'
import { fmtDay, fmtMonth, loadScorecards, loadTasks, monthStart, today, type Scorecard, type WorkTask } from './api'
import type { useWork } from './useWork'

type Work = ReturnType<typeof useWork>
export type Period = 'today' | 'week' | 'month'
const PERIODS: { id: Period; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'Last 7 days' },
  { id: 'month', label: 'This month' },
]

const DONE = new Set(['submitted', 'verified'])
const addDays = (d: string, k: number) => {
  const x = new Date(`${d}T00:00:00`)
  x.setDate(x.getDate() + k)
  return x.toLocaleDateString('en-CA')
}
const weekStart = (d: string) => {
  const x = new Date(`${d}T00:00:00`)
  const dow = (x.getDay() + 6) % 7 // Monday = 0
  return addDays(d, -dow)
}
const localDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-CA') : null)
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
const days = (from: string, to: string) => {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

/** one person's numbers over a stretch of days */
type Stat = {
  id: string
  name: string
  team: string
  due: number
  done: number
  onTime: number
  overdue: number
  oldest: number
  present: number
  late: number
  /** 0–100: on-time work (75%) and punctual check-ins (25%); null with fewer than 3 tasks due */
  score: number | null
  kpi: number | null
}

/**
 * The team in one view: for today / this week / this month, how much work was due and done on time, who is ahead and who
 * is behind (and why, in a few words), each person's last days as a strip of coloured squares, and each team's share.
 * People shown are the ones this user may see (Owner and Admin / HR: everyone; a team lead: their teams; others: themselves).
 */
export function TeamPulse({ w, people, onOpen, single }: { w: Work; people: MemberRow[]; onOpen?: (memberId: string) => void; single?: boolean }) {
  const tenant = useTenant()
  const [period, setPeriod] = useState<Period>('week')
  const [tasks, setTasks] = useState<WorkTask[] | null>(null)
  const [att, setAtt] = useState<AttRow[]>([])
  const [cards, setCards] = useState<Scorecard[]>([])
  const [error, setError] = useState<string | null>(null)
  const t0 = today()
  const month = monthStart()
  // two weeks back or the month's start, whichever is earlier: enough for every period and the day strip
  const from = [month, addDays(weekStart(t0), -7)].sort()[0]

  useEffect(() => {
    let live = true
    Promise.all([loadTasks(tenant.id, from), listAttendance(tenant.id, from, t0).catch(() => [] as AttRow[]), loadScorecards(tenant.id, month).catch(() => [] as Scorecard[])])
      .then(([t, a, c]) => {
        if (!live) return
        setTasks(t)
        setAtt(a)
        setCards(c)
      })
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [tenant.id, from, t0, month])

  const range = period === 'today' ? { a: t0, b: t0 } : period === 'week' ? { a: addDays(t0, -6), b: t0 } : { a: month, b: t0 }
  const prevRange = period === 'today' ? { a: addDays(t0, -1), b: addDays(t0, -1) } : period === 'week' ? { a: addDays(t0, -13), b: addDays(t0, -7) } : null
  // the day strip: the last 14 days (this month's days in the month view)
  const strip = period === 'month' ? days(month, t0) : days(addDays(t0, -13), t0)

  const ids = useMemo(() => new Set(people.map((p) => p.id)), [people])
  const mine = useMemo(() => (tasks ?? []).filter((t) => ids.has(t.assigned_to)), [tasks, ids])
  const attOf = useMemo(() => {
    const m = new Map<string, AttRow>()
    for (const r of att) m.set(`${r.member_id}|${r.work_date}`, r)
    return m
  }, [att])

  const statFor = (p: MemberRow, r: { a: string; b: string }): Stat => {
    const due = mine.filter((t) => t.assigned_to === p.id && t.due_on >= r.a && t.due_on <= r.b)
    const done = due.filter((t) => DONE.has(t.status))
    const onTime = done.filter((t) => (localDay(t.submitted_at) ?? t.due_on) <= t.due_on)
    const overdueNow = mine.filter((t) => t.assigned_to === p.id && !DONE.has(t.status) && t.due_on < t0)
    const oldest = overdueNow.length ? Math.round((new Date(`${t0}T00:00:00`).getTime() - new Date(`${overdueNow.map((t) => t.due_on).sort()[0]}T00:00:00`).getTime()) / 86400000) : 0
    const rows = att.filter((x) => x.member_id === p.id && x.work_date >= r.a && x.work_date <= r.b && x.check_in)
    const late = rows.filter((x) => x.is_late).length
    const work = due.length ? onTime.length / due.length : null
    const punctual = rows.length ? 1 - late / rows.length : 1
    const card = cards.find((c) => c.member_id === p.id && c.total != null && (c.status === 'approved' || c.status === 'published'))
    const team = w.homeTeam(p.id)
    return {
      id: p.id,
      name: p.name,
      team: team ? (w.teamName.get(team) ?? '') : '',
      due: due.length,
      done: done.length,
      onTime: onTime.length,
      overdue: overdueNow.length,
      oldest,
      present: rows.length,
      late,
      score: work != null && due.length >= 3 ? Math.round(100 * (0.75 * work + 0.25 * punctual)) : null,
      kpi: card?.total ?? null,
    }
  }

  const stats = useMemo(() => people.map((p) => statFor(p, range)), [people, mine, att, cards, period, t0]) // eslint-disable-line react-hooks/exhaustive-deps
  const prevStats = useMemo(() => (prevRange ? people.map((p) => statFor(p, prevRange)) : []), [people, mine, att, period, t0]) // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <div className="alert alert-error">{error}</div>
  if (!tasks) return <div className="empty">Loading…</div>

  const sum = (xs: Stat[], k: keyof Stat) => xs.reduce((s, x) => s + (Number(x[k]) || 0), 0)
  const due = sum(stats, 'due')
  const onTime = sum(stats, 'onTime')
  const overdue = sum(stats, 'overdue')
  const present = sum(stats, 'present')
  const late = sum(stats, 'late')
  const rate = pct(onTime, due)
  const prevRate = prevStats.length ? pct(sum(prevStats, 'onTime'), sum(prevStats, 'due')) : null
  const delta = prevRate != null && sum(prevStats, 'due') ? rate - prevRate : null
  const ranked = stats.filter((s) => s.score != null).sort((a, b) => b.score! - a.score! || b.onTime - a.onTime)
  const top = ranked.slice(0, 3)
  // behind: most overdue work first, then the lowest scores (not anyone already shown as ahead)
  const bottom = stats
    .filter((s) => !top.includes(s) && (s.overdue > 0 || (s.score != null && s.score < 70)))
    .sort((a, b) => b.overdue - a.overdue || (a.score ?? 100) - (b.score ?? 100))
    .slice(0, 3)
  const idle = stats.filter((s) => !s.due && !s.overdue)
  // who holds the overdue work
  const heavy = [...stats].filter((s) => s.overdue).sort((a, b) => b.overdue - a.overdue)
  const heavyTop = heavy.slice(0, 3)
  const heavyShare = pct(sum(heavyTop, 'overdue'), overdue)
  const periodWord = period === 'today' ? 'Today' : period === 'week' ? 'In the last 7 days' : `In ${fmtMonth(month).split(' ')[0]}`
  const prevWord = period === 'today' ? 'yesterday' : 'the 7 days before'

  const whyGood = (s: Stat) =>
    [`${s.onTime} of ${s.due} on time`, s.overdue ? `${s.overdue} overdue` : 'nothing overdue', s.present ? (s.late ? `late ${s.late} day${s.late > 1 ? 's' : ''}` : 'on time every day') : null].filter(Boolean).join(' · ')
  const whyBad = (s: Stat) =>
    [s.overdue ? `${s.overdue} overdue${s.oldest ? `, oldest ${s.oldest} day${s.oldest > 1 ? 's' : ''}` : ''}` : null, s.due ? `${s.onTime} of ${s.due} on time` : null, s.late ? `late ${s.late} day${s.late > 1 ? 's' : ''}` : null].filter(Boolean).join(' · ')

  // one square per day: share of that day's tasks done on time; a dot for a late check-in
  const cell = (id: string, d: string) => {
    const t = mine.filter((x) => x.assigned_to === id && x.due_on === d)
    const a = attOf.get(`${id}|${d}`)
    const ok = t.filter((x) => DONE.has(x.status) && (localDay(x.submitted_at) ?? x.due_on) <= x.due_on).length
    const doneLate = t.filter((x) => DONE.has(x.status)).length - ok
    const open = t.length - ok - doneLate
    const tone = !t.length ? 'none' : ok === t.length ? 'good' : open && d < t0 ? 'bad' : open ? 'open' : 'mid'
    const tip = `${fmtDay(d)}${t.length ? ` · ${t.length} task${t.length > 1 ? 's' : ''}: ${ok} on time${doneLate ? `, ${doneLate} late` : ''}${open ? `, ${open} not done` : ''}` : ' · no task due'}${a?.check_in ? (a.is_late ? ` · checked in late (${a.late_minutes} min)` : ' · on time') : ''}`
    return { tone, late: !!a?.is_late, tip, n: t.length }
  }
  const rows = [...stats].sort((a, b) => a.team.localeCompare(b.team) || (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name))

  // each team: its people's numbers together
  const teams = [...new Set(stats.map((s) => s.team).filter(Boolean))]
    .map((name) => {
      const xs = stats.filter((s) => s.team === name)
      return { name, people: xs.length, due: sum(xs, 'due'), onTime: sum(xs, 'onTime'), overdue: sum(xs, 'overdue'), rate: pct(sum(xs, 'onTime'), sum(xs, 'due')) }
    })
    .filter((t) => t.due || t.overdue)
    .sort((a, b) => b.rate - a.rate)

  const scored = cards.filter((c) => ids.has(c.member_id) && c.total != null && (c.status === 'approved' || c.status === 'published'))
  const kpiRank = scored.map((c) => ({ c, s: stats.find((x) => x.id === c.member_id)! })).filter((x) => x.s).sort((a, b) => b.c.total! - a.c.total!)

  return (
    <div className="pulse">
      <div className="pulse-head">
        <div className="seg" role="tablist" aria-label="Period">
          {PERIODS.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={period === p.id} className={period === p.id ? 'is-active' : undefined} onClick={() => setPeriod(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
        <span className="muted small">
          {range.a === range.b ? fmtDay(range.a) : `${fmtDay(range.a)} to ${fmtDay(range.b)}`} · {people.length} {people.length === 1 ? 'person' : 'people'}
        </span>
      </div>

      {!single && (
        <p className="pulse-story">
          {due ? (
            <>
              {periodWord}, <b>{rate}%</b> of {due} tasks were done on time
              {delta != null && delta !== 0 && (
                <span className={delta > 0 ? 'pulse-up' : 'pulse-down'}>
                  {' '}
                  ({delta > 0 ? '+' : ''}
                  {delta} points vs {prevWord})
                </span>
              )}
              .{' '}
            </>
          ) : (
            <>{periodWord}, no task was due. </>
          )}
          {!!overdue && (
            <>
              <b>{overdue}</b> tasks are overdue{heavyTop.length > 1 && heavyShare >= 50 ? <>, {heavyShare}% of them with {heavyTop.map((s) => s.name.split(' ')[0]).join(', ')}</> : null}.{' '}
            </>
          )}
          {!!idle.length && people.length > 1 && (
            <>
              {idle.length} {idle.length === 1 ? 'person has' : 'people have'} no task {period === 'today' ? 'today' : 'in this period'}.
            </>
          )}
        </p>
      )}

      <div className="pulse-nums">
        <div className="pulse-num">
          <CheckCircle2 size={16} />
          <b>{due ? `${rate}%` : '–'}</b>
          <span>done on time</span>
          <small>
            {onTime} of {due} tasks
          </small>
        </div>
        <div className={`pulse-num${overdue ? ' is-bad' : ''}`}>
          <Clock size={16} />
          <b>{overdue}</b>
          <span>overdue now</span>
          <small>{heavy.length ? `with ${heavy.length} ${heavy.length === 1 ? 'person' : 'people'}` : 'none'}</small>
        </div>
        <div className="pulse-num">
          <CalendarCheck size={16} />
          <b>{present ? `${pct(present - late, present)}%` : '–'}</b>
          <span>on-time check-ins</span>
          <small>{present ? `${late} late of ${present}` : 'no check-ins'}</small>
        </div>
        {!single && (
          <div className="pulse-num">
            <Users size={16} />
            <b>{people.length - idle.length}</b>
            <span>with work</span>
            <small>{idle.length ? `${idle.length} with no task` : 'everyone has work'}</small>
          </div>
        )}
      </div>

      {!single && (top.length || bottom.length) ? (
        <div className="pulse-board">
          <section className="pulse-col">
            <h4>
              <TrendingUp size={15} /> Ahead
            </h4>
            {top.map((s, i) => (
              <button key={s.id} type="button" className="pulse-person" onClick={() => onOpen?.(s.id)}>
                <span className="pulse-rank">{i + 1}</span>
                <Avatar name={s.name} size={30} />
                <span className="pulse-who">
                  <b>{s.name}</b>
                  <small>
                    {s.team} · {whyGood(s)}
                  </small>
                </span>
                <span className="pulse-score is-good">{s.score}</span>
              </button>
            ))}
          </section>
          <section className="pulse-col">
            <h4>
              <TrendingDown size={15} /> Needs a push
            </h4>
            {bottom.length ? (
              bottom.map((s) => (
                <button key={s.id} type="button" className="pulse-person" onClick={() => onOpen?.(s.id)}>
                  <span className="pulse-rank">!</span>
                  <Avatar name={s.name} size={30} />
                  <span className="pulse-who">
                    <b>{s.name}</b>
                    <small>
                      {s.team} · {whyBad(s)}
                    </small>
                  </span>
                  <span className="pulse-score is-bad">{s.score ?? `${s.overdue}`}</span>
                </button>
              ))
            ) : (
              <div className="muted small">No one is behind: nothing overdue.</div>
            )}
          </section>
        </div>
      ) : null}

      <section className="panel pulse-grid-panel">
        <div className="panel-head">
          <h3>{single ? 'Day by day' : 'Everyone, day by day'}</h3>
          <span className="pulse-legend">
            <i className="t-good" /> all on time <i className="t-mid" /> done late <i className="t-bad" /> missed <i className="t-open" /> due today <i className="t-none" /> no task <i className="t-dot" /> late check-in
          </span>
        </div>
        <div className="pulse-grid-wrap">
          <table className="pulse-grid">
            <thead>
              <tr>
                <th />
                {strip.map((d) => (
                  <th key={d} className={d === t0 ? 'is-today' : undefined}>
                    {new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'narrow' })}
                    <br />
                    {Number(d.slice(8))}
                  </th>
                ))}
                <th className="pulse-sc">Score</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s, i) => (
                <tr key={s.id} className={onOpen ? 'is-clickable' : undefined} onClick={() => onOpen?.(s.id)}>
                  <td className="pulse-name">
                    {!single && (i === 0 || rows[i - 1].team !== s.team) && <span className="pulse-team">{s.team || 'No team'}</span>}
                    <span>{s.name}</span>
                  </td>
                  {strip.map((d) => {
                    const c = cell(s.id, d)
                    return (
                      <td key={d}>
                        <span className={`pulse-cell t-${c.tone}`} title={c.tip}>
                          {c.late && <i />}
                        </span>
                      </td>
                    )
                  })}
                  <td className="pulse-sc">{s.score != null ? <b>{s.score}</b> : <span className="muted">–</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small pulse-note">
          Score (for the {PERIODS.find((p) => p.id === period)!.label.toLowerCase()}) = tasks done by their due date (75%) and on-time check-ins (25%), out of 100; shown from 3 tasks. Hover a square for that day.
        </p>
      </section>

      {!single && teams.length > 1 && (
        <section className="panel">
          <div className="panel-head">
            <h3>Teams</h3>
            <span className="muted small">done on time · overdue now</span>
          </div>
          <div className="pulse-teams">
            {teams.map((t) => (
              <div key={t.name} className="pulse-team-row">
                <span>{t.name}</span>
                <div className="kra-bar">
                  <div style={{ width: `${t.rate}%` }} />
                </div>
                <b>{t.rate}%</b>
                <span className={t.overdue ? 'danger-text small' : 'muted small'}>{t.overdue ? `${t.overdue} overdue` : 'none overdue'}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {!single && !!kpiRank.length && (
        <section className="panel">
          <div className="panel-head">
            <h3>
              <Award size={15} /> KPI scorecards · {fmtMonth(month)}
            </h3>
            <span className="muted small">{kpiRank.length} rated</span>
          </div>
          <div className="pulse-teams">
            {kpiRank.slice(0, 5).map(({ c, s }) => (
              <div key={c.id} className="pulse-team-row">
                <span>{s.name}</span>
                <div className="kra-bar">
                  <div style={{ width: `${c.total}%` }} />
                </div>
                <b>{c.total}/100</b>
                <span className="muted small">{s.team}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
