import { fetchAll } from '@/lib/fetchAll'
import { APP_BASE } from '@/lib/base'
import { db } from '@/lib/supabase'

/** Billing → Affiliate links: a TagMango course + tags, a person (team member or student) and UTMs, with its own code. */
export type AffiliateLink = {
  id: string
  tenant_id: string
  code: string
  product_id: string
  tags: string[]
  member_id: string | null
  lead_id: string | null
  utm_source: string | null
  utm_medium: string | null
  utm_campaign: string | null
  utm_content: string | null
  utm_term: string | null
  created_by: string | null
  created_at: string
  archived_at: string | null
  products: { name: string } | null
  leads: { first_name: string; last_name: string | null; phone: string | null } | null
}
export type LinkStats = { link_id: string; clicks: number; orders: number; students: number; new_students: number; revenue: number }
export type LinkInput = Pick<AffiliateLink, 'code' | 'product_id' | 'tags' | 'member_id' | 'lead_id' | 'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_content' | 'utm_term'>

const SELECT = '*, products(name), leads(first_name, last_name, phone)'

export async function listLinks(tenantId: string): Promise<AffiliateLink[]> {
  const { data, error } = await db().from('affiliate_links').select(SELECT).eq('tenant_id', tenantId).is('archived_at', null).order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as AffiliateLink[]
}

export async function linkStats(tenantId: string, from: string | null, to: string | null): Promise<Map<string, LinkStats>> {
  const { data, error } = await db().rpc('affiliate_link_stats', { p_tenant: tenantId, p_from: from, p_to: to })
  if (error) throw error
  return new Map(((data ?? []) as LinkStats[]).map((s) => [s.link_id, s]))
}

export async function saveLink(tenantId: string, memberId: string | null, input: LinkInput, id?: string) {
  const row = { ...input, updated_at: new Date().toISOString() }
  if (id) {
    const { error } = await db().from('affiliate_links').update(row).eq('id', id)
    if (error) throw error
    return id
  }
  const { data, error } = await db()
    .from('affiliate_links')
    .insert({ ...row, tenant_id: tenantId, created_by: memberId })
    .select('id')
    .single()
  if (error) throw error
  return data.id as string
}

/** a new code like the generated ones: 8 letters / numbers (no look-alikes such as 0 / o, 1 / l) */
export const newCode = () => Array.from({ length: 8 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('')

/** a code as it can be saved: lowercase letters, numbers and single hyphens */
export const cleanCode = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)

/** is the code used already (an affiliate link, a webinar link or a short link), or an app page? */
export async function codeTaken(tenantId: string, code: string, exceptId?: string) {
  const { data, error } = await db().rpc('affiliate_code_taken', { p_tenant: tenantId, p_code: code, p_except: exceptId ?? null })
  if (error) throw error
  return !!data
}

/** Delete = hidden from the list (its clicks and the purchases it brought stay) */
export async function removeLink(id: string) {
  const { error } = await db().from('affiliate_links').update({ archived_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

/** The purchases that came through a link */
export async function linkPurchases(linkId: string) {
  const { data, error } = await db()
    .from('purchases')
    .select('id, lead_id, name, purchase_date, total_amount, status, leads(first_name, last_name, phone)')
    .eq('affiliate_link_id', linkId)
    .order('purchase_date', { ascending: false })
    .limit(500)
  if (error) throw error
  return (data ?? []) as unknown as {
    id: string
    lead_id: string | null
    name: string
    purchase_date: string
    total_amount: number
    status: string
    leads: { first_name: string; last_name: string | null; phone: string | null } | null
  }[]
}

/** Students to pick as the link's person: search by name, phone or email */
export async function searchStudents(tenantId: string, q: string) {
  const t = q.trim().replace(/[%,()]/g, ' ')
  if (t.length < 2) return []
  const { data, error } = await db()
    .from('leads')
    .select('id, first_name, last_name, phone, email')
    .eq('tenant_id', tenantId)
    .or(`first_name.ilike.%${t}%,last_name.ilike.%${t}%,phone.ilike.%${t}%,email.ilike.%${t}%`)
    .limit(20)
  if (error) throw error
  return (data ?? []) as { id: string; first_name: string; last_name: string | null; phone: string | null; email: string | null }[]
}

/** The workspace's own address (its primary domain when it has one), where <code> opens the link */
export async function linkBase(tenantId: string) {
  const { data } = await db().from('tenant_domains').select('domain, base_path').eq('tenant_id', tenantId).eq('is_primary', true).maybeSingle()
  if (data?.domain) return `https://${data.domain}${String(data.base_path || '/').replace(/\/?$/, '/')}`
  return `${window.location.origin}${APP_BASE}`
}

export type ClickRec = {
  id: number
  link_id: string
  clicked_at: string
  user_agent: string | null
  referrer: string | null
  visitor_id: string | null
  city: string | null
  region: string | null
  country: string | null
  /** still finding the place (in a minute or so) */
  geo_pending: boolean
  /** this visitor's first click on this link (null: not known, an older click) */
  first_visit: boolean | null
  /** the purchase made after this click */
  bought: { lead_id: string | null; name: string; amount: number; at: string } | null
}
export type OrderRec = {
  id: string
  lead_id: string | null
  affiliate_link_id: string
  name: string
  purchase_date: string
  created_at: string
  total_amount: number
  leads: { first_name: string; last_name: string | null; phone: string | null; email: string | null } | null
  /** their first paid purchase (a new student) */
  is_first?: boolean
}

/** What the numbers count, for these links and dates: the clicks, and the purchases (with which are a student's first) */
export async function linkRecords(linkIds: string[], from: string | null, to: string | null) {
  if (!linkIds.length) return { clicks: [] as ClickRec[], orders: [] as OrderRec[] }
  const ist = (d: string, end: boolean) => new Date(`${d}T${end ? '23:59:59.999' : '00:00:00'}+05:30`).toISOString()
  // every click and purchase, past the 1,000-rows-per-request cap (the queries made afresh for each page)
  const makeC = () => {
    let c = db()
      .from('affiliate_clicks')
      .select('id, link_id, clicked_at, user_agent, referrer, visitor_id, city, region, country, geo_at')
      .in('link_id', linkIds)
    if (from) c = c.gte('clicked_at', ist(from, false))
    if (to) c = c.lte('clicked_at', ist(to, true))
    return c.order('clicked_at', { ascending: false }).order('id')
  }
  const makeO = () => {
    let o = db()
      .from('purchases')
      .select('id, lead_id, affiliate_link_id, name, purchase_date, created_at, total_amount, leads(first_name, last_name, phone, email)')
      .in('affiliate_link_id', linkIds)
      .eq('status', 'active')
    if (from) o = o.gte('purchase_date', from)
    if (to) o = o.lte('purchase_date', to)
    return o.order('purchase_date', { ascending: false }).order('id')
  }
  const [cAll, oAll] = await Promise.all([fetchAll(makeC as never), fetchAll(makeO as never)])
  const cr = { data: cAll }
  const or = { data: oAll }
  const orders = (or.data ?? []) as unknown as OrderRec[]
  // a student is new when this is their first paid purchase
  const leadIds = [...new Set(orders.map((r) => r.lead_id).filter(Boolean))] as string[]
  const first = new Map<string, { d: string; c: string }>()
  for (let i = 0; i < leadIds.length; i += 200) {
    const { data, error } = await db()
      .from('purchases')
      .select('lead_id, purchase_date, created_at')
      .in('lead_id', leadIds.slice(i, i + 200))
      .eq('status', 'active')
      .gt('total_amount', 0)
    if (error) throw error
    for (const r of data ?? []) {
      const f = first.get(r.lead_id as string)
      const key = { d: r.purchase_date as string, c: r.created_at as string }
      if (!f || key.d < f.d || (key.d === f.d && key.c < f.c)) first.set(r.lead_id as string, key)
    }
  }
  for (const r of orders) {
    const f = r.lead_id ? first.get(r.lead_id) : undefined
    r.is_first = !!f && f.d === r.purchase_date && f.c === r.created_at
  }
  type Raw = Omit<ClickRec, 'geo_pending' | 'first_visit' | 'bought'> & { geo_at: string | null }
  const raw = (cr.data ?? []) as unknown as Raw[]
  // new or repeat: the visitor's first click on the link, of all time
  const firstClick = new Map<string, number>()
  const vids = [...new Set(raw.map((x) => x.visitor_id).filter(Boolean))] as string[]
  for (let i = 0; i < vids.length; i += 200) {
    const { data, error } = await db()
      .from('affiliate_clicks')
      .select('id, link_id, visitor_id')
      .in('link_id', linkIds)
      .in('visitor_id', vids.slice(i, i + 200))
    if (error) throw error
    for (const r of data ?? []) {
      const k = `${r.link_id}|${r.visitor_id}`
      const f = firstClick.get(k)
      if (f == null || (r.id as number) < f) firstClick.set(k, r.id as number)
    }
  }
  // the purchases made through each click
  const bought = new Map<number, ClickRec['bought']>()
  const ids = raw.map((x) => x.id)
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db()
      .from('purchases')
      .select('affiliate_click_id, lead_id, total_amount, purchased_at, created_at, leads(first_name, last_name)')
      .in('affiliate_click_id', ids.slice(i, i + 200))
      .eq('status', 'active')
    if (error) throw error
    for (const r of (data ?? []) as unknown as {
      affiliate_click_id: number
      lead_id: string | null
      total_amount: number
      purchased_at: string | null
      created_at: string
      leads: { first_name: string; last_name: string | null } | null
    }[]) {
      const was = bought.get(r.affiliate_click_id)
      const name = [r.leads?.first_name, r.leads?.last_name].filter(Boolean).join(' ') || '—'
      bought.set(r.affiliate_click_id, { lead_id: r.lead_id, name, amount: (was?.amount ?? 0) + Number(r.total_amount), at: was?.at ?? r.purchased_at ?? r.created_at })
    }
  }
  const clicks: ClickRec[] = raw.map(({ geo_at, ...x }) => ({
    ...x,
    // the place is looked up within a minute or two of the click (older clicks have none)
    geo_pending: !geo_at && Date.now() - new Date(x.clicked_at).getTime() < 15 * 60000,
    first_visit: x.visitor_id ? firstClick.get(`${x.link_id}|${x.visitor_id}`) === x.id : null,
    bought: bought.get(x.id) ?? null,
  }))
  return { clicks, orders }
}
