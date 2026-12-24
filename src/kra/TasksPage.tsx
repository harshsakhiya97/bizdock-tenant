import { useKept } from '@/lib/useKept'
import { MultiSelect } from '@/components/MultiSelect'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ClipboardCheck, Clock, Columns3, List, Loader, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { WhenCell } from '@/lib/when'
import { useAuth } from '@/auth/useAuth'
import { Avatar } from '@/components/Avatar'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Label, TextArea, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, Empty, PageHead, SearchInput, StatCard } from '@/components/ui'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { Kanban } from '@/components/Kanban'
import { cn } from '@/lib/cn'
import { fmtDay, isOverdue, loadTasks, today, type WorkTask } from './api'
import { AttachFields, DueDateGroups, emptyLink, ExtrasIcons, linksError, loadTaskExtras, OverdueTag, saveAttachments, setTaskState, STATE, stateOf, StatusSelect, TaskPanel, type Extras, type NewLink, type TaskState } from './taskParts'
import { useWork } from './useWork'

const daysAgo = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toLocaleDateString('en-CA')
}

/**
 * Tasks: tasks given by people (no automatic daily KRA tasks); older KRA tasks still show.
 * Status New → In process → Done (a dropdown, or drag on the Board); Overdue is a tag. Each task has files, links and comments.
 */
export function TasksPage() {
  const tenant = useTenant()
  const w = useWork()
  const [rows, setRows] = useState<WorkTask[] | null>(null)
  const [extras, setExtras] = useState<Extras>()
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string>()
  const [q, setQ] = useKept(`tasks.${tenant.id}.q`, '')
  // several can be ticked (none = all)
  // the KRA a task counts under ('none' = no KRA picked)
  const [kraF, setKraF] = useKept<string[]>(`tasks.${tenant.id}.kras`, [])
  const [status, setStatus] = useKept<string[]>(`tasks.${tenant.id}.states`, [])
  // the people filter: starts on the person logged in (null = not changed yet); none ticked = everyone
  const [whoPicked, setWho] = useKept<string[] | null>(`tasks.${tenant.id}.whoSel`, null)
  // only the tasks I gave (to anyone, also outside my team)
  const [byMe, setByMe] = useKept(`tasks.${tenant.id}.byMe`, false)
  const [view, setView] = useKept<'list' | 'board'>(`tasks.${tenant.id}.view`, 'list')
  const [addOn, setAddOn] = useState(false)
  // edit an add-on task (whoever can delete it: the person who gave it, or Owner / Admin / support)
  const [editing, setEditing] = useState<WorkTask | null>(null)
  // the task panel: files, links, comments ('done' = Done was picked: Save marks it done)
  const [panel, setPanel] = useState<{ task: WorkTask; mode: 'view' | 'done' } | null>(null)
  // delete: the person who gave the task, or the Owner / Admin / support (who can give tasks to anyone)
  const [removing, setRemoving] = useState<WorkTask | null>(null)
  const [deleting, setDeleting] = useState(false)
  const canDelete = (t: WorkTask) => (!!t.assigned_by && t.assigned_by === w.me) || w.assignAnyone
  // the team's access can turn off giving / editing / deleting tasks (Team Members → team → Access → Tasks)
  const { pageOn } = useAuth()
  const canGive = pageOn('/tasks#add')
  const canEditT = (t: WorkTask) => canDelete(t) && pageOn('/tasks#edit')
  const canDeleteT = (t: WorkTask) => canDelete(t) && pageOn('/tasks#delete')
  // the person doing it, or the Owner (as before)
  const canChange = (t: WorkTask) => t.assigned_to === w.me || w.isOwner
  async function removeTask() {
    if (!removing) return
    setDeleting(true)
    const { error: e } = await db().from('work_tasks').delete().eq('id', removing.id)
    setDeleting(false)
    if (e) return setError(e.message)
    setNotice(`Task “${removing.title}” deleted.`)
    setRemoving(null)
    load()
  }

  const load = useCallback(() => {
    setError(null)
    loadTasks(tenant.id, daysAgo(31))
      .then(setRows)
      .catch((e: Error) => {
        setError(e.message)
        setRows([])
      })
    loadTaskExtras(tenant.id).then(setExtras, () => undefined)
  }, [tenant.id])
  useEffect(load, [load])

  // no automatic daily KRA tasks (Amiett): tasks are the ones people give

  const scopeIds = useMemo(() => new Set(w.taskScope.map((m) => m.id)), [w.taskScope])
  // (with Assigned by me on, the default is everyone you gave tasks to)
  const who = useMemo(() => whoPicked ?? (w.me && !byMe ? [w.me] : []), [whoPicked, w.me, byMe])
  const mineOnly = !w.isOwner && !w.isLead && !byMe
  const visible = useMemo(
    () => (rows ?? []).filter((t) => (byMe ? !!w.me && t.assigned_by === w.me : scopeIds.has(t.assigned_to))),
    [rows, scopeIds, byMe, w.me],
  )
  const kraById = useMemo(() => new Map(w.kras.map((k) => [k.id, k])), [w.kras])
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return visible.filter(
      (t) =>
        (!kraF.length || kraF.includes(t.kra_id ?? 'none')) &&
        (!status.length || status.some((x) => (x === 'overdue' ? isOverdue(t) : stateOf(t) === x))) &&
        (!who.length || who.includes(t.assigned_to)) &&
        (!s || `${t.title} ${w.nameOf(t.assigned_to)}`.toLowerCase().includes(s)),
    )
  }, [visible, q, kraF, status, who, w])
  const count = (s: TaskState) => visible.filter((t) => stateOf(t) === s).length
  const overdue = visible.filter(isOverdue).length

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

  const table = (list: WorkTask[]) => (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Assigned on</th>
            <th>Task</th>
            <th>KRA</th>
            {!mineOnly && <th>Assigned to</th>}
            <th>Given by</th>
            <th>Team</th>
            <th>Due</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {list.map((t) => {
            const late = isOverdue(t)
            return (
              <tr key={t.id} className={late ? 'is-overdue' : undefined}>
                <td className="nowrap small">
                  <WhenCell at={t.created_at} />
                </td>
                <td>
                  <button type="button" className="task-title-btn" onClick={() => setPanel({ task: t, mode: 'view' })}>
                    <b>{t.title}</b>
                  </button>
                  <OverdueTag task={t} />
                  <ExtrasIcons task={t} extras={extras} />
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
                {!mineOnly && (
                  <td className="nowrap">
                    <div className="row" style={{ gap: 6 }}>
                      <Avatar name={w.nameOf(t.assigned_to)} size={24} />
                      {w.nameOf(t.assigned_to)}
                    </div>
                  </td>
                )}
                <td className="small">{t.kind === 'kra' ? <span className="muted">KRA · auto</span> : w.nameOf(t.assigned_by)}</td>
                <td className="small">{t.team_id ? w.teamName.get(t.team_id) : '—'}</td>
                <td className={`nowrap small${late ? ' danger-text' : ''}`}>{t.due_on === today() ? 'Today' : fmtDay(t.due_on)}</td>
                <td>
                  <StatusSelect task={t} canChange={canChange(t)} onPick={(s) => void pick(t, s)} />
                </td>
                <td className="right nowrap">
                  {canEditT(t) && t.kind === 'addon' && stateOf(t) !== 'done' && (
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Edit task" aria-label="Edit task" onClick={() => setEditing(t)} style={{ marginLeft: 6 }}>
                      <Pencil size={15} />
                    </button>
                  )}
                  {canDeleteT(t) && (
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Delete task" aria-label="Delete task" onClick={() => setRemoving(t)} style={{ marginLeft: 6 }}>
                      <Trash2 size={15} />
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )

  return (
    <>
      <PageHead
        title={w.isOwner ? 'Tasks' : w.isLead ? 'Team Tasks' : 'My Tasks'}
        subtitle={
          byMe
            ? 'Tasks you gave, to anyone.'
            : w.isOwner
              ? 'Every task across all teams, given by people.'
              : w.isLead
                ? 'Tasks of everyone in your team and the teams under it.'
                : 'Your tasks. Change the status as you go: New → In process → Done.'
        }
        actions={
          canGive ? (
            <Button onClick={() => setAddOn(true)}>
              <Plus size={16} /> Add-on task
            </Button>
          ) : undefined
        }
      />
      {(error || w.error) && <div className="alert alert-error">{error || w.error}</div>}
      <Flash msg={notice} dep={notice} />
      <div className="stat-grid">
        <StatCard
          icon={ClipboardCheck}
          tone="brand"
          value={visible.length}
          label="Tasks · last 31 days"
          hint={`${count('new')} new · ${visible.filter((t) => t.kra_id).length} under a KRA`}
          onClick={() => setStatus([])}
        />
        <StatCard icon={Clock} tone="danger" value={overdue} label="Overdue" hint="past the due date, not done" onClick={() => setStatus(['overdue'])} />
        <StatCard icon={Loader} tone="info" value={count('in_progress')} label="In process" onClick={() => setStatus(['in_progress'])} />
        <StatCard icon={CheckCircle2} tone="success" value={count('done')} label="Done" hint="count in the scorecard" onClick={() => setStatus(['done'])} />
      </div>
      <section className="panel">
        <div className="panel-filters">
          <SearchInput placeholder="Task or person" value={q} onChange={setQ} width={220} />
          <div style={{ width: 240 }}>
            <MultiSelect
              value={kraF}
              onChange={setKraF}
              placeholder="All KRAs"
              noun="KRAs"
              options={[
                ...[...new Map(visible.filter((t) => t.kra_id && kraById.has(t.kra_id)).map((t) => [t.kra_id!, kraById.get(t.kra_id!)!])).values()]
                  .sort((a, b) => a.code.localeCompare(b.code))
                  .map((k) => ({ value: k.id, label: `${k.code} · ${k.name}` })),
                { value: 'none', label: 'No KRA' },
              ]}
            />
          </div>
          <div style={{ width: 180 }}>
            <MultiSelect
              value={status}
              onChange={setStatus}
              placeholder="Any status"
              noun="statuses"
              options={[...(['new', 'in_progress', 'done'] as TaskState[]).map((s) => ({ value: s, label: STATE[s].label })), { value: 'overdue', label: 'Overdue' }]}
            />
          </div>
          {!mineOnly && (
            <div style={{ width: 200 }}>
              <MultiSelect
                value={who}
                onChange={setWho}
                placeholder="Everyone"
                noun="people"
                options={(byMe ? (w.members ?? []).filter((m) => visible.some((t) => t.assigned_to === m.id)) : w.taskScope).map((m) => ({ value: m.id, label: m.name }))}
              />
            </div>
          )}
          <label className={cn('tgl', byMe && 'is-on')} title="Only the tasks you gave">
            <input type="checkbox" role="switch" checked={byMe} onChange={(e) => setByMe(e.target.checked)} aria-label="Assigned by me" />
            <span className="tgl-track" aria-hidden="true">
              <span className="tgl-knob" />
            </span>
            Assigned by me
          </label>
          {!!(q || kraF.length || status.length || whoPicked !== null) && (
            <button
              type="button"
              className="clear-btn"
              onClick={() => {
                setQ('')
                setKraF([])
                setStatus([])
                setWho(null)
              }}
            >
              Reset
            </button>
          )}
          <div className="seg seg-sm" role="group" aria-label="View" style={{ marginLeft: 'auto' }}>
            <button type="button" className={view === 'list' ? 'is-active' : undefined} onClick={() => setView('list')}>
              <List size={14} /> List
            </button>
            <button type="button" className={view === 'board' ? 'is-active' : undefined} onClick={() => setView('board')}>
              <Columns3 size={14} /> Board
            </button>
          </div>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={load} title="Refresh" aria-label="Refresh">
            <RefreshCw size={14} />
          </button>
        </div>
        {!rows ? (
          <div className="empty">Loading…</div>
        ) : !shown.length ? (
          <Empty icon={ClipboardCheck}>{visible.length ? 'No tasks for these filters.' : byMe ? 'You haven’t given any task in the last 31 days.' : 'No tasks yet.'}</Empty>
        ) : view === 'board' ? (
          <Kanban
            cols={(['new', 'in_progress', 'done'] as TaskState[]).map((s) => ({ key: s, label: STATE[s].label, color: STATE[s].color }))}
            items={shown}
            keyOf={(t) => t.id}
            colOf={(t) => stateOf(t)}
            sortIn={(_, a, b) => a.due_on.localeCompare(b.due_on) || a.created_at.localeCompare(b.created_at)}
            canDrop={(t) => canChange(t)}
            onDrop={(t, to) => void pick(t, to as TaskState)}
            onOpen={(t) => setPanel({ task: t, mode: 'view' })}
            emptyText="No tasks"
            card={(t) => (
              <>
                <b>
                  {t.title}
                  <OverdueTag task={t} />
                </b>
                <small className={`muted${isOverdue(t) ? ' danger-text' : ''}`}>
                  {w.nameOf(t.assigned_to)} · due {t.due_on === today() ? 'today' : fmtDay(t.due_on)}
                  {t.kra_id && kraById.get(t.kra_id) ? ` · ${kraById.get(t.kra_id)!.code}` : ''}
                </small>
                <ExtrasIcons task={t} extras={extras} />
              </>
            )}
          />
        ) : (
          <DueDateGroups tasks={shown} render={table} />
        )}
      </section>

      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        busy={deleting}
        title="Delete this task?"
        message={removing ? `“${removing.title}” for ${w.nameOf(removing.assigned_to)} is deleted, with its files, links and comments. This can’t be undone.` : ''}
        confirmLabel="Delete"
        onConfirm={() => void removeTask()}
        onCancel={() => setRemoving(null)}
      />
      {addOn && (
        <AddOnDrawer
          onClose={() => setAddOn(false)}
          onSaved={(m) => {
            setAddOn(false)
            setNotice(m)
            load()
          }}
        />
      )}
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
          me={w.me ?? null}
          canManage={canDelete(panel.task)}
          nameOf={w.nameOf}
          kraCode={panel.task.kra_id ? kraById.get(panel.task.kra_id)?.code : undefined}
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

/** New add-on task, or (task given) edit one: what, for whom, KRA, due date, priority */
export function AddOnDrawer({ task, onClose, onSaved }: { task?: WorkTask; onClose: () => void; onSaved: (m: string) => void }) {
  const tenant = useTenant()
  const { membership } = useAuth()
  const w = useWork()
  const [f, setF] = useState({
    title: task?.title ?? '',
    to: (task?.assigned_to ?? '') as string,
    kra: (task?.kra_id ?? '') as string,
    due: task?.due_on ?? today(),
    priority: (task?.priority ?? 'normal') as string,
    note: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // files and links given with the task (more can be added later in the task panel)
  const [files, setFiles] = useState<File[]>([])
  const [links, setLinks] = useState<NewLink[]>([emptyLink()])
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((d) => ({ ...d, [k]: v }))
  const myTeams = w.me ? w.teamsOf(w.me) : []
  // the assignee's KRAs (their role's list in force today): the task counts under the one picked
  const theirKras = w.krasOf(f.to)
  async function save() {
    if (!f.title.trim()) return setError('Write the task.')
    if (!f.to) return setError('Pick who it is for.')
    const le = linksError(links)
    if (le) return setError(le)
    setBusy(true)
    setError(null)
    const team = w.isOwner ? w.homeTeam(f.to) : (w.teamsOf(f.to).find((t) => myTeams.includes(t)) ?? null)
    if (task) {
      const { error: e } = await db()
        .from('work_tasks')
        .update({
          title: f.title.trim() + (f.note.trim() ? ` — ${f.note.trim()}` : ''),
          kra_id: f.kra || null,
          ...(f.to !== task.assigned_to ? { assigned_to: f.to, team_id: team } : {}),
          due_on: f.due || task.due_on,
          priority: f.priority,
        })
        .eq('id', task.id)
      if (e) {
        setBusy(false)
        return setError(e.message)
      }
      try {
        await saveAttachments(tenant.id, task.id, membership?.id ?? null, files, links)
      } catch (x) {
        setBusy(false)
        return setError((x as Error).message)
      }
      setBusy(false)
      return onSaved(`Task “${f.title.trim()}” updated.`)
    }
    const { data: made, error: e } = await db()
      .from('work_tasks')
      .insert({
        tenant_id: tenant.id,
        title: f.title.trim() + (f.note.trim() ? ` — ${f.note.trim()}` : ''),
        kind: 'addon',
        kra_id: f.kra || null,
        team_id: team,
        assigned_to: f.to,
        assigned_by: membership?.id ?? null,
        due_on: f.due || today(),
        priority: f.priority,
      })
      .select('id')
      .single()
    if (e || !made) {
      setBusy(false)
      return setError(e?.message ?? 'Could not save the task.')
    }
    try {
      await saveAttachments(tenant.id, (made as { id: string }).id, membership?.id ?? null, files, links)
    } catch (x) {
      setBusy(false)
      return setError(`Task given, but: ${(x as Error).message}`)
    }
    setBusy(false)
    onSaved(`Task given to ${w.nameOf(f.to)}.`)
  }
  return (
    <Drawer
      open
      onClose={onClose}
      title={task ? 'Edit task' : 'New add-on task'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={() => void save()} disabled={busy}>
              {busy ? 'Saving…' : task ? 'Save changes' : 'Assign task'}
            </Button>
          </div>
        </>
      }
    >
      <p className="muted small" style={{ marginTop: 0 }}>
        {w.assignAllTeams
          ? 'You can give a task to anyone in any team.'
          : myTeams.length
            ? `You can give tasks to yourself and people in ${myTeams.map((t) => w.teamName.get(t)).join(', ')}.`
            : 'You are not in a team yet, so you can only give tasks to yourself.'}
      </p>
      <FormSection title="Task">
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="ao-t" required>
              Task
            </Label>
            <TextInput id="ao-t" value={f.title} placeholder="e.g. Share webinar clips with the editing team" onChange={(e) => set('title', e.target.value)} />
          </div>
          <div className="span-2">
            <Label htmlFor="ao-to" required>
              Assign to
            </Label>
            <SearchSelect
              id="ao-to"
              value={f.to || null}
              onChange={(v) => setF((d) => ({ ...d, to: v ?? '', kra: '' }))}
              placeholder="Search a team member"
              options={(w.assignable.length ? w.assignable : (w.members ?? []).filter((m) => m.id === w.me)).map((m) => ({ value: m.id, label: m.name }))}
            />
          </div>
          <div className="span-2">
            <Label htmlFor="ao-k">Counts under KRA</Label>
            <SearchSelect
              id="ao-k"
              value={f.kra || null}
              onChange={(v) => set('kra', v ?? '')}
              disabled={!f.to || !theirKras.length}
              placeholder={!f.to ? 'Pick the person first' : theirKras.length ? 'Optional · pick a KRA' : 'No KRAs for their team yet'}
              options={theirKras.map((k) => ({ value: k.id, label: `${k.code} · ${k.name}` }))}
            />
          </div>
          <div>
            <Label htmlFor="ao-d">Due</Label>
            <TextInput id="ao-d" type="date" value={f.due} onChange={(e) => set('due', e.target.value)} />
          </div>
          <div>
            <Label htmlFor="ao-p">Priority</Label>
            <SearchSelect
              id="ao-p"
              value={f.priority}
              onChange={(v) => set('priority', v ?? 'normal')}
              options={[
                { value: 'normal', label: 'Normal' },
                { value: 'high', label: 'High' },
                { value: 'urgent', label: 'Urgent' },
              ]}
            />
          </div>
          <div className="span-2">
            <Label htmlFor="ao-n">Notes</Label>
            <TextArea id="ao-n" rows={2} value={f.note} onChange={(e) => set('note', e.target.value)} />
          </div>
        </div>
      </FormSection>
      <AttachFields files={files} setFiles={setFiles} links={links} setLinks={setLinks} idp="ao" onError={setError} />
    </Drawer>
  )
}
