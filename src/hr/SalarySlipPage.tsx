import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { Printer } from 'lucide-react'
import { db } from '@/lib/supabase'
import { APP_BASE } from '@/lib/base'
import { inWords } from '@/bookings/InvoicePage'
import { useTenant } from '@/tenant/useTenant'
import { getHrSettings, getSalary, type HrSettings, type HrStaff, type Salary } from './api'
import { monthLabel } from './calc'

export const salarySlipHref = (id: string) => `${APP_BASE}hr/salary/${id}/slip`

type Who = { name: string; designation: string | null; department: string | null; joined_on: string | null }
type Data = { s: Salary; hr: HrSettings; staff: HrStaff | null; who: Who | null }

const amt = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))
const day = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')

/** A pay slip as a printable page (new tab), like the invoices: Print → Save as PDF. */
export function SalarySlipPage() {
  const { id = '' } = useParams()
  const tenant = useTenant()
  const [d, setD] = useState<Data | null | undefined>(undefined)

  useEffect(() => {
    ;(async () => {
      const s = await getSalary(id)
      if (!s) return setD(null)
      const [hr, staff, dir] = await Promise.all([
        getHrSettings(s.tenant_id),
        db().from('hr_staff').select('*').eq('member_id', s.member_id).maybeSingle(),
        db().rpc('work_directory', { p_tenant: s.tenant_id }),
      ])
      const who = ((dir.data ?? []) as (Who & { id: string })[]).find((m) => m.id === s.member_id) ?? null
      setD({ s, hr, staff: (staff.data as HrStaff | null) ?? null, who })
    })().catch(() => setD(null))
  }, [id, tenant.id])

  const name = d?.who?.name || 'Employee'
  const ym = d?.s.month.slice(0, 7) ?? ''
  useEffect(() => {
    if (d) document.title = `Pay slip · ${name} · ${monthLabel(ym)}`
  }, [d, name, ym])

  if (d === undefined) return <div className="empty">Loading…</div>
  if (!d) return <div className="empty">This pay slip isn’t available.</div>

  const { s, hr, staff, who } = d
  const earnings: [string, number][] = [
    ['Basic Wage', s.basic],
    ['Other Allowances', s.other_allowances],
    ['Extra Days', s.extra_amt],
    ...(s.incentives ? ([['Incentives', s.incentives]] as [string, number][]) : []),
  ]
  const deductions: [string, number][] = [
    ['Leave / Absent Deduction', s.absent_amt],
    ['Other Deduction', s.deduction],
  ]
  const rows = Math.max(earnings.length, deductions.length)
  const totalE = earnings.reduce((a, [, v]) => a + v, 0)
  const totalD = deductions.reduce((a, [, v]) => a + v, 0)
  const info: [string, string][] = [
    ['Employee Name', name],
    ['Employee ID', staff?.employee_code || '—'],
    ['Designation', who?.designation || '—'],
    ['Department', who?.department || '—'],
    ['Date of Joining', day(who?.joined_on ?? null)],
    ['PAN', staff?.pan || '—'],
    ['UAN', staff?.uan || 'NA'],
    ['PF No', staff?.pf_no || 'NA'],
    ['Bank', staff?.bank_name || '—'],
    ['A/c No', staff?.bank_account || '—'],
  ]
  const days: [string, string][] = [
    ['Working Days', num(s.total_days)],
    ['Paid Days', num(s.paid_days)],
    ['Present', num(s.present)],
    ['Absent', num(s.absent)],
    ['Half Days', num(s.half_days)],
    ['Leaves Taken', num(s.leaves_taken)],
    ['Holidays', num(s.holidays)],
    ['Extra Days', num(s.extra_days)],
  ]

  return (
    <div className="tinv-wrap">
      <div className="inv-actions">
        <button type="button" className="btn btn-outline" onClick={() => (window.history.length > 1 ? window.history.back() : window.close())}>
          ← Back
        </button>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
          <Printer size={15} /> Print / Save PDF
        </button>
      </div>
      <article className="tinv slip">
        <header className="slip-head">
          <div className="slip-logo">{hr.slip_logo && <img src={hr.slip_logo} alt="" />}</div>
          <div className="slip-co">
            {hr.slip_company && <b>{hr.slip_company}</b>}
            {hr.slip_regd_no && <div>Regd No.: {hr.slip_regd_no}</div>}
            {hr.slip_address && <div className="tinv-pre">{hr.slip_address}</div>}
          </div>
        </header>
        <h1 className="slip-title">
          Pay Slip <span>for {monthLabel(ym)}</span>
        </h1>

        <table className="slip-info">
          <tbody>
            {Array.from({ length: Math.ceil(info.length / 2) }, (_, i) => (
              <tr key={i}>
                <th>{info[i * 2][0]}</th>
                <td>{info[i * 2][1]}</td>
                <th>{info[i * 2 + 1]?.[0]}</th>
                <td>{info[i * 2 + 1]?.[1]}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <table className="slip-days">
          <tbody>
            <tr>
              {days.map(([k]) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
            <tr>
              {days.map(([k, v]) => (
                <td key={k}>{v}</td>
              ))}
            </tr>
          </tbody>
        </table>

        <table className="slip-pay">
          <thead>
            <tr>
              <th>Earnings</th>
              <th className="tinv-amt">Amount</th>
              <th>Deductions</th>
              <th className="tinv-amt">Amount</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, i) => (
              <tr key={i}>
                <td>{earnings[i]?.[0]}</td>
                <td className="tinv-amt">{earnings[i] ? amt(earnings[i][1]) : ''}</td>
                <td>{deductions[i]?.[0]}</td>
                <td className="tinv-amt">{deductions[i] ? amt(deductions[i][1]) : ''}</td>
              </tr>
            ))}
            <tr className="slip-total">
              <td>Total Earnings</td>
              <td className="tinv-amt">{amt(totalE)}</td>
              <td>Total Deductions</td>
              <td className="tinv-amt">{amt(totalD)}</td>
            </tr>
          </tbody>
        </table>

        <div className="slip-net">
          <div>
            <span>Net Salary</span>
            <b>{amt(s.net)}</b>
          </div>
          <p>
            Amount in words: <b>{inWords(s.net)}</b>
          </p>
          {s.status === 'paid' && (
            <p className="slip-paid">
              Paid{s.payment_type ? ` by ${s.payment_type}` : ''}
              {s.paid_at ? ` on ${day(s.paid_at)}` : ''}
            </p>
          )}
        </div>

        <div className="slip-sign">
          <div>
            {hr.slip_signature ? <img src={hr.slip_signature} alt="" /> : <div className="slip-space" />}
            <div className="slip-line" />
            <b>{hr.slip_signatory_title || 'Managing Director'}</b>
            {hr.slip_signatory && <div>{hr.slip_signatory}</div>}
          </div>
          <div>
            <div className="slip-space" />
            <div className="slip-line" />
            <b>Received By</b>
            <div>{name}</div>
          </div>
        </div>
        <p className="tinv-gen">This is a computer generated pay slip.</p>
      </article>
    </div>
  )
}
