import { listInvoices } from '@/invoices/api'
import { invoiceAsBooking } from '@/invoices/asBooking'
import { listBookings } from '@/bookings/api'
import { partState, type BookingRow } from '@/bookings/types'

export type PartState = 'paid' | 'pending' | 'overdue'

/** one payment part (instalment) of an invoice, with its invoice */
export type Part = {
  id: string
  /** paid: the day it was received; still due: its due date */
  date: string
  due_on: string | null
  paid_on: string | null
  state: PartState
  amount: number
  label: string | null
  mode: string | null
  reference: string | null
  note: string | null
  receivedBy: string | null
  inv: BookingRow
  /** an invoice of orders (opens in Invoices' side panel), else a booking's invoice page */
  ofOrders: boolean
}

/** every invoice (bookings with an invoice no. + invoices of orders) and every payment part of them */
export async function loadInvoicesAndParts(tenantId: string): Promise<{ invoices: BookingRow[]; parts: Part[]; ofOrders: Set<string> }> {
  const [b, inv] = await Promise.all([listBookings(tenantId), listInvoices(tenantId)])
  const ofOrders = new Set(inv.map((i) => i.id))
  const invoices = [...b.filter((x) => x.status !== 'cancelled' && x.invoice_no && !x.invoice_id && !x.order_no), ...inv.map((i) => invoiceAsBooking(i).b)]
  const parts = invoices.flatMap((x) =>
    x.booking_payments.map((p) => {
      const s = partState(p) as PartState
      return {
        id: p.id,
        date: (s === 'paid' ? (p.paid_on ?? p.created_at) : (p.due_on ?? p.created_at)).slice(0, 10),
        due_on: p.due_on,
        paid_on: p.paid_on,
        state: s,
        amount: Number(p.amount),
        label: p.label,
        mode: p.payment_mode_id,
        reference: p.reference,
        note: p.note,
        receivedBy: p.received_by,
        inv: x,
        ofOrders: ofOrders.has(x.id),
      }
    }),
  )
  return { invoices, parts, ofOrders }
}

export const todayIso = () => new Date().toLocaleDateString('en-CA')
export const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + n)
  return d.toLocaleDateString('en-CA')
}
/** whole days from a to b (b − a) */
export const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime()) / 86400000)

export const fmtDay = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

/** CSV download, Sr. No. first */
export function downloadCsv(name: string, head: string[], rows: (string | number)[][]) {
  const out = [['Sr. No.', ...head], ...rows.map((r, i) => [i + 1, ...r])]
  const csv = out.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.download = `${name}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

/** a WhatsApp link (wa.me) with a message; Indian numbers without a country code get 91 */
export function waLink(phone: string | null, text: string) {
  let n = (phone ?? '').replace(/\D/g, '')
  if (n.length === 10) n = `91${n}`
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null
}
