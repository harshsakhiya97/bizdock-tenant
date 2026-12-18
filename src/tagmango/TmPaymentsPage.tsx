import { freshRange, useKept } from '@/lib/useKept'
import { withRetry } from '@/lib/retry'
import { MultiSelect } from '@/components/MultiSelect'
import { withSrNo } from '../lib/csv'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { BadgeIndianRupee, Download, FileText, Plus, Printer, ReceiptText, RotateCcw, Users } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Flash } from '@/components/Flash'
import { CreateInvoice } from './CreateInvoice'
import { Button } from '@/components/Button'
import { defaultRange, DateRangePicker, type Range } from '@/components/DateRange'
import { Drawer } from '@/components/Drawer'
import { SortTh, sortParam, type ServerSort } from '@/components/SortTh'
import { Empty, PageFoot, PageHead, SearchInput, StatCard } from '@/components/ui'
import { db } from '@/lib/supabase'
import { listProducts } from '@/masters/api'
import { tmInvoiceHref } from './TmInvoicePage'
import { useTenant } from '@/tenant/useTenant'

type Row = {
  id: string
  name: string
  price: number
  gst_amount: number
  total_amount: number
  paid_amount: number | null
  refund_amount: number | null
  refunded_on: string | null
  purchase_date: string
  status: string
  notes: string | null
  external_ref: string | null
  lead_id: string | null
  buyer: string
  phone: string | null
  email: string | null
  city: string | null
}
type Page = {
  total: number
  rows: Row[]
  stats: { count?: number; gross?: number; gst?: number; refunds?: number; refunded?: number; buyers?: number; billed?: number; collected?: number; due?: number; unpaid?: number }
  denied?: boolean
}
type Biz = { name: string; legal_name: string | null; address: string | null; city: string | null; state: string | null; gst_number: string | null; phone: string | null; email: string | null }

const rs = (n: number | null | undefined, dp = 0) => `₹${Number(n ?? 0).toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`
const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
/** the TagMango order id is the invoice number */
// a TagMango order id; '—' for what has no order (Community given free, access given by hand)
const invNo = (r: Row) => (/^tagmango:/.test(r.external_ref ?? '') ? (r.external_ref ?? '').replace(/^tagmango:/, '') : r.external_ref ? '—' : r.id.slice(0, 8))

/** Invoices & Payments: every course purchase imported from TagMango, with totals and a printable invoice. */
export function TmPaymentsPage() {
  const tenant = useTenant()
  const navigate = useNavigate()
  const [q, setQ] = useKept(`invoices-tm.${tenant.id}.q`, '')
  const [debounced, setDebounced] = useState(q)
  const [range, setRange] = useKept<Range>(`invoices-tm.${tenant.id}.range`, defaultRange, freshRange)
  // several can be ticked (none = all)
  const [course, setCourse] = useKept<string[]>(`invoices-tm.${tenant.id}.courses`, [])
  const [status, setStatus] = useKept<string[]>(`invoices-tm.${tenant.id}.statuses`, [])
  const [page, setPage] = useKept(`invoices-tm.${tenant.id}.page`, 1)
  const [perPage, setPerPage] = useKept(`invoices-tm.${tenant.id}.perPage`, 20)
  const [data, setData] = useState<Page | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [courses, setCourses] = useState<{ id: string; name: string }[]>([])
  const [open, setOpen] = useState<Row | null>(null)
  const [exporting, setExporting] = useState(false)
  const req = useRef(0)
  const { can } = useAuth()
  const [creating, setCreating] = useState(false)
  const [notice, setNotice] = useState<string | undefined>()
  const [reload, setReload] = useState(0)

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
  const [sort, setSort] = useKept<ServerSort>(`invoices-tm.${tenant.id}.sort`, null)
  // a filter change goes back to page 1 (not on opening the page, so Back keeps the page)
  const firstRun = useRef(true)
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false
      return
    }
    setPage(1)
  }, [debounced, range, course, status, perPage, sort])

  const args = useCallback(
    (offset: number, limit: number) => ({
      p_tenant: tenant.id,
      p_q: debounced || null,
      p_from: range.from || null,
      p_to: range.to || null,
      p_courses: course.length ? course : null,
      p_statuses: status.length ? status : null,
      p_offset: offset,
      p_limit: limit,
      p_sort: sortParam(sort),
    }),
    [tenant.id, debounced, range, course, status, sort],
  )
  useEffect(() => {
    const id = ++req.current
    setLoading(true)
    // a busy database (statement timeout): asked again before showing the error
    void withRetry(() => db().rpc('tm_payments_page', args((page - 1) * perPage, perPage))).then(({ data: d, error: e }) => {
      if (id !== req.current) return
      setLoading(false)
      if (e) return setError(e.message)
      setError(null)
      setData(d as Page)
    })
  }, [args, page, perPage, reload])

  async function exportCsv() {
    setExporting(true)
    try {
      const all: Row[] = []
      for (let off = 0; off < (data?.total ?? 0) && off < 20000; off += 200) {
        const { data: d, error: e } = await db().rpc('tm_payments_page', args(off, 200))
        if (e) throw e
        all.push(...(d as Page).rows)
      }
      const head = ['Date', 'Invoice no.', 'Student', 'Phone', 'Email', 'Course', 'Taxable value', 'GST', 'Total', 'Refund', 'Status']
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
      const lines = withSrNo([
        head,
        ...all.map((r) => [
          r.purchase_date,
          invNo(r),
          r.buyer,
          r.phone,
          r.email,
          r.name,
          r.price,
          r.gst_amount,
          r.total_amount,
          r.refund_amount ?? 0,
          Number(r.refund_amount) > 0 ? 'Refunded' : 'Paid',
        ]),
      ])
      const blob = new Blob([lines.map((l) => l.map(esc).join(',')).join('\n')], { type: 'text/csv' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `invoices-payments-${new Date().toLocaleDateString('en-CA')}.csv`
      a.click()
      URL.revokeObjectURL(a.href)
    } catch (e) {
      setError((e as Error).message)
    }
    setExporting(false)
  }

  const s = data?.stats ?? {}
  return (
    <>
      <PageHead
        title="Invoices"
        subtitle="Every course purchase is an invoice: the ones from TagMango (updated with the sync) and the ones added in the CRM. Open one to print it."
        actions={
          <>
            <Button variant="outline" disabled={exporting || !data?.total} onClick={() => void exportCsv()}>
              <Download size={15} /> {exporting ? 'Exporting…' : 'Export'}
            </Button>
            {can('leads', 'edit') && (
              <Button onClick={() => setCreating(true)}>
                <Plus size={15} /> Create invoice
              </Button>
            )}
          </>
        }
      />
      <Flash msg={notice} dep={notice} />
      {error && <div className="alert alert-error">{error}</div>}
      {data?.denied && <div className="alert alert-error">You don't have access to payments. Ask the Owner or Admin / HR.</div>}
      <div className="stat-grid">
        <StatCard icon={FileText} tone="brand" value={rs(s.billed ?? s.gross)} label="Billed" hint={`${(s.count ?? 0).toLocaleString('en-IN')} invoices`} />
        <StatCard
          icon={BadgeIndianRupee}
          tone="success"
          value={rs(s.collected)}
          label="Collected"
          hint={Number(s.due ?? 0) > 0 ? `${rs(s.due)} due on ${(s.unpaid ?? 0).toLocaleString('en-IN')} invoices` : 'nothing due'}
        />
        <StatCard icon={RotateCcw} tone="danger" value={rs(s.refunds)} label="Refunds" hint={`${(s.refunded ?? 0).toLocaleString('en-IN')} refunded`} />
        <StatCard icon={Users} tone="success" value={(s.buyers ?? 0).toLocaleString('en-IN')} label="Paying students" hint={`net ${rs(Number(s.collected ?? 0) - Number(s.refunds ?? 0))}`} />
      </div>
      <section className="panel">
        <div className="panel-filters">
          <SearchInput placeholder="Student, phone, email, course or order no." value={q} onChange={setQ} width={300} />
          <div style={{ width: 260 }}>
            <MultiSelect value={course} onChange={setCourse} ariaLabel="Course" placeholder="All courses" noun="courses" options={courses.map((c) => ({ value: c.id, label: c.name }))} />
          </div>
          <div style={{ width: 190 }}>
            <MultiSelect
              value={status}
              onChange={setStatus}
              ariaLabel="Status"
              placeholder="Paid & refunded"
              noun="statuses"
              options={[
                { value: 'paid', label: 'Paid' },
                { value: 'refunded', label: 'Refunded' },
              ]}
            />
          </div>
          <DateRangePicker value={range} onChange={setRange} allDates />
          {loading && <span className="muted small">Loading…</span>}
        </div>
        {!data ? (
          <div className="empty">Loading…</div>
        ) : !data.rows.length ? (
          <Empty icon={ReceiptText}>No payments for these filters.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table" data-nosort>
              <thead>
                <tr>
                  <SortTh k="date" sort={sort} onSort={setSort}>
                    Date
                  </SortTh>
                  <th>Invoice no.</th>
                  <SortTh k="student" sort={sort} onSort={setSort}>
                    Student
                  </SortTh>
                  <SortTh k="course" sort={sort} onSort={setSort}>
                    Course
                  </SortTh>
                  <SortTh k="amount" sort={sort} onSort={setSort} className="num" firstDir="desc">
                    Amount
                  </SortTh>
                  <th className="num">GST</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} className="is-clickable" onClick={() => window.open(tmInvoiceHref(r.id), '_blank')}>
                    <td className="nowrap small">{day(r.purchase_date)}</td>
                    <td className="small mono">{invNo(r)}</td>
                    <td>
                      <b>{r.buyer || '—'}</b>
                      <div className="muted small">{r.phone ?? r.email ?? ''}</div>
                    </td>
                    <td className="small">
                      {r.name}
                      {/^rigi:/.test(r.external_ref ?? '') && (
                    <span className="badge badge-brand" style={{ marginLeft: 6 }} title="Bought on the old platform (Rigi), Feb 2024 – May 2025">
                      Rigi
                    </span>
                  )}
                    </td>
                    <td className="num">
                      <b>{rs(r.total_amount, Number(r.total_amount) % 1 ? 2 : 0)}</b>
                    </td>
                    <td className="num small">{rs(r.gst_amount, 2)}</td>
                    <td>{Number(r.refund_amount) > 0 ? <span className="badge badge-danger">Refunded {rs(r.refund_amount)}</span> : <span className="badge badge-success">Paid</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!!data?.total && <PageFoot total={data.total} page={page} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />}
      </section>
      {open && <InvoiceDrawer row={open} onClose={() => setOpen(null)} onStudent={(id) => navigate(`/leads/${id}`)} />}
      {creating && (
        <CreateInvoice
          onClose={() => setCreating(false)}
          onSaved={(msg) => {
            setCreating(false)
            setNotice(msg || 'Invoice created.')
            setReload((n) => n + 1)
          }}
        />
      )}
    </>
  )
}

export function InvoiceDrawer({ row: r, onClose, onStudent }: { row: Row; onClose: () => void; onStudent: (id: string) => void }) {
  const tenant = useTenant()
  const [biz, setBiz] = useState<Biz | null>(null)
  useEffect(() => {
    void db()
      .from('businesses')
      .select('name, legal_name, address, city, state, gst_number, phone, email')
      .eq('tenant_id', tenant.id)
      .is('archived_at', null)
      .order('sort_order')
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setBiz((data as Biz) ?? null))
  }, [tenant.id])
  const refund = Number(r.refund_amount ?? 0)
  const taxable = Number(r.price)
  const gst = Number(r.gst_amount)
  const html = () => document.getElementById('tm-invoice')?.outerHTML ?? ''
  function print() {
    const w = window.open('', '_blank', 'width=820,height=1000')
    if (!w) return
    w.document.write(`<!doctype html><html><head><title>Invoice ${invNo(r)}</title><style>
      body{font-family:Inter,system-ui,sans-serif;color:#2a1a20;margin:32px}
      .inv-top{display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #410c20;padding-bottom:14px}
      .inv-top h2{margin:0;color:#410c20}.muted{color:#806f75}.small{font-size:12px}
      table{width:100%;border-collapse:collapse;margin-top:18px}th,td{padding:8px;border-bottom:1px solid #ece4dc;text-align:left;font-size:13px}
      .num{text-align:right}.tot td{font-weight:700;border-top:2px solid #410c20}.inv-parties{display:flex;justify-content:space-between;gap:24px;margin-top:16px;font-size:13px}
    </style></head><body>${html()}<script>window.onload=()=>{window.print()}</script></body></html>`)
    w.document.close()
  }
  return (
    <Drawer
      open
      width={720}
      onClose={onClose}
      title={`Invoice ${invNo(r)}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <div className="foot-end">
            {r.lead_id && (
              <Button variant="outline" onClick={() => onStudent(r.lead_id!)}>
                Open student
              </Button>
            )}
            <Button onClick={print}>
              <Printer size={15} /> Print / PDF
            </Button>
          </div>
        </>
      }
    >
      <div id="tm-invoice" className="tm-inv">
        <div className="inv-top">
          <div>
            <h2>{biz?.legal_name || biz?.name || tenant.app_name}</h2>
            <div className="muted small">{[biz?.address, biz?.city, biz?.state].filter(Boolean).join(', ')}</div>
            {biz?.gst_number && <div className="small">GSTIN: {biz.gst_number}</div>}
            <div className="muted small">{[biz?.phone, biz?.email].filter(Boolean).join(' · ')}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <b>TAX INVOICE</b>
            <div className="small">No. {invNo(r)}</div>
            <div className="small">Date {day(r.purchase_date)}</div>
          </div>
        </div>
        <div className="inv-parties">
          <div>
            <div className="muted small">Billed to</div>
            <b>{r.buyer || '—'}</b>
            <div className="small">{[r.phone, r.email, r.city].filter(Boolean).join(' · ')}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="muted small">Payment</div>
            <b>{refund > 0 ? `Refunded ${rs(refund, 2)}` : 'Paid'}</b>
            <div className="small">Online via TagMango</div>
            {r.refunded_on && <div className="small">Refunded on {day(r.refunded_on)}</div>}
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Course</th>
              <th className="num">Taxable value</th>
              <th className="num">GST</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{r.name}</td>
              <td className="num">{rs(taxable, 2)}</td>
              <td className="num">{rs(gst, 2)}</td>
              <td className="num">{rs(r.total_amount, 2)}</td>
            </tr>
            <tr className="tot">
              <td colSpan={3}>Total paid</td>
              <td className="num">{rs(r.total_amount, 2)}</td>
            </tr>
            {refund > 0 && (
              <tr>
                <td colSpan={3}>Refund</td>
                <td className="num">− {rs(refund, 2)}</td>
              </tr>
            )}
          </tbody>
        </table>
        {r.notes && (
          <p className="muted small" style={{ marginTop: 14 }}>
            {r.notes}
          </p>
        )}
      </div>
    </Drawer>
  )
}

/** A student's Payments tab (TagMango workspaces): each course purchase with its invoice */
export function LeadTmInvoices({
  purchases,
  lead,
  empty = 'No invoices for this student yet.',
}: {
  purchases:
    | {
        id: string
        name: string
        price: number
        gst_amount: number
        total_amount: number
        paid_amount: number
        refund_amount: number
        refunded_on: string | null
        purchase_date: string
        status: string
        notes: string | null
        external_ref?: string | null
        lead_id: string
      }[]
    | null
  lead: { first_name: string; last_name: string | null; phone: string | null; email: string | null; city: string | null }
  empty?: string
}) {
  const [open, setOpen] = useState<Row | null>(null)
  const rows: Row[] = (purchases ?? [])
    .slice()
    .sort((a, b) => b.purchase_date.localeCompare(a.purchase_date))
    .map((p) => ({ ...p, external_ref: p.external_ref ?? null, buyer: [lead.first_name, lead.last_name].filter(Boolean).join(' '), phone: lead.phone, email: lead.email, city: lead.city }))
  if (!purchases) return <div className="empty">Loading…</div>
  if (!rows.length) return <Empty icon={ReceiptText}>{empty}</Empty>
  return (
    <>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Invoice no.</th>
              <th>Course</th>
              <th className="num">Amount</th>
              <th className="num">GST</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="is-clickable" onClick={() => window.open(tmInvoiceHref(r.id), '_blank')}>
                <td className="nowrap small">{day(r.purchase_date)}</td>
                <td className="small mono">{invNo(r)}</td>
                <td>
                  {r.name}
                  {/^rigi:/.test(r.external_ref ?? '') && (
                    <span className="badge badge-brand" style={{ marginLeft: 6 }} title="Bought on the old platform (Rigi), Feb 2024 – May 2025">
                      Rigi
                    </span>
                  )}
                </td>
                <td className="num">
                  <b>{rs(r.total_amount, Number(r.total_amount) % 1 ? 2 : 0)}</b>
                </td>
                <td className="num small">{rs(r.gst_amount, 2)}</td>
                <td>{Number(r.refund_amount) > 0 ? <span className="badge badge-danger">Refunded {rs(r.refund_amount)}</span> : <span className="badge badge-success">Paid</span>}</td>
                <td className="right">
                  <span className="btn btn-ghost btn-sm">
                    <Printer size={14} /> Invoice
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && <InvoiceDrawer row={open} onClose={() => setOpen(null)} onStudent={() => setOpen(null)} />}
    </>
  )
}
