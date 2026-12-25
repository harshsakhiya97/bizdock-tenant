import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, GraduationCap, IndianRupee, UserPlus, Users } from 'lucide-react'
import { useTenant } from '@/tenant/useTenant'
import { Empty, PageFoot, PageHead, SearchInput, StatCard, Tabs } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { DateRangePicker, presetRange, type Range, type RangeKey } from '@/components/DateRange'
import { groupPeople, itemStats, type CourseItem, type GroupLead, type GroupStudent, type ItemStat, type Kind } from './api'

const nameOf = (r: { first_name: string; last_name: string | null }) => [r.first_name, r.last_name].filter(Boolean).join(' ') || '—'
const day = (d: string | null) => (d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const clock = (d: string) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
const rs = (v: number | null | undefined) => `₹${Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const money = (v: number | null, cur: string | null) => (v == null ? '—' : cur && cur !== 'INR' ? `${cur} ${v}` : rs(v))

/** A major course (every batch / season of it): its students and its leads (an unpaid TagMango checkout, not bought) */
export function CourseGroupPage() {
  const tenant = useTenant()
  const navigate = useNavigate()
  const { group = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const kind: Kind = params.get('tab') === 'leads' ? 'leads' : 'students'
  // a major course (/major-courses/Sampann%20Sadhana) or one course (/major-courses/course?course=<id>)
  const courseId = params.get('course')
  const target: CourseItem = courseId ? { course: courseId } : { group }
  const keep: Record<string, string> = courseId ? { course: courseId } : {}
  // the dates come from the Dashboard (in the address); none = this month
  const range: Range = params.get('from') || params.get('key') ? { key: (params.get('key') as RangeKey) || 'custom', from: params.get('from') ?? '', to: params.get('to') ?? '' } : presetRange('thisMonth')
  const setRange = (r: Range) => setParams({ ...keep, ...(kind === 'leads' ? { tab: 'leads' } : {}), key: r.key, from: r.from, to: r.to })
  const setTab = (t: Kind) => setParams({ ...keep, ...(t === 'leads' ? { tab: 'leads' } : {}), key: range.key, from: range.from, to: range.to })
  const [stats, setStats] = useState<ItemStat | null>(null)
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(20)
  const [data, setData] = useState<{ total: number; rows: (GroupStudent | GroupLead)[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setStats(null)
    itemStats(tenant.id, [target], range.from, range.to).then((r) => setStats(r[0] ?? null), (e: Error) => setError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant.id, group, courseId, range.from, range.to])
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(q.trim()), 300)
    return () => window.clearTimeout(t)
  }, [q])
  useEffect(() => setPage(1), [debounced, kind, perPage, range.from, range.to])
  useEffect(() => {
    let live = true
    setData(null)
    groupPeople(tenant.id, target, kind, debounced, perPage, (page - 1) * perPage, range.from, range.to).then(
      (d) => live && setData(d),
      (e: Error) => live && setError(e.message),
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant.id, group, courseId, kind, debounced, page, perPage, range.from, range.to])

  async function exportAll() {
    const { rows } = await groupPeople(tenant.id, target, kind, debounced, 100000, 0, range.from, range.to)
    if (kind === 'students') {
      const out: unknown[][] = [['Name', 'Phone', 'Email', 'City', 'Courses bought', 'Purchases', 'Paid', 'First purchase', 'Last purchase']]
      for (const r of rows as GroupStudent[]) out.push([nameOf(r), r.phone, r.email, r.city, r.courses, r.purchases, r.paid, r.first_date, r.last_date])
      downloadCsv(out, `${stats?.label ?? group}-students`)
    } else {
      const out: unknown[][] = [['Name', 'Phone', 'Email', 'City', 'Course tried', 'Tries', 'Last try', 'Amount', 'Currency']]
      for (const r of rows as GroupLead[]) out.push([nameOf(r), r.phone, r.email, r.city, r.course, r.tries, `${day(r.last_at)} ${clock(r.last_at)}`, r.amount, r.currency])
      downloadCsv(out, `${stats?.label ?? group}-leads`)
    }
  }

  const open = (id: string) => navigate(kind === 'students' ? `/customers/${id}` : `/leads/${id}`)
  return (
    <>
      <div className="row page-top" style={{ gap: 8 }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
          <ArrowLeft size={15} /> Back
        </button>
      </div>
      <PageHead
        title={stats?.label ?? (courseId ? 'Course' : group)}
        subtitle={
          <>
            {courseId ? 'Customers who bought it' : 'Customers who bought any of its courses'} in these dates · leads: their TagMango payment failed in these dates and they
            haven’t bought it.
          </>
        }
        actions={
          <>
            <DateRangePicker value={range} onChange={setRange} allDates />
            <button type="button" className="btn btn-outline" onClick={() => void exportAll()}>
              Export CSV
            </button>
          </>
        }
      />
      {error && <div className="alert alert-error small">{error}</div>}
      <div className="stat-grid">
        <StatCard icon={Users} tone="success" value={(stats?.students ?? 0).toLocaleString('en-IN')} label="Customers" onClick={() => setTab('students')} />
        <StatCard icon={UserPlus} tone="warning" value={(stats?.leads ?? 0).toLocaleString('en-IN')} label="Leads" hint="payment failed, not bought" onClick={() => setTab('leads')} />
        <StatCard icon={IndianRupee} tone="brand" value={rs(stats?.revenue)} label="Revenue" hint="with GST" />
        <StatCard icon={GraduationCap} tone="info" value={stats?.courses ?? 0} label="Courses" hint={courseId ? "a single course" : "batches / seasons"} />
      </div>
      <section className="panel">
        <div className="panel-filters">
          <Tabs
            tabs={[`Customers · ${(stats?.students ?? 0).toLocaleString('en-IN')}`, `Leads · ${(stats?.leads ?? 0).toLocaleString('en-IN')}`]}
            value={`${kind === 'leads' ? 'Leads' : 'Customers'} · ${((kind === 'leads' ? stats?.leads : stats?.students) ?? 0).toLocaleString('en-IN')}`}
            onChange={(t) => setTab(t.startsWith('Leads') ? 'leads' : 'students')}
          />
          <SearchInput placeholder="Name, phone, email or city" value={q} onChange={setQ} width={300} />
        </div>
        {!data ? (
          <div className="empty">Loading…</div>
        ) : !data.rows.length ? (
          <Empty icon={kind === 'leads' ? UserPlus : Users}>{debounced ? 'No one matches.' : kind === 'leads' ? 'No leads for this course yet.' : 'No customers yet.'}</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                {kind === 'students' ? (
                  <tr>
                    <th>Customer</th>
                    <th>Courses bought</th>
                    <th className="num">Purchases</th>
                    <th className="num">Paid</th>
                    <th>First purchase</th>
                    <th>Last purchase</th>
                  </tr>
                ) : (
                  <tr>
                    <th>Lead</th>
                    <th>Course tried</th>
                    <th className="num">Tries</th>
                    <th>Last try</th>
                    <th className="num">Amount</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {kind === 'students'
                  ? (data.rows as GroupStudent[]).map((r) => (
                      <tr key={r.lead_id} className="is-clickable" onClick={() => open(r.lead_id)}>
                        <td>
                          <b>{nameOf(r)}</b>
                          <div className="muted small">{[r.phone, r.city].filter(Boolean).join(' · ') || r.email || '—'}</div>
                        </td>
                        <td className="small">{r.courses}</td>
                        <td className="num">{r.purchases}</td>
                        <td className="num">{rs(r.paid)}</td>
                        <td className="nowrap">{day(r.first_date)}</td>
                        <td className="nowrap">{day(r.last_date)}</td>
                      </tr>
                    ))
                  : (data.rows as GroupLead[]).map((r) => (
                      <tr key={r.lead_id} className="is-clickable" onClick={() => open(r.lead_id)}>
                        <td>
                          <b>{nameOf(r)}</b>
                          <div className="muted small">{[r.phone, r.city].filter(Boolean).join(' · ') || r.email || '—'}</div>
                        </td>
                        <td className="small">{r.course}</td>
                        <td className="num">{r.tries}</td>
                        <td className="nowrap">
                          {day(r.last_at)}
                          <div className="muted small">{clock(r.last_at)}</div>
                        </td>
                        <td className="num">{money(r.amount, r.currency)}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        )}
        {!!data?.total && <PageFoot total={data.total} page={page} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />}
      </section>
    </>
  )
}
