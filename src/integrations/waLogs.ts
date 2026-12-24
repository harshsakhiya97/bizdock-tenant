import { fetchAll } from '@/lib/fetchAll'
import { db } from '@/lib/supabase'

export type WaLogStatus = 'sent' | 'delivered' | 'read' | 'failed' | 'received'
export type WaLog = {
  id: string
  direction: 'out' | 'in'
  phone: string
  lead_id: string | null
  template: string | null
  body: string | null
  source: 'workflow' | 'app' | 'reply' | 'campaign'
  workflow_id: string | null
  status: WaLogStatus
  error: string | null
  sent_at: string
  delivered_at: string | null
  read_at: string | null
  /** the WhatsApp account it went from / came to */
  account_id?: string | null
  /** the template's values; header_url = the image / video / PDF it sent */
  params?: Record<string, string> | null
  leads?: { first_name: string; last_name: string | null } | null
  workflows?: { name: string } | null
  wa_campaigns?: { name: string } | null
}

export const STATUS_META: Record<WaLogStatus, { label: string; cls: string }> = {
  sent: { label: 'Sent', cls: 'badge-muted' },
  delivered: { label: 'Delivered', cls: 'badge-info' },
  read: { label: 'Read', cls: 'badge-success' },
  failed: { label: 'Failed', cls: 'badge-danger' },
  received: { label: 'Reply', cls: 'badge-warning' },
}

/** the newest messages first (at most 5000), between two days (India time) */
export async function listWaLogs(tenantId: string, from: string, to: string): Promise<WaLog[]> {
  // every message between the days, past the 1,000-rows-per-request cap
  const make = () => {
    let q = db()
      .from('whatsapp_logs')
      .select('id, direction, phone, lead_id, template, body, source, workflow_id, status, error, sent_at, delivered_at, read_at, account_id, leads(first_name, last_name), workflows(name), wa_campaigns(name)')
      .eq('tenant_id', tenantId)
    if (from) q = q.gte('sent_at', `${from}T00:00:00+05:30`)
    if (to) q = q.lte('sent_at', `${to}T23:59:59+05:30`)
    return q.order('sent_at', { ascending: false }).order('id')
  }
  return (await fetchAll(make as never)) as unknown as WaLog[]
}

/** Individual chat list: one row per number (newest message first), a page at a time, searched on the server */
export type WaChat = { phone: string; account_id?: string | null; name: string; last: WaLog; replies: number; last_in?: string | null }
/** the chats with the All / Live counts; live = the person wrote in the last 24 hours (free replies allowed) */
export async function listWaChatsLive(tenantId: string, from: string, to: string, q: string, offset: number, limit: number, live: boolean, account: string | null = null): Promise<{ rows: WaChat[]; all: number; live: number }> {
  const { data, error } = await db().rpc('wa_chats', { p_tenant: tenantId, p_from: from || null, p_to: to || null, p_q: q || null, p_offset: offset, p_limit: limit, p_live: live, p_account: account })
  if (error) throw error
  const d = (data ?? {}) as { rows?: WaChat[]; all?: number; live?: number }
  return { rows: d.rows ?? [], all: Number(d.all ?? 0), live: Number(d.live ?? 0) }
}
export async function listWaChats(tenantId: string, from: string, to: string, q: string, offset: number, limit: number): Promise<WaChat[]> {
  const { data, error } = await db().rpc('wa_chat_list', { p_tenant: tenantId, p_from: from || null, p_to: to || null, p_q: q || null, p_offset: offset, p_limit: limit })
  if (error) throw error
  return (data ?? []) as WaChat[]
}

/** one number's whole conversation, oldest first (account: only with that WhatsApp account) */
export async function listChat(tenantId: string, phone: string | string[], account: string | null = null): Promise<WaLog[]> {
  // the whole conversation, past the 1,000-rows-per-request cap (the query made afresh for each page)
  const make = () => {
    let q = db()
      .from('whatsapp_logs')
      .select('id, direction, phone, lead_id, template, body, source, workflow_id, status, error, sent_at, delivered_at, read_at, account_id, params, leads(first_name, last_name), workflows(name)')
      .eq('tenant_id', tenantId)
      .in('phone', Array.isArray(phone) ? phone : [phone])
    if (account) q = q.eq('account_id', account)
    return q.order('sent_at').order('id')
  }
  return (await fetchAll(make as never)) as unknown as WaLog[]
}

/** the workspace's WATI webhook (made the first time) */
export async function waHook(tenantId: string): Promise<{ key: string; last_event_at: string | null }> {
  const { data } = await db().from('whatsapp_hooks').select('key, last_event_at').eq('tenant_id', tenantId).maybeSingle()
  if (data) return data as { key: string; last_event_at: string | null }
  const { data: made, error } = await db().from('whatsapp_hooks').insert({ tenant_id: tenantId }).select('key, last_event_at').single()
  if (error) throw error
  return made as { key: string; last_event_at: string | null }
}
/** a WhatsApp account's webhook (its first, older URL if it has one) */
export async function waAccountHook(accountId: string): Promise<{ key: string; last_event_at: string | null }> {
  const { data, error } = await db().rpc('wa_account_hook', { p_account: accountId })
  if (error) throw new Error(error.message)
  return data as { key: string; last_event_at: string | null }
}
/** the account's webhook on the client's own site (<site>/webhook/?key=…, same as every client: passed on to BizDock's
 * wati-webhook by api/wa-webhook.php); on a local copy, the live site's address (deploy.config SITE_URL) */
export function waHookUrl(key: string) {
  const local = /^(localhost|127\.|0\.0\.0\.0)/.test(window.location.hostname)
  const site = local && __SITE_URL__ ? __SITE_URL__ : `${window.location.origin}${import.meta.env.BASE_URL}`
  return `${site.replace(/\/?$/, '/')}webhook/?key=${key}`
}

/** a template to one number (kept in the logs) */
export async function sendWaTemplate(tenantId: string, p: { phone: string; template: string; params: Record<string, string>; body: string; lead_id: string | null; account_id?: string | null }) {
  const { error } = await db().functions.invoke('whatsapp-templates', { body: { tenant_id: tenantId, action: 'send', ...p } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const body = ctx ? await ctx.json().catch(() => null) : null
    throw new Error(body?.error ?? error.message)
  }
}

/** a free text reply (only within 24 hours of the person's last message; the server checks it too) */
export async function sendWaText(tenantId: string, p: { phone: string; text: string; lead_id: string | null; account_id?: string | null }) {
  const { error } = await db().functions.invoke('whatsapp-templates', { body: { tenant_id: tenantId, action: 'text', ...p } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const body = ctx ? await ctx.json().catch(() => null) : null
    throw new Error(body?.error ?? error.message)
  }
}

export const leadName = (l: WaLog) => [l.leads?.first_name, l.leads?.last_name].filter(Boolean).join(' ')
/** 919876543210 → +91 98765 43210 */
export const nicePhone = (p: string) => (p.length === 12 && p.startsWith('91') ? `+91 ${p.slice(2, 7)} ${p.slice(7)}` : `+${p}`)
export const at = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }) : ''

/** the image / video / PDF a sent message carried (its header link), and which kind it is */
export function msgMedia(m: Pick<WaLog, 'params'>): { url: string; kind: 'image' | 'video' | 'pdf' } | null {
  const url = String(m.params?.header_url ?? '').trim()
  if (!/^https?:\/\//i.test(url)) return null
  const path = url.split(/[?#]/)[0].toLowerCase()
  const kind = /\.(mp4|mov|3gp|webm)$/.test(path) ? 'video' : /\.pdf$/.test(path) ? 'pdf' : 'image'
  return { url, kind }
}
