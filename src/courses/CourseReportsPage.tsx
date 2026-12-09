import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { GraduationCap, IndianRupee, UserPlus, Users } from 'lucide-react'
import { DateRangePicker, presetRange, type Range } from '@/components/DateRange'
import { MultiSelect } from '@/components/MultiSelect'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageFoot, PageHead, SearchInput, StatCard } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { db } from '@/lib/supabase'
import { freshRange, useKept } from '@/lib/useKept'
import { useTenant } from '@/tenant/useTenant'
import { itemHref } from './api'
import { StatPeopleModal, type StatKind } from './StatPeopleModal'

type Row = {
  id: string
  name: string
  course_group: string | null
  level: number
  price: number
  is_active: boolean
  students: number
  new_students: number
  purchases: number
  revenue: number
  refunds: number
  refunded: number
  leads: number
  first_sale: string | null
  last_sale: string | null
}
type SortKey = 'revenue' | 'students' | 'new_students' | 'leads' | 'refunds' | 'name' | 'last_sale'

const n = (v: number) => Number(v ?? 0).toLocaleString('en-IN')
const rs = (v: number) => `₹${Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
const day = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const SORTS: { value: SortKey; label: string }[] = [
  { value: 'revenue', label: 'Highest revenue first' },
  { value: 'students', label: 'Most students first' },
  { value: 'new_students', label: 'Most new students first' },
  { value: 'leads', label: 'Most failed payments first' },
  { value: 'refunds', label: 'Most refunds first' },
  { value: 'last_sale', label: 'Latest sale first' },
  { value: 'name', label: 'Name A–Z' },
]

/** Course reports: every course / batch side by side for the chosen dates; a row opens that course's students and leads */
export function CourseReportsPage() {
  const tenant = useTenant()
  const navigate = useNavigate()
  const [range, setRange] = useKept<Range>(`course-reports.${tenant.id}.range`, () => presetRange('thisMonth'), freshRange)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  // ticked major courses (g:…), single courses (c:…) and / or __none; none ticked = all courses
  const [picks, setPicks] = useState<string[]>([])
  const [sort, setSort] = useState<SortKey>('revenue')
  const [hideEmpty, setHideEmpty] = useState(true)
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(20)
  const [stat, setStat] = useState<StatKind | null>(null)

  useEffect(() => {
    let live = true
    setRows(null)
    db()
      .rpc('course_report', { p_tenant: tenant.id, p_from: range.from || null, p_to: range.to || null })
      .then(({ data, error: e }) => {
        if (!live) return
        if (e) return setError(e.message)
        setRows(((data ?? []) as Row[]).map((r) => ({ ...r, revenue: Number(r.revenue), refunded: Number(r.refunded), price: Number(r.price) })))
      })
    return () => {
      live = false
    }
  }, [tenant.id, range.from, range.to])
  useEffect(() => setPage(1), [q, picks, sort, hideEmpty, range.from, range.to])

  const groups = useMemo(() => [...new Set((rows ?? []).map((r) => r.course_group).filter(Boolean) as string[])].sort(), [rows])
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    const out = (rows ?? []).filter(
      (r) =>
        (!t || r.name.toLowerCase().includes(t)) &&
        (!picks.length || picks.includes(`c:${r.id}`) || (r.course_group ? picks.includes(`g:${r.course_group}`) : picks.includes('__none'))) &&
        (!hideEmpty || picks.includes(`c:${r.id}`) || r.students || r.leads || r.refunds),
    )
    return out.sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name) : sort === 'last_sale' ? (b.last_sale ?? '').localeCompare(a.last_sale ?? '') : Number(b[sort]) - Number(a[sort]),
    )
  }, [rows, q, picks, sort, hideEmpty])
  const sum = shown.reduce((a, r) => ({ students: a.students + r.students, news: a.news + r.new_students, leads: a.leads + r.leads, revenue: a.revenue + r.revenue }), {
    students: 0,
    news: 0,
    leads: 0,
    revenue: 0,
  })
  const shownIds = useMemo(() => shown.map((r) => r.id), [shown])
  // students counted once each (a student with two of these courses is one student), as in the list behind the card
  const [people, setPeople] = useState<{ all: number; news: number } | null>(null)
  const idsKey = shownIds.join(',')
  useEffect(() => {
    let live = true
    setPeople(null)
    if (!shownIds.length) return
    const ask = (kind: string) =>
      db()
        .rpc('course_set_people', { p_tenant: tenant.id, p_ids: shownIds, p_kind: kind, p_limit: 0, p_offset: 0, p_from: range.from || null, p_to: range.to || null })
        .then(({ data }) => Number((data as { total?: number } | null)?.total ?? 0))
    void Promise.all([ask('students'), ask('new')]).then(([all, news]) => live && setPeople({ all, news }))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant.id, idsKey, range.from, range.to])
  const paged = shown.slice((page - 1) * perPage, page * perPage)
  const q2 = { key: range.key, from: range.from, to: range.to }

  function exportCsv() {
    const out: unknown[][] = [['Course', 'Major course', 'Level', 'Price', 'Students', 'New students', 'Purchases', 'Revenue', 'Failed payments', 'Refunds', 'Refunded', 'First sale', 'Last sale', 'Active']]
    for (const r of shown)
      out.push([r.name, r.course_group ?? '', r.level, r.price, r.students, r.new_students, r.purchases, r.revenue, r.leads, r.refunds, r.refunded, r.first_sale ?? '', r.last_sale ?? '', r.is_active ? 'Yes' : 'No'])
    downloadCsv(out, 'course-reports')
  }

  return (
    <>
      <PageHead
        title="Course reports"
        subtitle="Every course and batch for the chosen dates: students, new students, failed payments, revenue and refunds. Click a course for its people."
        actions={<DateRangePicker value={range} onChange={setRange} allDates />}
        onExport={exportCsv}
      />
      {error && <div className="alert alert-error small">{error}</div>}
      <div className="stat-grid">
        <StatCard icon={GraduationCap} tone="brand" value={n(shown.length)} label="Courses" hint={picks.length ? `${picks.length} picked` : 'shown below'} />
        <StatCard icon={Users} tone="success" value={n(people?.all ?? sum.students)} label="Students" hint={`${n(people?.news ?? sum.news)} new · each counted once`} onClick={() => setStat('students')} />
        <StatCard icon={UserPlus} tone="warning" value={n(sum.leads)} label="Failed payments" hint="tried, not bought" onClick={() => setStat('leads')} />
        <StatCard icon={IndianRupee} tone="info" value={rs(sum.revenue)} label="Revenue" hint="with GST" onClick={() => setStat('sales')} />
      </div>
      {stat && (
        <StatPeopleModal tenantId={tenant.id} ids={shownIds} kind={stat} from={range.from} to={range.to} onClose={() => setStat(null)} />
      )}
      <section className="panel">
        <div className="panel-filters">
          <SearchInput placeholder="Course or batch name" value={q} onChange={setQ} width={260} />
          <div style={{ width: 260 }}>
            <MultiSelect
              value={picks}
              onChange={setPicks}
              noun="courses"
              ariaLabel="Courses"
              options={[
                ...groups.map((g) => ({ value: `g:${g}`, label: g, group: 'Major courses (all batches)' })),
                { value: '__none', label: 'Not in a major course', group: 'Major courses (all batches)' },
                ...[...(rows ?? [])].sort((a, b) => a.name.localeCompare(b.name)).map((r) => ({ value: `c:${r.id}`, label: r.name, group: 'Single courses' })),
              ]}
              placeholder="All courses"
              searchPlaceholder="Search courses"
            />
          </div>
          <div style={{ width: 220 }}>
            <SearchSelect value={sort} onChange={(v) => setSort((v as SortKey) || 'revenue')} options={SORTS} />
          </div>
          <label className="row small" style={{ gap: 6 }}>
            <input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)} /> Hide courses with no activity
          </label>
        </div>
        {!rows ? (
          <div className="empty">Loading…</div>
        ) : !shown.length ? (
          <Empty icon={GraduationCap}>No courses match.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Course</th>
                  <th className="num">Students</th>
                  <th className="num">New</th>
                  <th className="num">Failed payments</th>
                  <th className="num">Revenue</th>
                  <th className="num">Refunds</th>
                  <th>Sales</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((r) => (
                  <tr key={r.id} className="is-clickable" onClick={() => navigate(itemHref({ course: r.id }, q2))}>
                    <td>
                      <b>{r.name}</b>
                      <div className="muted small">
                        {[r.course_group, `Level ${r.level}`, r.is_active ? null : 'inactive'].filter(Boolean).join(' · ')}
                      </div>
                    </td>
                    <td className="num">{n(r.students)}</td>
                    <td className="num">{n(r.new_students)}</td>
                    <td
                      className="num"
                      onClick={(e) => {
                        e.stopPropagation()
                        navigate(itemHref({ course: r.id }, { ...q2, tab: 'leads' }))
                      }}
                    >
                      {r.leads ? <span className="mc-link">{n(r.leads)}</span> : 0}
                    </td>
                    <td className="num">
                      <b>{rs(r.revenue)}</b>
                    </td>
                    <td className="num">{r.refunds ? <span className="text-danger">{r.refunds} · {rs(r.refunded)}</span> : '—'}</td>
                    <td className="nowrap small">{r.first_sale ? `${day(r.first_sale)} – ${day(r.last_sale)}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!!shown.length && <PageFoot total={shown.length} page={page} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />}
      </section>
    </>
  )
}
