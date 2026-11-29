import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ClipboardCheck, Clock, Plus, RefreshCw, RotateCcw, Send } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Avatar } from '@/components/Avatar'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Label, TextArea, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, Paged, SearchInput, StatCard } from '@/components/ui'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { ensureKraTasks, fmtDay, loadTasks, TASK_STATUS, today, type TaskStatus, type WorkTask } from './api'
import { useWork } from './useWork'

const daysAgo = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toLocaleDateString('en-CA')
}

/**
 * Tasks: KRA tasks (created on their own from KRA Setup) and add-on tasks (given by anyone to someone in their team).
 * Done = proof submitted → the team lead verifies or sends it back. Only verified tasks count as evidence.
 */
export function TasksPage() {
  const tenant = useTenant()
  const w = useWork()
  const [rows, setRows] = useState<WorkTask[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string>()
  const [q, setQ] = useState('')
  const [type, setType] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [who, setWho] = useState<string | null>(null)
  const [addOn, setAddOn] = useState(false)
  const [done, setDone] = useState<WorkTask | null>(null)
  const [review, setReview] = useState<WorkTask | null>(null)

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

  // KRA tasks repeat on their own: create today's for everyone (once a day; existing ones are skipped)
  const [ensured, setEnsured] = useState(false)
  useEffect(() => {
    if (ensured || !rows || !w.members || !w.sets.length) return
    setEnsured(true)
    const people = w.members.filter((m) => !m.is_support && m.designation)
    ensureKraTasks(tenant.id, people, w.sets, w.kras, w.homeTeam, rows)
      .then((n) => n && load())
      .catch(() => undefined)
  }, [ensured, rows, w.members, w.sets, w.kras, w.homeTeam, tenant.id, load])

  const scopeIds = useMemo(() => new Set(w.scope.map((m) => m.id)), [w.scope])
  const mineOnly = !w.isOwner && !w.isLead && !w.inHr
  const visible = useMemo(() => (rows ?? []).filter((t) => scopeIds.has(t.assigned_to)), [rows, scopeIds])
  const kraCode = useMemo(() => new Map(w.kras.map((k) => [k.id, k.code])), [w.kras])
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return visible.filter(
      (t) =>
        (!type || t.kind === type) &&
        (!status || (status === 'overdue' ? t.status !== 'verified' && t.status !== 'submitted' && t.due_on < today() : t.status === status)) &&
        (!who || t.assigned_to === who) &&
        (!s || `${t.title} ${w.nameOf(t.assigned_to)}`.toLowerCase().includes(s)),
    )
  }, [visible, q, type, status, who, w])
  const count = (s: TaskStatus) => visible.filter((t) => t.status === s).length
  const overdue = visible.filter((t) => t.status !== 'verified' && t.status !== 'submitted' && t.due_on < today()).length
  const canReview = (t: WorkTask) => t.assigned_to !== w.me && (w.isOwner || (t.team_id ? w.myLed.includes(t.team_id) : w.isLead))

  return (
    <>
      <PageHead
        title={w.isOwner ? 'Tasks' : w.isLead ? 'Team Tasks' : 'My Tasks'}
        subtitle={
          w.isOwner
            ? 'Every task across all teams. KRA tasks are created on their own; add-on tasks are given by people.'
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
        <StatCard icon={ClipboardCheck} tone="brand" value={visible.length} label="Tasks · last 31 days" hint={`${visible.filter((t) => t.kind === 'kra').length} KRA · ${visible.filter((t) => t.kind === 'addon').length} add-on`} />
        <StatCard icon={Send} tone="info" value={count('submitted')} label="Waiting for review" onClick={() => setStatus('submitted')} />
        <StatCard icon={Clock} tone="danger" value={overdue + count('sent_back')} label="Overdue / sent back" onClick={() => setStatus('overdue')} />
        <StatCard icon={CheckCircle2} tone="success" value={count('verified')} label="Verified" hint="count in the scorecard" onClick={() => setStatus('verified')} />
      </div>
      <section className="panel">
        <div className="panel-filters">
          <SearchInput placeholder="Task or person" value={q} onChange={setQ} width={220} />
          <div style={{ width: 160 }}>
            <SearchSelect
              value={type}
              onChange={setType}
              placeholder="All types"
              options={[
                { value: 'kra', label: '↻ KRA tasks' },
                { value: 'addon', label: '+ Add-on tasks' },
              ]}
            />
          </div>
          <div style={{ width: 180 }}>
            <SearchSelect value={status} onChange={setStatus} placeholder="Any status" options={[...Object.entries(TASK_STATUS).map(([value, s]) => ({ value, label: s.label })), { value: 'overdue', label: 'Overdue' }]} />
          </div>
          {!mineOnly && (
            <div style={{ width: 200 }}>
              <SearchSelect value={who} onChange={setWho} placeholder="Everyone" options={w.scope.map((m) => ({ value: m.id, label: m.name }))} />
            </div>
          )}
          {(q || type || status || who) && (
            <button
              type="button"
              className="clear-btn"
              onClick={() => {
                setQ('')
                setType(null)
                setStatus(null)
                setWho(null)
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
          <Paged rows={shown} reset={[q, type, status, who]}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Type</th>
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
                      const late = t.status !== 'verified' && t.status !== 'submitted' && t.due_on < today()
                      const mine = t.assigned_to === w.me
                      return (
                        <tr key={t.id}>
                          <td>
                            <b>{t.title}</b>
                            {t.proof_value && t.status !== 'open' && <div className="muted small">📎 {t.proof_value}</div>}
                            {t.status === 'sent_back' && t.review_note && <div className="danger-text small">↩ {t.review_note}</div>}
                          </td>
                          <td className="nowrap">
                            {t.kind === 'kra' ? (
                              <span className="badge badge-brand">
                                ↻ {(t.kra_id && kraCode.get(t.kra_id)) || 'KRA'} · {t.frequency}
                              </span>
                            ) : (
                              <span className="badge badge-warning">+ Add-on</span>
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
                            <span className={`badge ${late && t.status === 'open' ? 'badge-danger' : TASK_STATUS[t.status].badge}`}>{late && t.status === 'open' ? 'Overdue' : TASK_STATUS[t.status].label}</span>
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
      {done && (
        <DoneDrawer
          task={done}
          kraCode={done.kra_id ? kraCode.get(done.kra_id) : undefined}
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

export function AddOnDrawer({ onClose, onSaved }: { onClose: () => void; onSaved: (m: string) => void }) {
  const tenant = useTenant()
  const { membership } = useAuth()
  const w = useWork()
  const [f, setF] = useState({ title: '', to: '' as string, due: today(), priority: 'normal', note: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((d) => ({ ...d, [k]: v }))
  const myTeams = w.me ? w.teamsOf(w.me) : []
  async function save() {
    if (!f.title.trim()) return setError('Write the task.')
    if (!f.to) return setError('Pick who it is for.')
    setBusy(true)
    const team = w.isOwner ? w.homeTeam(f.to) : (w.teamsOf(f.to).find((t) => myTeams.includes(t)) ?? null)
    const { error: e } = await db()
      .from('work_tasks')
      .insert({ tenant_id: tenant.id, title: f.title.trim() + (f.note.trim() ? ` — ${f.note.trim()}` : ''), kind: 'addon', team_id: team, assigned_to: f.to, assigned_by: membership?.id ?? null, due_on: f.due || today(), priority: f.priority })
    setBusy(false)
    if (e) return setError(e.message)
    onSaved(`Task given to ${w.nameOf(f.to)}.`)
  }
  return (
    <Drawer
      open
      onClose={onClose}
      title="New add-on task"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={() => void save()} disabled={busy}>
              {busy ? 'Saving…' : 'Assign task'}
            </Button>
          </div>
        </>
      }
    >
      <p className="muted small" style={{ marginTop: 0 }}>
        {w.isOwner ? 'You can give a task to anyone.' : myTeams.length ? `You can give tasks to people in ${myTeams.map((t) => w.teamName.get(t)).join(', ')}.` : 'You are not in a team yet, so you can only give tasks to yourself.'}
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
              onChange={(v) => set('to', v ?? '')}
              placeholder="Search a team member"
              options={(w.assignable.length ? w.assignable : (w.members ?? []).filter((m) => m.id === w.me)).map((m) => ({ value: m.id, label: m.name }))}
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
  const [kind, setKind] = useState<'link' | 'screenshot' | 'note'>('link')
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function save() {
    if (!value.trim()) return setError('Add the proof: a link, screenshot link or a short note of what was done.')
    setBusy(true)
    const { error: e } = await db()
      .from('work_tasks')
      .update({ status: 'submitted', proof_type: kind, proof_value: value.trim(), proof_note: note.trim() || null, submitted_at: new Date().toISOString(), review_note: null })
      .eq('id', task.id)
    setBusy(false)
    if (e) return setError(e.message)
    onSaved('Submitted · your team lead will verify it.')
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
              <Send size={14} /> {busy ? 'Submitting…' : 'Submit for review'}
            </Button>
          </div>
        </>
      }
    >
      <div className="kra-taskhead">
        <b>{task.title}</b>
        <span>
          {kraCode ? `KRA ${kraCode} · ${task.frequency}` : 'Add-on task'} · due {fmtDay(task.due_on)}
        </span>
      </div>
      {task.status === 'sent_back' && task.review_note && <div className="alert alert-error">Sent back: {task.review_note}</div>}
      <FormSection title="Proof" description="Only verified tasks count towards the monthly scorecard.">
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="pf-k">Type</Label>
            <SearchSelect
              id="pf-k"
              value={kind}
              onChange={(v) => setKind((v ?? 'link') as typeof kind)}
              options={[
                { value: 'link', label: 'Link (published post, Drive file, sheet…)' },
                { value: 'screenshot', label: 'Screenshot link' },
                { value: 'note', label: 'Note of what was done' },
              ]}
            />
          </div>
          <div className="span-2">
            <Label htmlFor="pf-v" required>
              {kind === 'note' ? 'What was done' : 'Link'}
            </Label>
            {kind === 'note' ? (
              <TextArea id="pf-v" rows={3} value={value} onChange={(e) => setValue(e.target.value)} />
            ) : (
              <TextInput id="pf-v" value={value} placeholder="https://…" onChange={(e) => setValue(e.target.value)} />
            )}
          </div>
          <div className="span-2">
            <Label htmlFor="pf-n">Note for team lead</Label>
            <TextInput id="pf-n" value={note} placeholder="Optional · e.g. 2 shorts, 4 points" onChange={(e) => setNote(e.target.value)} />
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
      <FormSection title={`Proof · ${task.proof_type ?? '—'}`}>
        <div className="kra-proof">{link ? <a href={task.proof_value!} target="_blank" rel="noreferrer">{task.proof_value}</a> : task.proof_value || <span className="muted">No proof attached</span>}</div>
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
