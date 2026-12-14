import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { BookOpen, Plus, X } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { isStaff } from '@/auth/staff'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Hint, Label, TextArea, TextInput } from '@/components/Field'
import { MultiSelect } from '@/components/MultiSelect'
import { cn } from '@/lib/cn'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, Empty, PageHead, Paged, SearchInput } from '@/components/ui'
import { db } from '@/lib/supabase'
import { listProducts } from '@/masters/api'
import { tmCall } from './tm'
import { useTenant } from '@/tenant/useTenant'

type Course = { id: string; title: string; is_published: boolean | null; services: { id: string; name: string }[]; students: number; synced_at: string; description?: string | null }
type Svc = { product_id: string; name: string; students: number; revenue: number }

const n = (v: number) => Number(v ?? 0).toLocaleString('en-IN')
const rs = (v: number) => `₹${Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`

/**
 * Courses → Courses: the content on TagMango (recordings, videos). Not sold on their own: each is opened by the
 * services linked to it. Students = everyone with an active purchase of one of those services, each person once.
 */
export function CoursesCatalogPage() {
  const tenant = useTenant()
  const [rows, setRows] = useState<Course[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Course | null>(null)
  const navigate = useNavigate()
  const [tick, setTick] = useState(0)
  const [adding, setAdding] = useState(false)
  const { membership, can } = useAuth()
  // create a course: staff, or a team given Courses → Add
  const staff = isStaff(membership) || can('courses', 'add')
  // from a service page: /courses?open=<course id>
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    const want = params.get('open')
    if (want && rows) {
      const c = rows.find((r) => r.id === want)
      if (c) setOpen(c)
      setParams({}, { replace: true })
    }
  }, [params, rows, setParams])
  useEffect(() => {
    void db()
      .rpc('tm_course_list', { p_tenant: tenant.id })
      .then(({ data, error: e }) => {
        if (e) return setError(e.message)
        const list = (data ?? []) as Course[]
        setRows(list)
        // the open course follows the new numbers
        setOpen((o) => (o ? (list.find((c) => c.id === o.id) ?? o) : o))
      })
  }, [tenant.id, tick])
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (rows ?? []).filter((c) => !t || c.title.toLowerCase().includes(t) || c.services.some((s) => s.name.toLowerCase().includes(t)))
  }, [rows, q])
  const synced = rows?.reduce((m, r) => (r.synced_at > m ? r.synced_at : m), '') ?? ''

  return (
    <>
      <PageHead
        actions={
          staff ? (
            <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
              <Plus size={16} /> Create course
            </button>
          ) : undefined
        }
        title="Courses"
        subtitle={`The courses (recordings) on TagMango, and the services that open each one.${synced ? ` Updated from TagMango ${new Date(synced).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.` : ''}`}
      />
      {error && <div className="alert alert-error">{error}</div>}
      <div className="panel">
        <div className="panel-bar">
          <SearchInput placeholder="Course or service" value={q} onChange={setQ} />
          <span className="muted small">{rows ? `${shown.length} of ${rows.length} courses` : ''}</span>
        </div>
        {!rows ? (
          <div className="empty">Loading…</div>
        ) : !shown.length ? (
          <Empty icon={BookOpen}>{rows.length ? 'No course matches.' : 'No courses yet: they come from TagMango with the next sync.'}</Empty>
        ) : (
          <Paged rows={shown} reset={q}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Course</th>
                      <th>Opened by (services)</th>
                      <th className="right" title="People with an active purchase of any of its services, each once">Students</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((c) => (
                      <tr key={c.id} className="is-clickable" onClick={() => navigate(`/courses/${c.id}`)}>
                        <td>
                          <b>{c.title}</b>
                        </td>
                        <td>
                          <div className="row" style={{ gap: 4 }}>
                            {c.services.slice(0, 3).map((s) => (
                              <span key={s.id} className="badge badge-muted" title={s.name}>
                                {s.name.length > 34 ? `${s.name.slice(0, 33)}…` : s.name}
                              </span>
                            ))}
                            {c.services.length > 3 && <span className="badge badge-brand">+{c.services.length - 3} more</span>}
                            {!c.services.length && <span className="muted small">None</span>}
                          </div>
                        </td>
                        <td className="right">{n(c.students)}</td>
                        <td>
                          <span className={`badge ${c.is_published === false ? 'badge-muted' : 'badge-success'}`}>{c.is_published === false ? 'Draft' : 'Published'}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Paged>
        )}
      </div>
      {adding && (
        <NewCourseDrawer
          tenantId={tenant.id}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false)
            setTick((t) => t + 1)
          }}
        />
      )}
      {open && <CourseDrawer tenantId={tenant.id} course={open} onClose={() => setOpen(null)} onChanged={() => setTick((t) => t + 1)} />}
    </>
  )
}

/** a course on the right: the services that open it, with their students and revenue; staff add / remove services (on TagMango) */
function CourseDrawer({ tenantId, course, onClose, onChanged }: { tenantId: string; course: Course; onClose: () => void; onChanged: () => void }) {
  const { membership, can } = useAuth()
  const canEdit = isStaff(membership) || can('courses', 'edit')
  const [svc, setSvc] = useState<Svc[] | null>(null)
  const [all, setAll] = useState<{ value: string; label: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [removing, setRemoving] = useState<Svc | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    void db()
      .rpc('tm_course_services_stats', { p_tenant: tenantId, p_course: course.id })
      .then(({ data }) => setSvc((data ?? []) as Svc[]))
  }, [tenantId, course.id, tick])
  useEffect(() => {
    if (!canEdit) return
    listProducts(tenantId).then((ps) => setAll(ps.filter((p) => p.source === 'tagmango').map((p) => ({ value: p.id, label: `${p.name}${p.is_active ? '' : ' (inactive)'}` }))), () => undefined)
  }, [tenantId, canEdit])
  const have = new Set((svc ?? []).map((s) => s.product_id))
  const [title, setTitle] = useState(course.title)
  const [desc, setDesc] = useState(course.description ?? '')
  async function saveCourse(data: Record<string, unknown>, done: string) {
    setBusy(true)
    setError(null)
    setOk(null)
    try {
      await tmCall({ action: 'course_save', tenant_id: tenantId, course_id: course.id, data })
      setOk(done)
      onChanged()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  async function setServices(ids: string[], done: string) {
    setBusy(true)
    setError(null)
    setOk(null)
    const { error: e } = await db().functions.invoke('tagmango', { body: { action: 'course_services', tenant_id: tenantId, course_id: course.id, product_ids: ids } })
    if (e) {
      const ctx = (e as { context?: Response }).context
      const b = ctx ? await ctx.json().catch(() => null) : null
      setError(b?.error ?? e.message)
    } else {
      setOk(done)
      setTick((t) => t + 1)
      onChanged()
    }
    setBusy(false)
    setRemoving(null)
  }

  return (
    <Drawer open width={560} onClose={onClose} title={course.title}>
      <p className="muted small" style={{ marginTop: 0 }}>
        {n(course.students)} students can open this course (each person once, through any of its {course.services.length} services).
        {canEdit ? ' Adding or removing a service changes it on TagMango.' : ' Set on TagMango.'}
      </p>
      {error && <div className="alert alert-error small">{error}</div>}
      <Flash msg={ok ?? undefined} dep={ok} />
      {canEdit && (
        <FormSection title="Course details" description="Saved on TagMango. The recordings (modules and videos) are added on TagMango.">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className={cn('badge', course.is_published === false ? 'badge-muted' : 'badge-success')}>{course.is_published === false ? 'Draft' : 'Published'}</span>
            <label className={cn('tgl', course.is_published !== false && 'is-on')} title={course.is_published === false ? 'Publish on TagMango' : 'Unpublish (back to draft) on TagMango'}>
              <input type="checkbox" role="switch" checked={course.is_published !== false} disabled={busy} onChange={() => void saveCourse({ isPublished: course.is_published === false }, course.is_published === false ? 'Published on TagMango.' : 'Unpublished (draft) on TagMango.')} />
              <span className="tgl-track" aria-hidden="true">
                <span className="tgl-knob" />
              </span>
              Published
            </label>
          </div>
          <Label htmlFor="cd-title">Course title</Label>
          <TextInput id="cd-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Label htmlFor="cd-desc">Description</Label>
          <TextArea id="cd-desc" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Optional" />
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Button size="sm" disabled={busy || !title.trim() || (title === course.title && desc === (course.description ?? ''))} onClick={() => void saveCourse({ title: title.trim(), description: desc }, 'Course details saved on TagMango.')}>
              {busy ? 'Saving…' : 'Save details'}
            </Button>
          </div>
        </FormSection>
      )}
      {canEdit && (
        <div className="stack" style={{ gap: 6, marginBottom: 12 }}>
          <span className="field-label">Add a service</span>
          <SearchSelect
            value={null}
            onChange={(v) => {
              if (!v || have.has(v)) return
              const name = all.find((o) => o.value === v)?.label ?? 'the service'
              void setServices([...have, v], `${name} now opens this course.`)
            }}
            options={all.filter((o) => !have.has(o.value))}
            placeholder={busy ? 'Saving on TagMango…' : 'Pick a service to open this course'}
          />
        </div>
      )}
      {!svc ? (
        <div className="muted small">Loading…</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Service</th>
                <th className="right">Students</th>
                <th className="right">Revenue</th>
                {canEdit && <th />}
              </tr>
            </thead>
            <tbody>
              {svc.map((s) => (
                <tr key={s.product_id}>
                  <td>{s.name}</td>
                  <td className="right">{n(s.students)}</td>
                  <td className="right">{rs(s.revenue)}</td>
                  {canEdit && (
                    <td className="right">
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        aria-label={`Remove ${s.name}`}
                        title={svc.length <= 1 ? 'A course needs at least one service' : 'Remove this service from the course'}
                        disabled={busy || svc.length <= 1}
                        onClick={() => setRemoving(s)}
                      >
                        <X size={15} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {removing && (
        <ConfirmModal
          open
          danger
          title={`Remove ${removing.name}?`}
          message={`${removing.name} will no longer open “${course.title}” on TagMango: its ${n(removing.students)} ${removing.students === 1 ? 'student loses' : 'students lose'} access to this course (unless another of its services gives it to them).`}
          confirmLabel="Remove"
          busy={busy}
          onConfirm={() => void setServices([...have].filter((x) => x !== removing.product_id), `${removing.name} removed from this course.`)}
          onCancel={() => setRemoving(null)}
        />
      )}
    </Drawer>
  )
}

/** Create a course on TagMango: a title, a description and the services that open it (made as a Draft) */
function NewCourseDrawer({ tenantId, onClose, onSaved }: { tenantId: string; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState('')
  const [desc, setDesc] = useState('')
  const [ids, setIds] = useState<string[]>([])
  const [opts, setOpts] = useState<{ value: string; label: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    listProducts(tenantId).then((ps) => setOpts(ps.filter((p) => p.source === 'tagmango').map((p) => ({ value: p.id, label: p.name }))), () => undefined)
  }, [tenantId])
  async function save() {
    if (!title.trim()) return setError('Enter the course title.')
    if (!ids.length) return setError('Pick at least one service that opens this course.')
    setBusy(true)
    setError(null)
    try {
      await tmCall({ action: 'course_save', tenant_id: tenantId, data: { title: title.trim(), description: desc, product_ids: ids } })
      onSaved()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Drawer
      open
      width={560}
      onClose={onClose}
      title="Create course"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button disabled={busy} onClick={() => void save()}>
              {busy ? 'Creating on TagMango…' : 'Create'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Course" description="Made on TagMango as a Draft: add its modules and videos there, then publish it here or on TagMango.">
        <Label htmlFor="nc-title" required>
          Course title
        </Label>
        <TextInput id="nc-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Batch 30: Sampann Sadhana Recordings" />
        <Label htmlFor="nc-desc">Description</Label>
        <TextArea id="nc-desc" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Optional" />
      </FormSection>
      <FormSection title="Opened by" description="The services whose buyers can open this course.">
        <MultiSelect value={ids} onChange={setIds} options={opts} placeholder="Pick services" noun="services" />
        <Hint>At least one.</Hint>
      </FormSection>
    </Drawer>
  )
}
