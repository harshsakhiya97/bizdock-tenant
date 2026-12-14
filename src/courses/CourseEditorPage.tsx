import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft, BarChart3, ChevronRight, Clock3, FileText, Info, LayoutList, Lock, PlayCircle, RotateCcw } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { isStaff } from '@/auth/staff'
import { Button } from '@/components/Button'
import { FormSection, Hint, Label, TextArea, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { MultiSelect } from '@/components/MultiSelect'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty } from '@/components/ui'
import { cn } from '@/lib/cn'
import { db } from '@/lib/supabase'
import { listProducts } from '@/masters/api'
import { useTenant } from '@/tenant/useTenant'
import { rs, tmCall } from './tm'

type Ref = { _id: string; title?: string; price?: number; inrAmount?: number } | string
type Chapter = { _id: string; title: string; contentType?: string; totalDuration?: number; isFree?: boolean; content?: string }
type Module = { _id: string; title: string; chapters?: Chapter[] }
type DripType = 'by_enrollment' | 'by_date' | 'by_completion' | null
type Course = {
  _id: string
  title: string
  description?: string
  instructor?: string | { name?: string } | null
  coverImage?: string
  defaultVideoChapterThumbnail?: string
  isPublished?: boolean
  mangoes?: Ref[]
  modules?: Module[]
  moduleTerminology?: string
  settings?: { enableDRM?: boolean; disableQna?: boolean; disableComments?: boolean; validityInDays?: number | null; showAsLocked?: { mangoToSell?: Ref | null; mangoesToShowAsPaid?: Ref[] } | null }
  drip?: { type?: DripType; modules?: { moduleId: string; openAfterDays?: number | null; openOnDate?: string | null }[] }
}
type Tab = 'curriculum' | 'information' | 'drip' | 'report'

const idOf = (r: Ref | null | undefined) => (r == null ? '' : typeof r === 'string' ? r : r._id)
const mins = (s?: number) => (s ? `${Math.floor(s / 3600) ? `${Math.floor(s / 3600)}h ` : ''}${Math.round((s % 3600) / 60)}m` : '')

function Toggle({ on, onChange, title, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; title: string; hint: string; disabled?: boolean }) {
  return (
    <div className="ce-setting">
      <div>
        <b>{title}</b>
        <div className="muted small">{hint}</div>
      </div>
      <label className={cn('tgl', on && 'is-on')}>
        <input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-label={title} />
        <span className="tgl-track" aria-hidden="true">
          <span className="tgl-knob" />
        </span>
      </label>
    </div>
  )
}

/** Courses → one course: like TagMango's course editor (Curriculum, Information, Drip, Report), saved on TagMango */
export function CourseEditorPage() {
  const { id = '' } = useParams()
  const tenant = useTenant()
  const { membership, can } = useAuth()
  const staff = isStaff(membership) || can('courses', 'edit')
  const [c, setC] = useState<Course | null>(null)
  const [productOf, setProductOf] = useState<Record<string, string>>({})
  const [opts, setOpts] = useState<{ value: string; label: string }[]>([])
  const [tab, setTab] = useState<Tab>('curriculum')
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    tmCall<{ course: Course; product_of: Record<string, string> }>({ action: 'course_get', tenant_id: tenant.id, course_id: id }).then(
      (r) => {
        setC(r.course)
        setProductOf(r.product_of ?? {})
      },
      (e: Error) => setError(e.message),
    )
  }, [tenant.id, id])
  useEffect(load, [load])
  useEffect(() => {
    listProducts(tenant.id).then((ps) => setOpts(ps.filter((p) => p.source === 'tagmango').map((p) => ({ value: p.id, label: p.name }))), () => undefined)
  }, [tenant.id])

  async function save(data: Record<string, unknown>, done: string) {
    setBusy(true)
    setError(null)
    setOk(null)
    try {
      await tmCall({ action: 'course_save', tenant_id: tenant.id, course_id: id, data })
      setOk(done)
      load()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  const nav: { id: Tab; label: string; icon: typeof Info }[] = [
    { id: 'curriculum', label: 'Curriculum', icon: LayoutList },
    { id: 'information', label: 'Information', icon: FileText },
    { id: 'drip', label: 'Drip', icon: Clock3 },
    { id: 'report', label: 'Report', icon: BarChart3 },
  ]
  return (
    <>
      <div className="row page-top" style={{ gap: 8, justifyContent: 'space-between' }}>
        <div className="row" style={{ gap: 8 }}>
          <Link to="/courses" className="btn btn-ghost btn-sm">
            <ArrowLeft size={15} /> Back to Courses
          </Link>
          <h2 style={{ margin: 0, fontSize: 18 }}>{c?.title ?? 'Course'}</h2>
        </div>
        {c && (
          <div className="row" style={{ gap: 10 }}>
            <span className={cn('badge', c.isPublished ? 'badge-success' : 'badge-muted')}>{c.isPublished ? 'Published' : 'Draft'}</span>
            {staff && (
              <label className={cn('tgl', c.isPublished && 'is-on')} title={c.isPublished ? 'Unpublish (back to draft) on TagMango' : 'Publish on TagMango'}>
                <input type="checkbox" role="switch" checked={!!c.isPublished} disabled={busy} onChange={() => void save({ isPublished: !c.isPublished }, c.isPublished ? 'Unpublished (draft) on TagMango.' : 'Published on TagMango.')} />
                <span className="tgl-track" aria-hidden="true">
                  <span className="tgl-knob" />
                </span>
                Published
              </label>
            )}
            <button type="button" className="btn btn-outline btn-sm" onClick={load} title="Read it again from TagMango">
              <RotateCcw size={14} /> Refresh
            </button>
          </div>
        )}
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      <Flash msg={ok ?? undefined} dep={ok} />
      {!c ? (
        <div className="empty">{error ? '' : 'Loading from TagMango…'}</div>
      ) : (
        <div className="ce-layout">
          <aside className="panel ce-nav">
            {nav.map((n) => (
              <button key={n.id} type="button" className={cn('ce-nav-item', tab === n.id && 'is-active')} onClick={() => setTab(n.id)}>
                <span className="ce-nav-icon">
                  <n.icon size={16} />
                </span>
                {n.label}
                <ChevronRight size={15} style={{ marginLeft: 'auto' }} />
              </button>
            ))}
            <Hint>Comments, QnA, assignments and reviews stay in TagMango.</Hint>
          </aside>
          <section className="panel ce-main">
            {tab === 'curriculum' && <Curriculum c={c} />}
            {tab === 'information' && <Information c={c} productOf={productOf} opts={opts} canEdit={staff} busy={busy} onSave={save} />}
            {tab === 'drip' && <Drip c={c} canEdit={staff} busy={busy} onSave={save} />}
            {tab === 'report' && <Report tenantId={tenant.id} courseId={id} />}
          </section>
        </div>
      )}
    </>
  )
}

/** sections and their chapters (videos, files…) as on TagMango; the content itself is uploaded there */
function Curriculum({ c }: { c: Course }) {
  const word = c.moduleTerminology || 'Section'
  const mods = c.modules ?? []
  return (
    <>
      <div className="ce-head">
        <h3>Curriculum</h3>
        <span className="muted small">
          {mods.length} {word.toLowerCase()}s · {mods.reduce((n, m) => n + (m.chapters?.length ?? 0), 0)} chapters · uploading videos and editing chapters is done on TagMango
        </span>
      </div>
      {!mods.length ? (
        <Empty icon={LayoutList}>No {word.toLowerCase()}s yet. Add them on TagMango.</Empty>
      ) : (
        <div className="stack" style={{ gap: 12 }}>
          {mods.map((m) => (
            <div key={m._id} className="ce-module">
              <div className="ce-module-title">{m.title}</div>
              {(m.chapters ?? []).map((ch, i) => (
                <div key={ch._id} className="ce-chapter">
                  <b>Chapter {i + 1}:</b>
                  {ch.contentType === 'video' ? <PlayCircle size={15} /> : <FileText size={15} />}
                  <span className="cell-clip" style={{ flex: 1, minWidth: 0 }}>
                    {ch.title}
                  </span>
                  {ch.isFree && <span className="badge badge-info">Free</span>}
                  {ch.totalDuration ? <span className="muted small">{mins(ch.totalDuration)}</span> : null}
                  {c.settings?.enableDRM && ch.contentType === 'video' && <span className="badge badge-success">DRM</span>}
                </div>
              ))}
              {!m.chapters?.length && <div className="muted small">No chapters.</div>}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

/** title, instructor, services, description, cover, thumbnail and settings */
function Information({
  c,
  productOf,
  opts,
  canEdit,
  busy,
  onSave,
}: {
  c: Course
  productOf: Record<string, string>
  opts: { value: string; label: string }[]
  canEdit: boolean
  busy: boolean
  onSave: (data: Record<string, unknown>, done: string) => Promise<void>
}) {
  const toCrm = (r: Ref | null | undefined) => productOf[idOf(r)] ?? ''
  const [title, setTitle] = useState(c.title)
  const [instructor, setInstructor] = useState(typeof c.instructor === 'string' ? c.instructor : (c.instructor?.name ?? ''))
  const [services, setServices] = useState<string[]>((c.mangoes ?? []).map(toCrm).filter(Boolean))
  const [desc, setDesc] = useState(c.description ?? '')
  const [cover, setCover] = useState(c.coverImage ?? '')
  const [thumb, setThumb] = useState(c.defaultVideoChapterThumbnail ?? '')
  const [validityOn, setValidityOn] = useState(!!c.settings?.validityInDays)
  const [validity, setValidity] = useState(String(c.settings?.validityInDays ?? ''))
  const sl = c.settings?.showAsLocked
  const [lockedOn, setLockedOn] = useState(!!sl && !!(sl.mangoToSell || sl.mangoesToShowAsPaid?.length))
  const [lockedIn, setLockedIn] = useState<string[]>((sl?.mangoesToShowAsPaid ?? []).map(toCrm).filter(Boolean))
  const [sellWith, setSellWith] = useState<string | null>(toCrm(sl?.mangoToSell) || null)
  const [drm, setDrm] = useState(!!c.settings?.enableDRM)
  const [noQna, setNoQna] = useState(!!c.settings?.disableQna)
  const [noComments, setNoComments] = useState(!!c.settings?.disableComments)
  const [err, setErr] = useState<string | null>(null)
  const label = (pid: string) => opts.find((o) => o.value === pid)?.label ?? 'a service'
  // the service to sell it with: one of its own services
  const sellOpts = services.map((s) => ({ value: s, label: label(s) }))

  async function submit() {
    setErr(null)
    if (!title.trim()) return setErr('Enter the title.')
    if (!services.length) return setErr('Pick at least one service.')
    if (!desc.trim()) return setErr('Enter the description.')
    if (validityOn && !(Number(validity) > 0)) return setErr('Enter the validity in days.')
    if (lockedOn && !sellWith) return setErr('Pick the service to sell this course with.')
    await onSave(
      {
        title: title.trim(),
        instructor: instructor.trim() || null,
        product_ids: services,
        description: desc,
        ...(cover.trim() !== (c.coverImage ?? '') ? { coverImage: cover.trim() } : {}),
        ...(thumb.trim() !== (c.defaultVideoChapterThumbnail ?? '') ? { defaultVideoChapterThumbnail: thumb.trim() } : {}),
        settings: {
          enableDRM: drm,
          disableQna: noQna,
          disableComments: noComments,
          validityInDays: validityOn ? Number(validity) : null,
          showAsLocked: lockedOn ? { mangoToSell: sellWith, mangoesToShowAsPaid: lockedIn } : null,
        },
      },
      'Course information saved on TagMango.',
    )
  }
  const off = !canEdit
  return (
    <>
      <div className="ce-head">
        <h3>Set-up your course</h3>
        {canEdit && (
          <Button disabled={busy} onClick={() => void submit()}>
            {busy ? 'Saving on TagMango…' : 'Save changes'}
          </Button>
        )}
      </div>
      {err && <div className="alert alert-error small">{err}</div>}
      <FormSection title="Information">
        <Label htmlFor="ce-title" required>
          Title
        </Label>
        <TextInput id="ce-title" value={title} maxLength={100} disabled={off} onChange={(e) => setTitle(e.target.value)} />
        <Label htmlFor="ce-ins">Instructor (optional)</Label>
        <TextInput id="ce-ins" value={instructor} maxLength={100} disabled={off} onChange={(e) => setInstructor(e.target.value)} placeholder="Name" />
        <Label required>Services</Label>
        <MultiSelect value={services} onChange={setServices} options={opts} placeholder="Pick services" noun="services" />
        <Hint>Whoever bought one of these can open the course.</Hint>
        <Label htmlFor="ce-desc" required>
          Description
        </Label>
        <TextArea id="ce-desc" rows={4} value={desc} disabled={off} onChange={(e) => setDesc(e.target.value)} />
      </FormSection>
      <FormSection title="Images" description="Image links (750×422 px recommended). Upload the file on TagMango and paste its link, or keep the current one.">
        <div className="form-grid">
          <div>
            <Label htmlFor="ce-cover" required>
              Cover image
            </Label>
            <TextInput id="ce-cover" value={cover} disabled={off} onChange={(e) => setCover(e.target.value)} />
            {cover && <img src={cover} alt="" className="sv-cover-preview" />}
          </div>
          <div>
            <Label htmlFor="ce-thumb">Default video thumbnail</Label>
            <TextInput id="ce-thumb" value={thumb} disabled={off} onChange={(e) => setThumb(e.target.value)} />
            {thumb && <img src={thumb} alt="" className="sv-cover-preview" />}
          </div>
        </div>
      </FormSection>
      <FormSection title="Settings">
        <div className="stack" style={{ gap: 8 }}>
          <Toggle on={validityOn} onChange={setValidityOn} title="Validity" hint="How long customers can view this course." disabled={off} />
          {validityOn && (
            <div style={{ maxWidth: 220 }}>
              <Label htmlFor="ce-valid">Days</Label>
              <TextInput id="ce-valid" type="number" min={1} value={validity} disabled={off} onChange={(e) => setValidity(e.target.value)} />
            </div>
          )}
          <Toggle on={lockedOn} onChange={setLockedOn} title="Show as locked" hint="Show this course as locked to customers of other services." disabled={off} />
          {lockedOn && (
            <div className="stack" style={{ gap: 6, padding: '0 12px 8px' }}>
              <Label>Services where it’s listed as locked</Label>
              <MultiSelect value={lockedIn} onChange={setLockedIn} options={opts} placeholder="Pick services" noun="services" />
              <Label>Service to sell this course with</Label>
              <SearchSelect value={sellWith} onChange={setSellWith} options={sellOpts} placeholder="Pick one of its services" />
            </div>
          )}
          <Toggle on={drm} onChange={setDrm} title="Enable DRM" hint="Stops customers downloading or sharing the course content." disabled={off} />
        </div>
      </FormSection>
      <FormSection title="Engagement">
        <div className="stack" style={{ gap: 8 }}>
          <Toggle on={noQna} onChange={setNoQna} title="Disable QnA" hint="Customers can’t ask questions on this course." disabled={off} />
          <Toggle on={noComments} onChange={setNoComments} title="Disable comments" hint="Customers can’t comment on this course." disabled={off} />
        </div>
      </FormSection>
    </>
  )
}

/** when each section unlocks: by enrolment date, on a date, by completion, or no drip */
function Drip({ c, canEdit, busy, onSave }: { c: Course; canEdit: boolean; busy: boolean; onSave: (data: Record<string, unknown>, done: string) => Promise<void> }) {
  const word = c.moduleTerminology || 'Section'
  const mods = c.modules ?? []
  const [type, setType] = useState<DripType>(c.drip?.type ?? null)
  const init = useMemo(() => Object.fromEntries((c.drip?.modules ?? []).map((m) => [m.moduleId, m])), [c.drip])
  const [days, setDays] = useState<Record<string, string>>(() => Object.fromEntries(mods.map((m) => [m._id, init[m._id]?.openAfterDays != null ? String(init[m._id].openAfterDays) : ''])))
  const [dates, setDates] = useState<Record<string, string>>(() => Object.fromEntries(mods.map((m) => [m._id, init[m._id]?.openOnDate ? String(init[m._id].openOnDate).slice(0, 10) : ''])))
  const [err, setErr] = useState<string | null>(null)
  const TYPES: { value: DripType; label: string; hint: string }[] = [
    { value: 'by_enrollment', label: 'Student enrolment date', hint: 'Each section opens some days after the student joins.' },
    { value: 'by_date', label: 'On a specific date', hint: 'Each section opens on a date.' },
    { value: 'by_completion', label: 'By completion', hint: 'A section opens when the one before is finished.' },
    { value: null, label: 'No drip', hint: 'Everything is open at once.' },
  ]
  async function submit() {
    setErr(null)
    let drip: Record<string, unknown> = { type }
    if (type === 'by_enrollment') {
      if (mods.some((m) => days[m._id] === '' || Number(days[m._id]) < 0)) return setErr(`Enter the days for every ${word.toLowerCase()} (0 = straight away).`)
      drip = { type, modules: mods.map((m) => ({ moduleId: m._id, openAfterDays: Number(days[m._id]) })) }
    } else if (type === 'by_date') {
      if (mods.some((m) => !dates[m._id])) return setErr(`Pick a date for every ${word.toLowerCase()}.`)
      drip = { type, modules: mods.map((m) => ({ moduleId: m._id, openOnDate: new Date(`${dates[m._id]}T00:00:00`).toISOString() })) }
    }
    await onSave({ drip }, 'Drip schedule saved on TagMango.')
  }
  return (
    <>
      <div className="ce-head">
        <h3>Drip schedule</h3>
        {canEdit && (
          <Button disabled={busy} onClick={() => void submit()}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        )}
      </div>
      {err && <div className="alert alert-error small">{err}</div>}
      <Label>Drip type</Label>
      <div className="ce-drip-types">
        {TYPES.map((t) => (
          <label key={String(t.value)} className={cn('ce-drip-type', type === t.value && 'is-on')} title={t.hint}>
            <input type="radio" name="drip" checked={type === t.value} disabled={!canEdit} onChange={() => setType(t.value)} /> {t.label}
          </label>
        ))}
      </div>
      {(type === 'by_enrollment' || type === 'by_date') && (
        <div className="stack" style={{ gap: 10, marginTop: 14 }}>
          {mods.map((m, i) => (
            <div key={m._id} className="ce-module">
              <div className="ce-module-title">
                {word} {i + 1}: {m.title}
              </div>
              <div className="muted small">{m.chapters?.length ?? 0} chapters</div>
              <div className="row" style={{ gap: 8, marginTop: 6 }}>
                <span>{type === 'by_date' ? 'will be unlocked on' : 'will be unlocked after'}</span>
                {type === 'by_date' ? (
                  <TextInput type="date" value={dates[m._id] ?? ''} disabled={!canEdit} onChange={(e) => setDates((d) => ({ ...d, [m._id]: e.target.value }))} style={{ width: 180 }} />
                ) : (
                  <>
                    <TextInput type="number" min={0} value={days[m._id] ?? ''} disabled={!canEdit} onChange={(e) => setDays((d) => ({ ...d, [m._id]: e.target.value }))} style={{ width: 100 }} />
                    <span>days of enrolment</span>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {!mods.length && <Hint>Add sections on TagMango first.</Hint>}
    </>
  )
}

/** the services that open it: students and revenue */
function Report({ tenantId, courseId }: { tenantId: string; courseId: string }) {
  const [rows, setRows] = useState<{ product_id: string; name: string; students: number; revenue: number }[] | null>(null)
  useEffect(() => {
    void db()
      .rpc('tm_course_services_stats', { p_tenant: tenantId, p_course: courseId })
      .then(({ data }) => setRows((data ?? []) as never))
  }, [tenantId, courseId])
  const total = (rows ?? []).reduce((a, r) => a + Number(r.students), 0)
  return (
    <>
      <div className="ce-head">
        <h3>Report</h3>
        <span className="muted small">Students of each service that opens it (a person with two services counts in both)</span>
      </div>
      {!rows ? (
        <div className="empty">Loading…</div>
      ) : !rows.length ? (
        <Empty icon={Lock}>No services open this course.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Service</th>
                <th className="right">Students</th>
                <th className="right">Revenue</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.product_id}>
                  <td>
                    <Link to={`/services/${r.product_id}`}>{r.name}</Link>
                  </td>
                  <td className="right">{Number(r.students).toLocaleString('en-IN')}</td>
                  <td className="right">{rs(r.revenue)}</td>
                </tr>
              ))}
              <tr>
                <td className="muted">Total (with overlaps)</td>
                <td className="right">{total.toLocaleString('en-IN')}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
