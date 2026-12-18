import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { Printer } from 'lucide-react'
import { db } from '@/lib/supabase'
import { APP_BASE } from '@/lib/base'
import { inWords } from '@/bookings/InvoicePage'
import { useTenant } from '@/tenant/useTenant'
import { getHrSettings, getSalary, type HrSettings, type HrStaff, type Salary } from './api'
import { monthLabel } from './calc'
import { HrDoc, HrSign, tinyDate } from './HrDoc'

export const salarySlipHref = (id: string) => `${APP_BASE}hr/salary/${id}/slip`

type Who = { name: string; designation: string | null; department: string | null; joined_on: string | null }
type Data = { s: Salary; hr: HrSettings; staff: HrStaff | null; who: Who | null }

const money = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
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
      const st = (staff.data as HrStaff | null) ?? null
      setD({ s, hr, staff: st ? { ...st, monthly_ctc: st.monthly_ctc == null ? null : Number(st.monthly_ctc) } : null, who })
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
  const dash = (n: number) => (n ? money(n) : '—')
  const p = s.parts
  // earnings / deductions: the split (HR settings → Salary split), else the one amount as before
  const earnings: [string, number][] = p
    ? [
        ['Basic Salary', p.basic],
        ['House Rent Allowance (HRA)', p.hra],
        ['Conveyance / Travel Allowance', p.conveyance],
        ['Statutory Bonus', p.bonus],
        ...(s.extra_amt ? ([['Extra Days', s.extra_amt]] as [string, number][]) : []),
        ...(s.other_allowances ? ([['Other Allowances', s.other_allowances]] as [string, number][]) : []),
        ...(s.incentives ? ([['Incentives', s.incentives]] as [string, number][]) : []),
      ]
    : [
        ['Basic Wage', s.basic],
        ['Other Allowances', s.other_allowances],
        ['Extra Days', s.extra_amt],
        ...(s.incentives ? ([['Incentives', s.incentives]] as [string, number][]) : []),
      ]
  const deductions: [string, number][] = p
    ? [
        ['Employee PF', p.pf],
        ['Employee ESIC', p.esic],
        ['Professional Tax', p.pt],
        ['TDS', p.tds],
        ...(s.deduction ? ([['Other Deduction', s.deduction]] as [string, number][]) : []),
      ]
    : [
        ['Leave / Absent Deduction', s.absent_amt],
        ['Other Deduction', s.deduction],
      ]
  const rows = Math.max(earnings.length, deductions.length)
  const totalE = earnings.reduce((a, [, v]) => a + v, 0)
  const totalD = deductions.reduce((a, [, v]) => a + v, 0)
  const ctc = p?.ctc ?? staff?.monthly_ctc ?? null
  const info: [string, string][] = [
    ['Employee Name', name],
    ['Employee ID', staff?.employee_code || '—'],
    ['Department', who?.department || '—'],
    ['Designation', who?.designation || '—'],
    ['Date of Joining', tinyDate(who?.joined_on) || '—'],
    ['UAN', staff?.uan || '—'],
    ['PAN', staff?.pan || '—'],
    ['ESIC IP No.', staff?.esic_ip || '—'],
    ['Bank A/c No.', staff?.bank_account || '—'],
    ['Working Days', num(s.total_days)],
    ['Paid Days', num(s.paid_days)],
    ['LOP / Absent Days', s.absent ? num(s.absent) : '—'],
    ['Payable Days', num(s.paid_days + s.extra_days)],
    ['', ''],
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
      <HrDoc hr={hr}>
        <h1 className="hrdoc-title hrdoc-title-slip">
          Payroll Slip
          <span>{monthLabel(ym)}</span>
        </h1>

        <table className="pslip-info">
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

        <table className="pslip-pay">
          <thead>
            <tr className="pslip-ctc">
              <th>Monthly CTC</th>
              <th className="r">{ctc != null ? `₹ ${money(ctc)}` : '—'}</th>
              <th>Monthly Gross</th>
              <th className="r">₹ {money(s.basic)}</th>
            </tr>
            <tr>
              <th>EARNINGS</th>
              <th className="r">AMOUNT (₹)</th>
              <th>DEDUCTIONS</th>
              <th className="r">AMOUNT (₹)</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, i) => (
              <tr key={i}>
                <td>{earnings[i]?.[0]}</td>
                <td className="r">{earnings[i] ? dash(earnings[i][1]) : ''}</td>
                <td>{deductions[i]?.[0]}</td>
                <td className="r">{deductions[i] ? dash(deductions[i][1]) : ''}</td>
              </tr>
            ))}
            <tr className="pslip-total">
              <td>Gross Earnings</td>
              <td className="r">{money(totalE)}</td>
              <td>Total Deductions</td>
              <td className="r">{money(totalD)}</td>
            </tr>
          </tbody>
        </table>

        <div className="pslip-net">
          <span>NET SALARY PAYABLE</span>
          <b>₹ {money(s.net)}</b>
        </div>
        <p className="pslip-words">
          <b>Amount in Words:</b> {inWords(s.net)}
        </p>
        {s.status === 'paid' && (
          <p className="slip-paid">
            Paid{s.payment_type ? ` by ${s.payment_type}` : ''}
            {s.paid_at ? ` on ${day(s.paid_at)}` : ''}
          </p>
        )}

        {(hr.slip_signature || hr.slip_stamp) && (
          <>
            <p className="hrdoc-for">
              <b>For {[hr.slip_company, hr.slip_tagline].filter(Boolean).join(' ') || 'the company'}</b>
            </p>
            <HrSign
              hr={hr}
              lines={
                <p className="hrdoc-signer">
                  {hr.slip_signatory && (
                    <>
                      {hr.slip_signatory}
                      <br />
                    </>
                  )}
                  {hr.slip_signatory_title || 'Authorized Signatory'}
                </p>
              }
            />
          </>
        )}
        <p className="pslip-gen">This is a computer-generated salary slip.</p>
      </HrDoc>
    </div>
  )
}
