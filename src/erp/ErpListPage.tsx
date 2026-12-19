import { useEffect, useMemo, useState } from 'react'
import { GraduationCap, IndianRupee, PhoneCall, RefreshCw, UserCheck, UserSearch, Users, Wallet } from 'lucide-react'
import { BT } from '@/auth/auth-context'
import { useBusiness } from '@/business/useBusiness'
import { activeType } from '@/business/activeType'
import { Empty, PageFoot, PageHead, SearchInput, StatCard } from '@/components/ui'
import { Select } from '@/components/Field'
import { DateRangePicker, presetRange, type Range } from '@/components/DateRange'
import { cn } from '@/lib/cn'
import { money } from '@/leads/labels'
import { useTenant } from '@/tenant/useTenant'
import { erpEnquiries, erpMeta, erpStudents, type ErpEnquiry, type ErpMeta, type ErpStudent } from './api'

type Kind = 'enquiries' | 'students'
/** the ERP joins several courses with <br> */
const courses = (v: string | null) => (v ?? '').split(/<br\s*\/?>/i).map((x) => x.trim()).filter(Boolean).join(', ')
const when = (raw: string | null) => {
  if (!raw) return '—'
  const v = raw.slice(0, 19)
  const d = new Date(v.replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return v
  const hasTime = /\d{2}:\d{2}/.test(v) && !/ 05:30:00$/.test(v) && !/ 00:00:00$/.test(v)
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', ...(hasTime ? { hour: 'numeric', minute: '2-digit' } : {}) })
}
const tone = (s: string | null) => {
  const u = (s ?? '').toUpperCase()
  if (u.includes('NOT') || u.includes('LOST') || u.includes('CANCEL')) return 'badge-danger'
  if (u.includes('CONVERT') || u.includes('ADMI')) return 'badge-success'
  if (u.includes('HOT')) return 'badge-warning'
  return 'badge-info'
}

/** Enquiry / Student: live lists from Pride Computer Education's ERP (pridecomputer.com), read only */
export function ErpListPage({ kind }: { kind: Kind }) {
  const tenant = useTenant()
  const { selected, sub } = useBusiness()
  const type = activeType(selected, sub)
  const allowed = !type || type === BT.DEFAULT
  const [meta, setMeta] = useState<ErpMeta | null>(null)
  const [f, setF] = useState<{ q: string; branch: string; status: string; range: Range }>({ q: '', branch: '', status: '', range: presetRange('thisMonth') })
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [per, setPer] = useState(50)
  const [tick, setTick] = useState(0)
  const [data, setData] = useState<{ rows: (ErpEnquiry | ErpStudent)[]; total: number; counts?: { status: string; n: number }[]; sums?: { price: number; students: number } | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  // typing: wait a moment before asking the ERP
  useEffect(() => {
    const t = setTimeout(() => setQ(f.q.trim()), 400)
    return () => clearTimeout(t)
  }, [f.q])
  useEffect(() => setPage(1), [q, f.branch, f.status, f.range, per, kind])
  useEffect(() => {
    if (!allowed) return
    erpMeta(tenant.id).then(setMeta, (e: Error) => setError(e.message))
  }, [tenant.id, allowed])
  useEffect(() => {
    if (!allowed) return
    let live = true
    setLoading(true)
    setError(null)
    const args = { q, branch: f.branch, status: f.status, from: f.range.from, to: f.range.to, page, per }
    ;(kind === 'enquiries' ? erpEnquiries(tenant.id, args) : erpStudents(tenant.id, args))
      .then((d) => live && setData(d), (e: Error) => live && setError(e.message))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [tenant.id, kind, q, f.branch, f.status, f.range, page, per, tick, allowed])
  // a different list: start clean
  useEffect(() => {
    setData(null)
    setF((x) => ({ ...x, status: '' }))
  }, [kind])

  const counts = useMemo(() => {
    const c = data?.counts ?? []
    const all = c.reduce((t, x) => t + Number(x.n), 0)
    const find = (re: RegExp) => c.filter((x) => re.test(x.status.toUpperCase()) && !/NOT/.test(x.status.toUpperCase())).reduce((t, x) => t + Number(x.n), 0)
    return { all, converted: find(/CONVERT/), open: c.filter((x) => !/CONVERT|NOT|LOST|CANCEL/.test(x.status.toUpperCase())).reduce((t, x) => t + Number(x.n), 0), top: c.slice(0, 1)[0] }
  }, [data])

  const title = kind === 'enquiries' ? 'Enquiry' : 'Student'
  if (!allowed)
    return (
      <>
        <PageHead title={title} />
        <Empty icon={Users}>Enquiry and Student are for Pride Computer Education. Pick it (or All businesses) in the top bar.</Empty>
      </>
    )

  const filtered = f.q || f.branch || f.status || f.range.key !== 'thisMonth'
  return (
    <>
      <PageHead
        title={title}
        subtitle={kind === 'enquiries' ? 'Enquiries from the Pride Computer Education ERP (pridecomputer.com), live and read only.' : 'Admissions from the Pride Computer Education ERP (pridecomputer.com), live and read only.'}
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
            <StatCard icon={UserSearch} tone="brand" value={(data?.total ?? 0).toLocaleString('en-IN')} label="Enquiries" hint="For these filters" />
            <StatCard icon={UserCheck} tone="success" value={counts.converted.toLocaleString('en-IN')} label="Converted" hint={counts.all ? `${Math.round((counts.converted * 1000) / counts.all) / 10}% of enquiries` : undefined} />
            <StatCard icon={PhoneCall} tone="warning" value={counts.open.toLocaleString('en-IN')} label="Still open" hint="Not converted, not closed" />
          </>
        ) : (
          <>
            <StatCard icon={GraduationCap} tone="brand" value={(data?.total ?? 0).toLocaleString('en-IN')} label="Admissions" hint="For these filters" />
            <StatCard icon={Users} tone="info" value={Number((data as { sums?: { students: number } } | null)?.sums?.students ?? 0).toLocaleString('en-IN')} label="Students" hint="Different students" />
            <StatCard icon={IndianRupee} tone="success" value={money(Number(data?.sums?.price ?? 0))} label="Course value" hint="Admission price, total" />
          </>
        )}
      </div>

      <div className="panel">
        <div className="panel-filters">
          <SearchInput placeholder={kind === 'enquiries' ? 'Name or phone' : 'Name, phone or admission no.'} value={f.q} onChange={(v) => setF((x) => ({ ...x, q: v }))} width={230} />
          <Select className="input input-sm filter-select" value={f.branch} onChange={(e) => setF((x) => ({ ...x, branch: e.target.value }))} aria-label="Branch">
            <option value="">All branches</option>
            {(meta?.branches ?? []).map((b) => (
              <option key={b.id} value={String(b.id)}>
                {b.name}
              </option>
            ))}
          </Select>
          {kind === 'enquiries' ? (
            <Select className="input input-sm filter-select" value={f.status} onChange={(e) => setF((x) => ({ ...x, status: e.target.value }))} aria-label="Status">
              <option value="">All statuses</option>
              {(meta?.statuses ?? []).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          ) : (
            <Select className="input input-sm filter-select" value={f.status} onChange={(e) => setF((x) => ({ ...x, status: e.target.value }))} aria-label="Fees">
              <option value="">Fees: all</option>
              <option value="due">Balance due</option>
              <option value="paid">Fully paid</option>
            </Select>
          )}
          <DateRangePicker value={f.range} onChange={(r) => setF((x) => ({ ...x, range: r }))} allDates />
          {filtered && (
            <button type="button" className="clear-btn" onClick={() => setF({ q: '', branch: '', status: '', range: presetRange('thisMonth') })}>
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
            <div className={cn('table-wrap', loading && 'is-loading')}>
              {kind === 'enquiries' ? (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Enquiry</th>
                      <th>Enquired on</th>
                      <th>Course</th>
                      <th>Source</th>
                      <th>Status</th>
                      <th>Branch</th>
                      <th>Taken by</th>
                      <th>Last follow-up</th>
                      <th>Next call</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.rows as ErpEnquiry[]).map((r) => (
                      <tr key={r.id}>
                        <td>
                          <b className="cell-clip">{r.name || '—'}</b>
                          <div className="small muted">{r.phone || r.whatsapp || ''}</div>
                        </td>
                        <td className="nowrap">{when(r.enquired_at)}</td>
                        <td className="cell-clip" title={courses(r.course)}>{courses(r.course_short) || courses(r.course) || '—'}</td>
                        <td className="cell-clip">{[r.source, r.enquiry_lead].filter(Boolean).join(' · ') || '—'}</td>
                        <td>{r.status ? <span className={cn('badge', tone(r.status))}>{r.status}</span> : '—'}</td>
                        <td className="cell-clip">{r.branch || '—'}</td>
                        <td className="cell-clip">{r.taken_by || '—'}</td>
                        <td>
                          {r.last_followup_at ? (
                            <>
                              <div className="nowrap">{when(r.last_followup_at)}</div>
                              <div className="small muted cell-clip" title={r.last_comment ?? ''}>
                                {[r.last_followup_by, r.last_comment].filter(Boolean).join(': ')}
                              </div>
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="nowrap">{when(r.next_call)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Admission no.</th>
                      <th>Admitted on</th>
                      <th>Course</th>
                      <th>Branch</th>
                      <th className="num">Course price</th>
                      <th className="num">Paid</th>
                      <th className="num">Balance</th>
                      <th>Last payment</th>
                      <th>Last attended</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.rows as ErpStudent[]).map((r) => (
                      <tr key={r.id}>
                        <td>
                          <b className="cell-clip">{r.name || '—'}</b>
                          <div className="small muted">{r.phone || r.whatsapp || ''}</div>
                        </td>
                        <td className="nowrap">{r.admission_no || '—'}</td>
                        <td className="nowrap">{when(r.admitted_at)}</td>
                        <td className="cell-clip" title={courses(r.course)}>{courses(r.course_short) || courses(r.course) || '—'}</td>
                        <td className="cell-clip">{r.branch || '—'}</td>
                        <td className="num">{money(r.price)}</td>
                        <td className="num tone-success">{money(r.total_paid)}</td>
                        <td className="num">{Number(r.balance ?? 0) >= 1 ? <b className="tone-danger">{money(r.balance)}</b> : <span className="badge badge-success">Paid</span>}</td>
                        <td>
                          {r.last_paid_at ? (
                            <>
                              <div className="nowrap">{when(r.last_paid_at)}</div>
                              <div className="small muted">{money(r.last_paid_amount)}</div>
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="nowrap">{when(r.last_present_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <PageFoot total={data.total} page={page} perPage={per} onPage={setPage} onPerPage={setPer} sizes={[25, 50, 100, 200]} />
          </>
        )}
      </div>
      <p className="small muted" style={{ marginTop: 8 }}>
        <Wallet size={12} /> Read live from the ERP each time; nothing here is saved in BizDock. Changes are made in the pridecomputer.com admin.
      </p>
    </>
  )
}

export const ErpEnquiryPage = () => <ErpListPage kind="enquiries" />
export const ErpStudentPage = () => <ErpListPage kind="students" />
