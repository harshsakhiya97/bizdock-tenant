import { fetchAll } from '@/lib/fetchAll'
import { db } from '@/lib/supabase'

// Email of this workspace: its mailboxes are System Connections → Email connections (integrations, provider 'email':
// Sign in with Gmail, or Custom IMAP / SMTP); the tenant-mail edge function brings mail into tenant_mail_* and sends,
// marks read, archives, stars and labels. Set by the Email page and the Email card.
let TENANT = ''
export function setMailTenant(id: string) {
  TENANT = id
}
const supabase = { from: (t: string) => db().from(t), rpc: (f: string, a?: Record<string, unknown>) => db().rpc(f, a), get functions() { return db().functions }, get storage() { return db().storage } }

/** the sidebar's unread count listens for this */
export const MAIL_CHANGED = 'bizdock:mail-changed'

export type MailAccount = {
  id: string
  /** gmail = Sign in with Gmail · custom = IMAP / SMTP */
  kind: 'gmail' | 'custom'
  /** custom: cpanel · gmail · zoho · zoho_in · yahoo · other */
  provider: string
  email: string
  display_name: string | null
  username: string
  imap_host: string
  imap_port: number
  smtp_host: string
  smtp_port: number
  signature: string | null
  is_enabled: boolean
  status: 'connected' | 'error' | 'disconnected'
  last_error: string | null
  last_synced_at: string | null
  created_at: string
  /** a sample mailbox (demo workspace): can be read, not sent from */
  demo?: boolean
}

export type MailThread = {
  id: string
  account_id: string
  subject: string | null
  participants: string | null
  snippet: string | null
  last_message_at: string
  message_count: number
  unread_count: number
  has_inbox: boolean
  has_sent: boolean
  has_attachments: boolean
  archived: boolean
  starred: boolean
  labels: string[]
  lead_id: string | null
}

export type MailLabel = { account_id: string; ext_id: string; name: string; type: string; color: string | null }

export type Addr = { name: string; address: string }
export type MailAttachment = { name: string; type: string; size: number; path: string | null; cid?: string | null }

export type MailMessage = {
  id: string
  account_id: string
  thread_id: string
  folder: 'inbox' | 'sent'
  message_id: string | null
  from_name: string | null
  from_email: string | null
  to_list: Addr[]
  cc_list: Addr[]
  bcc_list: Addr[]
  reply_to: string | null
  subject: string | null
  text_body: string | null
  html_body: string | null
  sent_at: string
  is_read: boolean
  labels: string[]
  attachments: MailAttachment[]
}

export type AccountForm = {
  id?: string
  provider: string
  email: string
  display_name: string
  username: string
  password: string
  imap_host: string
  imap_port: number
  smtp_host: string
  smtp_port: number
  signature: string
}

export type OutFile = { name: string; type: string; data: string; size: number }

/** calls the `tenant-mail` edge function; its { error } comes back as the message */
async function mail<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('tenant-mail', { body: { tenant_id: TENANT, ...body } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const msg = ctx ? await ctx.json().then((j) => j?.error).catch(() => null) : null
    throw new Error(msg || error.message)
  }
  if (data?.error) throw new Error(data.error)
  return data as T
}

const THREAD = '*, account_id:integration_id'

// ---------- mailboxes ----------
type Row = { id: string; is_enabled: boolean; status: MailAccount['status']; last_error: string | null; connected_at: string; config: Record<string, unknown> | null }
const toAccount = (r: Row): MailAccount => {
  const c = (r.config ?? {}) as Record<string, string | number | undefined>
  return {
    id: r.id,
    kind: c.kind === 'gmail' ? 'gmail' : 'custom',
    provider: String(c.provider ?? (c.kind === 'gmail' ? 'gmail' : 'other')),
    email: String(c.email ?? ''),
    display_name: (c.display_name as string) || null,
    username: String(c.username ?? c.email ?? ''),
    imap_host: String(c.imap_host ?? ''),
    imap_port: Number(c.imap_port ?? 993),
    smtp_host: String(c.smtp_host ?? ''),
    smtp_port: Number(c.smtp_port ?? 465),
    signature: (c.signature as string) || null,
    is_enabled: r.is_enabled,
    status: r.status,
    last_error: r.last_error,
    last_synced_at: (c.last_synced_at as string) || null,
    created_at: r.connected_at,
    demo: c.demo === 'true',
  }
}

/** System Connections → Email (needs Settings & integrations): every mailbox, with its settings */
export async function listAccounts() {
  const { data, error } = await supabase
    .from('integrations')
    .select('id, is_enabled, status, last_error, connected_at, config')
    .eq('tenant_id', TENANT)
    .eq('provider', 'email')
    .is('owner_member_id', null)
    .neq('status', 'disconnected')
    .order('connected_at')
  if (!error && data?.length) return (data as Row[]).map(toAccount)
  // the Email page for people without Settings access: the mailboxes they can open
  const { data: mine, error: e2 } = await supabase.rpc('tenant_mailboxes', { p_tenant: TENANT })
  if (e2) throw new Error((error ?? e2).message)
  return ((mine ?? []) as { id: string; kind: string; email: string; display_name: string | null; status: MailAccount['status']; last_error: string | null; last_synced_at: string | null }[]).map(
    (m): MailAccount => ({
      id: m.id,
      kind: m.kind === 'gmail' ? 'gmail' : 'custom',
      provider: m.kind === 'gmail' ? 'gmail' : 'other',
      email: m.email,
      display_name: m.display_name,
      username: m.email,
      imap_host: '',
      imap_port: 993,
      smtp_host: '',
      smtp_port: 465,
      signature: null,
      is_enabled: true,
      status: m.status,
      last_error: m.last_error,
      last_synced_at: m.last_synced_at,
      created_at: '',
    }),
  )
}

/** Custom: tests IMAP + SMTP, saves, and brings in the latest mail */
export const saveAccount = (f: AccountForm) => mail<{ id: string; added: number; sync_error: string | null }>({ action: 'save', ...f })

/** name / signature (any mailbox) */
export const saveSettings = (id: string, display_name: string, signature: string) => mail<{ ok: true }>({ action: 'settings', integration_id: id, display_name, signature })

export const testAccount = (id: string) => mail<{ ok: true }>({ action: 'test', integration_id: id })

export async function setAccountEnabled(id: string, is_enabled: boolean) {
  const { error } = await supabase.from('integrations').update({ is_enabled }).eq('id', id)
  if (error) throw new Error(error.message)
}

/** Disconnect: BizDock stops reading the mailbox; the mail already copied is kept, nothing on the server is touched */
export async function removeAccount(id: string) {
  const { error } = await supabase.from('integrations').update({ status: 'disconnected', is_enabled: false }).eq('id', id)
  if (error) throw new Error(error.message)
}

/** Sign in with Gmail: the Google popup (google-oauth, kind gmail); reconnect = this mailbox */
export async function startGmail(back: string, integrationId?: string) {
  const { data, error } = await supabase.functions.invoke('google-oauth', { body: { action: 'start', kind: 'gmail', tenant_id: TENANT, back, integration_id: integrationId } })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const msg = ctx ? await ctx.json().then((j) => j?.error).catch(() => null) : null
    throw new Error(msg || error.message)
  }
  if (data?.error) throw new Error(data.error)
  return data as { url: string; state: string }
}

/** new mail now: one mailbox, or each in turn */
export async function syncMail(accountId?: string) {
  const ids = accountId ? [accountId] : (await listAccounts()).filter((a) => a.is_enabled && !a.demo).map((a) => a.id)
  const accounts: { id: string; email: string; added?: number; error?: string }[] = []
  for (const id of ids) {
    try {
      const r = await mail<{ added: number }>({ action: 'sync', integration_id: id })
      accounts.push({ id, email: '', added: r.added })
    } catch (e) {
      accounts.push({ id, email: '', error: (e as Error).message })
    }
  }
  return { accounts }
}

// ---------- mail ----------
export type Folder = 'inbox' | 'unread' | 'starred' | 'sent' | 'archive'
export async function listThreads(opts: { folder: Folder; accountId: string | null; search: string; label?: string | null }) {
  // every conversation, past the 1,000-rows-per-request cap (the query made afresh for each page)
  const s = opts.search.trim().replace(/[%,()]/g, ' ')
  const make = () => {
    let q = supabase.from('tenant_mail_threads').select(THREAD).eq('tenant_id', TENANT).gt('message_count', 0)
    if (opts.folder === 'inbox' || opts.folder === 'unread') q = q.eq('has_inbox', true).eq('archived', false)
    if (opts.folder === 'unread') q = q.gt('unread_count', 0)
    if (opts.folder === 'starred') q = q.eq('starred', true)
    if (opts.folder === 'sent') q = q.eq('has_sent', true)
    if (opts.folder === 'archive') q = q.eq('archived', true)
    if (opts.label) q = q.contains('labels', [opts.label])
    if (opts.accountId) q = q.eq('integration_id', opts.accountId)
    if (s) q = q.or(`subject.ilike.%${s}%,participants.ilike.%${s}%,snippet.ilike.%${s}%`)
    return q.order('last_message_at', { ascending: false }).order('id')
  }
  return (await fetchAll(make as never)) as MailThread[]
}

export async function getThread(id: string) {
  const [{ data: t, error: te }, { data: m, error: me }] = await Promise.all([
    supabase.from('tenant_mail_threads').select(THREAD).eq('id', id).maybeSingle(),
    supabase.from('tenant_mail_messages').select('*, account_id:integration_id').eq('thread_id', id).order('sent_at'),
  ])
  if (te || me) throw new Error((te ?? me)!.message)
  return { thread: t as MailThread | null, messages: (m ?? []) as MailMessage[] }
}

export const markThreadRead = (threadId: string, read = true) => mail<{ ok: true }>({ action: 'read', thread_id: threadId, read })
export const archiveThread = (threadId: string, archived = true) => mail<{ ok: true }>({ action: 'archive', thread_id: threadId, archived })
export const starThread = (threadId: string, starred = true) => mail<{ ok: true }>({ action: 'star', thread_id: threadId, starred })
export const labelThread = (threadId: string, add: string[], remove: string[]) => mail<{ ok: true }>({ action: 'label', thread_id: threadId, add, remove })

/** Gmail labels of the workspace's mailboxes (the user's own, plus Important) */
export async function listLabels() {
  const { data, error } = await supabase.from('tenant_mail_labels').select('account_id:integration_id, ext_id, name, type, color').eq('tenant_id', TENANT).order('name')
  if (error) throw new Error(error.message)
  return ((data ?? []) as MailLabel[]).filter((l) => l.type === 'user' || l.ext_id === 'IMPORTANT')
}

/** unread conversations per mailbox */
export async function unreadByAccount() {
  // every unread conversation, past the 1,000-rows-per-request cap
  const data = await fetchAll(() => supabase.from('tenant_mail_threads').select('id, integration_id').eq('tenant_id', TENANT).eq('archived', false).gt('unread_count', 0).order('id') as never)
  const out: Record<string, number> = {}
  for (const r of (data ?? []) as { integration_id: string }[]) out[r.integration_id] = (out[r.integration_id] ?? 0) + 1
  return out
}

/** To / Cc / Bcc suggestions: people already in the mail and the workspace's leads */
export type Contact = { name: string | null; address: string; uses: number }
export async function searchContacts(q: string) {
  const { data, error } = await supabase.rpc('tenant_mail_contacts', { p_tenant: TENANT, p_q: q })
  if (error) throw new Error(error.message)
  return ((data ?? []) as { name: string | null; address: string }[]).map((c) => ({ ...c, uses: 0 }))
}

export async function unreadCount() {
  const { data } = await supabase.rpc('tenant_mailboxes', { p_tenant: TENANT })
  return ((data ?? []) as { unread: number }[]).reduce((t, m) => t + (m.unread ?? 0), 0)
}

export const sendMail = (input: {
  account_id: string
  to: string
  cc?: string
  bcc?: string
  subject: string
  text: string
  html?: string
  signature?: boolean
  reply_to?: string
  forward_of?: string
  attachments?: (OutFile & { cid?: string })[]
  send_at?: string
}) => {
  if (input.send_at) return Promise.reject(new Error('Schedule send isn’t available here yet: press Send.'))
  const { account_id, attachments, ...rest } = input
  return mail<{ thread_id?: string; note?: string | null; scheduled?: boolean; send_at?: string }>({
    action: 'send',
    integration_id: account_id,
    ...rest,
    attachments: (attachments ?? []).map(({ name, type, data, cid }) => ({ name, type, data, cid })),
  })
}

// ---------- scheduled emails (not on client mailboxes yet) ----------
export type ScheduledMail = {
  id: string
  account_id: string
  send_at: string
  status: 'pending' | 'sending' | 'sent' | 'failed' | 'cancelled'
  error: string | null
  to_text: string
  subject: string | null
  snippet: string | null
  created_at: string
}
export async function listScheduled(): Promise<ScheduledMail[]> {
  return []
}
export async function cancelScheduled(_id: string) {
  return undefined
}

/** a short-lived link to open / download a copied attachment */
export async function attachmentUrl(path: string, download?: string) {
  const { data, error } = await supabase.storage.from('tenant-mail').createSignedUrl(path, 600, download ? { download } : undefined)
  if (error) throw new Error(error.message)
  return data.signedUrl
}

export function readFileB64(file: File): Promise<OutFile> {
  return new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res({ name: file.name, type: file.type, size: file.size, data: String(r.result).split(',')[1] ?? '' })
    r.onerror = () => rej(new Error(`Couldn't read ${file.name}.`))
    r.readAsDataURL(file)
  })
}

// ---------- display ----------
export const accountLabel = (a: Pick<MailAccount, 'email' | 'display_name'>) => (a.display_name ? `${a.display_name} · ${a.email}` : a.email)

export const addrText = (a: Addr) => (a.name ? `${a.name} <${a.address}>` : a.address)

export function shortWhen(iso: string) {
  const d = new Date(iso)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
  if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export const fullWhen = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })

export function sizeText(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export const ago = (iso: string | null) => {
  if (!iso) return 'never'
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}
