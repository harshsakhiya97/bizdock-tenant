import { useState } from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Hint, Label } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

type Pay = { bank: string; amount: number; date: string | null }
type Row = {
  name: string
  phone: string
  email: string
  enrollment: string
  renewal: string
  payable: number
  old_due: number
  due_till_date: number
  renewal_amount: number | null
  paid: number
  pending: number
  remarks: string
  payments: Pay[]
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** 2026-01-18 → 18-Jan-2026 (the sheet's own date style) */
const sheetDay = (d: string | null) => {
  if (!d) return ''
  const [y, m, dd] = d.slice(0, 10).split('-')
  return `${Number(dd)}-${MON[Number(m) - 1]}-${y}`
}
const num = (v: number | null | undefined) => (v == null ? '' : String(Math.round(Number(v) * 100) / 100))
const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/**
 * Inner Circle → the CRM's own copy of the "Inner Circle - Payments Tracker" tab of a year, in the sheet's columns
 * (S no … Remarks, then Bank / Amount / Date per payment), so the client can lay it beside the sheet and check the import.
 */
export function IcSheetExport({ onClose }: { onClose: () => void }) {
  const tenant = useTenant()
  const now = new Date().getFullYear()
  const [year, setYear] = useState(String(now))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const download = async () => {
    setBusy(true)
    setError(null)
    const { data, error: e } = await db().rpc('ic_sheet_export', { p_tenant: tenant.id, p_year: Number(year) })
    setBusy(false)
    if (e) return setError(e.message)
    const rows = (data ?? []) as Row[]
    const slots = Math.max(14, ...rows.map((r) => r.payments.length))
    const head = ['S no', 'Name', 'Mo. No.', 'Email Id', 'Enrollment', 'Renewal', 'Payable', 'Old Due', 'Due Till Date', 'Renewal Amount', 'Paid Till Date', 'Pending Till Date', 'Remarks']
    for (let i = 0; i < slots; i++) head.push('Bank', 'Amount', 'Date')
    const lines = [head]
    rows.forEach((r, i) => {
      const line = [String(i + 1), r.name, r.phone, r.email, sheetDay(r.enrollment), sheetDay(r.renewal), num(r.payable), num(r.old_due), num(r.due_till_date), num(r.renewal_amount), num(r.paid), num(r.pending), r.remarks]
      r.payments.forEach((p) => line.push(p.bank, num(p.amount), sheetDay(p.date)))
      lines.push(line)
    })
    const text = '\ufeff' + lines.map((l) => l.map(esc).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `Inner Circle - Payments Tracker - ${year} (from CRM).csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    onClose()
  }

  const years = Array.from({ length: now - 2024 + 2 }, (_, i) => String(2025 + i))
  return (
    <Drawer
      open
      width={460}
      onClose={onClose}
      title="Inner Circle sheet"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={download} disabled={busy}>
            <Download size={15} /> {busy ? 'Preparing…' : 'Download'}
          </Button>
        </>
      }
    >
      <div>
        <Label htmlFor="ics-year">Year (the sheet's tab)</Label>
        <SearchSelect id="ics-year" value={year} onChange={(v) => setYear(v ?? String(now))} options={years.map((y) => ({ value: y, label: y }))} />
      </div>
      <Hint>
        The Inner Circle members and payments in the CRM, laid out like the "Inner Circle - Payments Tracker" sheet's tab for that year (same columns), to check
        against the sheet. Enrollment and Renewal are the member's current subscription; Old Due is what was left from before that year; Paid Till Date and the
        Bank / Amount / Date columns are the payments in that year.
      </Hint>
      {error && <div className="alert alert-error small">{error}</div>}
    </Drawer>
  )
}
