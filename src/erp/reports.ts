import { db } from '@/lib/supabase'

/** an ERP report: the default ones fill themselves (filter); the others keep the ERP ids ticked on the Enquiry / Student pages */
export type ErpReport = { id: string; name: string; kind: 'students' | 'enquiries' | 'all'; filter: Record<string, unknown> | null; erp_ids: number[]; is_default: boolean; sort: number; lead_tags: string[] }

export async function listErpReports(tenantId: string): Promise<ErpReport[]> {
  const { data, error } = await db()
    .from('erp_reports')
    .select('id, name, kind, filter, erp_ids, is_default, sort, lead_tags')
    .eq('tenant_id', tenantId)
    .is('archived_at', null)
    .order('is_default', { ascending: false })
    .order('sort')
    .order('name')
  if (error) throw new Error(error.message)
  return (data ?? []) as ErpReport[]
}

/** a new report with these people, or add them to one (reportId) */
export async function saveErpReport(tenantId: string, reportId: string | null, name: string, kind: ErpReport['kind'], ids: number[]) {
  const { data, error } = await db().rpc('erp_report_save', { p_tenant: tenantId, p_id: reportId, p_name: name, p_kind: kind, p_add: ids })
  if (error) throw new Error(error.message)
  return data as string
}
export async function removeFromErpReport(reportId: string, ids: number[]) {
  const { error } = await db().rpc('erp_report_remove', { p_id: reportId, p_ids: ids })
  if (error) throw new Error(error.message)
}
export async function archiveErpReport(reportId: string) {
  const { error } = await db().rpc('erp_report_archive', { p_id: reportId })
  if (error) throw new Error(error.message)
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().functions.invoke('pride-erp', { body })
  if (error) {
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.json === 'function') {
      const payload = await ctx.json().catch(() => null)
      if (payload?.error) throw new Error(payload.error)
    }
    throw error
  }
  if (data?.error) throw new Error(data.error)
  return data as T
}
/** how many people a report has now (live from the ERP) */
export type ReportCount = { total: number; parts: { label: string; n: number }[]; tags: { label: string; n: number }[]; lead_tags: string[] }

/** the lead tags in the workspace, with how many leads have each */
export async function listLeadTags(tenantId: string): Promise<{ tag: string; n: number }[]> {
  const { data, error } = await db().rpc('erp_lead_tags', { p_tenant: tenantId })
  if (error) throw new Error(error.message)
  return ((data ?? []) as { tag: string; n: number }[]).map((x) => ({ tag: x.tag, n: Number(x.n) }))
}
/** link lead tags to a report: leads with one of them are in the report too */
export async function setReportTags(reportId: string, tags: string[]) {
  const { data, error } = await db().rpc('erp_report_set_tags', { p_id: reportId, p_tags: tags })
  if (error) throw new Error(error.message)
  return (data ?? []) as string[]
}
export const erpReportCount = (tenantId: string, reportId: string) => call<ReportCount>({ tenant_id: tenantId, action: 'report_count', report_id: reportId })
/** a "From a report" workflow: start it for everyone in its report who hasn't had it */
export const startReportWorkflow = (tenantId: string, workflowId: string) =>
  call<{ started: number; people: number }>({ tenant_id: tenantId, action: 'start_report', workflow_id: workflowId })
