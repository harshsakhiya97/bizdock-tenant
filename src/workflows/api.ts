import { listZoomOptions } from '@/zoom/api'
import { db } from '@/lib/supabase'
import { listEvents, listEventTypes } from '@/calendar/api'
import { listFunnels } from '@/funnels/api'
import { guessTarget, targetLabel } from '@/funnels/fieldMap'
import { listMemberOptions } from '@/leads/api'
import type { FlowEdge, RefData, StepNode, TriggerData, TriggerEvent, WorkflowHook, WorkflowRow } from './types'
import { TRIGGER_DEFAULTS } from './types'
import { APP_BASE } from '@/lib/base'

const COLS = 'id, tenant_id, name, is_active, trigger_type, funnel_id, event_id, nodes, edges, updated_at, created_at'

export async function listWorkflows(tenantId: string): Promise<WorkflowRow[]> {
  const { data, error } = await db()
    .from('workflows')
    .select(COLS)
    .eq('tenant_id', tenantId)
    .is('archived_at', null)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as WorkflowRow[]
}

export async function getWorkflow(id: string): Promise<WorkflowRow | null> {
  const { data, error } = await db().from('workflows').select(COLS).eq('id', id).is('archived_at', null).maybeSingle()
  if (error) throw error
  return (data as WorkflowRow | null) ?? null
}

/** a new workflow: just its trigger box, settings filled in on the canvas */
export async function createWorkflow(tenantId: string, memberId: string | undefined, name: string, trigger: TriggerEvent, funnelId?: string, pages?: string[], extra?: Partial<TriggerData>) {
  const data: TriggerData = {
    ...TRIGGER_DEFAULTS[trigger],
    ...(extra ?? {}),
    ...(funnelId && trigger !== 'before_event' && trigger !== 'after_event' ? { funnel_id: funnelId } : {}),
    ...(pages?.length ? { pages } : {}),
  }
  const id = crypto.randomUUID()
  const { error } = await db()
    .from('workflows')
    .insert({
      id,
      tenant_id: tenantId,
      name: name.trim() || 'Workflow',
      trigger_type: trigger,
      funnel_id: data.funnel_id || null,
      nodes: [{ id: 'trigger', type: 'trigger', position: { x: 0, y: 0 }, data }],
      edges: [],
      updated_by: memberId ?? null,
    })
  if (error) throw error
  // "On webhook call": its own webhook URL straight away
  if (trigger === 'webhook_call') await ensureWorkflowHook(id)
  return id
}

// ---- the own webhook of an "On webhook call" workflow ----
export async function ensureWorkflowHook(workflowId: string): Promise<WorkflowHook> {
  const { data, error } = await db().rpc('workflow_hook_ensure', { p_workflow: workflowId })
  if (error) throw new Error(error.message)
  return data as WorkflowHook
}
export async function getWorkflowHook(workflowId: string): Promise<WorkflowHook | null> {
  const { data, error } = await db().from('workflow_hooks').select('*').eq('workflow_id', workflowId).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as WorkflowHook | null) ?? null
}
/** the next post (within 10 minutes) is kept as the test sample instead of starting the workflow */
export async function listenWorkflowHook(id: string) {
  const { error } = await db().from('workflow_hooks').update({ test_mode_until: new Date(Date.now() + 10 * 60_000).toISOString() }).eq('id', id)
  if (error) throw new Error(error.message)
}
export async function saveWorkflowHookFields(id: string, fieldMap: Record<string, string>) {
  const { error } = await db().from('workflow_hooks').update({ field_map: fieldMap }).eq('id', id)
  if (error) throw new Error(error.message)
}
export async function regenerateWorkflowHook(workflowId: string): Promise<string> {
  const { data, error } = await db().rpc('workflow_hook_regenerate', { p_workflow: workflowId })
  if (error) throw new Error(error.message)
  return String(data)
}

/** keep only what the canvas needs to come back the same */
const slimNodes = (nodes: StepNode[]) => nodes.map(({ id, type, position, data }) => ({ id, type, position, data }))
const slimEdges = (edges: FlowEdge[]) =>
  edges.map(({ id, source, target, sourceHandle, label }) => ({ id, source, target, sourceHandle: sourceHandle ?? null, label }))

/** this app's own address (localhost while testing) */
const HERE = `${window.location.origin}${APP_BASE}`.replace(/\/+$/, '')
// kept on the window, so a hot reload of this file while testing doesn't fall back to localhost
const store = globalThis as { __bizdockAppUrl?: string }
/** the workspace's address (its primary domain + folder, e.g. https://pride.viralsakhiya.com/pride), set when it loads */
export function setShortBase(appUrl: string | null | undefined) {
  store.__bizdockAppUrl = (appUrl ?? '').trim().replace(/\/+$/, '') || undefined
}
/** where generated links open: the workspace's address /<code> (also when the builder runs on localhost) */
export const shortBase = () => store.__bizdockAppUrl || HERE

export async function saveWorkflow(
  id: string,
  memberId: string | undefined,
  w: { name: string; is_active: boolean; nodes: StepNode[]; edges: FlowEdge[] },
) {
  const t = (w.nodes.find((n) => n.type === 'trigger')?.data ?? {}) as TriggerData
  const eventTrigger = t.event === 'before_event' || t.event === 'after_event'
  const { error } = await db()
    .from('workflows')
    .update({
      name: w.name.trim() || 'Workflow',
      is_active: w.is_active,
      trigger_type: t.event ?? 'form_submitted',
      // a Before / After webinar workflow keeps its webinar's funnel
      funnel_id: t.funnel_id || null,
      event_id: eventTrigger && t.event_id && !t.webinar_id ? t.event_id : null,
      // the webinar it's about: a Before / After webinar trigger's, else a Register for webinar step's
      webinar_id: (eventTrigger ? t.webinar_id : String(w.nodes.find((n) => n.type === 'register_webinar')?.data.webinar_id ?? '')) || null,
      // generated links open on this app's address (e.g. https://pride.viralsakhiya.com/pride/T7P46LXK)
      nodes: slimNodes(w.nodes).map((n) =>
        n.type === 'generate_link' || n.type === 'zoom_meeting' || n.type === 'register_webinar' ? { ...n, data: { ...n.data, base_url: shortBase() } } : n,
      ),
      edges: slimEdges(w.edges),
      updated_by: memberId ?? null,
    })
    .eq('id', id)
  if (error) throw error
}

/** rename a workflow and / or move it to another funnel (its trigger box follows; a form trigger's picked forms / stage reset) */
export async function updateWorkflowMeta(w: WorkflowRow, name: string, funnelId: string | null) {
  const moved = (w.funnel_id ?? null) !== funnelId
  const nodes = w.nodes.map((n) =>
    n.type === 'trigger' && moved ? { ...n, data: { ...n.data, funnel_id: funnelId ?? '', pages: [], stage_id: '' } } : n,
  )
  const { error } = await db()
    .from('workflows')
    .update({ name: name.trim() || 'Workflow', ...(moved ? { funnel_id: funnelId, nodes } : {}) })
    .eq('id', w.id)
  if (error) throw error
}

export async function setWorkflowActive(id: string, active: boolean) {
  const { error } = await db().from('workflows').update({ is_active: active }).eq('id', id)
  if (error) throw error
}

/** "Delete" in the app: archived and kept */
export async function archiveWorkflow(id: string) {
  const { error } = await db().from('workflows').update({ is_active: false, archived_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

/** funnels, webhook forms and webinars / events to pick from */
export async function loadRefData(tenantId: string): Promise<RefData> {
  const [funnels, pages, events, types, members, workflows, leadTags, , sources, zoomAccounts, hooks, webinars] = await Promise.all([
    listFunnels(tenantId),
    db().from('funnel_webhooks').select('id, name, funnel_id, field_map, sample, action').eq('tenant_id', tenantId).order('created_at'),
    listEvents(tenantId),
    listEventTypes(tenantId),
    listMemberOptions(tenantId),
    db().from('workflows').select('id, name, is_active').eq('tenant_id', tenantId).is('archived_at', null).order('name'),
    // tags already given to leads, and extra fields saved on leads (form / sheet columns kept as "extra"), per funnel
    db().rpc('lead_tag_field_names', { p_tenant: tenantId }),
    Promise.resolve(null),
    db().from('lead_sources').select('id, name').eq('tenant_id', tenantId).order('name'),
    listZoomOptions(tenantId).catch(() => []),
    db().from('workflow_hooks').select('*').eq('tenant_id', tenantId),
    db().from('webinars').select('id, title, business_id, funnel_id, categories').eq('tenant_id', tenantId).is('archived_at', null).order('created_at', { ascending: false }),
  ])
  const ok = new Set(types.filter((t) => t.kind === 'webinar' || t.kind === 'event').map((t) => t.id))
  return {
    funnels: funnels.map((f) => ({
      id: f.id,
      name: f.name,
      business_id: f.business_id,
      sub_business_id: f.sub_business_id,
      event_id: f.event_id,
      tags: f.tags,
      stages: f.funnel_stages.map((s) => ({ id: s.id, name: s.name })),
    })),
    // the funnel's webhook forms (kept as `pages` in workflows); fields a lead from it can carry:
    // the standard optional ones + extra fields from its mapping
    pages: ((pages.data ?? []) as { id: string; name: string; funnel_id: string; field_map: Record<string, string> | null; sample: Record<string, string> | null; action: string }[]).map((p) => {
      const map: Record<string, string> = p.field_map ?? {}
      const keys = [...new Set([...Object.keys(p.sample ?? {}), ...Object.keys(map)])]
      // nested keys (a.b.0.c) count only when mapped
      const targetOf = (k: string) => map[k] ?? (k.includes('.') ? 'ignore' : guessTarget(k))
      const extras = keys.flatMap((k) => {
        const t = targetOf(k)
        return t === 'extra' ? [k] : t.startsWith('extra:') ? [t.slice(6).trim() || k] : []
      })
      // what the webhook saves with each post (the names they have in the post's data)
      const saved = keys
        .map((k) => ({ k, t: targetOf(k) }))
        .filter(({ t }) => t !== 'ignore')
        .map(({ k, t }) =>
          t === 'extra' ? { key: k, label: k } : t.startsWith('extra:') ? { key: t.slice(6).trim() || k, label: t.slice(6).trim() || k } : { key: t, label: targetLabel(t) },
        )
        .filter((f, i, all) => all.findIndex((x) => x.key === f.key) === i)
      return { id: p.id, name: p.name, funnel_id: p.funnel_id, fields: ['company_name', 'purpose', 'note', ...extras], saved, action: p.action }
    }),
    events: events
      .filter((e) => ok.has(e.type_id))
      .map((e) => ({ id: e.id, title: e.title, date: e.event_date, time: e.start_time, endTime: e.end_time })),
    members: members.map((m) => ({ id: m.id, name: m.name })),
    sources: (sources.data ?? []) as { id: string; name: string }[],
    zoomAccounts: zoomAccounts.map((z) => ({ id: z.id, name: z.name, is_default: z.is_default })),
    hooks: (hooks.data ?? []) as WorkflowHook[],
    webinars: (webinars.data ?? []) as NonNullable<RefData['webinars']>,
    workflows: (workflows.data ?? []) as { id: string; name: string; is_active: boolean }[],
    // extra fields saved on each funnel's leads (a workflow only offers its own funnel's)
    extraKeysByFunnel: (((leadTags.data as { extras?: { funnel_id: string | null; keys: string[] }[] } | null)?.extras ?? []).map((x) => ({ funnel_id: x.funnel_id, extra: Object.fromEntries(x.keys.map((k) => [k, ''])) })) as { funnel_id: string | null; extra: Record<string, unknown> | null }[]).reduce<Record<string, string[]>>((m, l) => {
      if (!l.funnel_id) return m
      const keys = new Set(m[l.funnel_id] ?? [])
      for (const k of Object.keys(l.extra ?? {})) keys.add(k)
      m[l.funnel_id] = [...keys]
      return m
    }, {}),
    leadTags: [...new Set((leadTags.data as { tags?: string[] } | null)?.tags ?? [])].sort((a, b) => a.localeCompare(b)),
  }
}

/** the "Form submitted" workflow of one webhook form: the existing one, or a new one (its trigger set to that form) */
export async function workflowForWebhook(tenantId: string, memberId: string | undefined, funnelId: string, hook: { id: string; name: string }) {
  const { data, error } = await db()
    .from('workflows')
    .select('id, nodes')
    .eq('tenant_id', tenantId)
    .eq('trigger_type', 'form_submitted')
    .eq('funnel_id', funnelId)
    .is('archived_at', null)
    .order('created_at')
  if (error) throw error
  const rows = (data ?? []) as { id: string; nodes: StepNode[] }[]
  const pagesOf = (w: { nodes: StepNode[] }) => ((w.nodes.find((n) => n.id === 'trigger')?.data ?? {}) as TriggerData).pages ?? []
  // one made for this form first, then one that includes it
  const mine = rows.find((w) => pagesOf(w).length === 1 && pagesOf(w)[0] === hook.id) ?? rows.find((w) => pagesOf(w).includes(hook.id))
  if (mine) return mine.id
  return createWorkflow(tenantId, memberId, `${hook.name} – workflow`, 'form_submitted', funnelId, [hook.id])
}
