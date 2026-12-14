import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { AlarmClock, CalendarCheck, CheckCircle2, ClipboardCheck, Pencil } from 'lucide-react'
import { WhenCell } from '@/lib/when'
import { displayName, useAuth } from '@/auth/useAuth'
import { Empty, PageHead, StatCard } from '@/components/ui'
import { MultiSelect } from '@/components/MultiSelect'
import { MyDayCheckIn } from '@/attendance/MyDayCheckIn'
import { cn } from '@/lib/cn'
import { Flash } from '@/components/Flash'
import { useTenant } from '@/tenant/useTenant'
import { useWork } from '@/kra/useWork'
import { fmtDay, isOverdue, loadTasks, today as todayIso, type WorkTask } from '@/kra/api'
import { AddOnDrawer } from '@/kra/TasksPage'
import { DueDateGroups, OverdueTag, setTaskState, STATE, stateOf, StatusSelect, TaskPanel, type TaskState } from '@/kra/taskParts'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + n)
  return d.toLocaleDateString('en-CA')
}

/** The day's work: today's tasks (KRA and add-on), what's overdue, what's waiting for review, the week ahead. */
export function MyDayPage() {
  const tenant = useTenant()
  const { profile, user, pageOn } = useAuth()
  const w = useWork()
  const navigate = useNavigate()
  const [mineView, setMine] = useState(true)
  // team members picked (none = everyone in the team)
  const [people, setPeople] = useState<string[]>([])
  const [rows, setRows] = useState<WorkTask[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // the task panel: files, links, comments ('done' = Done was picked: Save marks it done)
  const [panel, setPanel] = useState<{ task: WorkTask; mode: 'view' | 'done' } | null>(null)
  // edit an add-on task: the person who gave it, or Owner / Admin / support (as on the Tasks page)
  const [editing, setEditing] = useState<WorkTask | null>(null)
  const d = todayIso()

  const load = useCallback(() => {
    loadTasks(tenant.id, addDays(d, -60))
      .then(setRows)
      .catch((e: Error) => setError(e.message))
  }, [tenant.id, d])
  useEffect(load, [load])

  // no automatic daily KRA tasks (Amiett): tasks are the ones people give

  const me = w.me
  const scopeIds = useMemo(() => new Set(w.scope.map((m) => m.id)), [w.scope])
  const kraCode = useMemo(() => new Map(w.kras.map((k) => [k.id, k.code])), [w.kras])
  const kraById = useMemo(() => new Map(w.kras.map((k) => [k.id, k])), [w.kras])
  // a team member sees only their own tasks; a team lead their team's (Owner / Admin / HR: everyone)
  const seesTeam = w.isOwner || w.inHr || w.isLead
  const mine = !seesTeam || mineView
  const visible = (rows ?? []).filter((t) =>
    mine ? t.assigned_to === me : scopeIds.has(t.assigned_to) && (!people.length || people.includes(t.assigned_to)),
  )
  const open = (t: WorkTask) => stateOf(t) !== 'done'
  const overdue = visible.filter(isOverdue)
  const dueToday = visible.filter((t) => t.due_on === d && open(t))
  const doneToday = visible.filter((t) => (t.status === 'submitted' || t.status === 'verified') && (t.submitted_at ?? '').slice(0, 10) === d)
  const todayList = [...overdue, ...dueToday].sort((a, b) => a.due_on.localeCompare(b.due_on))
  // a lead / Admin: their team's tasks waiting for them to verify
  const toReview = (rows ?? []).filter((t) => t.status === 'submitted' && t.assigned_to !== me && scopeIds.has(t.assigned_to))
  async function pick(t: WorkTask, s: TaskState) {
    if (s === 'done') return setPanel({ task: t, mode: 'done' })
    try {
      await setTaskState(t.id, s)
      setNotice(`“${t.title}”: ${STATE[s].label}.`)
      load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const byDay = useMemo(() => {
    const m = new Map<string, WorkTask[]>()
    const end = addDays(d, 7)
    for (const t of visible.filter((x) => x.due_on > d && x.due_on <= end && open(x)).sort((a, b) => a.due_on.localeCompare(b.due_on))) {
      const k = new Date(`${t.due_on}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
      m.set(k, [...(m.get(k) ?? []), t])
    }
    return [...m.entries()]
  }, [visible, d])

  return (
    <>
      <PageHead
        title={`${greeting()}, ${displayName(profile?.full_name, user?.email).split(' ')[0]}`}
        subtitle={new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        noExport
        actions={
          seesTeam ? (
            <div className="row" style={{ gap: 8 }}>
              {!mine && (
                <div style={{ width: 220 }}>
                  <MultiSelect
                    value={people}
                    onChange={setPeople}
                    placeholder={w.isOwner || w.inHr ? 'Everyone' : 'Everyone in my team'}
                    noun="people"
                    options={w.scope.map((m) => ({ value: m.id, label: m.name }))}
                  />
                </div>
              )}
              <div className="seg">
                <button type="button" className={cn(mine && 'is-active')} onClick={() => setMine(true)}>
                  Mine
                </button>
                <button type="button" className={cn(!mine && 'is-active')} onClick={() => setMine(false)}>
                  {w.isOwner || w.inHr ? 'Everyone' : 'My team'}
                </button>
              </div>
            </div>
          ) : undefined
        }
      />
      <Flash msg={notice} />
      <MyDayCheckIn onNotice={setNotice} />
      {(error || w.error) && <div className="alert alert-error">{error || w.error}</div>}

      <div className="stat-grid">
        <StatCard icon={AlarmClock} tone="danger" value={overdue.length} label="Overdue tasks" hint="past their day, not done" onClick={() => navigate('/tasks')} />
        <StatCard icon={CalendarCheck} tone="warning" value={dueToday.length} label="Tasks today" hint="still to do" onClick={() => navigate('/tasks')} />
        <StatCard icon={CheckCircle2} tone="success" value={doneToday.length} label="Done today" onClick={() => navigate('/tasks')} />
      </div>

      <div className="myday-grid">
        <div className="stack">
          <div className="panel">
            <div className="panel-bar">
              <b>Today’s tasks</b>
              <Link to="/tasks" className="link">
                All tasks →
              </Link>
            </div>
            {!rows ? (
              <div className="empty">Loading…</div>
            ) : !todayList.length ? (
              <Empty icon={ClipboardCheck}>Nothing left for today. 🎉</Empty>
            ) : (
              <DueDateGroups
                tasks={todayList}
                render={(list) => (
              <div className="table-wrap">
                <table className="table" data-nosort>
                  <thead>
                    <tr>
                      <th>Assigned on</th>
                      <th>Task</th>
                      <th>KRA</th>
                      {!mine && <th>Person</th>}
                      <th>Due</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((t) => {
                      const late = isOverdue(t)
                      return (
                        <tr key={t.id}>
                          <td className="nowrap small">
                            <WhenCell at={t.created_at} />
                          </td>
                          <td>
                            <button type="button" className="task-title-btn" onClick={() => setPanel({ task: t, mode: 'view' })}>
                              <b>{t.title}</b>
                            </button>
                            <OverdueTag task={t} />
                          </td>
                          <td>
                            {/* the KRA the task counts under */}
                            {t.kra_id && kraById.get(t.kra_id) ? (
                              <>
                                <span className="badge badge-brand">{kraById.get(t.kra_id)!.code}</span>
                                <div className="muted small">{kraById.get(t.kra_id)!.name}</div>
                              </>
                            ) : (
                              <span className="muted">—</span>
                            )}
                          </td>
                          {!mine && <td className="small">{w.nameOf(t.assigned_to)}</td>}
                          <td className={cn('nowrap small', late && 'danger-text')}>{t.due_on === d ? 'Today' : fmtDay(t.due_on)}</td>
                          <td>
                            <StatusSelect task={t} canChange={t.assigned_to === me || w.isOwner} onPick={(s) => void pick(t, s)} />
                          </td>
                          <td className="right nowrap">
                            {t.kind === 'addon' && stateOf(t) !== 'done' && ((!!t.assigned_by && t.assigned_by === me) || w.assignAnyone) && pageOn('/tasks#edit') && (
                              <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Edit task" aria-label="Edit task" onClick={() => setEditing(t)} style={{ marginRight: 6 }}>
                                <Pencil size={15} />
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
                )}
              />
            )}
          </div>

          {toReview.length > 0 && (
            <div className="panel">
              <div className="panel-bar">
                <b>Waiting for you to verify</b>
                <Link to="/tasks" className="link">
                  Review on Tasks →
                </Link>
              </div>
              <div className="link-rows" style={{ border: 0, borderRadius: 0 }}>
                {toReview.slice(0, 8).map((t) => (
                  <div key={t.id}>
                    <div className="lr-main">
                      <b>{t.title}</b>
                      <div className="lr-meta">
                        <span>{w.nameOf(t.assigned_to)}</span>
                        <span>{fmtDay(t.due_on)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="stack">
          <div className="card card-pad stack" style={{ gap: 12 }}>
            <b>Next 7 days</b>
            {byDay.length === 0 ? (
              <span className="muted small">Nothing scheduled.</span>
            ) : (
              byDay.map(([day, items]) => (
                <div key={day} className="day-group">
                  <div className="day-label">{day}</div>
                  {items.map((t) => (
                    <div key={t.id} className="day-item">
                      <ClipboardCheck size={14} className="muted" />
                      <span className="cell-clip">{t.title}</span>
                      {!mine && <span className="muted small nowrap">{w.nameOf(t.assigned_to)}</span>}
                    </div>
                  ))}
                </div>
              ))
            )}
            <Link to="/tasks" className="link small">
              Open tasks →
            </Link>
          </div>
        </div>
      </div>

      {editing && (
        <AddOnDrawer
          task={editing}
          onClose={() => setEditing(null)}
          onSaved={(m) => {
            setEditing(null)
            setNotice(m)
            load()
          }}
        />
      )}
      {panel && (
        <TaskPanel
          task={panel.task}
          mode={panel.mode}
          me={me ?? null}
          canManage={(!!panel.task.assigned_by && panel.task.assigned_by === me) || w.assignAnyone}
          nameOf={w.nameOf}
          kraCode={panel.task.kra_id ? kraCode.get(panel.task.kra_id) : undefined}
          onClose={() => setPanel(null)}
          onSaved={(m) => {
            setPanel(null)
            setNotice(m)
            load()
          }}
        />
      )}
    </>
  )
}
