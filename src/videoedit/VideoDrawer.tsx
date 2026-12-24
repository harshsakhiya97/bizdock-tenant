import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Checkbox, FormSection, Hint, Label, TextArea, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { APPR, EDIT, fmtDur, parseDur, pointsFor, PRIO, pts, SUB, todayIso, type VeChange, type VeVideo } from './api'
import { ChangeValue } from './parts'
import type { useVe } from './useVe'

type Ve = ReturnType<typeof useVe>

/** Add or edit a video (the work given): who edits it, its type and lengths, the statuses; points are worked out. */
export function VideoDrawer({ video, ve, onClose, onSaved }: { video: VeVideo | null; ve: Ve; onClose: () => void; onSaved: (msg: string) => void }) {
  const tenant = useTenant()
  const d = ve.data!
  const lead = ve.isLead
  const [f, setF] = useState({
    title: video?.title ?? '',
    project: video?.project ?? '',
    type: video?.type_id ?? d.types.find((t) => t.active)?.id ?? '',
    priority: video?.priority ?? 'medium',
    to: video?.assigned_to ?? (ve.data?.me.editor ? (ve.me ?? '') : ''),
    assigned_on: video?.assigned_on ?? todayIso(),
    deadline: video?.deadline ?? '',
    est: video?.est_sec != null ? fmtDur(video.est_sec) : '',
    raw: video?.raw_sec != null ? fmtDur(video.raw_sec) : '',
    final: video?.final_sec != null ? fmtDur(video.final_sec) : '',
    edit: video?.editing_status ?? 'not_started',
    sub: video?.submission_status ?? 'pending',
    appr: video?.approval_status ?? 'pending',
    manual: video?.points_manual ?? false,
    points: video?.points != null ? String(video.points) : '',
    notes: video?.notes ?? '',
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState<VeChange[] | null>(null)
  useEffect(() => {
    if (!video || !lead) return
    void db()
      .rpc('ve_history', { p_tenant: tenant.id, p_video: video.id })
      .then(({ data }) => setHistory((data ?? []) as VeChange[]))
  }, [video, lead, tenant.id])

  // an editor gives videos to themselves or a teammate; a lead to any editor
  const editorOpts = ve.people.filter((p) => p.editor || p.id === video?.assigned_to).map((p) => ({ value: p.id, label: p.name }))
  const typeOpts = d.types.filter((t) => t.active || t.id === video?.type_id).map((t) => ({ value: t.id, label: t.name }))
  const finalSec = parseDur(f.final)
  const doneDay = video?.done_on ?? todayIso()
  const autoPts = useMemo(() => (f.type && finalSec != null && !Number.isNaN(finalSec) ? pointsFor(d.slabs, f.type, finalSec, doneDay) : null), [d.slabs, f.type, finalSec, doneDay])
  const projects = useMemo(() => [...new Set(d.videos.map((v) => v.project).filter((p): p is string => !!p))].sort(), [d.videos])

  async function save() {
    if (!f.title.trim()) return setError('Write the video name.')
    if (!f.type) return setError('Pick the video type.')
    if (!f.to) return setError('Pick the editor.')
    const est = parseDur(f.est)
    const raw = parseDur(f.raw)
    if ([est, raw, finalSec].some((x) => x != null && Number.isNaN(x))) return setError('Write lengths as minutes:seconds (e.g. 1:15 or 12:30) or hours:minutes:seconds.')
    if (f.edit === 'completed' && finalSec == null) return setError('Add the final video length to mark it completed.')
    if (f.manual && (f.points === '' || Number.isNaN(Number(f.points)))) return setError('Write the points.')
    setBusy(true)
    setError(null)
    const row: Record<string, unknown> = {
      title: f.title.trim(),
      project: f.project.trim() || null,
      type_id: f.type,
      priority: f.priority,
      assigned_on: f.assigned_on || todayIso(),
      deadline: f.deadline || null,
      est_sec: est,
      raw_sec: raw,
      final_sec: finalSec,
      editing_status: f.edit,
      submission_status: f.sub,
      notes: f.notes.trim() || null,
    }
    if (!video || lead) row.assigned_to = f.to
    if (lead) {
      row.approval_status = f.appr
      row.points_manual = f.manual
      if (f.manual) row.points = Number(f.points)
    }
    const res = video
      ? await db().from('ve_videos').update(row).eq('id', video.id)
      : await db().from('ve_videos').insert({ ...row, tenant_id: tenant.id, assigned_by: ve.me })
    setBusy(false)
    if (res.error) return setError(res.error.message)
    onSaved(video ? `“${f.title.trim()}” saved.` : `“${f.title.trim()}” given to ${ve.nameOf(f.to)}.`)
  }

  return (
    <Drawer
      open
      onClose={onClose}
      title={video ? `Video #${video.task_no}` : 'Add a video'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      {error && <div className="alert alert-error">{error}</div>}
      <FormSection>
        <div>
          <Label htmlFor="ve-title" required>
            Video name
          </Label>
          <TextInput id="ve-title" value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Reel: 5 signs of manifestation" />
        </div>
        <div>
          <Label htmlFor="ve-project">Project</Label>
          <SearchSelect id="ve-project" value={f.project || null} onChange={(v) => set('project', v ?? '')} options={projects.map((p) => ({ value: p, label: p }))} allowCustom placeholder="Pick or type a project" />
        </div>
        <div className="form-grid">
          <div>
            <Label htmlFor="ve-type" required>
              Video type
            </Label>
            <SearchSelect id="ve-type" value={f.type || null} onChange={(v) => set('type', v ?? '')} options={typeOpts} />
          </div>
          <div>
            <Label htmlFor="ve-prio">Priority</Label>
            <SearchSelect id="ve-prio" value={f.priority} onChange={(v) => set('priority', (v ?? 'medium') as typeof f.priority)} options={Object.entries(PRIO).map(([k, x]) => ({ value: k, label: x.label }))} />
          </div>
        </div>
        <div>
          <Label htmlFor="ve-to" required>
            Editor
          </Label>
          <SearchSelect id="ve-to" value={f.to || null} onChange={(v) => set('to', v ?? '')} options={editorOpts} disabled={!!video && !lead} placeholder="Pick the editor" />
          {!!video && !lead && <Hint>Only a team lead can give it to someone else.</Hint>}
        </div>
        <div className="form-grid">
          <div>
            <Label htmlFor="ve-on">Assigned date</Label>
            <TextInput id="ve-on" type="date" value={f.assigned_on} onChange={(e) => set('assigned_on', e.target.value)} />
          </div>
          <div>
            <Label htmlFor="ve-dl">Deadline</Label>
            <TextInput id="ve-dl" type="date" value={f.deadline} onChange={(e) => set('deadline', e.target.value)} />
          </div>
        </div>
        <div className="form-grid form-grid-3">
          <div>
            <Label htmlFor="ve-est">Estimated length</Label>
            <TextInput id="ve-est" value={f.est} onChange={(e) => set('est', e.target.value)} placeholder="mm:ss" />
          </div>
          <div>
            <Label htmlFor="ve-raw">Raw footage length</Label>
            <TextInput id="ve-raw" value={f.raw} onChange={(e) => set('raw', e.target.value)} placeholder="h:mm:ss" />
          </div>
          <div>
            <Label htmlFor="ve-final">Final exported length</Label>
            <TextInput id="ve-final" value={f.final} onChange={(e) => set('final', e.target.value)} placeholder="mm:ss" />
          </div>
        </div>
        <Hint>Points come from the final exported length, not the raw footage. Write it as 1:15, 12:30 or 1:02:03.</Hint>
        <div className="form-grid form-grid-3">
          <div>
            <Label htmlFor="ve-edit">Editing status</Label>
            <SearchSelect id="ve-edit" value={f.edit} onChange={(v) => set('edit', (v ?? 'not_started') as typeof f.edit)} options={Object.entries(EDIT).map(([k, x]) => ({ value: k, label: x.label }))} />
          </div>
          <div>
            <Label htmlFor="ve-sub">Submission status</Label>
            <SearchSelect id="ve-sub" value={f.sub} onChange={(v) => set('sub', (v ?? 'pending') as typeof f.sub)} options={Object.entries(SUB).map(([k, x]) => ({ value: k, label: x.label }))} />
          </div>
          <div>
            <Label htmlFor="ve-appr">Approval status</Label>
            <SearchSelect id="ve-appr" value={f.appr} onChange={(v) => set('appr', (v ?? 'pending') as typeof f.appr)} options={Object.entries(APPR).map(([k, x]) => ({ value: k, label: x.label }))} disabled={!lead} />
          </div>
        </div>
        {!lead && <Hint>A team lead approves a video or sends it back for revision.</Hint>}
        <div className="alert alert-info" style={{ margin: 0 }}>
          Points: <b>{f.manual ? pts(Number(f.points) || 0) : autoPts == null ? '—' : pts(autoPts)}</b>
          {f.edit === 'completed' ? (f.manual ? ' (set by hand)' : ' from the point table') : ' when it’s marked completed'}
          {video?.done_on ? ` · done on ${video.done_on}` : ''}
        </div>
        {lead && (
          <>
            <Checkbox id="ve-manual" checked={f.manual} onChange={(v) => set('manual', v)} label="Set the points by hand" description="A correction: the change is kept in the history" />
            {f.manual && (
              <div style={{ maxWidth: 160 }}>
                <Label htmlFor="ve-pts">Points</Label>
                <TextInput id="ve-pts" type="number" step="0.5" min="0" value={f.points} onChange={(e) => set('points', e.target.value)} />
              </div>
            )}
          </>
        )}
        <div>
          <Label htmlFor="ve-notes">Notes</Label>
          <TextArea id="ve-notes" value={f.notes} onChange={(e) => set('notes', e.target.value)} rows={2} />
        </div>
      </FormSection>
      {lead && video && (
        <FormSection title="History">
          {!history ? (
            <div className="muted small">Loading…</div>
          ) : !history.length ? (
            <div className="muted small">No changes yet.</div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td className="small">{new Date(h.changed_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</td>
                      <td className="small">
                        <ChangeValue h={h} ve={ve} />
                      </td>
                      <td className="small muted">{ve.nameOf(h.changed_by)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </FormSection>
      )}
    </Drawer>
  )
}
