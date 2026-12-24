import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ClipboardCheck } from 'lucide-react'
import { Avatar } from '@/components/Avatar'
import { DateRangePicker, defaultRange, rangeLabel, type Range } from '@/components/DateRange'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, Paged } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import { isOverdue, loadTasks, today, type WorkTask } from './api'
import { AutoScoreDrawer } from './AutoScorecards'
import { DueDateGroups } from './taskParts'
import { autoScore, DONE } from './autoScore'
import { TeamPulse } from './TeamPulse'
import { useWork } from './useWork'


/** Management view: Owner sees all teams; a team lead sees their team. Tasks, KPI scores, escalations, overdue. */
export function TeamDashboardPage({ embedded }: { embedded?: boolean } = {}) {
  const tenant = useTenant()
  const w = useWork()
  const [range, setRange] = useState<Range>(defaultRange())
  const [tasks, setTasks] = useState<WorkTask[] | null>(null)
  const [team, setTeam] = useState<string | null>(null)
  const [who, setWho] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // the dates picked, never past today
  const from = range.from || '2020-01-01'
  const to = !range.to || range.to > today() ? today() : range.to

  useEffect(() => {
    setTasks(null)
    loadTasks(tenant.id, from)
      .then((t) => {
        setTasks(t.filter((x) => x.due_on <= to))
      })
      .catch((e: Error) => setError(e.message))
  }, [tenant.id, from, to])

  const all = w.isOwner || w.inHr
  const teams = all ? w.teams : w.teams.filter((t) => w.ledAll.includes(t.id))
  const people = useMemo(
    () => w.scope.filter((m) => (w.roleOf(m.id)?.level ?? 3) >= 2 && (!team || w.teamsOf(m.id).includes(team)) && (!who || m.id === who)),
    [w, team, who],
  )
  const ids = new Set(people.map((p) => p.id))
  const mine = (tasks ?? []).filter((t) => ids.has(t.assigned_to))
  const stat = (id: string) => {
    const t = mine.filter((x) => x.assigned_to === id)
    const v = t.filter((x) => DONE.has(x.status)).length
    return { a: t.length, v, p: t.length - v, r: t.length ? Math.round((v / t.length) * 100) : 0 }
  }
  const score = (id: string) => autoScore(tasks ?? [], id, from, to, w.kras, w.krasOf(id, to))
  const lateTasks = mine.filter(isOverdue).sort((a, b) => a.due_on.localeCompare(b.due_on))
  const lateOf = (id: string) => lateTasks.filter((t) => t.assigned_to === id).length

  return (
    <>
      {!embedded && <PageHead title="Team Dashboard" subtitle={all ? 'Every team: tasks, KPI scores, escalations and overdue work.' : `Your team: ${teams.map((t) => t.name).join(', ') || '—'}.`} />}
      {(error || w.error) && <div className="alert alert-error">{error || w.error}</div>}
      <div className="page-filters">
        <span className="muted small" style={{ marginRight: 'auto' }}>
          {people.length} {people.length === 1 ? 'person' : 'people'}
        </span>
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
        <DateRangePicker value={range} onChange={setRange} allDates />
      </div>
      {/* the team in one view for the dates picked above: ahead and behind, each person's days, each team */}
      <TeamPulse w={w} people={people} onOpen={setOpen} range={range} />
      {!!lateTasks.length && (
        <section className="panel perf-alert">
          <div className="panel-head">
            <h3>
              <AlertTriangle size={16} /> Overdue tasks
            </h3>
            <span className="muted small">{lateTasks.length} past their due date · chase these</span>
          </div>
          {/* one section per due date, like the Tasks page */}
          <DueDateGroups
            tasks={lateTasks}
            render={(list) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Assigned to</th>
                      <th>Given by</th>
                      <th>Team</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((t) => (
                      <tr key={t.id}>
                        <td>
                          <b>{t.title}</b>
                        </td>
                        <td>{w.nameOf(t.assigned_to)}</td>
                        <td className="small">{w.nameOf(t.assigned_by)}</td>
                        <td className="small">{t.team_id ? w.teamName.get(t.team_id) : '—'}</td>
                        <td>
                          <span className="badge badge-danger">{t.status === 'sent_back' ? 'Sent back · overdue' : 'Overdue'}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          />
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
          <Paged rows={people} reset={[team, who, from, to]}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Team</th>
                      <th>Role</th>
                      <th className="num">Assigned</th>
                      <th className="num">Done</th>
                      <th className="num">Pending</th>
                      <th className="num">Overdue</th>
                      <th>Completion</th>
                      <th className="num">Score</th>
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
                            <b>{c.total ?? '—'}</b>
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
      {open && <AutoScoreDrawer name={w.nameOf(open)} label={rangeLabel(range)} s={score(open)} onClose={() => setOpen(null)} />}
    </>
  )
}
