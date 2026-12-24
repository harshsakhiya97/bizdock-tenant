import { fetchAll } from '@/lib/fetchAll'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronDown, ExternalLink, Link2, MessageSquare, Paperclip, Plus, Trash2, X } from 'lucide-react'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Label, TextArea, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal } from '@/components/ui'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { fmtDay, isOverdue, proofUrl, today, uploadProof, type WorkTask } from './api'

/** A task's status as people see it: New, In process or Done (Overdue is a tag, not a status). */
export type TaskState = 'new' | 'in_progress' | 'done'
export const stateOf = (t: Pick<WorkTask, 'status'>): TaskState =>
  t.status === 'in_progress' ? 'in_progress' : t.status === 'verified' || t.status === 'submitted' ? 'done' : 'new'
export const STATE: Record<TaskState, { label: string; badge: string; color: string }> = {
  new: { label: 'New', badge: 'badge-warning', color: '#f59e0b' },
  in_progress: { label: 'In process', badge: 'badge-info', color: '#3b82f6' },
  done: { label: 'Done', badge: 'badge-success', color: '#16a34a' },
}
const STATES: TaskState[] = ['new', 'in_progress', 'done']

/** New / In process (Done goes through the task panel) */
export async function setTaskState(id: string, s: Exclude<TaskState, 'done'>) {
  const { error } = await db()
    .from('work_tasks')
    .update({ status: s === 'new' ? 'open' : 'in_progress', submitted_at: null })
    .eq('id', id)
  if (error) throw new Error(error.message)
}

/** the red "Overdue" tag after a task's title */
export function OverdueTag({ task }: { task: Pick<WorkTask, 'status' | 'due_on'> }) {
  return isOverdue(task) ? (
    <span className="badge badge-danger" style={{ marginLeft: 6 }}>
      Overdue
    </span>
  ) : null
}

/** the status column: a dropdown for whoever may change it, else the status */
export function StatusSelect({ task, canChange, onPick }: { task: WorkTask; canChange: boolean; onPick: (s: TaskState) => void }) {
  const s = stateOf(task)
  if (!canChange) return <span className={`badge ${STATE[s].badge}`}>{STATE[s].label}</span>
  return (
    <div style={{ width: 140 }} onClick={(e) => e.stopPropagation()}>
      <SearchSelect
        value={s}
        onChange={(v) => v && v !== s && onPick(v as TaskState)}
        options={STATES.map((x) => ({ value: x, label: STATE[x].label }))}
        className="input-sm"
        ariaLabel="Status"
      />
    </div>
  )
}

/** how many files / links / comments each task has (small icons in the lists) */
export type Extras = Map<string, { files: number; links: number; comments: number }>
export async function loadTaskExtras(tenantId: string): Promise<Extras> {
  // every row, past the 1,000-rows-per-request cap
  const all = (table: string) =>
    fetchAll(() => db().from(table).select('id, task_id').eq('tenant_id', tenantId).order('id') as never).then((data) => ({ data: data as { task_id: string }[] }))
  const [f, l, c] = await Promise.all([all('work_task_files'), all('work_task_links'), all('work_task_comments')])
  const m: Extras = new Map()
  const bump = (rows: { task_id: string }[] | null, k: 'files' | 'links' | 'comments') => {
    for (const r of rows ?? []) {
      const x = m.get(r.task_id) ?? { files: 0, links: 0, comments: 0 }
      x[k]++
      m.set(r.task_id, x)
    }
  }
  bump(f.data as { task_id: string }[] | null, 'files')
  bump(l.data as { task_id: string }[] | null, 'links')
  bump(c.data as { task_id: string }[] | null, 'comments')
  return m
}
export function ExtrasIcons({ task, extras }: { task: WorkTask; extras?: Extras }) {
  const x = extras?.get(task.id)
  const files = (x?.files ?? 0) + (task.proof_file ? 1 : 0)
  const links = (x?.links ?? 0) + (task.proof_value && /^https?:\/\//i.test(task.proof_value) ? 1 : 0)
  const comments = x?.comments ?? 0
  if (!files && !links && !comments) return null
  return (
    <div className="muted small row" style={{ gap: 10, marginTop: 2 }}>
      {!!files && (
        <span title="Files">
          <Paperclip size={12} /> {files}
        </span>
      )}
      {!!links && (
        <span title="Links">
          <Link2 size={12} /> {links}
        </span>
      )}
      {!!comments && (
        <span title="Comments">
          <MessageSquare size={12} /> {comments}
        </span>
      )}
    </div>
  )
}

// ---------- files & links picked in a form, saved with the task ----------
export type NewLink = { title: string; url: string }
export const emptyLink = (): NewLink => ({ title: '', url: '' })

export function linksError(links: NewLink[]) {
  for (const l of links) {
    const url = l.url.trim()
    if (!url && !l.title.trim()) continue
    if (!url) return `Add the link for “${l.title.trim()}”.`
    if (!/^https?:\/\//i.test(url)) return 'A link should start with https://'
  }
  return null
}

/** uploads the picked files and saves the filled links on a task */
export async function saveAttachments(tenantId: string, taskId: string, me: string | null, files: File[], links: NewLink[]) {
  for (const f of files) {
    const path = await uploadProof(tenantId, taskId, f)
    const { error } = await db().from('work_task_files').insert({ tenant_id: tenantId, task_id: taskId, path, name: f.name, size: f.size, added_by: me })
    if (error) throw new Error(error.message)
  }
  const rows = links
    .filter((l) => l.url.trim())
    .map((l) => ({ tenant_id: tenantId, task_id: taskId, title: l.title.trim() || null, url: l.url.trim(), added_by: me }))
  if (rows.length) {
    const { error } = await db().from('work_task_links').insert(rows)
    if (error) throw new Error(error.message)
  }
}

/** Files (several, picked any number of times) and links (title + link, "Add more") */
export function AttachFields({
  files,
  setFiles,
  links,
  setLinks,
  idp = 'att',
  onError,
}: {
  files: File[]
  setFiles: (f: File[]) => void
  links: NewLink[]
  setLinks: (l: NewLink[]) => void
  idp?: string
  /** a file over 25 MB was left out */
  onError?: (msg: string) => void
}) {
  const setLink = (i: number, k: keyof NewLink, v: string) => setLinks(links.map((l, j) => (j === i ? { ...l, [k]: v } : l)))
  return (
    <>
      <FormSection title="Files">
        <label className="kra-file">
          <input
            id={`${idp}-f`}
            type="file"
            multiple
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? [])
              const big = picked.find((f) => f.size > 25 * 1024 * 1024)
              if (big) onError?.(`${big.name} is over 25 MB: share a Drive link instead.`)
              setFiles([...files, ...picked.filter((f) => f.size <= 25 * 1024 * 1024)])
              e.target.value = ''
            }}
          />
          <Paperclip size={15} />
          <span>Add files (screenshots, PDFs, videos… up to 25 MB each)</span>
        </label>
        {!!files.length && (
          <div className="stack" style={{ gap: 4, marginTop: 8 }}>
            {files.map((f, i) => (
              <div key={`${f.name}-${i}`} className="kra-proof row" style={{ justifyContent: 'space-between' }}>
                <span className="cell-clip">
                  <Paperclip size={13} /> {f.name} <span className="muted small">· {Math.max(1, Math.round(f.size / 1024))} KB</span>
                </span>
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </FormSection>
      <FormSection title="Links">
        <div className="stack" style={{ gap: 8 }}>
          {links.map((l, i) => (
            <div key={i} className="row" style={{ gap: 8, flexWrap: 'nowrap', alignItems: 'flex-end' }}>
              <div style={{ flex: '0 0 38%' }}>
                {i === 0 && <Label htmlFor={`${idp}-lt-${i}`}>Title</Label>}
                <TextInput id={`${idp}-lt-${i}`} value={l.title} placeholder="e.g. Final video" onChange={(e) => setLink(i, 'title', e.target.value)} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                {i === 0 && <Label htmlFor={`${idp}-lu-${i}`}>Link</Label>}
                <TextInput id={`${idp}-lu-${i}`} value={l.url} placeholder="https://…" onChange={(e) => setLink(i, 'url', e.target.value)} />
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                aria-label="Remove this link"
                onClick={() => setLinks(links.length > 1 ? links.filter((_, j) => j !== i) : [emptyLink()])}
                style={{ marginBottom: 4 }}
              >
                <X size={14} />
              </button>
            </div>
          ))}
          <div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLinks([...links, emptyLink()])}>
              <Plus size={14} /> Add more
            </button>
          </div>
        </div>
      </FormSection>
    </>
  )
}

// ---------- the task panel: files, links, comments; marks it Done ----------
type FileRow = { id: string; path: string; name: string; added_by: string | null; created_at: string; legacy?: boolean }
type LinkRow = { id: string; title: string | null; url: string; added_by: string | null; legacy?: boolean }
type CommentRow = { id: string; body: string; author: string | null; created_at: string }

/**
 * A task in the right-side panel: its files, links and comments, where anyone who can see the task adds more.
 * mode 'done' (Done picked in the status dropdown or dropped on Done): Save also marks it Done.
 */
export function TaskPanel({
  task,
  mode,
  me,
  canManage,
  nameOf,
  kraCode,
  onClose,
  onSaved,
}: {
  task: WorkTask
  mode: 'view' | 'done'
  me: string | null
  /** may remove files / links (the person who gave it, Owner / Admin / support) */
  canManage: boolean
  nameOf: (id: string | null | undefined) => string
  kraCode?: string
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const tenant = useTenant()
  const [files, setFiles] = useState<FileRow[] | null>(null)
  const [links, setLinks] = useState<LinkRow[] | null>(null)
  const [comments, setComments] = useState<CommentRow[] | null>(null)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [newFiles, setNewFiles] = useState<File[]>([])
  const [newLinks, setNewLinks] = useState<NewLink[]>([emptyLink()])
  const [comment, setComment] = useState('')
  const [removing, setRemoving] = useState<{ kind: 'file' | 'link'; id: string; name: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    void Promise.all([
      db().from('work_task_files').select('id, path, name, added_by, created_at').eq('task_id', task.id).order('created_at'),
      db().from('work_task_links').select('id, title, url, added_by').eq('task_id', task.id).order('created_at'),
      db().from('work_task_comments').select('id, body, author, created_at').eq('task_id', task.id).order('created_at'),
    ]).then(([f, l, c]) => {
      if (f.error || l.error || c.error) return setError((f.error ?? l.error ?? c.error)!.message)
      // proof saved before (one file / one link) shows in the same lists
      const oldFile: FileRow[] = task.proof_file
        ? [{ id: 'proof', path: task.proof_file, name: task.proof_file_name ?? 'File', added_by: task.assigned_to, created_at: task.submitted_at ?? task.created_at, legacy: true }]
        : []
      const oldLink: LinkRow[] = task.proof_value ? [{ id: 'proof', title: null, url: task.proof_value, added_by: task.assigned_to, legacy: true }] : []
      setFiles([...oldFile, ...((f.data ?? []) as FileRow[])])
      setLinks([...oldLink, ...((l.data ?? []) as LinkRow[])])
      setComments((c.data ?? []) as CommentRow[])
    })
  }, [task])
  useEffect(load, [load])
  useEffect(() => {
    for (const f of files ?? [])
      if (!urls[f.id]) void proofUrl(f.path).then((u) => setUrls((m) => ({ ...m, [f.id]: u })), () => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files])

  // notes saved before (proof note, sent-back note) read like the first comments
  const oldNotes = useMemo(
    () =>
      [
        task.proof_note ? { id: 'pn', body: task.proof_note, author: task.assigned_to, created_at: task.submitted_at ?? task.created_at } : null,
        task.review_note ? { id: 'rn', body: task.review_note, author: task.reviewed_by, created_at: task.submitted_at ?? task.created_at } : null,
      ].filter(Boolean) as CommentRow[],
    [task],
  )

  const pending = newFiles.length > 0 || newLinks.some((l) => l.url.trim() || l.title.trim()) || !!comment.trim()
  async function save() {
    const le = linksError(newLinks)
    if (le) return setError(le)
    setBusy(true)
    setError(null)
    try {
      await saveAttachments(tenant.id, task.id, me, newFiles, newLinks)
      if (comment.trim()) {
        const { error: e } = await db().from('work_task_comments').insert({ tenant_id: tenant.id, task_id: task.id, body: comment.trim(), author: me })
        if (e) throw new Error(e.message)
      }
      if (mode === 'done') {
        const { error: e } = await db().from('work_tasks').update({ status: 'verified', submitted_at: new Date().toISOString() }).eq('id', task.id)
        if (e) throw new Error(e.message)
        return onSaved(`“${task.title}” marked done.`)
      }
      onSaved('Saved.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function remove() {
    if (!removing) return
    const { error: e } = await db()
      .from(removing.kind === 'file' ? 'work_task_files' : 'work_task_links')
      .delete()
      .eq('id', removing.id)
    setRemoving(null)
    if (e) return setError(e.message)
    load()
  }
  const canRemove = (addedBy: string | null) => canManage || (!!me && addedBy === me)
  const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  const s = stateOf(task)

  return (
    <Drawer
      open
      onClose={onClose}
      title={mode === 'done' ? 'Mark task done' : 'Task'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {mode === 'done' ? 'Cancel' : 'Close'}
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            {(mode === 'done' || pending) && (
              <Button onClick={() => void save()} disabled={busy}>
                {busy ? 'Saving…' : mode === 'done' ? 'Save & mark done' : 'Save'}
              </Button>
            )}
          </div>
        </>
      }
    >
      <div className="kra-taskhead">
        <b>
          {task.title}
          <OverdueTag task={task} />
        </b>
        <span>
          {nameOf(task.assigned_to)}
          {task.assigned_by ? ` · given by ${nameOf(task.assigned_by)}` : ''}
          {kraCode ? ` · ${kraCode}` : ''} · due {task.due_on === today() ? 'today' : fmtDay(task.due_on)} ·{' '}
          <span className={`badge ${STATE[s].badge}`}>{STATE[s].label}</span>
          {mode === 'done' && <span className="muted"> → Done</span>}
        </span>
      </div>

      {!files || !links || !comments ? (
        <div className="muted small">Loading…</div>
      ) : (
        <>
          {(files.length > 0 || links.length > 0) && (
            <FormSection title="Attached">
              <div className="stack" style={{ gap: 6 }}>
                {files.map((f) => (
                  <div key={`f-${f.id}`} className="kra-proof row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                    <span className="cell-clip">
                      <Paperclip size={13} />{' '}
                      {urls[f.id] ? (
                        <a href={urls[f.id]} target="_blank" rel="noreferrer">
                          {f.name}
                        </a>
                      ) : (
                        f.name
                      )}
                      <span className="muted small"> · {nameOf(f.added_by)}</span>
                    </span>
                    {!f.legacy && canRemove(f.added_by) && (
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove ${f.name}`} onClick={() => setRemoving({ kind: 'file', id: f.id, name: f.name })}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
                {links.map((l) => (
                  <div key={`l-${l.id}`} className="kra-proof row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                    <span className="cell-clip">
                      <Link2 size={13} />{' '}
                      {/^https?:\/\//i.test(l.url) ? (
                        <a href={l.url} target="_blank" rel="noreferrer">
                          {l.title || l.url} <ExternalLink size={11} />
                        </a>
                      ) : (
                        l.title || l.url
                      )}
                      <span className="muted small"> · {nameOf(l.added_by)}</span>
                    </span>
                    {!l.legacy && canRemove(l.added_by) && (
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Remove this link" onClick={() => setRemoving({ kind: 'link', id: l.id, name: l.title || l.url })}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </FormSection>
          )}
          <AttachFields files={newFiles} setFiles={setNewFiles} links={newLinks} setLinks={setNewLinks} idp="tp" onError={setError} />
          <FormSection title="Comments">
            <div className="stack" style={{ gap: 10 }}>
              {[...oldNotes, ...comments].length === 0 ? (
                <span className="muted small">No comments yet.</span>
              ) : (
                <ul className="timeline">
                  {[...oldNotes, ...comments].map((c) => (
                    <li key={c.id}>
                      <span className="tl-dot" />
                      <div style={{ minWidth: 0 }}>
                        <b>{nameOf(c.author)}</b>
                        <p>{c.body}</p>
                        <small>{when(c.created_at)}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div>
                <Label htmlFor="tp-c">Add a comment</Label>
                <TextArea id="tp-c" rows={2} value={comment} placeholder="Write a comment…" onChange={(e) => setComment(e.target.value)} />
              </div>
            </div>
          </FormSection>
        </>
      )}
      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        title={removing?.kind === 'file' ? 'Remove this file?' : 'Remove this link?'}
        message={removing ? `“${removing.name}” is removed from this task.` : ''}
        confirmLabel="Remove"
        onConfirm={() => void remove()}
        onCancel={() => setRemoving(null)}
      />
    </Drawer>
  )
}

// ---------- tasks grouped by due date ----------
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + n)
  return d.toLocaleDateString('en-CA')
}
export function dueLabel(d: string) {
  const t = today()
  if (d === t) return 'Today'
  if (d === addDays(t, 1)) return 'Tomorrow'
  if (d === addDays(t, -1)) return 'Yesterday'
  return new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

/** One collapsible section per due date: Today, then the days ahead, then earlier days (newest first). */
export function DueDateGroups({ tasks, render, openFirst = ['today'] }: { tasks: WorkTask[]; render: (list: WorkTask[]) => ReactNode; openFirst?: string[] }) {
  const t = today()
  const groups = useMemo(() => {
    const m = new Map<string, WorkTask[]>()
    for (const x of tasks) m.set(x.due_on, [...(m.get(x.due_on) ?? []), x])
    const days = [...m.keys()]
    const order = [...days.filter((d) => d === t), ...days.filter((d) => d > t).sort(), ...days.filter((d) => d < t).sort().reverse()]
    return order.map((d) => ({ day: d, list: m.get(d)! }))
  }, [tasks, t])
  const [open, setOpen] = useState<Set<string>>(() => new Set())
  // open at first: Today (else the first section)
  const first = groups.find((g) => (openFirst.includes('today') && g.day === t) || openFirst.includes(g.day))?.day ?? groups[0]?.day
  const isOpen = (d: string) => (open.has(`-${d}`) ? false : open.has(d) || d === first)
  const toggle = (d: string) =>
    setOpen((s) => {
      const n = new Set(s)
      if (isOpen(d)) {
        n.delete(d)
        n.add(`-${d}`)
      } else {
        n.delete(`-${d}`)
        n.add(d)
      }
      return n
    })
  return (
    <div className="acc-list" style={{ padding: 12 }}>
      {groups.map((g) => {
        const late = g.list.filter(isOverdue).length
        const done = g.list.filter((x) => stateOf(x) === 'done').length
        const fresh = g.list.filter((x) => stateOf(x) === 'new').length
        const doing = g.list.filter((x) => stateOf(x) === 'in_progress').length
        return (
          <div key={g.day} className="acc" {...(isOpen(g.day) ? { 'data-open': '' } : {})}>
            <button type="button" className="acc-head" onClick={() => toggle(g.day)} aria-expanded={isOpen(g.day)}>
              <span className={g.day < t && late ? 'danger-text' : undefined}>
                {dueLabel(g.day)}
                <span className="muted small" style={{ fontWeight: 500 }}>
                  {' '}
                  · {g.list.length} task{g.list.length === 1 ? '' : 's'}
                  {fresh ? ` · ${fresh} new` : ''}
                  {doing ? ` · ${doing} in process` : ''}
                  {done ? ` · ${done} done` : ''}
                </span>
                {late > 0 && (
                  <span className="badge badge-danger" style={{ marginLeft: 8 }}>
                    {late} overdue
                  </span>
                )}
              </span>
              <ChevronDown size={16} className="acc-chev" />
            </button>
            {isOpen(g.day) && <div className="acc-body" style={{ padding: 0 }}>{render(g.list)}</div>}
          </div>
        )
      })}
    </div>
  )
}
