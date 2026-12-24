import { db } from '@/lib/supabase'
import { fetchAll } from '@/lib/fetchAll'

/** a payment the team added on a deal; it counts as received once the accountant approves it */
export type DealPayment = {
  id: string
  booking_id: string
  kind: 'deal' | 'gst'
  amount: number
  paid_on: string
  payment_mode_id: string | null
  reference: string | null
  proof_path: string | null
  status: 'pending' | 'approved' | 'rejected'
  reason: string | null
  added_by: string | null
  decided_by: string | null
  decided_at: string | null
  created_at: string
}
/** a won brand deal: its order (bookings) + brand, agency, creators and payment entries */
export type Deal = {
  booking_id: string
  brand_name: string
  agency: string | null
  category: string | null
  campaign: string | null
  gst_rate: number
  booking: {
    id: string
    business_id: string
    sub_business_id: string | null
    lead_id: string | null
    client_name: string
    amount: number
    gst_amount: number
    paid_amount: number
    booking_date: string
    status: string
    order_no: string | null
    owner_id: string | null
    notes: string | null
    invoice_id: string | null
    invoices: { invoice_no: string } | null
  }
  brand_deal_creators: { creator_id: string }[]
  brand_deal_payments: DealPayment[]
}

const COLS =
  '*, booking:bookings!inner(id, business_id, sub_business_id, lead_id, client_name, amount, gst_amount, paid_amount, booking_date, status, order_no, owner_id, notes, invoice_id, invoices(invoice_no)), brand_deal_creators(creator_id), brand_deal_payments(*)'
const fail = (e: { message: string } | null) => {
  if (e) throw new Error(e.message)
}

/** won deals the person can see, newest first (cancelled ones left out) */
export async function listDeals(tenantId: string): Promise<Deal[]> {
  const rows = await fetchAll<Deal>(() => db().from('brand_deals').select(COLS).eq('tenant_id', tenantId).order('created_at', { ascending: false }).order('booking_id') as never)
  return rows.filter((d) => d.booking.status !== 'cancelled').sort((a, b) => b.booking.booking_date.localeCompare(a.booking.booking_date))
}
export async function getDeal(id: string): Promise<Deal | null> {
  const { data, error } = await db().from('brand_deals').select(COLS).eq('booking_id', id).maybeSingle()
  fail(error)
  return data as unknown as Deal | null
}

export type DealInput = {
  id?: string
  lead_id: string
  brand_name: string
  agency: string
  category: string
  campaign: string
  amount: string
  won_on: string
  owner_id: string
  creators: string[]
  notes: string
}
export async function saveDeal(input: DealInput): Promise<string> {
  const { data, error } = await db().rpc('brand_deal_save', { p: input })
  fail(error)
  return data as string
}

export async function addPayment(p: { booking_id: string; kind: 'deal' | 'gst'; amount: string; paid_on: string; mode: string; reference: string; proof_path: string | null }) {
  const { error } = await db().rpc('brand_deal_payment_add', { p })
  fail(error)
}
export async function deletePayment(id: string) {
  const { error } = await db().rpc('brand_deal_payment_delete', { p_id: id })
  fail(error)
}
/** returns the invoice number when approving made the invoice */
export async function decidePayment(id: string, ok: boolean, reason?: string): Promise<string | null> {
  const { data, error } = await db().rpc('brand_deal_payment_decide', { p_id: id, p_ok: ok, p_reason: reason ?? null })
  fail(error)
  return (data as string | null) ?? null
}

/** a deal's money: value and GST kept apart, what came in and what is due */
export function dealMoney(d: Deal) {
  const value = Number(d.booking.amount)
  // before the invoice, GST is what it will be; after, what the invoice has
  const gst = d.booking.invoice_id ? Number(d.booking.gst_amount) : Math.round(value * Number(d.gst_rate)) / 100
  const gstEntries = d.brand_deal_payments.filter((p) => p.status === 'approved' && p.kind === 'gst').reduce((n, p) => n + Number(p.amount), 0)
  // the invoice's paid amount is the truth: money recorded straight on the invoice goes to the value first, then GST
  const paid = Number(d.booking.paid_amount)
  const got = Math.min(value, Math.max(0, paid - gstEntries))
  const gstGot = Math.min(gst, Math.max(0, paid - got))
  const pending = d.brand_deal_payments.filter((p) => p.status === 'pending')
  return { value, gst, got, gstGot, due: Math.max(0, value - got), gstDue: Math.max(0, gst - gstGot), pending }
}
export const invoiceNoOf = (d: Deal) => d.booking.invoices?.invoice_no ?? null

export function dealStatus(d: Deal): { label: string; tone: string } {
  const m = dealMoney(d)
  if (m.pending.length) return { label: 'Waiting for accountant', tone: 'badge-warning' }
  if (m.due + m.gstDue < 1) return { label: 'Paid', tone: 'badge-success' }
  if (m.got + m.gstGot > 0) return { label: 'Part paid', tone: 'badge-info' }
  return d.booking.invoice_id ? { label: 'Payment due', tone: 'badge-danger' } : { label: 'Invoice not sent', tone: 'badge-muted' }
}
