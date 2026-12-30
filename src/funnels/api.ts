import { fetchAll } from '@/lib/fetchAll'
import { db } from '@/lib/supabase'
import type { FunnelInput, FunnelRow, FunnelSheet, SheetInput, SkippedRow, LandingPage, LandingPageInput, StageDraft, SubmissionRow, UtmInput, UtmLink, FunnelWebhook, WebhookInput } from './types'
import { APP_BASE } from '@/lib/base'

export async function listFunnels(tenantId: string): Promise<FunnelRow[]> {
  const { data, error } = await db()
    .from('funnels')
    .select('id, tenant_id, business_id, sub_business_id, name, type, description, is_active, sort_order, created_at, tags, event_id, assign_mode, assign_members, funnel_stages(id, funnel_id, name, color, kind, note_required, sort_order)')
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .order('sort_order')
    .order('created_at')
  if (error) throw error
  return ((data ?? []) as FunnelRow[]).map((f) => ({
    ...f,
    funnel_stages: [...(f.funnel_stages ?? [])].sort((a, b) => a.sort_order - b.sort_order),
  }))
}

/** Creates or updates a funnel and replaces its stages with `stages` (in order). */
export async function saveFunnel(tenantId: string, existing: FunnelRow | null, input: FunnelInput, stages: StageDraft[]) {
  const row = {
    business_id: input.business_id,
    sub_business_id: input.sub_business_id || null,
    name: input.name.trim(),
    type: input.type,
    description: input.description.trim() || null,
    tags: [...new Set(input.tags.map((t) => t.trim()).filter(Boolean))],
    event_id: input.event_id || null,
    assign_mode: input.assign_mode,
    assign_members: input.assign_mode === 'none' ? [] : input.assign_mode === 'single' ? input.assign_members.slice(0, 1) : input.assign_members,
  }
  let funnelId = existing?.id
  if (existing) {
    const { error } = await db().from('funnels').update(row).eq('id', existing.id)
    if (error) throw error
  } else {
    const { data, error } = await db()
      .from('funnels')
      .insert({ ...row, tenant_id: tenantId })
      .select('id')
      .single()
    if (error) throw error
    funnelId = data.id
  }

  const keep = new Set(stages.filter((s) => s.id).map((s) => s.id))
  const removed = (existing?.funnel_stages ?? []).filter((s) => !keep.has(s.id)).map((s) => s.id)
  if (removed.length) {
    const { error } = await db().from('funnel_stages').delete().in('id', removed)
    if (error) throw error
  }
  for (const [i, s] of stages.entries()) {
    const values = { name: s.name.trim(), color: s.color, kind: s.kind, note_required: s.note_required, sort_order: i }
    const { error } = s.id
      ? await db().from('funnel_stages').update(values).eq('id', s.id)
      : await db().from('funnel_stages').insert({ ...values, tenant_id: tenantId, funnel_id: funnelId })
    if (error) throw error
  }
  return funnelId!
}

/** "Delete" in the app: the funnel is archived and kept. */
export async function archiveFunnel(id: string) {
  const { error } = await db()
    .from('funnels')
    .update({ is_active: false, archived_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw error
}

// ---------- landing pages ----------
const clean = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null)

/**
 * On this app's own address; the host passes it on to the Supabase function
 * (dev: vite.config.ts proxy; live: public/api/lead-webhook.php via .htaccess).
 */
export const WEBHOOK_BASE = `${window.location.origin}${APP_BASE}api/lead-webhook`
export const webhookUrl = (key: string) => `${WEBHOOK_BASE}?key=${key}`

/** the page link with the UTM values added, for ads and posts */
export function utmUrl(pageUrl: string | null, u: Partial<Record<'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_term' | 'utm_content', string | null>>) {
  if (!pageUrl) return ''
  try {
    const url = new URL(pageUrl)
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const) {
      const v = (u[k] ?? '').trim()
      if (v) url.searchParams.set(k, v)
    }
    return url.toString()
  } catch {
    return pageUrl
  }
}

export async function listLandingPages(funnelId: string): Promise<LandingPage[]> {
  const { data, error } = await db()
    .from('landing_pages')
    .select('*, landing_page_utms(*)')
    .eq('funnel_id', funnelId)
    .is('archived_at', null)
    .order('sort_order')
    .order('created_at')
  if (error) throw error
  return ((data ?? []) as LandingPage[]).map((p) => ({
    ...p,
    landing_page_utms: [...(p.landing_page_utms ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at)),
  }))
}

export async function saveLandingPage(tenantId: string, funnelId: string, existing: LandingPage | null, input: LandingPageInput) {
  const row = {
    name: input.name.trim(),
    url: clean(input.url),
  }
  const { error } = existing
    ? await db().from('landing_pages').update(row).eq('id', existing.id)
    : await db().from('landing_pages').insert({ ...row, tenant_id: tenantId, funnel_id: funnelId })
  if (error) throw error
}

export async function setLandingPageActive(id: string, active: boolean) {
  const { error } = await db().from('landing_pages').update({ is_active: active }).eq('id', id)
  if (error) throw error
}

export async function getWebhook(id: string): Promise<FunnelWebhook | null> {
  const { data, error } = await db().from('funnel_webhooks').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return (data as FunnelWebhook | null) ?? null
}

/** a funnel's webhook URLs (one per form), oldest first */
export async function listWebhooks(funnelId: string): Promise<FunnelWebhook[]> {
  const { data, error } = await db().from('funnel_webhooks').select('*').eq('funnel_id', funnelId).order('created_at')
  if (error) throw error
  return (data ?? []) as FunnelWebhook[]
}

/** another webhook URL on the funnel (e.g. a form on any page, a popup) */
export async function addWebhook(tenantId: string, funnelId: string, w: WebhookInput) {
  const { data, error } = await db().from('funnel_webhooks').insert({ tenant_id: tenantId, funnel_id: funnelId, ...w, name: w.name.trim() || 'Form' }).select('id').single()
  if (error) throw error
  return String(data.id)
}

export async function updateWebhook(id: string, w: WebhookInput) {
  const { error } = await db().from('funnel_webhooks').update({ ...w, name: w.name.trim() }).eq('id', id)
  if (error) throw error
}

export async function setWebhookActive(id: string, active: boolean) {
  const { error } = await db().from('funnel_webhooks').update({ is_active: active }).eq('id', id)
  if (error) throw error
}

export async function deleteWebhook(id: string) {
  const { error } = await db().from('funnel_webhooks').delete().eq('id', id)
  if (error) throw error
}

/** test mode: for the next 10 minutes the next form post is saved as a sample instead of a lead */
export async function startWebhookTest(id: string) {
  const until = new Date(Date.now() + 10 * 60 * 1000).toISOString()
  const { error } = await db().from('funnel_webhooks').update({ test_mode_until: until }).eq('id', id)
  if (error) throw error
  return until
}

export async function stopWebhookTest(id: string) {
  const { error } = await db().from('funnel_webhooks').update({ test_mode_until: null }).eq('id', id)
  if (error) throw error
}

export async function saveFieldMap(id: string, map: Record<string, string>) {
  const { error } = await db().from('funnel_webhooks').update({ field_map: map }).eq('id', id)
  if (error) throw error
}

/** a new secret key: the old webhook URL stops working */
export async function regenerateWebhookKey(id: string) {
  const key = crypto.randomUUID().replace(/-/g, '')
  const { error } = await db().from('funnel_webhooks').update({ webhook_key: key }).eq('id', id)
  if (error) throw error
}

export async function archiveLandingPage(id: string) {
  const { error } = await db()
    .from('landing_pages')
    .update({ is_active: false, archived_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw error
}

export async function addUtmLink(tenantId: string, pageId: string, u: UtmInput) {
  const { error } = await db()
    .from('landing_page_utms')
    .insert({
      tenant_id: tenantId,
      landing_page_id: pageId,
      label: u.label.trim(),
      utm_source: u.utm_source.trim(),
      utm_medium: clean(u.utm_medium),
      utm_campaign: clean(u.utm_campaign),
      utm_term: clean(u.utm_term),
      utm_content: clean(u.utm_content),
    })
  if (error) throw error
}

export async function deleteUtmLink(id: string) {
  const { error } = await db().from('landing_page_utms').delete().eq('id', id)
  if (error) throw error
}

/** form posts / imports of a funnel's leads the person can see */
export async function listFunnelSubmissions(funnelId: string): Promise<SubmissionRow[]> {
  // every post, past the 1,000-rows-per-request cap
  const data = await fetchAll(() =>
    db()
      .from('lead_submissions')
      .select('id, lead_id, landing_page_id, webhook_id, sheet_id, via, is_new, action, result, utm_source, utm_medium, utm_campaign, utm_term, utm_content, data, created_at')
      .eq('funnel_id', funnelId)
      .order('created_at', { ascending: false })
      .order('id') as never,
  )
  return data as SubmissionRow[]
}

export async function listLeadSubmissions(leadId: string): Promise<SubmissionRow[]> {
  const { data, error } = await db()
    .from('lead_submissions')
    .select('id, lead_id, landing_page_id, webhook_id, sheet_id, via, is_new, action, result, utm_source, utm_medium, utm_campaign, utm_term, utm_content, data, created_at')
    .eq('lead_id', leadId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as SubmissionRow[]
}

/** does a submission match a UTM link (same source, and medium / campaign / content when the link sets them)? */
export function matchesUtm(s: Pick<SubmissionRow, 'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_content' | 'utm_term'>, u: UtmLink) {
  const eq = (a: string | null, b: string | null) => !b || (a ?? '').toLowerCase() === b.toLowerCase()
  return (
    (s.utm_source ?? '').toLowerCase() === u.utm_source.toLowerCase() &&
    eq(s.utm_medium, u.utm_medium) &&
    eq(s.utm_campaign, u.utm_campaign) &&
    eq(s.utm_term, u.utm_term) &&
    eq(s.utm_content, u.utm_content)
  )
}

// ---------- Sheets tab: Google Sheet links ----------

/** "https://docs.google.com/spreadsheets/d/<id>/edit#gid=<gid>" → { spreadsheet_id, gid } */
export function parseSheetUrl(url: string): { spreadsheet_id: string; gid: string | null } | null {
  const m = url.trim().match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]{20,})/)
  if (!m) return null
  const g = url.match(/[#&?]gid=(\d+)/)
  return { spreadsheet_id: m[1], gid: g ? g[1] : null }
}

export async function listSheets(funnelId: string): Promise<FunnelSheet[]> {
  const { data, error } = await db().from('funnel_sheets').select('*').eq('funnel_id', funnelId).order('created_at')
  if (error) throw error
  return (data ?? []) as FunnelSheet[]
}

/** adds or edits a sheet link; a new link (or a changed one) starts again with the first sync */
export async function saveSheet(tenantId: string, funnelId: string, existing: FunnelSheet | null, input: SheetInput) {
  const parsed = parseSheetUrl(input.sheet_url)
  if (!parsed) throw new Error('Paste the full Google Sheet link (https://docs.google.com/spreadsheets/d/…).')
  const linkChanged = !existing || existing.spreadsheet_id !== parsed.spreadsheet_id || existing.gid !== parsed.gid
  const row = {
    name: input.name.trim(),
    sheet_url: input.sheet_url.trim(),
    ...parsed,
    import_existing: input.import_existing,
    ad_platform: input.ad_campaign_id ? input.ad_platform : null,
    ad_campaign_id: input.ad_campaign_id || null,
    ...(linkChanged ? { synced_rows: null, headers: null, sample: null, last_error: null, last_synced_at: null } : {}),
  }
  const { data, error } = existing
    ? await db().from('funnel_sheets').update(row).eq('id', existing.id).select('id').single()
    : await db().from('funnel_sheets').insert({ ...row, field_map: {}, tenant_id: tenantId, funnel_id: funnelId }).select('id').single()
  if (error) throw error
  return data.id as string
}

export async function setSheetActive(id: string, active: boolean) {
  const { error } = await db().from('funnel_sheets').update({ is_active: active }).eq('id', id)
  if (error) throw error
}

export async function deleteSheet(id: string) {
  const { error } = await db().from('funnel_sheets').delete().eq('id', id)
  if (error) throw error
}


/** Sheets → Ad campaign: the Facebook and Google campaigns of this funnel (linked and matching its tags), with their ad account */
export type AdCampaignOption = { platform: 'meta' | 'google'; id: string; name: string; account: string; status: string | null }
export async function listAdCampaignOptions(tenantId: string, funnelId: string): Promise<AdCampaignOption[]> {
  const [f, ml, gl, m, g, ma, ga] = await Promise.all([
    db().from('funnels').select('meta_tags, google_tags').eq('id', funnelId).single(),
    db().from('funnel_ad_links').select('campaign_id').eq('funnel_id', funnelId),
    db().from('funnel_google_links').select('campaign_id').eq('funnel_id', funnelId),
    db().from('meta_campaigns').select('campaign_id, name, effective_status, account_id').eq('tenant_id', tenantId),
    db().from('google_campaigns').select('campaign_id, name, status, account_id').eq('tenant_id', tenantId),
    db().from('meta_ad_accounts').select('id, name').eq('tenant_id', tenantId),
    db().from('google_ad_accounts').select('id, name').eq('tenant_id', tenantId),
  ])
  for (const r of [f, ml, gl, m, g]) if (r.error) throw r.error
  const tags = (f.data ?? {}) as { meta_tags?: string[]; google_tags?: string[] }
  const hit = (name: string, t: string[] | undefined) => (t ?? []).some((x) => x.trim() && name.toLowerCase().includes(x.trim().toLowerCase()))
  const mIds = new Set(((ml.data ?? []) as { campaign_id: string }[]).map((x) => x.campaign_id))
  const gIds = new Set(((gl.data ?? []) as { campaign_id: string }[]).map((x) => x.campaign_id))
  const acc = new Map([...((ma.data ?? []) as { id: string; name: string | null }[]), ...((ga.data ?? []) as { id: string; name: string | null }[])].map((a) => [a.id, a.name ?? '']))
  type C = { campaign_id: string; name: string | null; account_id: string }
  return [
    ...((m.data ?? []) as (C & { effective_status: string | null })[])
      .filter((c) => mIds.has(c.campaign_id) && hit(c.name ?? '', tags.meta_tags))
      .map((c) => ({ platform: 'meta' as const, id: c.campaign_id, name: c.name ?? c.campaign_id, account: acc.get(c.account_id) ?? '', status: c.effective_status })),
    ...((g.data ?? []) as (C & { status: string | null })[])
      .filter((c) => gIds.has(c.campaign_id) && hit(c.name ?? '', tags.google_tags))
      .map((c) => ({ platform: 'google' as const, id: c.campaign_id, name: c.name ?? c.campaign_id, account: acc.get(c.account_id) ?? '', status: c.status })),
  ].sort((a, b) => a.name.localeCompare(b.name))
}

export async function saveSheetMap(id: string, map: Record<string, string>) {
  const { error } = await db().from('funnel_sheets').update({ field_map: map }).eq('id', id)
  if (error) throw error
}

async function sheetsCall<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().functions.invoke('sheets-sync', { body })
  if (error) {
    let msg = error.message
    try {
      const j = await (error as { context?: Response }).context?.json()
      if (j?.error) msg = j.error
    } catch {
      /* keep the generic message */
    }
    throw new Error(msg)
  }
  return data as T
}

/** reads the sheet now: its columns, and any new rows become leads */
export const syncSheetNow = (id: string) => sheetsCall<{ added: number; updated: number; skipped: number }>({ action: 'sync', sheet_id: id })
type Again = { added: number; updated: number; skipped: number; existing: number; rows: number }
/** the skipped rows again (or these row numbers) */
export const retrySheetRows = (id: string, rows?: number[]) => sheetsCall<Again>({ action: 'retry', sheet_id: id, rows })
/** every row already handled again: phones not yet a lead of the funnel are added */
export const recheckSheet = (id: string) => sheetsCall<Again>({ action: 'recheck', sheet_id: id })
/** the rows of a sheet that didn't become a lead (not synced again yet) */
export async function listSkippedRows(sheetId: string): Promise<SkippedRow[]> {
  const { data, error } = await db().from('sheet_skipped_rows').select('id, sheet_id, row_no, data, reason, skipped_at').eq('sheet_id', sheetId).is('resolved_at', null).order('row_no')
  if (error) throw error
  return (data ?? []) as SkippedRow[]
}
/** every Google Sheet of the workspace (Leads → Sheet filter and source) */
export async function listTenantSheets(tenantId: string): Promise<{ id: string; name: string; funnel_id: string }[]> {
  const { data, error } = await db().from('funnel_sheets').select('id, name, funnel_id').eq('tenant_id', tenantId).order('name')
  if (error) throw error
  return (data ?? []) as { id: string; name: string; funnel_id: string }[]
}

/** the Google service account email the sheets must be shared with (null = not set up yet) */
export const sheetsAccount = () => sheetsCall<{ email: string | null }>({ action: 'info' })
