import { freshRange, useKept } from '@/lib/useKept'
import { withRetry } from '@/lib/retry'
import { MultiSelect } from '@/components/MultiSelect'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { BadgeIndianRupee, Gift, ShoppingBag, Users } from 'lucide-react'
import { defaultRange, DateRangePicker, type Range } from '@/components/DateRange'
import { SortTh, sortParam, type ServerSort } from '@/components/SortTh'
import { Empty, PageFoot, PageHead, SearchInput, StatCard } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { db } from '@/lib/supabase'
import { listProducts } from '@/masters/api'
import { useTenant } from '@/tenant/useTenant'

type Source = 'paid' | 'manual' | 'rigi'
type Row = {
  id: string
  lead_id: string | null
  name: string
  purchase_date: string
  purchased_at: string | null
  total_amount: number
  paid_amount: number
  refund_amount: number | null
  status: string
  notes: string | null
  source: Source
  given_on_tagmango: boolean
  tm_status: string | null
  buyer: string
  phone: string | null
  email: string | null
}
type Page = {
  total: number
  rows: Row[]
  stats: { count?: number; billed?: number; paid?: number; paid_count?: number; manual?: number; students?: number }
  denied?: boolean
}

const rs = (n: number | null | undefined) => `₹${Number(n ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const clock = (d: string | null) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }) : '')
const SOURCE: Record<Source, { label: string; tone: string }> = {
  paid: { label: 'Paid', tone: 'badge-success' },
  manual: { label: 'Manually attached', tone: 'badge-info' },
  rigi: { label: 'Rigi', tone: 'badge-brand' },
}

/** Billing → Purchases: every course a student has — Paid (TagMango checkout) or Manually attached (given on the TagMango dashboard, or attached in the CRM and ordered on TagMango). */
export function PurchasesPage() {
  const tenant = useTenant()
  const navigate = useNavigate()
  const [q, setQ] = useKept(`purchases.${tenant.id}.q`, '')
  const [debounced, setDebounced] = useState(q)
  const [range, setRange] = useKept<Range>(`purchases.${tenant.id}.range`, defaultRange, freshRange)
  const [source, setSource] = useKept<string[]>(`purchases.${tenant.id}.sources`, [])
  const [course, setCourse] = useKept<string[]>(`purchases.${tenant.id}.courses`, [])
  const [courses, setCourses] = useState<{ id: string; name: string }[]>([])
  const [sort, setSort] = useKept<ServerSort>(`purchases.${tenant.id}.sort`, null)
  const [page, setPage] = useKept(`purchases.${tenant.id}.page`, 1)
  const [perPage, setPerPage] = useKept(`purchases.${tenant.id}.perPage`, 20)
  const [data, setData] = useState<Page | null>(null)
  const [error, setError] = useState<string | null>(null)
  const req = useRef(0)
  useEffect(() => {
    void listProducts(tenant.id).then(
      (p) => setCourses(p.filter((x) => x.kind === 'product').map((x) => ({ id: x.id, name: x.name }))),
      () => setCourses([]),
    )
  }, [tenant.id])
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(q), 300)
    return () => window.clearTimeout(t)
  }, [q])
  // a filter change goes back to page 1 (not on opening the page, so Back keeps the page)
  const firstRun = useRef(true)
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false
      return
    }
    setPage(1)
  }, [debounced, range, source, course, perPage, sort])
  const load = useCallback(() => {
    const id = ++req.current
    // a busy database (statement timeout): asked again before showing the error
    void withRetry(() =>
      db().rpc('purchases_page', {
        p_tenant: tenant.id,
        p_q: debounced || null,
        p_sources: source.length ? source : null,
        p_courses: course.length ? course : null,
        p_from: range.from || null,
        p_to: range.to || null,
        p_offset: (page - 1) * perPage,
        p_limit: perPage,
        p_sort: sortParam(sort),
      }),
    ).then(({ data: d, error: e }) => {
      if (id !== req.current) return
      if (e) return setError(e.message)
      setError(null)
      setData(d as Page)
    })
  }, [tenant.id, debounced, source, course, range, page, perPage, sort])
  useEffect(load, [load])
  const s = data?.stats ?? {}
  // the whole list with these filters and this order, 5,000 at a time
  async function exportAll() {
    const out: unknown[][] = [['Date', 'Time', 'Student', 'Phone', 'Email', 'Course', 'Kind', 'Amount', 'Paid', 'Refund', 'Note']]
    for (let off = 0; off < (data?.total ?? 0); off += 5000) {
      const { data: d, error: e } = await db().rpc('purchases_page', {
        p_tenant: tenant.id,
        p_q: debounced || null,
        p_sources: source.length ? source : null,
        p_courses: course.length ? course : null,
        p_from: range.from || null,
        p_to: range.to || null,
        p_offset: off,
        p_limit: 5000,
        p_sort: sortParam(sort),
      })
      if (e) return setError(e.message)
      for (const r of (d as Page).rows)
        out.push([r.purchase_date, clock(r.purchased_at), r.buyer, r.phone, r.email, r.name, SOURCE[r.source].label, r.total_amount, r.paid_amount, r.refund_amount ?? 0, r.notes ?? ''])
    }
    downloadCsv(out, 'purchases')
  }
  return (
    <>
      <PageHead title="Purchases" onExport={exportAll} subtitle="Every course a student has: paid at TagMango’s checkout, or attached by hand (on TagMango’s dashboard or from a lead here)." />
      {error && <div className="alert alert-error">{error}</div>}
      {data?.denied && <div className="alert alert-error">You don't have access to purchases. Ask the Owner or Admin / HR.</div>}
      <div className="stat-grid">
        <StatCard
          icon={ShoppingBag}
          tone="brand"
          value={(s.count ?? 0).toLocaleString('en-IN')}
          label="Purchases"
          hint={`${(s.paid_count ?? 0).toLocaleString('en-IN')} paid · ${(s.manual ?? 0).toLocaleString('en-IN')} manually attached`}
        />
        <StatCard icon={Gift} tone="info" value={(s.manual ?? 0).toLocaleString('en-IN')} label="Manually attached" hint="on TagMango’s dashboard or from a lead" />
        <StatCard
          icon={BadgeIndianRupee}
          tone="success"
          value={rs(s.paid)}
          label="Paid"
          hint={Number(s.billed ?? 0) - Number(s.paid ?? 0) > 0.01 ? `${rs(Number(s.billed) - Number(s.paid))} due` : 'nothing due'}
        />
        <StatCard icon={Users} tone="warning" value={(s.students ?? 0).toLocaleString('en-IN')} label="Students" hint="with these purchases" />
      </div>
      <section className="panel">
        <div className="panel-filters">
          <SearchInput placeholder="Student, phone, email, course or TagMango ID" value={q} onChange={setQ} width={300} />
          <div style={{ width: 200 }}>
            <MultiSelect
              value={source}
              onChange={setSource}
              placeholder="All kinds"
              noun="kinds"
              options={[
                { value: 'paid', label: 'Paid' },
                { value: 'manual', label: 'Manually attached' },
                { value: 'rigi', label: 'Rigi (old platform)' },
              ]}
            />
          </div>
          <div style={{ width: 260 }}>
            <MultiSelect value={course} onChange={setCourse} placeholder="All courses" noun="courses" options={courses.map((c) => ({ value: c.id, label: c.name }))} />
          </div>
          <DateRangePicker value={range} onChange={setRange} allDates />
        </div>
        {!data ? (
          <div className="empty">Loading…</div>
        ) : !data.rows.length ? (
          <Empty icon={ShoppingBag}>No purchases for these filters.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table" data-nosort>
              <thead>
                <tr>
                  <SortTh k="date" sort={sort} onSort={setSort} firstDir="asc">
                    Date
                  </SortTh>
                  <SortTh k="student" sort={sort} onSort={setSort}>
                    Student
                  </SortTh>
                  <SortTh k="course" sort={sort} onSort={setSort}>
                    Course
                  </SortTh>
                  <th>Kind</th>
                  <SortTh k="amount" sort={sort} onSort={setSort} className="num" firstDir="desc">
                    Amount
                  </SortTh>
                  <SortTh k="paid" sort={sort} onSort={setSort} className="num" firstDir="desc">
                    Paid
                  </SortTh>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} className={r.lead_id ? 'is-clickable' : undefined} onClick={() => r.lead_id && navigate(`/leads/${r.lead_id}`)}>
                    <td className="nowrap small">
                      {day(r.purchase_date)}
                      {r.purchased_at && <div className="muted small">{clock(r.purchased_at)}</div>}
                    </td>
                    <td>
                      <b>{r.buyer || '—'}</b>
                      <div className="muted small">{r.phone ?? r.email ?? ''}</div>
                    </td>
                    <td className="small">
                      {r.name}
                      {r.given_on_tagmango && r.notes && <div className="muted small">{r.notes.replace(/^Given on TagMango · /, '')}</div>}
                      {r.status === 'cancelled' && <div className="small tone-danger">Cancelled</div>}
                    </td>
                    <td>
                      <span className={`badge ${SOURCE[r.source].tone}`} title={r.source === 'rigi' ? 'Bought on the old platform (Rigi), Feb 2024 – May 2025' : undefined}>
                        {SOURCE[r.source].label}
                      </span>
                      {r.source === 'manual' && (
                        <div className="muted small">
                          {r.given_on_tagmango ? 'on TagMango' : r.tm_status === 'sent' ? 'from a lead · on TagMango' : r.tm_status === 'failed' ? 'from a lead · not on TagMango' : 'from a lead'}
                        </div>
                      )}
                    </td>
                    <td className="num">{rs(r.total_amount)}</td>
                    <td className="num">
                      <b>{rs(r.paid_amount)}</b>
                      {Number(r.total_amount) - Number(r.paid_amount) > 0.01 && <div className="small tone-warning">{rs(Number(r.total_amount) - Number(r.paid_amount))} due</div>}
                      {Number(r.refund_amount ?? 0) > 0 && <div className="small tone-danger">{rs(r.refund_amount)} refunded</div>}
                    </td>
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
