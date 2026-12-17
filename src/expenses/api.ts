import { db } from '@/lib/supabase'
import { fetchAll } from '@/lib/fetchAll'

/** an expense: one payment, its business split, how long it covers, and its invoice */
export type Period = 'one_time' | 'monthly' | 'quarterly' | 'yearly'
export type Split = { business_id: string; pct: number }
export type Expense = {
  id: string
  tenant_id: string
  business_id: string | null
  spent_on: string
  category: string
  amount: number
  note: string | null
  vendor: string | null
  payment_mode: string | null
  period: Period
  splits: Split[] | null
  outside: boolean
  is_draft: boolean
  invoice_no: string | null
  invoice_date: string | null
  is_gst: boolean
  /** GST claimed as input tax credit: the P&L counts the amount without the GST */
  itc_claim: boolean
  /** INR, or the bill's own currency (amount stays in ₹: foreign_amount × fx_rate) */
  currency: string
  foreign_amount: number | null
  fx_rate: number | null
  /** reverse charge: GST the business pays itself on an imported service */
  is_rcm: boolean
  rcm_gst: number | null
  /** repeats by itself every period (expense_repeat_run); the copies have repeat_of = this one */
  repeat: boolean
  repeat_mode: 'auto' | 'draft'
  repeat_until: string | null
  repeat_of: string | null
  supplier_gstin: string | null
  taxable_value: number | null
  igst: number | null
  cgst: number | null
  sgst: number | null
  cess: number | null
  invoice_total: number | null
  invoice_path: string | null
  invoice_file_name: string | null
  /** where the file is: expense-invoices (uploaded) or admin-mail (the mail's own attachment) */
  invoice_bucket: string
  /** manual · email (made from a mail, Email invoices) */
  source: string
  mail_message_id: string | null
  mail_thread_id: string | null
  /** made from a mail of the client Email (Sign in with Gmail / Custom) */
  tenant_mail_message_id: string | null
  /** the mail's Message-ID (the same mail is never added twice) */
  mail_ref: string | null
  ai_status: string | null
  ai_data: AiRead | null
  ai_error: string | null
  created_by: string | null
  updated_by: string | null
  deleted_at: string | null
  created_at: string
  updated_at: string
}
/** what the AI invoice reader suggests (with how sure it is); only used once someone checks it */
export type AiRead = {
  invoice_no?: string | null
  invoice_date?: string | null
  vendor?: string | null
  supplier_gstin?: string | null
  taxable_value?: number | null
  igst?: number | null
  cgst?: number | null
  sgst?: number | null
  cess?: number | null
  gst_amount?: number | null
  total?: number | null
  is_gst?: boolean | null
  category?: string | null
  description?: string | null
  confidence?: 'high' | 'medium' | 'low' | null
  unsure?: string[] | null
}
export type Category = { id: string; name: string; is_active: boolean; sort_order: number }

export const PERIODS: { value: Period; label: string; months: number }[] = [
  { value: 'one_time', label: 'One-time', months: 1 },
  { value: 'monthly', label: 'Monthly', months: 1 },
  { value: 'quarterly', label: 'Quarterly (3 months)', months: 3 },
  { value: 'yearly', label: 'Yearly (12 months)', months: 12 },
]
export const periodLabel = (p: Period) => PERIODS.find((x) => x.value === p)?.label.split(' (')[0] ?? p
export const monthsOf = (p: Period) => PERIODS.find((x) => x.value === p)?.months ?? 1
export const PAYMENT_MODES = ['Bank transfer', 'UPI', 'Card', 'Cash', 'Cheque', 'Auto-debit', 'Other']

const r2 = (n: number) => Math.round(n * 100) / 100
/** YYYY-MM of a date */
export const monthOf = (d: string) => d.slice(0, 7)
/** months between two YYYY-MM (b − a) */
export const monthDiff = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7))
export const addMonths = (m: string, k: number) => {
  const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + k, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
export const thisMonth = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
export const monthName = (m: string, short = false) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1).toLocaleDateString('en-IN', { month: short ? 'short' : 'long', year: 'numeric' })
export const fmtDay = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
export const todayIso = () => new Date().toLocaleDateString('en-CA')

/** the part of an expense a business carries (null: the whole expense, i.e. All businesses) */
export function shareOf(e: Pick<Expense, 'splits' | 'business_id'>, businessId: string | null) {
  if (!businessId) return 1
  const s = Array.isArray(e.splits) ? e.splits : []
  if (s.length) return (s.find((x) => x.business_id === businessId)?.pct ?? 0) / 100
  return e.business_id === businessId ? 1 : 0
}

/** an expense's cost in a month (YYYY-MM): One-time / Monthly all in the payment month; Quarterly / Yearly spread
 *  evenly from the payment month, the last month taking the rounding. Same as the database (private.expense_lines). */
type CostOf = Pick<Expense, 'amount' | 'period' | 'spent_on'> & Partial<Pick<Expense, 'is_gst' | 'itc_claim' | 'igst' | 'cgst' | 'sgst' | 'cess' | 'is_rcm' | 'rcm_gst'>>
/** GST on the bill (IGST + CGST + SGST + cess) */
export const gstOf = (e: Partial<Pick<Expense, 'igst' | 'cgst' | 'sgst' | 'cess'>>) => r2([e.igst, e.cgst, e.sgst, e.cess].reduce<number>((t, v) => t + (Number(v) || 0), 0))
/** what an expense costs in the P&L: the amount paid, less its GST when that GST is claimed as ITC (private.expense_cost) */
export function expenseCost(e: CostOf) {
  const amt = Number(e.amount) || 0
  const base = e.is_gst && e.itc_claim !== false ? Math.max(0, r2(amt - Math.min(amt, gstOf(e)))) : amt
  return e.is_rcm && e.itc_claim === false ? r2(base + (Number(e.rcm_gst) || 0)) : base
}

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD']
const SYMBOL: Record<string, string> = { USD: '$', EUR: '€', GBP: '£' }
/** "$16.00" / "AED 50" */
export const foreignMoney = (amt: number | null | undefined, cur: string) =>
  `${SYMBOL[cur] ?? `${cur} `}${(Number(amt) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
/** ₹ for 1 unit of a currency on (or the last day before) a date, from the saved daily rates; null when none */
export async function fxRateOn(currency: string, day: string) {
  if (!currency || currency === 'INR') return null
  const { data } = await db().from('fx_rates').select('inr, day').eq('currency', currency).lte('day', day).order('day', { ascending: false }).limit(1).maybeSingle()
  return data ? { rate: Number(data.inr), day: String(data.day) } : null
}
/** the next date a repeating expense is added */
export function nextRepeat(e: Pick<Expense, 'spent_on' | 'period'>, after = todayIso()) {
  const n = monthsOf(e.period)
  for (let k = 1; k <= 120; k++) {
    const d = new Date(`${e.spent_on}T00:00:00`)
    const day = d.getDate()
    d.setDate(1)
    d.setMonth(d.getMonth() + n * k)
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    d.setDate(Math.min(day, last))
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    if (iso > after) return iso
  }
  return null
}
export function monthCost(e: CostOf, month: string) {
  const n = monthsOf(e.period)
  const k = monthDiff(monthOf(e.spent_on), month)
  if (k < 0 || k >= n) return 0
  const cost = expenseCost(e)
  const per = r2(cost / n)
  return k === n - 1 ? r2(cost - per * (n - 1)) : per
}
/** "₹1,000 a month, Jan 2027 to Dec 2027" */
export function spreadText(e: CostOf) {
  const n = monthsOf(e.period)
  if (n === 1) return null
  const first = monthOf(e.spent_on)
  return { per: monthCost(e, first), from: first, to: addMonths(first, n - 1) }
}

/** counted in the business totals and the P&L */
export const counts = (e: Expense) => !e.deleted_at && !e.is_draft && !e.outside

export async function loadExpenses(tenantId: string) {
  return fetchAll<Expense>(() => db().from('expenses').select('*').eq('tenant_id', tenantId).order('spent_on', { ascending: false }).order('id') as never)
}
export async function loadCategories(tenantId: string) {
  const { data, error } = await db().from('expense_categories').select('id, name, is_active, sort_order').eq('tenant_id', tenantId).order('sort_order').order('name')
  if (error) throw new Error(error.message)
  return (data ?? []) as Category[]
}
export async function loadMemberNames(tenantId: string) {
  const { data } = await db().from('tenant_members').select('id, profiles(full_name, email)').eq('tenant_id', tenantId)
  const m = new Map<string, string>()
  for (const r of (data ?? []) as unknown as { id: string; profiles: { full_name: string | null; email: string | null } | { full_name: string | null; email: string | null }[] | null }[]) {
    const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles
    m.set(r.id, p?.full_name || p?.email || '—')
  }
  return m
}

/** revenue and ad spend per month and business (the owner dashboard's money) */
export type PnlRow = { month: string; bid: string | null; revenue: number; ad_spend: number }
export async function loadPnl(tenantId: string, fromMonth: string, toMonth: string) {
  const to = addMonths(toMonth, 1)
  const last = new Date(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 1, 0).toLocaleDateString('en-CA')
  const { data, error } = await db().rpc('expense_pnl', { p_tenant: tenantId, p_from: `${fromMonth}-01`, p_to: last })
  if (error) throw new Error(error.message)
  return ((data ?? []) as { month: string; bid: string | null; revenue: number; ad_spend: number }[]).map((r) => ({ ...r, month: String(r.month).slice(0, 7), revenue: Number(r.revenue) || 0, ad_spend: Number(r.ad_spend) || 0 }))
}

// ---------- invoice files ----------
export const BUCKET = 'expense-invoices'
export const INVOICE_TYPES = 'application/pdf,image/jpeg,image/png'
export function okInvoiceFile(f: File) {
  if (!/^(application\/pdf|image\/(jpeg|png))$/.test(f.type) && !/\.(pdf|jpe?g|png)$/i.test(f.name)) return 'Only PDF, JPG or PNG files.'
  if (f.size > 20 * 1024 * 1024) return 'The file is over 20 MB.'
  return null
}
export async function uploadInvoice(tenantId: string, expenseId: string, f: File) {
  const safe = f.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80)
  const path = `${tenantId}/${expenseId}/${Date.now()}_${safe}`
  const { error } = await db().storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false })
  if (error) throw new Error(error.message)
  return { path, name: f.name }
}
export async function invoiceUrl(path: string, download?: string, bucket: string = BUCKET) {
  const { data, error } = await db().storage.from(bucket || BUCKET).createSignedUrl(path, 3600, download ? { download } : undefined)
  if (error) throw new Error(error.message)
  return data.signedUrl
}
export async function openInvoice(path: string, bucket?: string) {
  window.open(await invoiceUrl(path, undefined, bucket), '_blank', 'noopener')
}

/** invoices that came by mail: a copy of the file goes into the Expense Tracker's own storage (so it stays even if the
 *  mailbox is removed); the expense then points at the copy. Returns how many were copied. */
export async function keepMailFiles(tenantId: string, rows: Expense[], max = 25) {
  let n = 0
  for (const e of rows.filter((x) => x.invoice_bucket !== BUCKET && x.invoice_path).slice(0, max)) {
    const { data: blob, error } = await db().storage.from(e.invoice_bucket).download(e.invoice_path!)
    if (error || !blob) continue
    const name = e.invoice_file_name || e.invoice_path!.split('/').pop() || 'invoice.pdf'
    const f = new File([blob], name, { type: blob.type || (/\.pdf$/i.test(name) ? 'application/pdf' : '') })
    try {
      const up = await uploadInvoice(tenantId, e.id, f)
      const { error: err } = await db().from('expenses').update({ invoice_path: up.path, invoice_bucket: BUCKET }).eq('id', e.id).eq('invoice_bucket', e.invoice_bucket)
      if (!err) n++
    } catch {
      // tried again next time
    }
  }
  return n
}

/** "is this already entered?": same invoice number (and GSTIN), or the same vendor / amount within 5 days */
export function possibleDuplicate(all: Expense[], e: Pick<Expense, 'id' | 'invoice_no' | 'supplier_gstin' | 'vendor' | 'amount' | 'spent_on'>) {
  const k = invoiceKey(e.invoice_no)
  const g = (e.supplier_gstin ?? '').trim().toUpperCase()
  const v = (e.vendor ?? '').trim().toLowerCase()
  const amt = Number(e.amount) || 0
  const day = Date.parse(e.spent_on)
  for (const x of all) {
    if (x.id === e.id || x.deleted_at) continue
    if (k && invoiceKey(x.invoice_no) === k && (!g || !x.supplier_gstin || x.supplier_gstin.toUpperCase() === g)) return { row: x, sure: true }
  }
  if (!amt || !v || Number.isNaN(day)) return null
  for (const x of all) {
    if (x.id === e.id || x.deleted_at || x.is_draft) continue
    if ((x.vendor ?? '').trim().toLowerCase() !== v || Math.abs((Number(x.amount) || 0) - amt) > 1) continue
    if (Math.abs(Date.parse(x.spent_on) - day) <= 5 * 86400000) return { row: x, sure: false }
  }
  return null
}

/** AI invoice reader: reads the file and keeps its suggestions on the expense (ai_data); nothing else changes */
export async function readInvoiceAi(expenseId: string) {
  const { data, error } = await db().functions.invoke('invoice-reader', { body: { action: 'read', expense_id: expenseId } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    let msg = error.message
    try {
      const j = ctx ? await ctx.json() : null
      if (j?.error) msg = j.error
    } catch {
      // keep the plain message
    }
    if (/not found|404|Failed to send a request/i.test(msg)) msg = 'The AI invoice reader is not switched on yet on the server (the invoice-reader function needs to be deployed once).'
    throw new Error(msg)
  }
  if (data?.error) throw new Error(String(data.error))
  return (data?.read ?? null) as AiRead | null
}

/** GSTIN: 15 characters, 2 digits + PAN + entity + Z + check */
export const okGstin = (s: string) => /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s.trim().toUpperCase())
/** invoice number without spaces / dashes / case (same as the database's private.invoice_key) */
export const invoiceKey = (s: string | null | undefined) => (s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
