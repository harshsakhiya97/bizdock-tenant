import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Modal } from '@/components/Modal'
import { PageFoot, SearchInput } from '@/components/ui'
import { db } from '@/lib/supabase'
import { TryAmount, WhenCell } from '@/lib/when'

export type StatKind = 'students' | 'new' | 'leads' | 'sales'
type Person = { lead_id: string; first_name: string | null; last_name: string | null; phone: string | null; email: string | null }
type StudentRow = Person & { purchases: number; paid: number; first_date: string; last_date: string; last_bought_at?: string | null; courses: string }
type LeadRow = Person & { tries: number; last_at: string; courses: string; amount: number | null; currency?: string | null; amount_inr?: number | null }
type SaleRow = Person & { id: string; course: string; amount: number; purchase_date: string; purchased_at: string | null; revoked: boolean }

const TITLE: Record<StatKind, string> = { students: 'Students', new: 'New students', leads: 'Failed payments (tried, not bought)', sales: 'Sales' }
const rs = (v: number | null) => `₹${Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
const who = (p: Person) => [p.first_name, p.last_name].filter(Boolean).join(' ') || p.phone || p.email || 'No name'

/** Course reports → a stat card: the people (or sales) behind the number, for the courses and dates shown */
export function StatPeopleModal({ tenantId, ids, kind: start, from, to, onClose }: { tenantId: string; ids: string[]; kind: StatKind; from: string; to: string; onClose: () => void }) {
  const [kind, setKind] = useState<StatKind>(start)
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(20)
  const [data, setData] = useState<{ total: number; sum?: number; rows: unknown[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => setPage(1), [q, perPage, kind])
  useEffect(() => {
    let live = true
    setData(null)
    const t = setTimeout(() => {
      void db()
        .rpc('course_set_people', { p_tenant: tenantId, p_ids: ids, p_kind: kind, p_q: q.trim() || null, p_limit: perPage, p_offset: (page - 1) * perPage, p_from: from || null, p_to: to || null })
        .then(({ data: d, error: e }) => {
          if (!live) return
          if (e) return setError(e.message)
          setData((d ?? { total: 0, rows: [] }) as { total: number; sum?: number; rows: unknown[] })
        })
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [tenantId, ids, kind, q, page, perPage, from, to])

  const name = (p: Person) => (
    <>
      <Link to={`/customers/${p.lead_id}`} onClick={onClose}>
        <b>{who(p)}</b>
      </Link>
      <div className="muted small">{[p.phone, p.email].filter(Boolean).join(' · ')}</div>
    </>
  )
  return (
    <Modal open onClose={onClose} title={`${TITLE[kind]}${data ? ` · ${data.total.toLocaleString('en-IN')}` : ''}`} width={900}>
      <div className="stack" style={{ gap: 10 }}>
        <div className="row" style={{ gap: 8 }}>
          <SearchInput placeholder={kind === 'sales' ? 'Name, phone, email or course' : 'Name, phone or email'} value={q} onChange={setQ} width={320} />
          {(kind === 'students' || kind === 'new') && (
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className={`btn btn-sm ${kind === 'students' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setKind('students')}>
                All students
              </button>
              <button type="button" className={`btn btn-sm ${kind === 'new' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setKind('new')}>
                New only
              </button>
            </div>
          )}
        </div>
        {error && <div className="alert alert-error small">{error}</div>}
        {kind === 'sales' && data?.sum != null && <div className="muted small">Total {rs(data.sum)} (with GST)</div>}
        {!data ? (
          <div className="empty">Loading…</div>
        ) : !data.rows.length ? (
          <div className="empty">Nobody here.</div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                {kind === 'leads' ? (
                  <tr>
                    <th>Person</th>
                    <th>Tried to buy</th>
                    <th className="num">Tries</th>
                    <th>Last try</th>
                    <th className="num">Amount</th>
                  </tr>
                ) : kind === 'sales' ? (
                  <tr>
                    <th>Student</th>
                    <th>Course</th>
                    <th>Date</th>
                    <th className="num">Amount</th>
                  </tr>
                ) : (
                  <tr>
                    <th>Student</th>
                    <th>Courses</th>
                    <th className="num">Purchases</th>
                    <th className="num">Paid</th>
                    <th>Last bought</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {kind === 'leads'
                  ? (data.rows as LeadRow[]).map((r) => (
                      <tr key={r.lead_id}>
                        <td>{name(r)}</td>
                        <td className="small">{r.courses}</td>
                        <td className="num">{r.tries}</td>
                        <td className="nowrap small">
                          <WhenCell at={r.last_at} />
                        </td>
                        <td className="num nowrap">
                          <TryAmount inr={r.amount_inr} amount={r.amount} currency={r.currency} />
                        </td>
                      </tr>
                    ))
                  : kind === 'sales'
                    ? (data.rows as SaleRow[]).map((r) => (
                        <tr key={r.id}>
                          <td>{name(r)}</td>
                          <td className="small">
                            {r.course} {r.revoked && <span className="badge badge-danger">Revoked</span>}
                          </td>
                          <td className="nowrap small">
                            <WhenCell at={r.purchased_at ?? `${r.purchase_date}T00:00:00`} />
                          </td>
                          <td className="num">{rs(r.amount)}</td>
                        </tr>
                      ))
                    : (data.rows as StudentRow[]).map((r) => (
                        <tr key={r.lead_id}>
                          <td>{name(r)}</td>
                          <td className="small">{r.courses}</td>
                          <td className="num">{r.purchases}</td>
                          <td className="num">{rs(r.paid)}</td>
                          <td className="nowrap small">
                            <WhenCell at={r.last_bought_at ?? `${r.last_date}T00:00:00`} />
                          </td>
                        </tr>
                      ))}
              </tbody>
            </table>
          </div>
        )}
        {!!data?.total && <PageFoot total={data.total} page={page} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />}
      </div>
    </Modal>
  )
}
