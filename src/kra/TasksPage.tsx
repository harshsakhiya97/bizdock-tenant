import { useKept } from '@/lib/useKept'
import { MultiSelect } from '@/components/MultiSelect'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ClipboardCheck, Clock, Paperclip, Pencil, Plus, RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import { WhenCell } from '@/lib/when'
import { useAuth } from '@/auth/useAuth'
import { Avatar } from '@/components/Avatar'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Label, TextArea, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, Empty, PageHead, Paged, SearchInput, StatCard } from '@/components/ui'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { fmtDay, isOverdue, loadTasks, proofUrl, TASK_STATUS, today, uploadProof, type TaskStatus, type WorkTask } from './api'
import { useWork } from './useWork'

const daysAgo = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toLocaleDateString('en-CA')
}

/**
 * Tasks: tasks given by people (no automatic daily KRA tasks); older KRA tasks still show.
 * Done = proof submitted → the team lead verifies or sends it back. Only verified tasks count as evidence.
 */
export function TasksPage() {
  const tenant = useTenant()
  const w = useWork()
  const [rows, setRows] = useState<WorkTask[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string>()
  const [q, setQ] = useKept(`tasks.${tenant.id}.q`, '')
  // several can be ticked (none = all)
  // the KRA a task counts under ('none' = no KRA picked)
  const [kraF, setKraF] = useKept<string[]>(`tasks.${tenant.id}.kras`, [])
  const [status, setStatus] = useKept<string[]>(`tasks.${tenant.id}.statuses`, [])
  const [who, setWho] = useKept<string[]>(`tasks.${tenant.id}.whos`, [])
  const [addOn, setAddOn] = useState(false)
  // edit an add-on task (whoever can delete it: the person who gave it, or Owner / Admin / support)
  const [editing, setEditing] = useState<WorkTask | null>(null)
  const [done, setDone] = useState<WorkTask | null>(null)
  const [review, setReview] = useState<WorkTask | null>(null)
  // delete: the person who gave the task, or the Owner / Admin / support (who can give tasks to anyone)
  const [removing, setRemoving] = useState<WorkTask | null>(null)
  const [deleting, setDeleting] = useState(false)
  const canDelete = (t: WorkTask) => (!!t.assigned_by && t.assigned_by === w.me) || w.assignAnyone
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
  }, [tenant.id])
  useEffect(load, [load])

  // no automatic daily KRA tasks (Amiett): tasks are the ones people give

  const scopeIds = useMemo(() => new Set(w.scope.map((m) => m.id)), [w.scope])
  const mineOnly = !w.isOwner && !w.isLead && !w.inHr
  const visible = useMemo(() => (rows ?? []).filter((t) => scopeIds.has(t.assigned_to)), [rows, scopeIds])
  const kraById = useMemo(() => new Map(w.kras.map((k) => [k.id, k])), [w.kras])
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return visible.filter(
      (t) =>
        (!kraF.length || kraF.includes(t.kra_id ?? 'none')) &&
        (!status.length || status.some((x) => (x === 'overdue' ? isOverdue(t) : t.status === x))) &&
        (!who.length || who.includes(t.assigned_to)) &&
        (!s || `${t.title} ${w.nameOf(t.assigned_to)}`.toLowerCase().includes(s)),
    )
  }, [visible, q, kraF, status, who, w])
  const count = (s: TaskStatus) => visible.filter((t) => t.status === s).length
  const overdue = visible.filter(isOverdue).length
  const canReview = (t: WorkTask) => t.assigned_to !== w.me && (w.isOwner || (t.team_id ? w.myLed.includes(t.team_id) : w.isLead))

  return (
    <>
      <PageHead
        title={w.isOwner || w.inHr ? 'Tasks' : w.isLead ? 'Team Tasks' : 'My Tasks'}
        subtitle={
          w.isOwner || w.inHr
            ? 'Every task across all teams, given by people.'
            : w.isLead
              ? 'Tasks of everyone in your team. Review the proof they submit.'
              : 'Your tasks. Mark done with proof; your team lead verifies it.'
        }
        actions={
          <Button onClick={() => setAddOn(true)}>
            <Plus size={16} /> Add-on task
          </Button>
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
          hint={`${visible.filter((t) => t.kra_id).length} under a KRA`}
        />
        <StatCard icon={Clock} tone="danger" value={overdue + count('sent_back')} label="Overdue / sent back" onClick={() => setStatus(['overdue', 'sent_back'])} />
        <StatCard icon={CheckCircle2} tone="success" value={count('verified') + count('submitted')} label="Done" hint="count in the scorecard" onClick={() => setStatus(['verified', 'submitted'])} />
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
              options={[...Object.entries(TASK_STATUS).map(([value, s]) => ({ value, label: s.label })), { value: 'overdue', label: 'Overdue' }]}
            />
          </div>
          {!mineOnly && (
            <div style={{ width: 200 }}>
              <MultiSelect value={who} onChange={setWho} placeholder="Everyone" noun="people" options={w.scope.map((m) => ({ value: m.id, label: m.name }))} />
            </div>
          )}
          {!!(q || kraF.length || status.length || who.length) && (
            <button
              type="button"
              className="clear-btn"
              onClick={() => {
                setQ('')
                setKraF([])
                setStatus([])
                setWho([])
              }}
            >
              Reset
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={load} title="Refresh" aria-label="Refresh" style={{ marginLeft: 'auto' }}>
            <RefreshCw size={14} />
          </button>
        </div>
        {!rows ? (
          <div className="empty">Loading…</div>
        ) : !shown.length ? (
          <Empty icon={ClipboardCheck}>{visible.length ? 'No tasks for these filters.' : 'No tasks yet. KRA tasks appear here once people have a designation with KRAs (Teams → designation).'}</Empty>
        ) : (
          <Paged rows={shown} reset={[q, kraF, status, who]}>
            {(paged) => (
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
                    {paged.map((t) => {
                      const late = isOverdue(t)
                      const mine = t.assigned_to === w.me
                      return (
                        <tr key={t.id} className={late ? 'is-overdue' : undefined}>
                          <td className="nowrap small">
                            <WhenCell at={t.created_at} />
                          </td>
                          <td>
                            <b>{t.title}</b>
                            {(t.proof_value || t.proof_file_name) && t.status !== 'open' && <div className="muted small">📎 {[t.proof_file_name, t.proof_value].filter(Boolean).join(' · ')}</div>}
                            {t.status === 'sent_back' && t.review_note && <div className="danger-text small">↩ {t.review_note}</div>}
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
                            <span className={`badge ${late ? 'badge-danger' : TASK_STATUS[t.status].badge}`}>
                              {late ? (t.status === 'sent_back' ? 'Sent back · overdue' : 'Overdue') : TASK_STATUS[t.status].label}
                            </span>
                          </td>
                          <td className="right nowrap">
                            {t.status === 'submitted' && canReview(t) ? (
                              <Button size="sm" onClick={() => setReview(t)}>
                                Review proof
                              </Button>
                            ) : (t.status === 'open' || t.status === 'sent_back') && (mine || w.isOwner) ? (
                              <Button size="sm" variant="outline" onClick={() => setDone(t)}>
                                Mark done
                              </Button>
                            ) : t.status === 'verified' || t.status === 'submitted' ? (
                              <Button size="sm" variant="ghost" onClick={() => setReview(t)}>
                                View proof
                              </Button>
                            ) : null}
                            {canDelete(t) && t.kind === 'addon' && t.status !== 'verified' && (
                              <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Edit task" aria-label="Edit task" onClick={() => setEditing(t)} style={{ marginLeft: 6 }}>
                                <Pencil size={15} />
                              </button>
                            )}
                            {canDelete(t) && (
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
            )}
          </Paged>
        )}
      </section>

      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        busy={deleting}
        title="Delete this task?"
        message={removing ? `“${removing.title}” for ${w.nameOf(removing.assigned_to)} is deleted, with any proof submitted on it. This can’t be undone.` : ''}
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
      {done && (
        <DoneDrawer
          task={done}
          kraCode={done.kra_id ? kraById.get(done.kra_id)?.code : undefined}
          onClose={() => setDone(null)}
          onSaved={(m) => {
            setDone(null)
            setNotice(m)
            load()
          }}
        />
      )}
      {review && (
        <ReviewDrawer
          task={review}
          canReview={review.status === 'submitted' && canReview(review)}
          name={w.nameOf(review.assigned_to)}
          onClose={() => setReview(null)}
          onSaved={(m) => {
            setReview(null)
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
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((d) => ({ ...d, [k]: v }))
  const myTeams = w.me ? w.teamsOf(w.me) : []
  // the assignee's KRAs (their role's list in force today): the task counts under the one picked
  const theirKras = w.krasOf(f.to)
  async function save() {
    if (!f.title.trim()) return setError('Write the task.')
    if (!f.to) return setError('Pick who it is for.')
    setBusy(true)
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
      setBusy(false)
      if (e) return setError(e.message)
      return onSaved(`Task “${f.title.trim()}” updated.`)
    }
    const { error: e } = await db()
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
    setBusy(false)
    if (e) return setError(e.message)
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
    </Drawer>
  )
}

export function DoneDrawer({ task, kraCode, onClose, onSaved }: { task: WorkTask; kraCode?: string; onClose: () => void; onSaved: (m: string) => void }) {
  const tenant = useTenant()
  const [link, setLink] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function save() {
    const url = link.trim()
    if (url && !/^https?:\/\//i.test(url)) return setError('The link should start with https://')
    setBusy(true)
    setError(null)
    try {
      const path = file ? await uploadProof(tenant.id, task.id, file) : null
      const { error: e } = await db()
        .from('work_tasks')
        .update({
          status: 'verified',
          proof_type: path ? 'file' : url ? 'link' : note.trim() ? 'note' : null,
          proof_value: url || null,
          proof_file: path,
          proof_file_name: file?.name ?? null,
          proof_note: note.trim() || null,
          submitted_at: new Date().toISOString(),
          review_note: null,
        })
        .eq('id', task.id)
      if (e) throw e
      onSaved('Marked done.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Drawer
      open
      onClose={onClose}
      title="Mark task done"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={() => void save()} disabled={busy}>
              <CheckCircle2 size={14} /> {busy ? 'Saving…' : 'Mark done'}
            </Button>
          </div>
        </>
      }
    >
      <div className="kra-taskhead">
        <b>{task.title}</b>
        <span>
          {kraCode ? `Counts under ${kraCode}` : 'Task'} · due {fmtDay(task.due_on)}
        </span>
      </div>
      {task.status === 'sent_back' && task.review_note && <div className="alert alert-error">Sent back: {task.review_note}</div>}
      <FormSection title="Proof" description="Optional: a link, file or note to show the work.">
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="pf-f">File</Label>
            <label className="kra-file">
              <input id="pf-f" type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              <Paperclip size={15} />
              <span>{file ? `${file.name} · ${Math.max(1, Math.round(file.size / 1024))} KB` : 'Attach a screenshot, PDF, video… (up to 25 MB)'}</span>
            </label>
          </div>
          <div className="span-2">
            <Label htmlFor="pf-v">Link</Label>
            <TextInput id="pf-v" value={link} placeholder="https://… published post, Drive file, sheet" onChange={(e) => setLink(e.target.value)} />
          </div>
          <div className="span-2">
            <Label htmlFor="pf-n">Note for team lead</Label>
            <TextArea id="pf-n" rows={2} value={note} placeholder="e.g. 2 shorts posted, 4 groups covered" onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
      </FormSection>
    </Drawer>
  )
}

function ReviewDrawer({ task, canReview, name, onClose, onSaved }: { task: WorkTask; canReview: boolean; name: string; onClose: () => void; onSaved: (m: string) => void }) {
  const { membership } = useAuth()
  const [why, setWhy] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function decide(ok: boolean) {
    if (!ok && !why.trim()) return setError('Say why it is sent back.')
    const { error: e } = await db()
      .from('work_tasks')
      .update({ status: ok ? 'verified' : 'sent_back', reviewed_by: membership?.id ?? null, reviewed_at: new Date().toISOString(), review_note: ok ? null : why.trim() })
      .eq('id', task.id)
    if (e) return setError(e.message)
    onSaved(ok ? `Verified · counts for ${name}.` : `Sent back to ${name}.`)
  }
  const link = task.proof_value && /^https?:\/\//.test(task.proof_value)
  const [fileUrl, setFileUrl] = useState<string | null>(null)
  useEffect(() => {
    if (task.proof_file) void proofUrl(task.proof_file).then(setFileUrl, () => setFileUrl(null))
  }, [task.proof_file])
  return (
    <Drawer
      open
      onClose={onClose}
      title={canReview ? 'Review task' : 'Task proof'}
      footer={
        canReview ? (
          <>
            <Button variant="outline" onClick={() => void decide(false)}>
              <RotateCcw size={14} /> Send back
            </Button>
            <div className="foot-end">
              {error && <p className="err-text">{error}</p>}
              <Button onClick={() => void decide(true)}>
                <CheckCircle2 size={14} /> Verify
              </Button>
            </div>
          </>
        ) : (
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      <div className="kra-taskhead">
        <b>{task.title}</b>
        <span>
          {name} · due {fmtDay(task.due_on)} · <span className={`badge ${TASK_STATUS[task.status].badge}`}>{TASK_STATUS[task.status].label}</span>
        </span>
      </div>
      <FormSection title="Proof">
        {task.proof_file && (
          <div className="kra-proof">
            <Paperclip size={14} />{' '}
            {fileUrl ? (
              <a href={fileUrl} target="_blank" rel="noreferrer">
                {task.proof_file_name ?? 'File'}
              </a>
            ) : (
              (task.proof_file_name ?? 'File')
            )}
          </div>
        )}
        {(task.proof_value || !task.proof_file) && (
          <div className="kra-proof">
            {link ? (
              <a href={task.proof_value!} target="_blank" rel="noreferrer">
                {task.proof_value}
              </a>
            ) : (
              task.proof_value || <span className="muted">No proof attached</span>
            )}
          </div>
        )}
        {task.proof_note && <p className="small">{task.proof_note}</p>}
      </FormSection>
      {canReview && (
        <FormSection title="If sending back">
          <TextInput value={why} placeholder="e.g. Proof missing for 2 groups" onChange={(e) => setWhy(e.target.value)} />
        </FormSection>
      )}
    </Drawer>
  )
}
