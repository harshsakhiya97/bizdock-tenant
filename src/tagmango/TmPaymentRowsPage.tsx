import { freshRange, useKept } from '@/lib/useKept'
import { withRetry } from '@/lib/retry'
import { MultiSelect } from '@/components/MultiSelect'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BadgeIndianRupee, Clock, ReceiptText, Wallet } from 'lucide-react'
import { defaultRange, DateRangePicker, type Range } from '@/components/DateRange'
import { SortTh, sortParam, type ServerSort } from '@/components/SortTh'
import { Empty, PageFoot, PageHead, SearchInput, StatCard } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { tmInvoiceHref } from './TmInvoicePage'

const clockOf = (d: string) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })

type Row = {
  id: string
  purchase_id: string
  label: string | null
  amount: number
  paid_on: string | null
  due_on: string | null
  /** when it was paid (the TagMango order's time) */
  paid_at?: string | null
  status: string
  note: string | null
  course: string
  external_ref: string | null
  invoice_total: number
  buyer: string
  phone: string | null
  email: string | null
}
type Page = { total: number; rows: Row[]; stats: { count?: number; received?: number; pending?: number; invoices?: number }; denied?: boolean }

const rs = (n: number | null | undefined) => `₹${Number(n ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const day = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const invNo = (r: Row) => (/^rigi:/.test(r.external_ref ?? '') ? '—' : (r.external_ref ?? '').replace(/^tagmango:/, '') || r.purchase_id.slice(0, 8))

/** Billing → Payments: each payment received (an invoice can have more than one), with its invoice. */
export function TmPaymentRowsPage() {
  const tenant = useTenant()
  const [q, setQ] = useKept(`payments.${tenant.id}.q`, '')
  const [debounced, setDebounced] = useState(q)
  const [range, setRange] = useKept<Range>(`payments.${tenant.id}.range`, defaultRange, freshRange)
  const [status, setStatus] = useKept<string[]>(`payments.${tenant.id}.statuses`, [])
  const [sort, setSort] = useKept<ServerSort>(`payments.${tenant.id}.sort`, null)
  const [page, setPage] = useKept(`payments.${tenant.id}.page`, 1)
  const [perPage, setPerPage] = useKept(`payments.${tenant.id}.perPage`, 20)
  const [data, setData] = useState<Page | null>(null)
  const [error, setError] = useState<string | null>(null)
  const req = useRef(0)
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
  }, [debounced, range, status, perPage, sort])
  const load = useCallback(() => {
    const id = ++req.current
    // a busy database (statement timeout): asked again before showing the error
    void withRetry(() =>
      db().rpc('tm_payment_rows', {
        p_tenant: tenant.id,
        p_q: debounced || null,
        p_from: range.from || null,
        p_to: range.to || null,
        p_statuses: status.length ? status : null,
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
  }, [tenant.id, debounced, range, status, page, perPage, sort])
  useEffect(load, [load])
  const s = data?.stats ?? {}
  // the whole list with these filters and this order, 5,000 at a time
  async function exportAll() {
    const out: unknown[][] = [['Date', 'Time', 'Student', 'Phone', 'Email', 'Invoice no.', 'Course', 'Mode', 'Amount', 'Invoice total', 'Status']]
    for (let off = 0; off < (data?.total ?? 0); off += 5000) {
      const { data: d, error: e } = await db().rpc('tm_payment_rows', {
        p_tenant: tenant.id,
        p_q: debounced || null,
        p_from: range.from || null,
        p_to: range.to || null,
        p_statuses: status.length ? status : null,
        p_offset: off,
        p_limit: 5000,
        p_sort: sortParam(sort),
      })
      if (e) return setError(e.message)
      for (const r of (d as Page).rows)
        out.push([
          r.paid_on ?? r.due_on ?? '',
          r.paid_at ? clockOf(r.paid_at) : '',
          r.buyer,
          r.phone,
          r.email,
          invNo(r),
          r.course,
          r.label || 'TagMango',
          r.amount,
          r.invoice_total,
          r.status === 'paid' ? 'Received' : 'Pending',
        ])
    }
    downloadCsv(out, 'payments')
  }
  return (
    <>
      <PageHead title="Payments" onExport={exportAll} subtitle="Every payment received. One invoice can have more than one payment; open a row for its invoice." />
      {error && <div className="alert alert-error">{error}</div>}
      {data?.denied && <div className="alert alert-error">You don't have access to payments. Ask the Owner or Admin / HR.</div>}
      <div className="stat-grid">
        <StatCard icon={BadgeIndianRupee} tone="brand" value={rs(s.received)} label="Received" hint={`${(s.count ?? 0).toLocaleString('en-IN')} payments`} />
        <StatCard icon={ReceiptText} tone="info" value={(s.invoices ?? 0).toLocaleString('en-IN')} label="Invoices" hint="with these payments" />
        <StatCard icon={Clock} tone="warning" value={rs(s.pending)} label="Pending" hint="not received yet" />
        <StatCard icon={Wallet} tone="success" value={s.count ? rs(Number(s.received ?? 0) / Math.max(1, Number(s.count))) : '—'} label="Average payment" />
      </div>
      <section className="panel">
        <div className="panel-filters">
          <SearchInput placeholder="Student, phone, email, course or invoice no." value={q} onChange={setQ} width={300} />
          <div style={{ width: 180 }}>
            <MultiSelect
              value={status}
              onChange={setStatus}
              placeholder="Any status"
              noun="statuses"
              options={[
                { value: 'paid', label: 'Received' },
                { value: 'pending', label: 'Pending' },
              ]}
            />
          </div>
          <DateRangePicker value={range} onChange={setRange} allDates />
        </div>
        {!data ? (
          <div className="empty">Loading…</div>
        ) : !data.rows.length ? (
          <Empty icon={Wallet}>No payments for these filters.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table" data-nosort>
              <thead>
                <tr>
                  <SortTh k="date" sort={sort} onSort={setSort}>
                    Date
                  </SortTh>
                  <SortTh k="student" sort={sort} onSort={setSort}>
                    Student
                  </SortTh>
                  <th>Invoice no.</th>
                  <SortTh k="course" sort={sort} onSort={setSort}>
                    Course
                  </SortTh>
                  <th>Mode</th>
                  <SortTh k="amount" sort={sort} onSort={setSort} className="num" firstDir="desc">
                    Amount
                  </SortTh>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} className="is-clickable" onClick={() => window.open(tmInvoiceHref(r.purchase_id), '_blank')}>
                    <td className="nowrap small">
                      {day(r.paid_on ?? r.due_on)}
                      {r.paid_at && <div className="muted small">{clockOf(r.paid_at)}</div>}
                    </td>
                    <td>
                      <b>{r.buyer || '—'}</b>
                      <div className="muted small">{r.phone ?? r.email ?? ''}</div>
                    </td>
                    <td className="small mono">{invNo(r)}</td>
                    <td className="small">{r.course}</td>
                    <td className="small">
                      {r.label === 'Rigi' ? (
                        <span className="badge badge-brand" title="Paid on the old platform (Rigi), Feb 2024 – May 2025">
                          Rigi
                        </span>
                      ) : (
                        r.label || 'TagMango'
                      )}
                    </td>
                    <td className="num">
                      <b>{rs(r.amount)}</b>
                      {Number(r.amount) < Number(r.invoice_total) && <div className="muted small">of {rs(r.invoice_total)}</div>}
                    </td>
                    <td>{r.status === 'paid' ? <span className="badge badge-success">Received</span> : <span className="badge badge-warning">Pending</span>}</td>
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
