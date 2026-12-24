import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, Film, Loader, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Act, Acts } from '@/components/Acts'
import { Button } from '@/components/Button'
import { ALL_DATES, DateRangePicker, type Range } from '@/components/DateRange'
import { Flash } from '@/components/Flash'
import { MultiSelect } from '@/components/MultiSelect'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, Empty, PageHead, Paged, SearchInput, StatCard } from '@/components/ui'
import { db } from '@/lib/supabase'
import { useKept } from '@/lib/useKept'
import { useTenant } from '@/tenant/useTenant'
import { APPR, EDIT, fmtDay, fmtDur, isOverdue, PRIO, pts, SUB, todayIso, type VeVideo, fmtTime } from './api'
import { useVe } from './useVe'
import { VideoDrawer } from './VideoDrawer'

const FILTERS = { editors: [] as string[], types: [] as string[], projects: [] as string[], priority: [] as string[], edit: [] as string[], sub: [] as string[], appr: [] as string[], due: [] as string[] }

/** Video Editing → Videos: the work given, like tasks. A lead sees everyone's; an editor only their own (and the ones they gave). */
export function VeVideosPage() {
  const tenant = useTenant()
  const ve = useVe()
  const d = ve.data
  const [q, setQ] = useKept(`ve.${tenant.id}.vq`, '')
  const [range, setRange] = useKept<Range>(`ve.${tenant.id}.vrange`, ALL_DATES)
  const [f, setF] = useKept(`ve.${tenant.id}.vf`, FILTERS)
  const set = <K extends keyof typeof FILTERS>(k: K, v: string[]) => setF((x) => ({ ...x, [k]: v }))
  const [open, setOpen] = useState<VeVideo | 'new' | null>(null)
  const [removing, setRemoving] = useState<VeVideo | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string>()
  const [error, setError] = useState<string | null>(null)
  const today = todayIso()
  const soon = (v: VeVideo) => !!v.deadline && v.editing_status !== 'completed' && v.deadline >= today && v.deadline <= new Date(Date.now() + 3 * 864e5).toLocaleDateString('en-CA')

  const all = d?.videos ?? []
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return all.filter(
      (v) =>
        (!s || `#${v.task_no} ${v.title} ${v.project ?? ''} ${ve.nameOf(v.assigned_to)}`.toLowerCase().includes(s)) &&
        (range.key === 'all' || !range.from || (v.assigned_on >= range.from && v.assigned_on <= (range.to || today))) &&
        (!f.editors.length || f.editors.includes(v.assigned_to)) &&
        (!f.types.length || f.types.includes(v.type_id)) &&
        (!f.projects.length || f.projects.includes(v.project ?? '')) &&
        (!f.priority.length || f.priority.includes(v.priority)) &&
        (!f.edit.length || f.edit.includes(v.editing_status)) &&
        (!f.sub.length || f.sub.includes(v.submission_status)) &&
        (!f.appr.length || f.appr.includes(v.approval_status)) &&
        (!f.due.length || (f.due.includes('overdue') && isOverdue(v, today)) || (f.due.includes('soon') && soon(v))),
    )
  }, [all, q, range, f, today]) // eslint-disable-line react-hooks/exhaustive-deps
  const projects = useMemo(() => [...new Set(all.map((v) => v.project).filter((p): p is string => !!p))].sort(), [all])
  const count = (fn: (v: VeVideo) => boolean) => shown.filter(fn).length
  const anyFilter = !!q || range.key !== 'all' || Object.values(f).some((x) => x.length)

  // the editor of a video, or a lead, changes its statuses right in the list
  const canChange = (v: VeVideo) => ve.isLead || v.assigned_to === ve.me
  async function setStatus(v: VeVideo, field: 'editing_status' | 'submission_status' | 'approval_status', value: string) {
    // completed needs the final length: the panel opens to add it
    if (field === 'editing_status' && value === 'completed' && v.final_sec == null) {
      setError(null)
      setNotice('Add the final exported length to mark it completed.')
      return setOpen({ ...v, editing_status: 'completed' })
    }
    const { error: e } = await db().from('ve_videos').update({ [field]: value }).eq('id', v.id)
    if (e) return setError(e.message)
    setError(null)
    const label = field === 'editing_status' ? EDIT[value as keyof typeof EDIT].label : field === 'submission_status' ? SUB[value as keyof typeof SUB].label : APPR[value as keyof typeof APPR].label
    setNotice(`#${v.task_no}: ${label}.`)
    ve.reload()
  }
  async function remove() {
    if (!removing) return
    setBusy(true)
    const { error: e } = await db().from('ve_videos').update({ archived_at: new Date().toISOString(), archived_by: ve.me }).eq('id', removing.id)
    setBusy(false)
    if (e) return setError(e.message)
    setNotice(`Video #${removing.task_no} deleted.`)
    setRemoving(null)
    ve.reload()
  }

  return (
    <>
      <PageHead
        title="Videos"
        subtitle={ve.isLead ? 'Every video given to the editors: deadlines, statuses and points.' : 'The videos given to you (and the ones you gave). Update the status as you go.'}
        actions={
          d && (ve.isLead || d.me.in_team) ? (
            <Button onClick={() => setOpen('new')}>
              <Plus size={16} /> Add video
            </Button>
          ) : undefined
        }
      />
      {(error || ve.error) && <div className="alert alert-error">{error || ve.error}</div>}
      <Flash msg={notice} dep={notice} />
      {!d ? (
        <div className="empty">Loading…</div>
      ) : (
        <>
          <div className="stat-grid">
            <StatCard icon={Film} tone="brand" value={shown.length} label="Videos" hint={`${count((v) => v.priority === 'high' && v.editing_status !== 'completed')} high priority open`} onClick={() => set('edit', [])} />
            <StatCard icon={Clock} tone="ink" value={count((v) => v.editing_status === 'not_started')} label="Not started" onClick={() => set('edit', ['not_started'])} />
            <StatCard icon={Loader} tone="info" value={count((v) => v.editing_status === 'in_progress')} label="In progress" onClick={() => set('edit', ['in_progress'])} />
            <StatCard icon={CheckCircle2} tone="success" value={count((v) => v.editing_status === 'completed')} label="Completed" hint={`${pts(shown.reduce((s, v) => s + (v.points ?? 0), 0))} points`} onClick={() => set('edit', ['completed'])} />
            <StatCard icon={AlertTriangle} tone="danger" value={count((v) => isOverdue(v, today))} label="Overdue" hint={`${count(soon)} due in the next 3 days`} onClick={() => set('due', ['overdue'])} />
          </div>
          <section className="panel">
            <div className="panel-filters">
              <SearchInput placeholder="Video, project or editor" value={q} onChange={setQ} width={220} />
              <DateRangePicker value={range} onChange={setRange} allDates />
              {ve.isLead && (
                <div style={{ width: 180 }}>
                  <MultiSelect value={f.editors} onChange={(v) => set('editors', v)} placeholder="All editors" noun="editors" options={ve.people.filter((p) => p.editor || all.some((v) => v.assigned_to === p.id)).map((p) => ({ value: p.id, label: p.name }))} />
                </div>
              )}
              <div style={{ width: 180 }}>
                <MultiSelect value={f.types} onChange={(v) => set('types', v)} placeholder="All video types" noun="types" options={d.types.map((t) => ({ value: t.id, label: t.name }))} />
              </div>
              {projects.length > 0 && (
                <div style={{ width: 170 }}>
                  <MultiSelect value={f.projects} onChange={(v) => set('projects', v)} placeholder="All projects" noun="projects" options={projects.map((p) => ({ value: p, label: p }))} />
                </div>
              )}
              <div style={{ width: 150 }}>
                <MultiSelect value={f.priority} onChange={(v) => set('priority', v)} placeholder="Any priority" noun="priorities" options={Object.entries(PRIO).map(([k, x]) => ({ value: k, label: x.label }))} />
              </div>
              <div style={{ width: 160 }}>
                <MultiSelect value={f.edit} onChange={(v) => set('edit', v)} placeholder="Any task status" noun="statuses" options={Object.entries(EDIT).map(([k, x]) => ({ value: k, label: x.label }))} />
              </div>
              <div style={{ width: 170 }}>
                <MultiSelect value={f.sub} onChange={(v) => set('sub', v)} placeholder="Any submission" noun="statuses" options={Object.entries(SUB).map(([k, x]) => ({ value: k, label: x.label }))} />
              </div>
              <div style={{ width: 180 }}>
                <MultiSelect value={f.appr} onChange={(v) => set('appr', v)} placeholder="Any approval" noun="approvals" options={Object.entries(APPR).map(([k, x]) => ({ value: k, label: x.label }))} />
              </div>
              <div style={{ width: 170 }}>
                <MultiSelect
                  value={f.due}
                  onChange={(v) => set('due', v)}
                  placeholder="Any deadline"
                  noun="deadlines"
                  options={[
                    { value: 'overdue', label: 'Overdue' },
                    { value: 'soon', label: 'Due in 3 days' },
                  ]}
                />
              </div>
              {anyFilter && (
                <button
                  type="button"
                  className="clear-btn"
                  onClick={() => {
                    setQ('')
                    setRange(ALL_DATES)
                    setF(FILTERS)
                  }}
                >
                  Clear filters
                </button>
              )}
              <button type="button" className="btn btn-ghost btn-icon btn-sm" style={{ marginLeft: 'auto' }} onClick={ve.reload} title="Refresh" aria-label="Refresh">
                <RefreshCw size={14} />
              </button>
            </div>
            {!shown.length ? (
              <Empty icon={Film}>{all.length ? 'No videos for these filters.' : 'No videos yet.'}</Empty>
            ) : (
              <Paged rows={shown} reset={f}>
                {(page) => (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Task ID</th>
                          <th style={{ minWidth: 220 }}>Video</th>
                          <th style={{ minWidth: 160 }}>Editor</th>
                          <th style={{ minWidth: 190 }}>Type</th>
                          <th>Priority</th>
                          <th>Assigned</th>
                          <th>Deadline</th>
                          <th>Submitted</th>
                          <th>Final length</th>
                          <th>Points</th>
                          <th>Editing</th>
                          <th>Submission</th>
                          <th>Approval</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {page.map((v) => (
                          <tr key={v.id} className="is-clickable" onClick={() => setOpen(v)}>
                            <td>#{v.task_no}</td>
                            <td>
                              <b>{v.title}</b>
                              {v.project && <div className="small muted">{v.project}</div>}
                            </td>
                            <td>{ve.nameOf(v.assigned_to)}</td>
                            <td>{ve.typeName(v.type_id)}</td>
                            <td>
                              <span className={`badge ${PRIO[v.priority].badge}`}>{PRIO[v.priority].label}</span>
                            </td>
                            <td>
                              <span className="nowrap">{fmtDay(v.assigned_on)}</span>
                              {v.assigned_at && <div className="small muted">{fmtTime(v.assigned_at)}</div>}
                            </td>
                            <td>
                              <span className={isOverdue(v, today) ? 'danger-text nowrap' : 'nowrap'}>{fmtDay(v.deadline)}</span>
                              {v.deadline_at && <div className="small muted">{fmtTime(v.deadline_at)}</div>}
                              {isOverdue(v, today) && (
                                <>
                                  {' '}
                                  <span className="badge badge-danger">Overdue</span>
                                </>
                              )}
                            </td>
                            <td>
                              <span className="nowrap">{fmtDay(v.submitted_on)}</span>
                              {v.submitted_at && <div className="small muted">{fmtTime(v.submitted_at)}</div>}
                            </td>
                            <td>{fmtDur(v.final_sec)}</td>
                            <td>
                              {pts(v.points)}
                              {v.points_manual && <span className="small muted"> (by hand)</span>}
                            </td>
                            <td>
                              {canChange(v) ? (
                                <div style={{ width: 140 }} onClick={(e) => e.stopPropagation()}>
                                  <SearchSelect
                                    value={v.editing_status}
                                    onChange={(x) => x && x !== v.editing_status && void setStatus(v, 'editing_status', x)}
                                    options={Object.entries(EDIT).map(([k, o]) => ({ value: k, label: o.label }))}
                                    className="input-sm"
                                    ariaLabel="Editing status"
                                  />
                                </div>
                              ) : (
                                <span className={`badge ${EDIT[v.editing_status].badge}`}>{EDIT[v.editing_status].label}</span>
                              )}
                            </td>
                            <td>
                              {canChange(v) ? (
                                <div style={{ width: 150 }} onClick={(e) => e.stopPropagation()}>
                                  <SearchSelect
                                    value={v.submission_status}
                                    onChange={(x) => x && x !== v.submission_status && void setStatus(v, 'submission_status', x)}
                                    options={Object.entries(SUB).map(([k, o]) => ({ value: k, label: o.label }))}
                                    className="input-sm"
                                    ariaLabel="Submission status"
                                  />
                                </div>
                              ) : (
                                <span className={`badge ${SUB[v.submission_status].badge}`}>{SUB[v.submission_status].label}</span>
                              )}
                            </td>
                            <td>
                              {/* only a lead, the Owner or support approves; editors see it greyed out */}
                              <div style={{ width: 170 }} onClick={(e) => e.stopPropagation()} title={ve.isLead ? undefined : 'A team lead approves a video or sends it back for revision'}>
                                <SearchSelect
                                  value={v.approval_status}
                                  onChange={(x) => x && x !== v.approval_status && void setStatus(v, 'approval_status', x)}
                                  options={Object.entries(APPR).map(([k, o]) => ({ value: k, label: o.label }))}
                                  className="input-sm"
                                  ariaLabel="Approval status"
                                  disabled={!ve.isLead}
                                />
                              </div>
                            </td>
                            <td>
                              <Acts>
                                <Act icon={Pencil} label="Edit" onClick={() => setOpen(v)} />
                                {ve.isLead && <Act icon={Trash2} label="Delete" tone="danger" onClick={() => setRemoving(v)} />}
                              </Acts>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Paged>
            )}
          </section>
        </>
      )}
      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        busy={busy}
        title="Delete this video?"
        message={removing ? `#${removing.task_no} “${removing.title}” of ${ve.nameOf(removing.assigned_to)} is removed from the lists and its points stop counting. It’s kept in the history.` : ''}
        confirmLabel="Delete"
        onConfirm={() => void remove()}
        onCancel={() => setRemoving(null)}
      />
      {open && d && (
        <VideoDrawer
          video={open === 'new' ? null : open}
          ve={ve}
          onClose={() => setOpen(null)}
          onSaved={(m) => {
            setOpen(null)
            setNotice(m)
            ve.reload()
          }}
        />
      )}
    </>
  )
}
