import type { HrSettings, HrStaff, Salary } from './api'
import { monthLabel } from './calc'

const esc = (s: string | null | undefined) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
const amt = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')} /-`
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

/** the pay slip (same layout as BizDock's standard slip) in a new window, ready to print / save as PDF */
export function printSlip(s: Salary, name: string, staff: HrStaff | null, hr: HrSettings) {
  const ym = s.month.slice(0, 7)
  const earnings = s.basic + s.other_allowances + s.extra_amt + s.incentives
  const deductions = s.deduction + s.absent_amt
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Pay slip · ${esc(name)} · ${esc(monthLabel(ym))}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Times New Roman', Georgia, serif; color: #111; margin: 0; padding: 24px; font-size: 14px; }
  .slip { max-width: 760px; margin: 0 auto; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
  .head img { max-height: 90px; max-width: 260px; object-fit: contain; }
  .co { text-align: right; line-height: 1.45; }
  .co b { font-size: 17px; display: block; }
  h2 { text-align: center; font-size: 18px; margin: 22px 0 10px; }
  table { width: 100%; border-collapse: collapse; }
  td, th { border: 1px solid #bbb; padding: 7px 9px; vertical-align: top; }
  th { font-weight: 700; text-align: center; }
  .r { text-align: right; white-space: nowrap; }
  .b { font-weight: 700; }
  .gap { border: 0; height: 0; padding: 0; }
  .sign { display: flex; justify-content: space-between; gap: 40px; margin-top: 46px; text-align: center; }
  .sign > div { flex: 1; }
  .sign img { max-height: 90px; max-width: 240px; object-fit: contain; display: block; margin: 0 auto 4px; }
  .line { border-top: 1px solid #333; margin: 0 10px 6px; }
  .spacer { height: 94px; }
  .note { margin-top: 26px; font-size: 11px; color: #666; text-align: center; }
  @media print { body { padding: 0; } .note { display: none; } }
</style></head><body><div class="slip">
  <div class="head">
    <div>${hr.slip_logo ? `<img src="${hr.slip_logo}" alt="">` : ''}</div>
    <div class="co">
      ${hr.slip_company ? `<b>${esc(hr.slip_company)}</b>` : ''}
      ${hr.slip_regd_no ? `Regd No.: ${esc(hr.slip_regd_no)}<br>` : ''}
      ${esc(hr.slip_address).replace(/\n/g, '<br>')}
    </div>
  </div>
  <h2>Pay Slip for ${esc(monthLabel(ym))}</h2>
  <table>
    <tr><td style="width:44%">Name of the Employee</td><td>${esc(name)}</td><td style="width:15%">UAN</td><td style="width:14%">${esc(staff?.uan || 'NA')}</td></tr>
    <tr><td>Employee ID</td><td>${esc(staff?.employee_code || 'NA')}</td><td>PF No</td><td>${esc(staff?.pf_no || 'NA')}</td></tr>
  </table>
  <table style="margin-top:-1px">
    <tr><td style="width:40%">Total Working Days</td><td style="width:10%">${num(s.total_days)}</td><td style="width:40%">Paid Days</td><td>${num(s.paid_days)}</td></tr>
    <tr><td>Extra Working Days</td><td>${num(s.extra_days)}</td><td>Leaves Taken</td><td>${num(s.leaves_taken)}</td></tr>
  </table>
  <table style="margin-top:-1px">
    <tr><th colspan="2" style="width:50%">Earnings</th><th colspan="2">Deductions</th></tr>
    <tr><td>Basic Wage</td><td class="r">${amt(s.basic)}</td><td>Other Deduction</td><td class="r">${amt(s.deduction)}</td></tr>
    <tr><td>Other Allowances</td><td class="r">${amt(s.other_allowances)}</td><td>Leave Deduction</td><td class="r">${amt(s.absent_amt)}</td></tr>
    <tr><td>Extra Days</td><td class="r">${amt(s.extra_amt)}</td><td></td><td></td></tr>
    ${s.incentives ? `<tr><td>Incentives</td><td class="r">${amt(s.incentives)}</td><td></td><td></td></tr>` : ''}
    <tr class="b"><td>Total Earnings</td><td class="r">${amt(earnings)}</td><td>Total Deductions</td><td class="r">${amt(deductions)}</td></tr>
    <tr class="b"><td colspan="2" class="r">Net Salary</td><td colspan="2" class="r">${amt(s.net)}</td></tr>
  </table>
  <div class="sign">
    <div>${hr.slip_signature ? `<img src="${hr.slip_signature}" alt="">` : '<div class="spacer"></div>'}<div class="line"></div><b>${esc(hr.slip_signatory_title || 'Managing Director')}</b><br>${esc(hr.slip_signatory)}</div>
    <div><div class="spacer"></div><div class="line"></div><b>Received By</b><br>${esc(name)}</div>
  </div>
  <p class="note">Use Print → Save as PDF to download.</p>
</div>
<script>window.addEventListener('load', function () { setTimeout(function () { window.print() }, 250) })</script>
</body></html>`
  const w = window.open('', '_blank')
  if (!w) throw new Error('Allow pop-ups for this site to print the slip.')
  w.document.open()
  w.document.write(html)
  w.document.close()
}
