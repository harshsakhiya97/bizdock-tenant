import type { RegQuestion } from '@/meetings/types'
import { fetchAll, rpcAll } from '@/lib/fetchAll'
import { db } from '@/lib/supabase'
import { shortBase } from '@/workflows/api'

// ---------------- webinars ----------------
export type WebinarRepeat = 'once' | 'dates' | 'weekly'
export type WebinarRow = {
  id: string
  tenant_id: string
  business_id: string
  title: string
  description: string | null
  host_id: string | null
  /** the host: a team member who runs the webinar (every webinar shows on everyone's calendar) */
  host_member_id: string | null
  zoom_account_id: string | null
  funnel_id: string | null
  repeat: WebinarRepeat
  first_date: string
  dates: string[]
  weekdays: number[]
  stop_date: string | null
  start_time: string
  end_time: string
  is_active: boolean
  created_at: string
  /** dates deleted on their own (not made again) */
  skipped_dates?: string[]
  /** the common join link: <app>/<slug> opens the Zoom meeting of the current date */
  slug: string | null
  /** the WhatsApp group link: <app>/<wa_slug> opens the WhatsApp group of the current date */
  wa_slug: string | null
  /** registration closes this many minutes before a date starts: new leads, the date widget and the WhatsApp group link move to the next date */
  reg_close_minutes: number
  /** registration questions on each date's Zoom form (workspaces with 'zoom-reg-leads'); last name and phone are always asked */
  reg_questions?: RegQuestion[]
  /** lead categories by minutes attended (Lead categories tab); min null = Not joined */
  categories: WebinarCategory[]
  /** dates moved on their own (Reschedule → only this date): made on their own date and time (from: the date it replaced) */
  moved_dates?: MovedDate[]
  /** participants: no one in particular (anyone who registers), the students of some courses, or an uploaded list */
  audience?: 'anyone' | 'courses' | 'csv'
  audience_courses?: string[]
  /**
   * "Who joins each date?" each = only new registrations (every date its own, the default); day1 = Day 1's people only
   * (copied to every later date, registration closes after Day 1); carry = Day 1's people + new registrations (whoever
   * registers is on their date and every later one).
   */
  reg_mode?: WebinarRegMode
  /** WhatsApp: a group or a channel (to BizDock both are a link the WhatsApp short link opens) */
  wa_kind?: 'group' | 'channel'
  /** the one WhatsApp link of a webinar whose people are the same on every date (Day 1's people only / + new registrations) */
  wa_link?: string | null
  /** Workflow config (funnel, webhook, workflows, templates): what was picked, so another webinar can copy it */
  wf_config?: unknown
  /** "Need registration?" (default yes). No: a plain Zoom meeting (join with the link), nobody registered automatically,
   *  nothing pulled back into leads or attendance */
  needs_registration?: boolean
  /** Only who registers: people who register on the Zoom form become leads (default yes) */
  reg_add_leads?: boolean
}
export type WebinarRegMode = 'each' | 'day1' | 'carry'
export type MovedDate = { from: string | null; date: string; start: string; end: string }
export type WebinarInput = Omit<WebinarRow, 'id' | 'tenant_id' | 'created_at' | 'skipped_dates' | 'moved_dates'>

/** one date of a webinar (a calendar event with its own Zoom webinar) */
export type WebinarDate = {
  id: string
  webinar_id: string
  title: string
  event_date: string
  start_time: string
  end_time: string | null
  meeting_link: string | null
  zoom_webinar_id: string | null
  zoom_start_url: string | null
  zoom_password: string | null
  zoom_error: string | null
  zoom_pulled_at: string | null
  is_cancelled: boolean
}

export async function listWebinars(tenantId: string): Promise<WebinarRow[]> {
  const { data, error } = await db().from('webinars').select('*').eq('tenant_id', tenantId).is('archived_at', null).order('created_at', { ascending: false })
  if (error) throw error
  return ((data ?? []) as WebinarRow[]).map((w) => ({ ...w, start_time: w.start_time.slice(0, 5), end_time: w.end_time.slice(0, 5) }))
}

export async function listWebinarDates(tenantId: string): Promise<WebinarDate[]> {
  const { data, error } = await db()
    .from('events')
    .select('id, webinar_id, title, event_date, start_time, end_time, meeting_link, zoom_webinar_id, zoom_start_url, zoom_password, zoom_error, zoom_pulled_at, is_cancelled')
    .eq('tenant_id', tenantId)
    .not('webinar_id', 'is', null)
    .eq('is_cancelled', false)
    .order('event_date')
  if (error) throw error
  return (data ?? []) as WebinarDate[]
}

/** saves the webinar; its next date (and Zoom webinar) is made / kept in line by the database */
export async function saveWebinar(tenantId: string, memberId: string | undefined, id: string | null, input: WebinarInput) {
  const row = {
    ...input,
    title: input.title.trim(),
    slug: slugify(input.slug ?? '') || null,
    wa_slug: slugify(input.wa_slug ?? '') || null,
    reg_close_minutes: Math.max(0, Math.min(1440, Math.round(Number(input.reg_close_minutes) || 0))),
    wa_kind: input.wa_kind === 'channel' ? 'channel' : 'group',
    wa_link: (input.wa_link ?? '').trim() || null,
    needs_registration: input.needs_registration !== false,
    // no registration: no one registered on Zoom (no CSV list, no copying to the later dates); it can still be for
    // the students of some courses, who get its WhatsApp reminders with the plain link
    ...(input.needs_registration === false && input.audience !== 'courses' ? { audience: 'anyone' as const } : {}),
    reg_mode: input.repeat === 'once' || input.needs_registration === false ? 'each' : (input.reg_mode ?? 'each'),
    day1_only: input.repeat !== 'once' && input.reg_mode === 'day1',
    description: input.description?.trim() || null,
    dates: input.repeat === 'dates' ? [...new Set(input.dates)].sort() : [],
    weekdays: input.repeat === 'weekly' ? [...new Set(input.weekdays)].sort() : [],
    stop_date: input.repeat === 'weekly' ? input.stop_date || null : null,
    first_date: input.repeat === 'dates' ? ([...input.dates].sort()[0] ?? input.first_date) : input.first_date,
  }
  if (id) {
    const { error } = await db().from('webinars').update(row).eq('id', id)
    if (error) throw error
    return id
  }
  const { data, error } = await db()
    .from('webinars')
    .insert({ ...row, tenant_id: tenantId, created_by: memberId ?? null })
    .select('id')
    .single()
  if (error) throw error
  return String(data.id)
}

/**
 * "Delete" the whole webinar: archived (kept), its coming dates are called off (and removed from Zoom),
 * and its workflows and funnel are archived too.
 */
export async function archiveWebinar(w: Pick<WebinarRow, 'id' | 'funnel_id'>) {
  const now = new Date().toISOString()
  const { error } = await db().from('webinars').update({ archived_at: now, is_active: false }).eq('id', w.id)
  if (error) throw error
  const { error: e1 } = await db().from('workflows').update({ is_active: false, archived_at: now }).eq('webinar_id', w.id).is('archived_at', null)
  if (e1) throw e1
  if (w.funnel_id) {
    const { error: e2 } = await db().from('funnels').update({ is_active: false, archived_at: now }).eq('id', w.funnel_id).is('archived_at', null)
    if (e2) throw e2
  }
}

/** a WhatsApp to a date's registrants (rescheduled / cancelled): an approved template and its variables */
export type DateNotice = { template: string; template_body: string; params: Record<string, string> }

/**
 * "Delete" only this date: called off (and removed from Zoom), not made again; the webinar's next date follows.
 * move: its registered leads go to the next date (the registration workflow runs for each: registered there, with its
 * confirmation and reminders); notice: first a WhatsApp to them.
 */
export async function deleteWebinarDate(date: Pick<WebinarDate, 'id'>, opts: { move?: boolean; notice?: DateNotice | null; memberId?: string } = {}) {
  const { data, error } = await db().rpc('webinar_delete_date', { p_event: date.id, p_move: !!opts.move, p_notice: opts.notice ?? null, p_member: opts.memberId ?? null })
  if (error) throw error
  return data as { moved: number; messages: number; next_date: string | null }
}

/**
 * Reschedule a date (made or scheduled) to a new date and time, between the dates before and after it. scope 'one': only
 * this date; 'future' (weekly): from this date on the webinar repeats on the new day and time. notice: a WhatsApp to its
 * registrants (with the new date).
 */
export async function rescheduleWebinarDate(
  w: Pick<WebinarRow, 'id'>,
  from: string,
  to: { date: string; start: string; end: string },
  scope: 'one' | 'future',
  notice: DateNotice | null,
  memberId?: string,
) {
  const { data, error } = await db().rpc('webinar_reschedule', {
    p_webinar: w.id,
    p_from: from,
    p_date: to.date,
    p_start: to.start,
    p_end: to.end,
    p_scope: scope,
    p_notice: notice,
    p_member: memberId ?? null,
  })
  if (error) throw error
  return data as { event_id: string | null; messages: number }
}

// ---------------- registrations & Zoom data ----------------
/** a lead category of a webinar: the lead gets the highest one whose minimum minutes they attended; min null = Not joined */
export type WebinarCategory = { key: string; name: string; min: number | null }
export const DEFAULT_CATEGORIES: WebinarCategory[] = [
  { key: 'super_hot', name: 'Super Hot', min: 90 },
  { key: 'hot', name: 'Hot', min: 60 },
  { key: 'warm', name: 'Warm', min: 30 },
  { key: 'cold', name: 'Cold', min: 1 },
  { key: 'not_joined', name: 'Not joined', min: null },
]
const CATEGORY_COLORS: Record<string, string> = { super_hot: '#dc2626', hot: '#ea580c', warm: '#d97706', cold: '#64748b', not_joined: '#94a3b8' }
const LEGACY_NAMES: Record<string, string> = { super_hot: 'Super Hot', hot: 'Hot', warm: 'Warm', cold: 'Cold', not_joined: 'Not joined' }
/** a registration's category as shown: its name then, and a colour */
export const categoryLook = (key: string | null, name?: string | null) =>
  key ? { label: name || LEGACY_NAMES[key] || key, color: CATEGORY_COLORS[key] ?? '#8b5cf6' } : null

export type Registration = {
  id: string
  webinar_id: string
  event_id: string
  lead_id: string
  join_url: string | null
  short_link: string | null
  category: string | null
  category_name: string | null
  attended_minutes: number | null
  categorized_at: string | null
  created_at: string
  /** its date was deleted and the lead moved to this date */
  moved_to_event: string | null
  moved_to_date: string | null
  /** their answers on the Zoom registration form */
  answers?: { title?: string; value?: string }[] | null
  leads?: { first_name: string; last_name: string | null; phone: string; email: string | null } | null
  events?: { title: string; event_date: string; start_time: string; end_time: string | null } | null
}

export async function listRegistrations(filter: { eventId?: string; leadId?: string }): Promise<Registration[]> {
  // every registration, past the 1,000-rows-per-request cap (a date can have more than 1,000)
  const make = () => {
    let q = db()
      .from('webinar_registrations')
      .select('id, webinar_id, event_id, lead_id, join_url, short_link, category, category_name, attended_minutes, categorized_at, created_at, moved_to_event, moved_to_date, answers, leads(first_name, last_name, phone, email), events(title, event_date, start_time, end_time)')
    if (filter.eventId) q = q.eq('event_id', filter.eventId)
    if (filter.leadId) q = q.eq('lead_id', filter.leadId)
    return q.order('created_at', { ascending: false }).order('id')
  }
  return (await fetchAll(make as never)) as unknown as Registration[]
}

export type Attendance = { event_id: string; lead_id: string | null; name: string | null; email: string | null; join_time: string | null; leave_time: string | null; minutes: number | null; sessions: number | null }
export type ZoomComment = { event_id: string; lead_id: string | null; kind: 'qa' | 'chat' | 'poll'; name: string | null; email: string | null; body: string; answer: string | null; said_at: string | null }

export async function listZoomData(filter: { eventId?: string; leadId?: string }) {
  const att = db().from('zoom_attendance').select('event_id, lead_id, name, email, join_time, leave_time, minutes, sessions').not('event_id', 'is', null)
  const com = db().from('zoom_comments').select('event_id, lead_id, kind, name, email, body, answer, said_at').not('event_id', 'is', null)
  const [a, c] = await Promise.all([
    filter.eventId ? att.eq('event_id', filter.eventId) : att.eq('lead_id', filter.leadId ?? ''),
    filter.eventId ? com.eq('event_id', filter.eventId) : com.eq('lead_id', filter.leadId ?? ''),
  ])
  return { attendance: (a.data ?? []) as Attendance[], comments: ((c.data ?? []) as ZoomComment[]).sort((x, y) => (x.said_at ?? '').localeCompare(y.said_at ?? '')) }
}

/** fetch the date's attendance / Q&A / chat / polls from Zoom now */
/** on save: the webinar's participants (uploaded list / course students) registered on Zoom straight away */
export async function registerAudienceNow(webinarId: string) {
  const { data, error } = await db().functions.invoke('zoom', { body: { action: 'audience_now', webinar_id: webinarId } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const body = ctx ? await ctx.json().catch(() => null) : null
    throw new Error(body?.error ?? error.message)
  }
  return data as { registered: number; left?: number; errors?: string[]; note?: string }
}

export async function pullZoom(eventId: string) {
  const { data, error } = await db().functions.invoke('zoom', { body: { action: 'pull', kind: 'event', id: eventId } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const body = ctx ? await ctx.json().catch(() => null) : null
    throw new Error(body?.error ?? error.message)
  }
  return data as { attendees: number; questions: number; polls?: number; chat: number; notes?: string[] }
}

// ---------------- purchases ----------------
export type PurchasePayment = {
  id: string
  purchase_id: string
  label: string | null
  amount: number
  due_on: string | null
  paid_on: string | null
  status: 'pending' | 'paid'
  payment_mode_id: string | null
  note: string | null
}
export type Purchase = {
  id: string
  business_id: string
  lead_id: string
  product_id: string | null
  name: string
  price: number
  gst_applicable: boolean
  gst_rate: number
  gst_amount: number
  total_amount: number
  paid_amount: number
  purchase_date: string
  /** the moment it was bought (TagMango orders) */
  purchased_at?: string | null
  notes: string | null
  status: 'active' | 'cancelled'
  /** refunded back to them (0 = none) */
  refund_amount: number
  refund_reason: string | null
  refunded_on: string | null
  /** e.g. 'tagmango:<order id>' for an imported purchase */
  external_ref?: string | null
  /** how it was paid: manual = bank / UPI, razorpay; empty = its own source (TagMango order) */
  pay_source?: 'tagmango' | 'razorpay' | 'manual' | 'rigi' | null
  /** TagMango took the access away (the purchase stays; shown as Revoked) */
  tm_revoked_at?: string | null
  /** ordered on TagMango from the CRM: sending | sent | failed (null: not sent / not a TagMango course) */
  tm_status?: string | null
  tm_error?: string | null
  /** the UTMs of the TagMango order it came from, and the affiliate link it came through (utm_id = the link's code) */
  utm_source?: string | null
  utm_medium?: string | null
  utm_campaign?: string | null
  utm_content?: string | null
  utm_term?: string | null
  utm_id?: string | null
  affiliate_link_id?: string | null
  affiliate_links?: { code: string; tags: string[] } | null
  /** paid in another currency on TagMango: the original total, saved in rupees at that day's rate */
  currency?: string | null
  fx_total?: number | null
  fx_rate?: number | null
  fx_rate_day?: string | null
  created_at: string
  purchase_payments: PurchasePayment[]
}

export async function listPurchases(filter: { leadId?: string; tenantId?: string }): Promise<Purchase[]> {
  // a whole workspace: list_purchases (access checked once per call, fast with thousands of purchases)
  if (filter.tenantId && !filter.leadId)
    return rpcAll<Purchase>((offset, limit) => db().rpc('list_purchases', { p_tenant: filter.tenantId, p_offset: offset, p_limit: limit }))
  const make = () => {
    // one lead's: with the affiliate link a purchase came through
    let q = db().from('purchases').select(filter.leadId ? '*, purchase_payments(*), affiliate_links(code, tags)' : '*, purchase_payments(*)')
    if (filter.leadId) q = q.eq('lead_id', filter.leadId)
    if (filter.tenantId) q = q.eq('tenant_id', filter.tenantId)
    return q.order('purchase_date', { ascending: false }).order('id') as never
  }
  return fetchAll<Purchase>(make)
}

export type PartDraft = { key: string; id?: string; label: string; due_on: string; amount: string; mode: string; note: string; status: 'pending' | 'paid'; paid_on: string }
export type PurchaseInput = {
  business_id: string
  lead_id: string
  product_id: string
  name: string
  price: number
  gst_applicable: boolean
  gst_rate: number
  purchase_date: string
  notes: string
  parts: PartDraft[]
  /** set: the GST as charged (a TagMango course: price + GST is a whole rupee, as TagMango charges) */
  gst_amount?: number
  refund_amount?: number
  refund_reason?: string
  refunded_on?: string
}

export async function savePurchase(tenantId: string, memberId: string | undefined, existing: Purchase | null, p: PurchaseInput) {
  const gst = p.gst_amount ?? (p.gst_applicable ? Math.round(p.price * p.gst_rate) / 100 : 0)
  const row = {
    business_id: p.business_id,
    lead_id: p.lead_id,
    product_id: p.product_id || null,
    name: p.name.trim(),
    price: p.price,
    gst_applicable: p.gst_applicable,
    gst_rate: p.gst_rate,
    gst_amount: gst,
    total_amount: p.price + gst,
    purchase_date: p.purchase_date,
    notes: p.notes.trim() || null,
    refund_amount: p.refund_amount ?? 0,
    refund_reason: p.refund_amount ? p.refund_reason?.trim() || null : null,
    refunded_on: p.refund_amount ? p.refunded_on || null : null,
  }
  let id = existing?.id
  if (existing) {
    const { error } = await db().from('purchases').update(row).eq('id', existing.id)
    if (error) throw error
  } else {
    const { data, error } = await db().from('purchases').insert({ ...row, tenant_id: tenantId, created_by: memberId ?? null }).select('id').single()
    if (error) throw error
    id = String(data.id)
  }
  // payment parts: removed, changed, added
  const keep = new Set(p.parts.filter((x) => x.id).map((x) => x.id))
  const gone = (existing?.purchase_payments ?? []).filter((x) => !keep.has(x.id)).map((x) => x.id)
  if (gone.length) {
    const { error } = await db().from('purchase_payments').delete().in('id', gone)
    if (error) throw error
  }
  for (const x of p.parts) {
    const values = {
      label: x.label.trim() || 'Payment',
      amount: Number(x.amount) || 0,
      due_on: x.due_on || null,
      status: x.status,
      paid_on: x.status === 'paid' ? x.paid_on || new Date().toISOString().slice(0, 10) : null,
      payment_mode_id: x.status === 'paid' ? x.mode || null : null,
      note: x.note.trim() || null,
      received_by: x.status === 'paid' ? (memberId ?? null) : null,
    }
    const { error } = x.id
      ? await db().from('purchase_payments').update(values).eq('id', x.id)
      : await db().from('purchase_payments').insert({ ...values, tenant_id: tenantId, purchase_id: id })
    if (error) throw error
  }
  return id!
}

/** a course attached in the CRM: order it on TagMango too, so the student sees it in their TagMango panel */
export async function pushToTagMango(purchaseId: string): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await db().functions.invoke('tagmango', { body: { action: 'push', purchase_id: purchaseId } })
  if (data?.error) return { ok: false, message: String(data.error) }
  if (error) {
    const ctx = (error as { context?: unknown }).context
    const body = ctx && typeof (ctx as Response).json === 'function' ? await (ctx as Response).json().catch(() => null) : null
    return { ok: false, message: body?.error ? String(body.error) : error.message }
  }
  return { ok: true, message: data?.note ? String(data.note) : 'Ordered on TagMango.' }
}

export async function deletePurchase(id: string) {
  const { error } = await db().from('purchases').delete().eq('id', id)
  if (error) throw error
}

/** leads with a paid part of a purchase (customers), and what they bought / paid */
export async function purchaseTotals(tenantId: string): Promise<Map<string, { count: number; billed: number; paid: number; last: string }>> {
  const data = (await rpcAll<{ lead_id: string; total_amount: number; paid_amount: number; purchase_date: string; status: string }>((offset, limit) =>
    db().rpc('list_purchases', { p_tenant: tenantId, p_offset: offset, p_limit: limit }),
  )).filter((p) => p.status === 'active' && Number(p.paid_amount) > 0)
  const m = new Map<string, { count: number; billed: number; paid: number; last: string }>()
  for (const p of (data ?? []) as { lead_id: string; total_amount: number; paid_amount: number; purchase_date: string }[]) {
    const r = m.get(p.lead_id) ?? { count: 0, billed: 0, paid: 0, last: '' }
    r.count += 1
    r.billed += Number(p.total_amount)
    r.paid += Number(p.paid_amount)
    if (p.purchase_date > r.last) r.last = p.purchase_date
    m.set(p.lead_id, r)
  }
  return m
}

/** "Sun, Wed" */
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function repeatText(w: Pick<WebinarRow, 'repeat' | 'dates' | 'weekdays' | 'stop_date' | 'first_date'>) {
  const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  if (w.repeat === 'once') return `Once · ${day(w.first_date)}`
  if (w.repeat === 'dates') return `${w.dates.length} date${w.dates.length === 1 ? '' : 's'}: ${w.dates.map(day).join(', ')}`
  const days = [...w.weekdays].sort().map((d) => WEEKDAYS[d]).join(', ')
  return `Every ${days || '—'} from ${day(w.first_date)}${w.stop_date ? ` until ${day(w.stop_date)}` : ' · never stops'}`
}

// ---------------- scheduled (planned) dates ----------------
const dayAdd = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00`)
  x.setDate(x.getDate() + n)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

/** a scheduled date (not made yet) with its times; moved: it was rescheduled on its own (from: the date it replaced) */
export type PlannedSlot = { date: string; start: string; end: string; moved: boolean; from: string | null }

/**
 * A webinar's coming dates that aren't made yet (each one is made, with its Zoom meeting, when the date before it ends):
 * from its repeat (weekly days / its dates) after its latest made date, up to the stop date or (never stops) a year from
 * today, without the dates deleted, plus the dates rescheduled on their own (with their own times). Shown on the calendar as scheduled.
 */
export function plannedSlots(w: WebinarRow, madeDates: string[], today: string): PlannedSlot[] {
  if (!w.is_active || w.repeat === 'once') return []
  const skip = new Set(w.skipped_dates ?? [])
  const made = new Set(madeDates)
  const after = madeDates.filter((d) => d >= today).sort().pop() ?? null
  const now = Date.now()
  const future = (d: string, t: string) => Date.parse(`${d}T${t.slice(0, 5)}:00+05:30`) > now
  const ok = (d: string) => !skip.has(d) && !made.has(d) && (!after || d > after) && future(d, w.start_time)
  const st = w.start_time.slice(0, 5)
  const et = w.end_time.slice(0, 5)
  const until = w.stop_date ?? dayAdd(today, 365)
  const out: PlannedSlot[] = []
  if (w.repeat === 'dates') {
    for (const d of [...w.dates].sort()) if (ok(d)) out.push({ date: d, start: st, end: et, moved: false, from: null })
  } else if (w.weekdays.length) {
    for (let d = w.first_date > today ? w.first_date : today; d <= until; d = dayAdd(d, 1)) {
      if (w.weekdays.includes(new Date(`${d}T00:00:00`).getDay()) && ok(d)) out.push({ date: d, start: st, end: et, moved: false, from: null })
    }
  }
  for (const m of w.moved_dates ?? []) {
    if (made.has(m.date) || (after && m.date <= after) || !future(m.date, m.start) || (w.repeat === 'weekly' && w.stop_date && m.date > w.stop_date)) continue
    out.push({ date: m.date, start: m.start.slice(0, 5), end: m.end.slice(0, 5), moved: true, from: m.from })
  }
  return out.sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`))
}
export const plannedDates = (w: WebinarRow, madeDates: string[], today: string) => plannedSlots(w, madeDates, today).map((s) => s.date)

/** the dates (made or scheduled) right before and right after a date of the webinar: a rescheduled date must stay between them */
export function dateNeighbours(w: WebinarRow, madeDates: string[], date: string, today: string) {
  const all = [...new Set([...madeDates, ...plannedDates(w, madeDates, today)])].filter((d) => d !== date).sort()
  return { prev: all.filter((d) => d < date).pop() ?? null, next: all.find((d) => d > date) ?? null }
}

/** delete a scheduled date: only it (not made later), or it and every scheduled date after it */
export async function deletePlanned(w: WebinarRow, date: string, scope: 'one' | 'after') {
  // a rescheduled date (or, with "after", every one from this date) goes too
  const moved = (w.moved_dates ?? []).filter((m) => (scope === 'one' ? m.date !== date : m.date < date))
  if (scope === 'one' || w.repeat === 'dates') {
    const extra = scope === 'one' ? [date] : w.dates.filter((d) => d >= date)
    const skipped = [...new Set([...(w.skipped_dates ?? []), ...extra])].sort()
    const { error } = await db().from('webinars').update({ skipped_dates: skipped, moved_dates: moved }).eq('id', w.id)
    if (error) throw error
    return
  }
  // weekly: the webinar now stops the day before
  const { error } = await db().from('webinars').update({ stop_date: dayAdd(date, -1), moved_dates: moved }).eq('id', w.id)
  if (error) throw error
}

/** "AI Income Mastery!" → ai-income-mastery (as the database makes it) */
export const slugify = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
/** the webinar's common join link: the workspace's address (its primary domain + folder from the tenant, also on localhost) /<slug> */
export const joinLink = (slug: string) => `${shortBase()}/${slug}`

// ---------------- WhatsApp groups (one per date) ----------------
export type WebinarGroup = { id: string; webinar_id: string; group_date: string; invite_link: string }
/** a WhatsApp group invite (https://chat.whatsapp.com/…) or channel (https://whatsapp.com/channel/…) link */
export const WA_GROUP_LINK = /^https:\/\/(chat\.whatsapp\.com\/[A-Za-z0-9]+|(www\.)?whatsapp\.com\/channel\/[A-Za-z0-9]+)/i

export async function listGroups(webinarId: string): Promise<WebinarGroup[]> {
  const { data, error } = await db().from('webinar_groups').select('id, webinar_id, group_date, invite_link').eq('webinar_id', webinarId).order('group_date')
  if (error) throw error
  return (data ?? []) as WebinarGroup[]
}

/** the groups as they should be now (date → link): added / changed ones saved, cleared ones removed */
export async function saveGroups(tenantId: string, webinarId: string, before: WebinarGroup[], links: Record<string, string>) {
  const clean = Object.entries(links).map(([d, l]) => [d, l.trim()] as const)
  const keep = clean.filter(([, l]) => l)
  const bad = keep.find(([, l]) => !WA_GROUP_LINK.test(l))
  if (bad) throw new Error(`Not a WhatsApp group or channel link (https://chat.whatsapp.com/… or https://whatsapp.com/channel/…): ${bad[1].slice(0, 60)}`)
  const gone = before.filter((g) => !keep.some(([d]) => d === g.group_date))
  if (gone.length) {
    const { error } = await db().from('webinar_groups').delete().in('id', gone.map((g) => g.id))
    if (error) throw error
  }
  const changed = keep.filter(([d, l]) => before.find((g) => g.group_date === d)?.invite_link !== l)
  if (changed.length) {
    const { error } = await db()
      .from('webinar_groups')
      .upsert(changed.map(([d, l]) => ({ tenant_id: tenantId, webinar_id: webinarId, group_date: d, invite_link: l })), { onConflict: 'webinar_id,group_date' })
    if (error) throw error
  }
}
