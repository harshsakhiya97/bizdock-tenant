import { db } from '@/lib/supabase'
import type { ProviderId } from './providers'

export type IntegrationRow = {
  id: string
  tenant_id: string
  provider: ProviderId
  is_enabled: boolean
  config: Record<string, string>
  /** name of this account (services with several accounts) */
  label: string | null
  status: 'connected' | 'error' | 'disconnected'
  last_error: string | null
  connected_by: string | null
  connected_at: string
  updated_at: string
  /** a business connection limited to these team members (empty = everyone with access to its page) */
  access_members?: string[] | null
}

export async function listIntegrations(tenantId: string): Promise<IntegrationRow[]> {
  // keys / secrets / tokens come masked (AB••••••••YZ); the full key only through Copy (SavedKey). A save that sends a
  // masked value back keeps the saved key (database trigger).
  const { data, error } = await db().rpc('integrations_list', { p_tenant: tenantId })
  if (error) throw error
  return (data ?? []) as IntegrationRow[]
}

export async function saveIntegration(
  tenantId: string,
  memberId: string | undefined,
  existing: IntegrationRow | null,
  provider: ProviderId,
  config: Record<string, string>,
  label: string | null = null,
  /** a new row's id chosen beforehand (Zoom: its webhook address is shown before Connect) */
  newId?: string,
) {
  const row = { config, label, status: 'connected', last_error: null, is_enabled: true }
  const { data, error } = existing
    ? await db().from('integrations').update(row).eq('id', existing.id).select('id').maybeSingle()
    : await db().from('integrations').insert({ ...row, ...(newId ? { id: newId } : {}), tenant_id: tenantId, provider, connected_by: memberId ?? null }).select('id').single()
  if (!error) return (data?.id as string | undefined) ?? existing?.id ?? null
  throw new Error(error.message.includes('integrations_fb_account') ? 'This ad account is already connected.' : error.message.includes('integrations_zoom_name') ? 'A Zoom account with this name already exists.' : error.message.includes('integrations_razorpay_name') ? 'A Razorpay account with this name already exists.' : error.message.includes('integrations_whatsapp_name') ? 'A WhatsApp account with this name already exists.' : error.message.includes('integrations_account_name') ? 'An account with this name already exists.' : error.message)
}

export async function setIntegrationEnabled(id: string, on: boolean) {
  const { error } = await db().from('integrations').update({ is_enabled: on }).eq('id', id)
  if (error) throw new Error(error.message)
}

/** a Zoom account's meetings and webinars: they stay when the account is removed, without their Zoom account */
export async function zoomAccountUsage(id: string) {
  const [m, w] = await Promise.all([
    db().from('meetings').select('id', { count: 'exact', head: true }).eq('zoom_account_id', id),
    db().from('webinars').select('id', { count: 'exact', head: true }).eq('zoom_account_id', id),
  ])
  return { meetings: m.count ?? 0, webinars: w.count ?? 0 }
}

export async function disconnectIntegration(id: string, provider?: ProviderId) {
  // a Zoom account's meetings watched for attendance stop being watched (they'd block the remove); the meetings stay
  if (provider === 'zoom') {
    const { error: wErr } = await db().from('zoom_watched_meetings').delete().eq('integration_id', id)
    if (wErr) throw new Error(wErr.message)
  }
  const { error } = await db().from('integrations').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/** one Zoom account is the default (picked first for new meetings and workflow steps); the others are not */
export async function setZoomDefault(zoomRows: IntegrationRow[], id: string) {
  for (const r of zoomRows) {
    const want = r.id === id ? 'Yes' : 'No'
    if ((r.config.is_default ?? 'No') === want) continue
    const { error } = await db().from('integrations').update({ config: { ...r.config, is_default: want } }).eq('id', r.id)
    if (error) throw new Error(error.message)
  }
}

/** a business connection (e.g. a shared Drive) limited to some team members; none = everyone with access */
export async function setConnectionMembers(id: string, members: string[]) {
  const { error } = await db().from('integrations').update({ access_members: members.length ? members : null }).eq('id', id)
  if (error) throw new Error(error.message)
}
