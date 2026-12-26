import { db } from '@/lib/supabase'
import { fetchAll } from '@/lib/fetchAll'

/** QR Code Manager: every QR prints <app>/q/<qr_id>; only the destination behind it changes. */
export type QrSettings = {
  tenant_id: string
  base_url: string | null
  brand_name: string
  primary_color: string
  logo_url: string | null
  fallback_url: string | null
  contact_text: string
  id_prefix: string
  next_number: number
  default_minutes: number
  timezone: string
}
export type QrCode = {
  id: string
  qr_id: string
  qr_type: 'permanent' | 'reusable'
  label: string | null
  source: string | null
  batch_name: string | null
  destination_url: string | null
  ends_at: string | null
  assignment_id: string | null
  scan_count: number
  last_scanned_at: string | null
  created_at: string
}
export type QrAssignment = {
  id: string
  name: string | null
  destination_url: string
  starts_at: string
  ends_at: string | null
  status: 'scheduled' | 'active' | 'ended' | 'released'
  created_at: string
  finished_at: string | null
}
export type QrStatus = 'permanent' | 'free' | 'scheduled' | 'active'

const fail = (e: { message: string } | null) => {
  if (e) throw new Error(e.message)
}

export async function getQrSettings(tenantId: string): Promise<QrSettings> {
  const { data, error } = await db().rpc('qr_settings_get', { p_tenant: tenantId })
  fail(error)
  return data as QrSettings
}
export async function saveQrSettings(tenantId: string, p: Partial<QrSettings>): Promise<QrSettings> {
  const { data, error } = await db().rpc('qr_settings_save', { p_tenant: tenantId, p })
  fail(error)
  return data as QrSettings
}
export async function listQrCodes(tenantId: string): Promise<QrCode[]> {
  return fetchAll(() =>
    db()
      .from('qr_codes')
      .select('id, qr_id, qr_type, label, source, batch_name, destination_url, ends_at, assignment_id, scan_count, last_scanned_at, created_at')
      .eq('tenant_id', tenantId)
      .is('archived_at', null)
      .order('qr_id'),
  )
}
export async function listQrAssignments(tenantId: string): Promise<QrAssignment[]> {
  return fetchAll(() =>
    db()
      .from('qr_assignments')
      .select('id, name, destination_url, starts_at, ends_at, status, created_at, finished_at')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false }),
  )
}
export async function generateQrs(
  tenantId: string,
  p: { count: number; type: 'permanent' | 'reusable'; batch?: string; label?: string; sources?: string[]; destination?: string },
): Promise<{ made: number; from: string; to: string; ids: string[] }> {
  const { data, error } = await db().rpc('qr_generate', {
    p_tenant: tenantId,
    p_count: p.count,
    p_type: p.type,
    p_batch: p.batch ?? null,
    p_label: p.label ?? null,
    p_sources: p.sources?.length ? p.sources : null,
    p_destination: p.destination ?? null,
  })
  fail(error)
  return data as { made: number; from: string; to: string; ids: string[] }
}
export async function updateQr(id: string, p: Record<string, unknown>) {
  const { error } = await db().rpc('qr_update', { p_id: id, p })
  fail(error)
}
export async function archiveQrs(tenantId: string, ids: string[]): Promise<number> {
  const { data, error } = await db().rpc('qr_archive', { p_tenant: tenantId, p_ids: ids })
  fail(error)
  return Number(data ?? 0)
}
export async function assignQrs(
  tenantId: string,
  p: { ids: string[]; url: string; starts: string | null; ends: string | null; name?: string; override?: boolean },
): Promise<{ assignment_id: string; assigned: number; skipped: number; taken: number }> {
  const { data, error } = await db().rpc('qr_assign', {
    p_tenant: tenantId,
    p_ids: p.ids,
    p_url: p.url,
    p_starts: p.starts,
    p_ends: p.ends,
    p_name: p.name ?? null,
    p_override: !!p.override,
  })
  fail(error)
  return data as { assignment_id: string; assigned: number; skipped: number; taken: number }
}
export async function updateQrAssignment(id: string, p: Record<string, unknown>) {
  const { error } = await db().rpc('qr_assignment_update', { p_id: id, p })
  fail(error)
}
export async function releaseQrs(tenantId: string, p: { assignment?: string; ids?: string[] }): Promise<number> {
  const { data, error } = await db().rpc('qr_release', { p_tenant: tenantId, p_assignment: p.assignment ?? null, p_ids: p.ids ?? null })
  fail(error)
  return Number(data ?? 0)
}
export type QrScanRow = { id: number; qr_id: string; scanned_at: string; was_active: boolean; destination_at_scan: string | null; user_agent: string | null }
export async function listQrScans(tenantId: string, qrCodeId?: string, limit = 200): Promise<QrScanRow[]> {
  let q = db().from('qr_scans').select('id, qr_id, scanned_at, was_active, destination_at_scan, user_agent').eq('tenant_id', tenantId)
  if (qrCodeId) q = q.eq('qr_code_id', qrCodeId)
  const { data, error } = await q.order('scanned_at', { ascending: false }).limit(limit)
  fail(error)
  return (data ?? []) as QrScanRow[]
}
export type QrStats = {
  total: number
  active: number
  by_day: { day: string; n: number }[]
  by_qr: { qr_id: string; n: number }[]
  by_source: { source: string; n: number }[]
  by_assignment: { name: string; n: number }[]
}
export async function qrScanStats(tenantId: string, days: number): Promise<QrStats> {
  const { data, error } = await db().rpc('qr_scan_stats', { p_tenant: tenantId, p_days: days })
  fail(error)
  return data as QrStats
}
export type QrUrlChange = { id: number; old_url: string | null; new_url: string | null; changed_at: string }
export async function listQrUrlHistory(p: { qrCodeId?: string; assignmentId?: string }): Promise<QrUrlChange[]> {
  let q = db().from('qr_destination_history').select('id, old_url, new_url, changed_at')
  if (p.qrCodeId) q = q.eq('qr_code_id', p.qrCodeId)
  if (p.assignmentId) q = q.eq('assignment_id', p.assignmentId)
  const { data, error } = await q.order('changed_at', { ascending: false }).limit(50)
  fail(error)
  return (data ?? []) as QrUrlChange[]
}

/** a QR's state now: permanent, free, waiting for its assignment's start, or live */
export function qrStatus(q: QrCode, byId: Map<string, QrAssignment>, now = Date.now()): QrStatus {
  if (q.qr_type === 'permanent') return 'permanent'
  const a = q.assignment_id ? byId.get(q.assignment_id) : undefined
  if (!a || a.status === 'ended' || a.status === 'released' || (a.ends_at && Date.parse(a.ends_at) <= now)) return 'free'
  return Date.parse(a.starts_at) > now ? 'scheduled' : 'active'
}
/** the address the QR prints: the saved base, else this app's own address */
export function qrBase(s: QrSettings | null) {
  const own = `${window.location.origin}${import.meta.env.BASE_URL}`.replace(/\/+$/, '')
  return (s?.base_url || own).replace(/\/+$/, '')
}
export const qrLink = (s: QrSettings | null, qrId: string) => `${qrBase(s)}/q/${qrId}`
export const okUrl = (u: string) => /^https?:\/\/\S+$/i.test(u.trim())
