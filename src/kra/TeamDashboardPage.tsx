import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Award, ClipboardCheck, Clock, Users } from 'lucide-react'
import { Avatar } from '@/components/Avatar'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, Paged, StatCard } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import { fmtDay, fmtMonth, isOverdue, loadScorecards, loadTasks, monthStart, SCORE_STATUS, type Scorecard, type WorkTask } from './api'
import { ScorecardDrawer } from './ScorecardsPage'
import { useWork } from './useWork'

const lastMonth = () => {
  const d = new Date()
  return monthStart(new Date(d.getFullYear(), d.getMonth() - 1, 1))
}

/** Management view: Owner sees all teams; a team lead sees their team. Tasks, KPI scores, escalations, overdue. */
export function TeamDashboardPage({ embedded }: { embedded?: boolean } = {}) {
  const tenant = useTenant()
  const w = useWork()
  const [month, setMonth] = useState(monthStart())
  const [tasks, setTasks] = useState<WorkTask[] | null>(null)
  const [cards, setCards] = useState<Scorecard[]>([])
  const [team, setTeam] = useState<string | null>(null)
  const [who, setWho] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setTasks(null)
    Promise.all([loadTasks(tenant.id, month), loadScorecards(tenant.id, month)])
      .then(([t, c]) => {
        const end = new Date(`${month}T00:00:00`)
        end.setMonth(end.getMonth() + 1)
        const endKey = end.toLocaleDateString('en-CA')
        setTasks(t.filter((x) => x.due_on < endKey))
        setCards(c)
      })
      .catch((e: Error) => setError(e.message))
  }, [tenant.id, month])

  const all = w.isOwner || w.inHr
  const teams = all ? w.teams : w.teams.filter((t) => w.myLed.includes(t.id))
  const people = useMemo(
    () => w.scope.filter((m) => (w.roleOf(m.id)?.level ?? 3) >= 2 && (!team || w.teamsOf(m.id).includes(team)) && (!who || m.id === who)),
    [w, team, who],
  )
  const ids = new Set(people.map((p) => p.id))
  const mine = (tasks ?? []).filter((t) => ids.has(t.assigned_to))
  const stat = (id: string) => {
    const t = mine.filter((x) => x.assigned_to === id)
    const v = t.filter((x) => x.status === 'verified').length
    return { a: t.length, v, p: t.length - v, r: t.length ? Math.round((v / t.length) * 100) : 0 }
  }
  const score = (id: string) => cards.find((c) => c.member_id === id)
  const scores = people.map((p) => score(p.id)?.total).filter((x): x is number => x != null)
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null
  const lateTasks = mine.filter(isOverdue).sort((a, b) => a.due_on.localeCompare(b.due_on))
  const overdue = lateTasks.length
  const lateOf = (id: string) => lateTasks.filter((t) => t.assigned_to === id).length
  // average KPI score by team (Owner / Admin / HR, all teams)
  const byTeam = all && !team && !who
    ? w.teams
        .map((t) => {
          const v = people.filter((m) => w.homeTeam(m.id) === t.id).map((m) => score(m.id)?.total).filter((x): x is number => x != null)
          return { id: t.id, name: t.name, avg: v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null, n: v.length }
        })
        .filter((x) => people.some((m) => w.homeTeam(m.id) === x.id))
    : []
  const escalations = mine.filter((t) => (t.priority === 'urgent' || t.status === 'sent_back') && t.status !== 'verified').length

  return (
    <>
      {!embedded && <PageHead title="Team Dashboard" subtitle={all ? 'Every team: tasks, KPI scores, escalations and overdue work.' : `Your team: ${teams.map((t) => t.name).join(', ') || '—'}.`} />}
      {(error || w.error) && <div className="alert alert-error">{error || w.error}</div>}
      <div className="page-filters">
        {teams.length > 1 && (
          <div style={{ width: 220 }}>
            <SearchSelect
              value={team}
              onChange={(v) => {
                setTeam(v)
                setWho(null)
              }}
              placeholder="All teams"
              options={teams.map((t) => ({ value: t.id, label: t.name }))}
            />
          </div>
        )}
        <div style={{ width: 220 }}>
          <SearchSelect value={who} onChange={setWho} placeholder="All employees" options={w.scope.filter((m) => !team || w.teamsOf(m.id).includes(team)).map((m) => ({ value: m.id, label: m.name }))} />
        </div>
        <div style={{ width: 200 }}>
          <SearchSelect value={month} onChange={(v) => setMonth(v ?? monthStart())} options={[monthStart(), lastMonth()].map((m) => ({ value: m, label: fmtMonth(m) }))} />
        </div>
      </div>
      <div className="stat-grid">
        <StatCard icon={Users} tone="brand" value={people.length} label="Team members" />
        <StatCard icon={Award} tone="success" value={avg != null ? `${avg}/100` : '—'} label="Average KPI score" hint={fmtMonth(month)} />
        <StatCard icon={AlertTriangle} tone="warning" value={escalations} label="Open escalations" hint="urgent or sent back" />
        <StatCard icon={Clock} tone="danger" value={overdue} label="Overdue tasks" />
      </div>
      {!!byTeam.length && (
        <section className="panel">
          <div className="panel-head">
            <h3>Average KPI score by team</h3>
            <span className="muted small">{fmtMonth(month)}</span>
          </div>
          <div className="perf-bars">
            {byTeam.map((b) => (
              <div key={b.id} className="perf-bar">
                <span>{b.name}</span>
                <div className="kra-bar">
                  <div style={{ width: `${b.avg ?? 0}%` }} />
                </div>
                <b>{b.avg != null ? `${b.avg}/100` : <span className="muted">—</span>}</b>
              </div>
            ))}
          </div>
        </section>
      )}
      {!!lateTasks.length && (
        <section className="panel perf-alert">
          <div className="panel-head">
            <h3>
              <AlertTriangle size={16} /> Overdue tasks
            </h3>
            <span className="muted small">{lateTasks.length} past their due date · chase these</span>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Assigned to</th>
                  <th>Team</th>
                  <th>Due</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {lateTasks.slice(0, 15).map((t) => (
                  <tr key={t.id} className="is-overdue">
                    <td>
                      <b>{t.title}</b>
                    </td>
                    <td>{w.nameOf(t.assigned_to)}</td>
                    <td className="small">{t.team_id ? w.teamName.get(t.team_id) : '—'}</td>
                    <td className="small danger-text">{fmtDay(t.due_on)}</td>
                    <td>
                      <span className="badge badge-danger">{t.status === 'sent_back' ? 'Sent back · overdue' : 'Overdue'}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {lateTasks.length > 15 && <p className="muted small" style={{ padding: '0 16px 12px' }}>+ {lateTasks.length - 15} more on the Tasks page (filter: Overdue)</p>}
        </section>
      )}
      <section className="panel">
        <div className="panel-head">
          <h3>Employees</h3>
          <span className="muted small">Click a row for the scorecard</span>
        </div>
        {!tasks ? (
          <div className="empty">Loading…</div>
        ) : !people.length ? (
          <Empty icon={ClipboardCheck}>No one here yet. Add people to teams first.</Empty>
        ) : (
          <Paged rows={people} reset={[team, who, month]}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Team</th>
                      <th>Team</th>
                      <th className="num">Assigned</th>
                      <th className="num">Verified</th>
                      <th className="num">Pending</th>
                      <th className="num">Overdue</th>
                      <th>Completion</th>
                      <th className="num">KPI score</th>
                      <th>Scorecard</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((p) => {
                      const s = stat(p.id)
                      const c = score(p.id)
                      const t = w.homeTeam(p.id)
                      return (
                        <tr key={p.id} className="is-clickable" onClick={() => setOpen(p.id)}>
                          <td>
                            <div className="row" style={{ gap: 8 }}>
                              <Avatar name={p.name} size={26} />
                              <b>{p.name}</b>
                              {w.teamsOf(p.id).some((x) => w.leadOf(x) === p.id) && <span className="badge badge-brand">Lead</span>}
                            </div>
                          </td>
                          <td className="small">{t ? w.teamName.get(t) : '—'}</td>
                          <td className="small">{w.roleOf(p.id)?.name ?? p.designation ?? '—'}</td>
                          <td className="num">{s.a}</td>
                          <td className="num">{s.v}</td>
                          <td className="num">{s.p}</td>
                          <td className={`num${lateOf(p.id) ? ' danger-text' : ''}`}>{lateOf(p.id) ? <b>{lateOf(p.id)}</b> : '0'}</td>
                          <td style={{ width: 130 }}>
                            <div className="kra-bar">
                              <div style={{ width: `${s.r}%` }} />
                            </div>
                            <span className="muted small">{s.r}%</span>
                          </td>
                          <td className="num">
                            <b>{c?.total ?? '—'}</b>
                          </td>
                          <td>
                            <span className={`badge ${SCORE_STATUS[c?.status ?? 'draft'].badge}`}>{SCORE_STATUS[c?.status ?? 'draft'].label}</span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Paged>
        )}
      </section>
      {open && <ScorecardDrawer memberId={open} month={month} card={score(open)} onClose={() => setOpen(null)} onSaved={() => setOpen(null)} />}
    </>
  )
}
