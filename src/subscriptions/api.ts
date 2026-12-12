import { db } from '@/lib/supabase'
import { pushToTagMango } from '@/webinars/api'

export type Plan = {
  id: string
  tenant_id: string
  name: string
  months: number
  series_group: string | null
  fixed_courses: string[]
  tm_products: string[]
  /** courses not on TagMango yet, by name: given when TagMango creates them */
  upcoming_courses: string[]
  price: number
  is_active: boolean
}
export type SubStatus = 'active' | 'expiring' | 'expired' | 'upcoming' | 'cancelled' | 'revoked'
export type Sub = {
  id: string
  lead_id: string
  student: string
  phone: string | null
  plan_id: string
  plan: string
  months: number
  start_date: string
  end_date: string
  start_batch: number | null
  amount: number
  paid: number
  pending: number
  source: 'crm' | 'tagmango' | 'import'
  note: string | null
  cancelled_at: string | null
  status: SubStatus
  days_left: number
  courses: { id: string; name: string; tm: string | null; error: string | null }[]
  created_at: string
  last_paid_on: string | null
  last_paid_amount: number | null
  payments: number
  /** the next part the student promised */
  next_due_on: string | null
  next_due_amount: number | null
  renewal_on: string
}
export const STATUS: Record<SubStatus, { label: string; badge: string }> = {
  active: { label: 'Active', badge: 'badge-success' },
  expiring: { label: 'Expiring soon', badge: 'badge-warning' },
  upcoming: { label: 'Starts later', badge: 'badge-info' },
  expired: { label: 'Expired', badge: 'badge-muted' },
  cancelled: { label: 'Cancelled', badge: 'badge-danger' },
  revoked: { label: 'Revoked', badge: 'badge-danger' },
}

/** expired Sampann Sadhana plans whose student carried on (bought a batch or a newer plan): subscription id → how */
export async function listContinued(tenantId: string): Promise<Map<string, { how: string; on: string | null }>> {
  const { data, error } = await db().rpc('subscriptions_continued', { p_tenant: tenantId })
  if (error) throw new Error(error.message)
  return new Map(((data ?? []) as { subscription_id: string; how: string | null; on_date: string | null }[]).map((r) => [r.subscription_id, { how: r.how ?? 'Carried on', on: r.on_date }]))
}
export async function listPlans(tenantId: string): Promise<Plan[]> {
  const { data, error } = await db().from('subscription_plans').select('*').eq('tenant_id', tenantId).order('name')
  if (error) throw new Error(error.message)
  return ((data ?? []) as Plan[]).map((p) => ({ ...p, price: Number(p.price) }))
}
/** saves a plan; returns its id */
export async function savePlan(tenantId: string, p: Omit<Plan, 'id' | 'tenant_id'>, id?: string): Promise<string> {
  const row = { ...p, tenant_id: tenantId, name: p.name.trim(), updated_at: new Date().toISOString() }
  const { data, error } = id
    ? await db().from('subscription_plans').update(row).eq('id', id).select('id').single()
    : await db().from('subscription_plans').insert(row).select('id').single()
  if (error) throw new Error(error.code === '23505' ? `A plan named “${p.name.trim()}” already exists.` : error.message)
  return (data as { id: string }).id
}

export async function listSubs(tenantId: string): Promise<Sub[]> {
  const { data, error } = await db().rpc('subscriptions_list', { p_tenant: tenantId })
  if (error) throw new Error(error.message)
  return ((data ?? []) as Sub[]).map((s) => ({
    ...s,
    amount: Number(s.amount),
    paid: Number(s.paid),
    pending: Number(s.pending),
    last_paid_amount: s.last_paid_amount == null ? null : Number(s.last_paid_amount),
    next_due_amount: s.next_due_amount == null ? null : Number(s.next_due_amount),
  }))
}

/** add a subscription: its courses are given at once (₹0 purchases), then ordered on TagMango */
export async function addSub(
  tenantId: string,
  memberId: string | null,
  s: { lead_id: string; plan_id: string; start_date: string; end_date: string; start_batch: number | null; amount: number; note: string; courses: string[]; upcoming_courses: string[]; parts?: SubPart[] },
) {
  const { parts = [], ...sub } = s
  const { data, error } = await db()
    .from('subscriptions')
    .insert({ ...sub, tenant_id: tenantId, created_by: memberId, note: sub.note.trim() || null, source: 'crm' })
    .select('id')
    .single()
  if (error) throw new Error(error.message)
  const id = (data as { id: string }).id
  if (parts.length) {
    // the plan of parts; the paid ones are also payments (Next due then follows the parts)
    const pr = await db()
      .from('subscription_parts')
      .insert(parts.map((p) => ({ tenant_id: tenantId, subscription_id: id, label: p.label || null, due_on: p.due_on, amount: p.amount, note: p.note || null })))
    if (pr.error) throw new Error(pr.error.message)
    const paid = parts.filter((p) => p.paid)
    if (paid.length) {
      const pp = await db()
        .from('subscription_payments')
        .insert(paid.map((p) => ({ tenant_id: tenantId, subscription_id: id, amount: p.amount, paid_on: p.paid_on || p.due_on, mode: p.mode || null, note: [p.label, p.note].filter(Boolean).join(' · ') || null, created_by: memberId })))
      if (pp.error) throw new Error(pp.error.message)
    }
  }
  return sendToTagMango(id)
}

/** a payment part planned when a subscription is added: due date, amount, and whether it's paid already (then the date is the day paid) */
export type SubPart = { label?: string; due_on: string; amount: number; paid: boolean; paid_on?: string; mode?: string; note?: string }

/** order the subscription's given courses on TagMango (those not sent yet); returns what happened */
export async function sendToTagMango(subId: string) {
  const { data } = await db().from('subscription_grants').select('purchase_id, purchases(tm_status)').eq('subscription_id', subId)
  const todo = ((data ?? []) as unknown as { purchase_id: string | null; purchases: { tm_status: string | null } | null }[]).filter(
    (g) => g.purchase_id && g.purchases?.tm_status !== 'sent',
  )
  let ok = 0
  const errors: string[] = []
  for (const g of todo) {
    const r = await pushToTagMango(g.purchase_id!)
    if (r.ok) ok++
    else errors.push(r.message)
  }
  return { given: todo.length, ok, errors }
}

export async function cancelSub(id: string, reason: string) {
  const { error } = await db().from('subscriptions').update({ cancelled_at: new Date().toISOString(), cancel_reason: reason.trim() || null }).eq('id', id)
  if (error) throw new Error(error.message)
}

/** the end date: start + months − 1 day */
export function endOf(start: string, months: number) {
  const d = new Date(`${start}T00:00:00`)
  d.setMonth(d.getMonth() + months)
  d.setDate(d.getDate() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** "Batch 29: Sampann Sadhana" → 29 */
export const batchNo = (name: string) => {
  const m = name.match(/^\s*Batch\s+(\d+)\s*:/i)
  return m ? Number(m[1]) : null
}

export type SubPayment = { id: string; subscription_id: string; amount: number; paid_on: string | null; mode: string | null; note: string | null; created_at: string }
export type LeadSub = {
  id: string
  plan_id: string
  start_date: string
  end_date: string
  start_batch: number | null
  amount: number
  source: 'crm' | 'tagmango' | 'import'
  note: string | null
  cancelled_at: string | null
  /** 'Revoked on TagMango' when TagMango took the access away */
  cancel_reason?: string | null
  next_due_on: string | null
  next_due_amount: number | null
  subscription_plans: { name: string; months: number; tm_products?: string[] | null } | null
  subscription_payments: SubPayment[]
  /** the purchase it was made from (bought on TagMango / added with a payment) */
  purchase_id?: string | null
  /** every payment for it: the sheet / added here, TagMango orders and bank / UPI (Manual Access sheet), newest first */
  rows: SubPayRow[]
  /** paid on the course's purchases and not already in subscription_payments */
  extra: number
  /** the parts planned when it was added (due date, amount), in date order */
  subscription_parts: { due_on: string; amount: number }[]
  subscription_grants: { products: { name: string } | null; purchases: { notes: string | null } | null }[]
}
/** one row of a subscription's payments; `also` = the same money is in another list too (shown once) */
export type SubPayRow = { key: string; paid_on: string | null; from: string; mode: string | null; note: string | null; amount: number; also?: string }
const dayNo = (d: string | null) => (d ? Math.round(new Date(`${d}T00:00:00Z`).getTime() / 86400000) : 0)
const payFrom = (label: string | null) => (label === 'TagMango' ? 'TagMango' : /^manual/i.test(label ?? '') ? 'Manual Access sheet' : label || 'Payment')

/** one student's subscriptions, with their payments */
export async function leadSubs(leadId: string): Promise<LeadSub[]> {
  const [{ data, error }, { data: pu }] = await Promise.all([
    db()
      .from('subscriptions')
      .select('id, plan_id, purchase_id, start_date, end_date, start_batch, amount, source, note, cancelled_at, cancel_reason, next_due_on, next_due_amount, subscription_plans(name, months, tm_products), subscription_payments(id, subscription_id, amount, paid_on, mode, note, created_at), subscription_parts(due_on, amount), subscription_grants(products(name), purchases(notes))')
      .eq('lead_id', leadId)
      .order('start_date', { ascending: false }),
    db().from('purchases').select('id, product_id, purchase_payments(id, amount, paid_on, label, note, status)').eq('lead_id', leadId),
  ])
  if (error) throw new Error(error.message)
  const subs = ((data ?? []) as unknown as LeadSub[]).map((s) => ({
    ...s,
    amount: Number(s.amount),
    subscription_payments: (s.subscription_payments ?? []).map((p) => ({ ...p, amount: Number(p.amount) })).sort((a, b) => (b.paid_on ?? '').localeCompare(a.paid_on ?? '')),
    subscription_parts: (s.subscription_parts ?? []).map((p) => ({ ...p, amount: Number(p.amount) })).sort((a, b) => a.due_on.localeCompare(b.due_on)),
    rows: [] as SubPayRow[],
    extra: 0,
  }))
  // the sheet's / added payments
  for (const s of subs) {
    const from = s.source === 'import' ? (/^inner/i.test(s.subscription_plans?.name ?? '') ? 'Inner Circle sheet' : 'Imported') : 'Added here'
    s.rows = s.subscription_payments.map((p) => ({ key: p.id, paid_on: p.paid_on, from, mode: p.mode, note: p.note, amount: p.amount }))
  }
  // the course's purchases: TagMango orders and bank / UPI payments, each on the subscription it pays for
  type PP = { id: string; amount: number; paid_on: string | null; label: string | null; note: string | null; status: string }
  for (const p of (pu ?? []) as unknown as { id: string; product_id: string | null; purchase_payments: PP[] }[]) {
    for (const pp of p.purchase_payments ?? []) {
      const amt = Number(pp.amount)
      if (pp.status !== 'paid' || !(amt > 0)) continue
      const d = dayNo(pp.paid_on)
      const fits = subs.filter(
        (s) => s.purchase_id === p.id || (!!p.product_id && !!s.subscription_plans?.tm_products?.includes(p.product_id) && d >= dayNo(s.start_date) - 120 && d <= dayNo(s.end_date)),
      )
      const s = fits.sort((a, b) => Number(b.purchase_id === p.id) - Number(a.purchase_id === p.id) || Math.abs(d - dayNo(a.start_date)) - Math.abs(d - dayNo(b.start_date)))[0]
      if (!s) continue
      const from = payFrom(pp.label)
      // the same money already on the sheet (same amount, within 5 days): one row
      const same = s.rows.find((r) => !r.also && r.from !== from && Math.abs(r.amount - amt) <= 1 && Math.abs(dayNo(r.paid_on) - d) <= 5)
      if (same) same.also = from
      else {
        s.rows.push({ key: pp.id, paid_on: pp.paid_on, from, mode: from === 'TagMango' ? 'TagMango' : 'Bank / UPI', note: pp.note, amount: amt })
        if (s.source !== 'tagmango') s.extra += amt
      }
    }
  }
  for (const s of subs) s.rows.sort((a, b) => (b.paid_on ?? '').localeCompare(a.paid_on ?? ''))
  return subs
}
/** paid and pending: a TagMango Edition is paid in full on TagMango */
export const paidOf = (s: LeadSub) => (s.source === 'tagmango' ? s.amount : s.subscription_payments.reduce((a, p) => a + p.amount, 0) + (s.extra ?? 0))
export const pendingOf = (s: LeadSub) => (s.cancelled_at ? 0 : Math.max(0, s.amount - paidOf(s)))
export function statusOf(s: { start_date: string; end_date: string; cancelled_at: string | null; cancel_reason?: string | null }): SubStatus {
  const t = new Date().toLocaleDateString('en-CA')
  if (s.cancelled_at && s.cancel_reason === 'Revoked on TagMango') return 'revoked'
  if (s.cancelled_at) return 'cancelled'
  if (s.end_date < t) return 'expired'
  const in15 = new Date(Date.now() + 15 * 86400000).toLocaleDateString('en-CA')
  if (s.end_date <= in15) return 'expiring'
  if (s.start_date > t) return 'upcoming'
  return 'active'
}
export async function addPayment(tenantId: string, memberId: string | null, p: { subscription_id: string; amount: number; paid_on: string; mode: string; note: string }) {
  const { error } = await db()
    .from('subscription_payments')
    .insert({ ...p, tenant_id: tenantId, created_by: memberId, mode: p.mode.trim() || null, note: p.note.trim() || null })
  if (error) throw new Error(error.message)
}

/** the next part the student will pay (date and amount); empty = none set */
export async function setNextDue(id: string, on: string | null, amount: number | null) {
  const { error } = await db().from('subscriptions').update({ next_due_on: on || null, next_due_amount: amount && amount > 0 ? amount : null }).eq('id', id)
  if (error) throw new Error(error.message)
}
