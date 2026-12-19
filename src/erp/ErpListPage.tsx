import { useEffect, useState } from 'react'
import { AlertTriangle, GraduationCap, RefreshCw, UserCheck, UserSearch, Users } from 'lucide-react'
import { BT } from '@/auth/auth-context'
import { useBusiness } from '@/business/useBusiness'
import { activeType } from '@/business/activeType'
import { Empty, PageFoot, PageHead, SearchInput, StatCard } from '@/components/ui'
import { Select } from '@/components/Field'
import { ALL_DATES, DateRangePicker, type Range } from '@/components/DateRange'
import { cn } from '@/lib/cn'
import { money } from '@/leads/labels'
import { useTenant } from '@/tenant/useTenant'
import { erpEnquiries, erpMeta, erpStudents, type EnquiryResult, type ErpMeta, type StudentResult } from './api'

type Kind = 'enquiries' | 'students'
/** the ERP joins several courses / branches with <br> */
const list = (v: string | null) => (v ?? '').split(/<br\s*\/?>/i).map((x) => x.trim()).filter(Boolean).join(', ')
/** the ERP's names for its enquiry types */
const TYPE_LABEL: Record<string, string> = { 'WALK-IN': 'Walk in', SEMINAR: 'Seminar', 'ON-CALL': 'On call', BOOKING: 'Booking', 'FB-LEADS': 'FB Leads', WHATSAPP: 'Whatsapp', 'CALL-ON-76300': '76300' }
const typeLabel = (t: string | null) => (t ? (TYPE_LABEL[t] ?? t) : '—')
const leadLabel = (t: string | null) => (t ? t.charAt(0) + t.slice(1).toLowerCase() : '—')
const when = (raw: string | null) => {
  if (!raw) return '—'
  const v = raw.slice(0, 19)
  const d = new Date(v.replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return v
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}
const tone = (s: string | null) => ((s ?? '').toUpperCase().includes('DIS') ? 'badge-danger' : 'badge-warning')
const num = (n: number | null | undefined) => Number(n ?? 0).toLocaleString('en-IN')
const monthName = new Date().toLocaleDateString('en-IN', { month: 'long' })

type F = { q: string; branch: string; status: string; type: string; lead: string; course: string; range: Range }
const EMPTY: F = { q: '', branch: '', status: '', type: '', lead: '', course: '', range: ALL_DATES }

/** Enquiry / Student: live lists from Pride Computer Education's ERP (pridecomputer.com), read only, deleted records left out */
export function ErpListPage({ kind }: { kind: Kind }) {
  const tenant = useTenant()
  const { selected, sub } = useBusiness()
  const type = activeType(selected, sub)
  const allowed = !type || type === BT.DEFAULT
  const [meta, setMeta] = useState<ErpMeta | null>(null)
  const [f, setF] = useState<F>(EMPTY)
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [per, setPer] = useState(50)
  const [tick, setTick] = useState(0)
  const [enq, setEnq] = useState<EnquiryResult | null>(null)
  const [stu, setStu] = useState<StudentResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  // typing: wait a moment before asking the ERP
  useEffect(() => {
    const t = setTimeout(() => setQ(f.q.trim()), 400)
    return () => clearTimeout(t)
  }, [f.q])
  useEffect(() => setPage(1), [q, f.branch, f.status, f.type, f.lead, f.course, f.range, per, kind])
  useEffect(() => {
    setF(EMPTY)
    setEnq(null)
    setStu(null)
  }, [kind])
  useEffect(() => {
    if (!allowed) return
    erpMeta(tenant.id).then(setMeta, (e: Error) => setError(e.message))
  }, [tenant.id, allowed])
  useEffect(() => {
    if (!allowed) return
    let live = true
    setLoading(true)
    setError(null)
    const args = { q, branch: f.branch, status: f.status, type: f.type, lead: f.lead, course: f.course, from: f.range.from, to: f.range.to, page, per }
    const done = () => live && setLoading(false)
    if (kind === 'enquiries') erpEnquiries(tenant.id, args).then((d) => live && setEnq(d), (e: Error) => live && setError(e.message)).finally(done)
    else erpStudents(tenant.id, args).then((d) => live && setStu(d), (e: Error) => live && setError(e.message)).finally(done)
    return () => {
      live = false
    }
  }, [tenant.id, kind, q, f.branch, f.status, f.type, f.lead, f.course, f.range, page, per, tick, allowed])

  const title = kind === 'enquiries' ? 'Enquiry' : 'Student'
  if (!allowed)
    return (
      <>
        <PageHead title={title} />
        <Empty icon={Users}>Enquiry and Student are for Pride Computer Education. Pick it (or All businesses) in the top bar.</Empty>
      </>
    )

  const set = (k: keyof F) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
  const filtered = JSON.stringify({ ...f, range: f.range.key }) !== JSON.stringify({ ...EMPTY, range: EMPTY.range.key })
  const data = kind === 'enquiries' ? enq : stu
  return (
    <>
      <PageHead
        title={title}
        subtitle={kind === 'enquiries' ? 'Enquiries not converted yet, from the Pride Computer Education ERP (pridecomputer.com). Live and read only.' : 'Students who have joined, from the Pride Computer Education ERP (pridecomputer.com). Live and read only.'}
        actions={
          <button type="button" className="btn btn-outline" onClick={() => setTick((t) => t + 1)} disabled={loading}>
            <RefreshCw size={15} className={cn(loading && 'spin')} /> Refresh
          </button>
        }
      />
      {error && <div className="alert alert-error">{error}</div>}

      <div className="stat-grid">
        {kind === 'enquiries' ? (
          <>
            <StatCard icon={UserSearch} tone="brand" value={num(enq?.month?.enquiries)} label="Total enquiry" hint={`${monthName}, not converted`} />
            <StatCard icon={UserCheck} tone="success" value={num(enq?.month?.admissions)} label="Total admission" hint={`${monthName}, students admitted`} />
            <StatCard icon={Users} tone="info" value={num(enq?.total)} label="In this list" hint="For these filters" />
          </>
        ) : (
          <>
            <StatCard icon={GraduationCap} tone="brand" value={num(stu?.total)} label="Students" hint="For these filters" />
            <StatCard icon={UserCheck} tone="success" value={num(stu?.month?.admissions)} label="Total admission" hint={`${monthName}, students admitted`} />
            <StatCard icon={AlertTriangle} tone="warning" value={money(Number(stu?.sums?.balance ?? 0))} label="Balance to collect" hint={`Paid ${money(Number(stu?.sums?.paid ?? 0))} of ${money(Number(stu?.sums?.payable ?? 0))}`} />
          </>
        )}
      </div>

      <div className="panel">
        <div className="panel-filters">
          <SearchInput placeholder="Name or phone" value={f.q} onChange={(v) => setF((x) => ({ ...x, q: v }))} width={210} />
          <Select className="input input-sm filter-select" value={f.branch} onChange={set('branch')} aria-label="Branch">
            <option value="">All branches</option>
            {(meta?.branches ?? []).map((b) => (
              <option key={b.id} value={String(b.id)}>
                {b.name}
              </option>
            ))}
          </Select>
          {kind === 'enquiries' ? (
            <>
              <Select className="input input-sm filter-select" value={f.type} onChange={set('type')} aria-label="Type">
                <option value="">All types</option>
                {(meta?.types ?? []).map((t) => (
                  <option key={t} value={t}>
                    {typeLabel(t)}
                  </option>
                ))}
              </Select>
              <Select className="input input-sm filter-select" value={f.lead} onChange={set('lead')} aria-label="Enquiry or lead">
                <option value="">Enquiry & Lead</option>
                <option value="ENQUIRY">Enquiry</option>
                <option value="LEAD">Lead</option>
              </Select>
              <Select className="input input-sm filter-select" value={f.status} onChange={set('status')} aria-label="Status">
                <option value="">All statuses</option>
                {(meta?.statuses ?? []).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </>
          ) : (
            <>
              <Select className="input input-sm filter-select" value={f.course} onChange={set('course')} aria-label="Course">
                <option value="">All courses</option>
                {(meta?.courses ?? []).map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Select className="input input-sm filter-select" value={f.status} onChange={set('status')} aria-label="Fees">
                <option value="">Fees: all</option>
                <option value="due">Balance due</option>
                <option value="paid">Fully paid</option>
              </Select>
            </>
          )}
          <DateRangePicker value={f.range} onChange={(r) => setF((x) => ({ ...x, range: r }))} allDates />
          {filtered && (
            <button type="button" className="clear-btn" onClick={() => setF(EMPTY)}>
              Reset
            </button>
          )}
        </div>

        {!data ? (
          <div className="empty">{error ? 'Couldn’t load the list.' : `Loading ${kind} from the ERP…`}</div>
        ) : data.rows.length === 0 ? (
          <Empty icon={Users}>No {kind} for these filters.</Empty>
        ) : (
          <>
            <div className="table-wrap">
              {kind === 'enquiries' && enq ? (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Branch</th>
                      <th>Name</th>
                      <th>Course</th>
                      <th className="num">Amount</th>
                      <th>Enquired on</th>
                      <th>Last comment</th>
                      <th>Expected on</th>
                      <th>Contact no.</th>
                      <th>Source</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Enquiry / Lead</th>
                      <th>Taken by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enq.rows.map((r) => (
                      <tr key={r.id}>
                        <td className="cell-clip">{r.branch || '—'}</td>
                        <td>
                          <b className="cell-clip">{r.name || '—'}</b>
                        </td>
                        <td className="cell-clip" title={list(r.course)}>
                          {list(r.course_short) || list(r.course) || '—'}
                        </td>
                        <td className="num">{money(r.amount)}</td>
                        <td className="nowrap">{when(r.enquired_at)}</td>
                        <td className="cell-clip" title={r.last_comment ?? ''}>
                          {r.last_comment || '—'}
                        </td>
                        <td className="nowrap">{when(r.next_call || r.expected_on)}</td>
                        <td className="nowrap">{r.phone || r.whatsapp || r.alternate_no || '—'}</td>
                        <td className="cell-clip">{r.source || '—'}</td>
                        <td className="nowrap">{typeLabel(r.enquiry_type)}</td>
                        <td>{r.status ? <span className={cn('badge', tone(r.status))}>{r.status}</span> : '—'}</td>
                        <td>{leadLabel(r.enquiry_lead)}</td>
                        <td className="cell-clip">{r.taken_by || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : stu ? (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Branch</th>
                      <th>Student</th>
                      <th>Contact no.</th>
                      <th>WhatsApp no.</th>
                      <th>Alternate no.</th>
                      <th>Course</th>
                      <th>Last lecture</th>
                      <th>Date of joining</th>
                      <th className="num">Paid</th>
                      <th className="num">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stu.rows.map((r) => (
                      <tr key={r.id}>
                        <td className="cell-clip">{list(r.branch) || '—'}</td>
                        <td>
                          <b className="cell-clip">{r.name || '—'}</b>
                        </td>
                        <td className="nowrap">{r.phone || '—'}</td>
                        <td className="nowrap">{r.whatsapp || '—'}</td>
                        <td className="nowrap">{r.alternate_no || '—'}</td>
                        <td className="cell-clip" title={list(r.course)}>
                          {list(r.course_short) || list(r.course) || '—'}
                        </td>
                        <td className="nowrap">{when(r.last_present_at)}</td>
                        <td className="nowrap">{when(r.joined_at)}</td>
                        <td className="num tone-success">{money(r.total_paid)}</td>
                        <td className="num">{Number(r.balance ?? 0) >= 1 ? <b className="tone-danger">{money(r.balance)}</b> : <span className="badge badge-success">Paid</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
            </div>
            <PageFoot total={data.total} page={page} perPage={per} onPage={setPage} onPerPage={setPer} sizes={[10, 25, 50, 100, 200]} />
          </>
        )}
      </div>
    </>
  )
}

export const ErpEnquiryPage = () => <ErpListPage kind="enquiries" />
export const ErpStudentPage = () => <ErpListPage kind="students" />
