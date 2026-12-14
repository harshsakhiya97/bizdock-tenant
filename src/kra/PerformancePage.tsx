import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { AlertTriangle, Award, CheckCircle2, ClipboardCheck, Gauge, Plus } from 'lucide-react'
import { Button } from '@/components/Button'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, StatCard } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import { fmtDay, fmtMonth, isOverdue, loadTasks, monthStart, nextMonthStart, setFor, TASK_STATUS, today, type WorkTask } from './api'
import { AutoScoreDrawer, AutoScorecards, monthEnd } from './AutoScorecards'
import { autoScore, DONE } from './autoScore'
import { TeamDashboardPage } from './TeamDashboardPage'
import { TeamPulse } from './TeamPulse'
import { DueDateGroups } from './taskParts'
import { AddOnDrawer } from './TasksPage'
import { useWork } from './useWork'

const prevMonth = () => {
  const d = new Date()
  return monthStart(new Date(d.getFullYear(), d.getMonth() - 1, 1))
}

/**
 * Performance tracker for one person (like the prototype's team-member view): this month's tasks and completion,
 * the monthly scorecard, upcoming deadlines and their KRAs with points. Everyone sees their own;
 * team leads and Admin / HR can switch to anyone they look after.
 */
export function MyPerformance() {
  const tenant = useTenant()
  const w = useWork()
  const [who, setWho] = useState<string | null>(null)
  const [tasks, setTasks] = useState<WorkTask[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [addOn, setAddOn] = useState(false)
  const [notice, setNotice] = useState<string>()
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const month = monthStart()
  const last = prevMonth()

  useEffect(() => {
    loadTasks(tenant.id, last)
      .then(setTasks)
      .catch((e: Error) => setError(e.message))
  }, [tenant.id, month, last, tick])

  const person = who ?? w.me ?? null
  const p = (w.members ?? []).find((m) => m.id === person)
  const self = person === w.me
  const end = nextMonthStart()
  const mine = useMemo(() => (tasks ?? []).filter((t) => t.assigned_to === person), [tasks, person])
  const thisMonth = mine.filter((t) => t.due_on >= month && t.due_on < end)
  const verified = thisMonth.filter((t) => DONE.has(t.status)).length
  const late = mine.filter(isOverdue)
  const pending = thisMonth.length - verified
  const rate = thisMonth.length ? Math.round((verified / thisMonth.length) * 100) : 0
  const open_ = mine.filter((t) => !DONE.has(t.status)).sort((a, b) => a.due_on.localeCompare(b.due_on))
  const upcoming = open_.filter((t) => t.due_on >= today()).slice(0, 6)

  const set = setFor(w.sets, person ? w.designationOf(person) : null)
  const kras = w.krasOf(person)
  // the scorecard works itself out from tasks: this month so far, and last month for comparison
  const score = useMemo(() => (person ? autoScore(tasks ?? [], person, month, today(), w.kras, kras) : null), [tasks, person, month, w.kras, kras])
  const lastScore = useMemo(() => (person ? autoScore(tasks ?? [], person, last, monthEnd(last), w.kras, w.krasOf(person, last)) : null), [tasks, person, last, w])
  const lineOf = (kraId: string) => score?.lines.find((l) => l.id === kraId)
  const kraCode = new Map(w.kras.map((k) => [k.id, k.code]))
  const others = w.scope.filter((m) => m.id !== w.me)
  const role = person ? w.roleOf(person) : null

  return (
    <>
      <PageHead
        title={self ? 'My Performance' : `${p?.name ?? '—'} · Performance`}
        subtitle={w.roleTeams ? (person ? w.teamsOf(person).map((t) => `${w.teamName.get(t)}${w.leadsTeam(person, t) ? ' (lead)' : ''}`).join(' · ') : '') || 'No team' : `${role?.name ?? p?.designation ?? 'No role'} · ${person ? w.teamsOf(person).map((t) => w.teamName.get(t)).join(', ') || 'No team' : ''}`}
        actions={
          <>
            {!!others.length && (
              <>
                <span className="muted small">Dashboard of</span>
                <div style={{ width: 240 }}>
                  <SearchSelect
                    value={person}
                    onChange={(v) => setWho(v)}
                    options={[...(w.me ? [{ value: w.me, label: `${w.nameOf(w.me)} (me)` }] : []), ...others.map((m) => ({ value: m.id, label: `${m.name}${w.roleOf(m.id) ? ` · ${w.roleOf(m.id)!.name}` : ''}` }))]}
                  />
                </div>
                {!self && (
                  <button type="button" className="clear-btn" onClick={() => setWho(null)}>
                    Back to mine
                  </button>
                )}
              </>
            )}
            <Button onClick={() => setAddOn(true)}>
              <Plus size={16} /> Add-on task
            </Button>
          </>
        }
      />
      {(error || w.error) && <div className="alert alert-error">{error || w.error}</div>}
      <Flash msg={notice} dep={notice} />
      <div className="stat-grid">
        <StatCard icon={ClipboardCheck} tone="brand" value={thisMonth.length} label={`Tasks assigned · ${fmtMonth(month).split(' ')[0]}`} hint={`${kras.length} KRAs`} />
        <StatCard icon={CheckCircle2} tone="success" value={verified} label="Tasks completed" hint="marked done" />
        <StatCard icon={AlertTriangle} tone={late.length ? 'danger' : 'warning'} value={pending} label="Pending tasks" hint={`${late.length} overdue`} />
        <StatCard icon={Gauge} tone="info" value={`${rate}%`} label="Completion rate" hint="this month" />
      </div>
      {/* today / this week / this month, and the last days as coloured squares */}
      {p && <TeamPulse w={w} people={[p]} single />}
      {!tasks ? (
        <div className="empty">Loading…</div>
      ) : (
        <>
          <div className="perf-grid">
            <section className="panel">
              <div className="panel-head">
                <h3>{self ? 'My tasks' : `${p?.name}'s tasks`}</h3>
                <span className="muted small">{open_.length} open</span>
              </div>
              {!open_.length ? (
                <Empty icon={CheckCircle2}>All done.</Empty>
              ) : (
                <DueDateGroups
                  tasks={open_}
                  render={(list) => (
                <div className="perf-tasks">
                  {list.map((t) => {
                    const o = isOverdue(t)
                    return (
                      <div key={t.id} className={`perf-task${o ? ' is-overdue' : ''}`}>
                        <span className="perf-tx">
                          {t.title}
                          <span className="muted small">
                            {t.kind === 'kra' ? `KRA ${t.kra_id ? (kraCode.get(t.kra_id) ?? '') : ''} · ${t.frequency}` : `Given by ${w.nameOf(t.assigned_by)}${t.kra_id ? ` · ${kraCode.get(t.kra_id) ?? ''}` : ''}`} · due {fmtDay(t.due_on)}
                          </span>
                        </span>
                        <span className={`badge ${o ? 'badge-danger' : TASK_STATUS[t.status].badge}`}>{o ? 'Overdue' : TASK_STATUS[t.status].label}</span>
                      </div>
                    )
                  })}
                </div>
                  )}
                />
              )}
            </section>
            <div className="perf-side">
              <section className="panel perf-result">
                <div className="panel-head">
                  <h3>Scorecard · {fmtMonth(month).split(' ')[0]}</h3>
                  <span className="muted small">updates by itself</span>
                </div>
                <div className="perf-score">
                  <div>
                    <b>
                      {score?.total ?? '–'}
                      <small> / 100</small>
                    </b>
                    <span className="muted small">{score?.due ? `${score.done} of ${score.due} tasks done so far` : 'No task due yet this month'}</span>
                    {lastScore?.total != null && (
                      <span className="muted small">
                        {fmtMonth(last).split(' ')[0]}: {lastScore.total}/100
                        {score?.total != null && score.total !== lastScore.total && (
                          <span className={score.total > lastScore.total ? 'pulse-up' : 'pulse-down'}> ({score.total > lastScore.total ? '+' : ''}{score.total - lastScore.total})</span>
                        )}
                      </span>
                    )}
                  </div>
                  {!!score?.lines.length && (
                    <Button size="sm" variant="outline" onClick={() => setOpen(month)}>
                      Breakdown
                    </Button>
                  )}
                </div>
              </section>
              <section className="panel">
                <div className="panel-head">
                  <h3>Upcoming deadlines</h3>
                </div>
                {!upcoming.length ? (
                  <p className="muted small" style={{ padding: '0 16px 16px' }}>
                    Nothing due
                  </p>
                ) : (
                  <div className="perf-dead">
                    {upcoming.map((t) => (
                      <div key={t.id}>
                        <span>{t.title}</span>
                        <b>{t.due_on === today() ? 'Today' : fmtDay(t.due_on)}</b>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
          <section className="panel">
            <div className="panel-head">
              <h3>
                {self ? 'My KRAs' : `${p?.name}'s KRAs`} · {w.teamsOf(person ?? '').map((t) => `${w.teamName.get(t)}${w.leadsTeam(person, t) ? ' (lead)' : ''}`).join(', ') || set?.designation || '—'}
              </h3>
              <span className="muted small">points = KRA weight × share of its tasks done (this month, due so far)</span>
            </div>
            {!kras.length ? (
              <Empty icon={Award}>No KRAs for this team yet (Team Members → View KRAs).</Empty>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>KRA</th>
                      <th className="num">Weight</th>
                      <th>Monthly target</th>
                      <th className="num">Tasks done</th>
                      <th className="num">Points</th>
                    </tr>
                  </thead>
                  <tbody>
                    {kras.map((k) => {
                      const l = lineOf(k.id)
                      return (
                        <tr key={k.id}>
                          <td>
                            <b>{k.code}</b>
                          </td>
                          <td>
                            {k.name}
                            {k.section && <span className="muted small"> · {k.section === 'A' ? 'Team' : 'Individual'}</span>}
                          </td>
                          <td className="num">{Number(k.weight)}%</td>
                          <td className="small">{k.monthly_target || '—'}</td>
                          <td className="num">{l ? `${l.done}/${l.due}` : <span className="muted">no task</span>}</td>
                          <td className="num">{l ? (<><b>{l.pts}</b> <span className="muted small">/ {l.max}</span></>) : '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
      {open && score && <AutoScoreDrawer name={p?.name ?? ''} label={fmtMonth(month)} s={score} onClose={() => setOpen(null)} />}
      {addOn && (
        <AddOnDrawer
          onClose={() => setAddOn(false)}
          onSaved={(m) => {
            setAddOn(false)
            setNotice(m)
            setTick((t) => t + 1)
          }}
        />
      )}
    </>
  )
}

/**
 * Performance: one place for a member's performance report — the person's own tracker, the team dashboard,
 * and the scorecards (worked out from tasks). The Team Dashboard shows only for team leads, Admin / HR and the Owner.
 */
export function PerformancePage() {
  const w = useWork()
  const [params, setParams] = useSearchParams()
  const manager = w.isOwner || w.inHr || w.isLead
  const tabs = [
    { id: 'me', label: 'My Performance', show: true },
    { id: 'team', label: 'Team Dashboard', show: manager },
    { id: 'scorecards', label: 'Scorecards', show: true },
  ].filter((t) => t.show)
  const tab = tabs.find((t) => t.id === params.get('tab'))?.id ?? 'me'
  if (!w.members) return <div className="empty">Loading…</div>
  return (
    <>
      {tabs.length > 1 && (
        <div className="perf-tabs">
          <div className="seg" role="tablist" aria-label="Performance">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'is-active' : undefined} onClick={() => setParams(t.id === 'me' ? {} : { tab: t.id }, { replace: true })}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {tab === 'team' ? <TeamDashboardPage embedded /> : tab === 'scorecards' ? <AutoScorecards w={w} /> : <MyPerformance />}
    </>
  )
}
