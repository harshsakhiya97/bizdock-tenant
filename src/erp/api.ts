import { db } from '@/lib/supabase'

/** Pride Computer Education's ERP (pridecomputer.com MySQL), read live through the pride-erp function: nothing is stored in BizDock */
export type ErpBranch = { id: number; name: string }
export type ErpMeta = { branches: ErpBranch[]; statuses: string[]; types: string[]; courses: { id: number; name: string }[] }
export type ErpQuery = { from?: string; to?: string; branch?: string; status?: string; type?: string; lead?: string; course?: string; q?: string; page: number; per: number }

export type ErpEnquiry = {
  id: number
  name: string | null
  phone: string | null
  whatsapp: string | null
  alternate_no: string | null
  email: string | null
  enquired_at: string | null
  course: string | null
  course_short: string | null
  source: string | null
  enquiry_lead: string | null
  enquiry_type: string | null
  status: string | null
  taken_by: string | null
  branch: string | null
  amount: number | null
  last_followup_at: string | null
  last_comment: string | null
  last_followup_by: string | null
  expected_on: string | null
  next_call: string | null
}
export type ErpStudent = {
  id: number
  name: string | null
  phone: string | null
  whatsapp: string | null
  alternate_no: string | null
  email: string | null
  joined_at: string | null
  course: string | null
  course_short: string | null
  branch: string | null
  total_payable: number | null
  total_paid: number | null
  balance: number | null
  last_paid_at: string | null
  last_paid_amount: number | null
  last_present_at: string | null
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

export const erpMeta = (tenantId: string) => call<ErpMeta>({ tenant_id: tenantId, action: 'meta' })
export type EnquiryResult = { rows: ErpEnquiry[]; total: number; month: { enquiries: number; all_enquiries: number; admissions: number } | null }
export type StudentResult = { rows: ErpStudent[]; total: number; sums: { payable: number; paid: number; balance: number } | null; month: { admissions: number } | null }
export const erpEnquiries = (tenantId: string, q: ErpQuery) => call<EnquiryResult>({ tenant_id: tenantId, action: 'enquiries', ...q })
export const erpStudents = (tenantId: string, q: ErpQuery) => call<StudentResult>({ tenant_id: tenantId, action: 'students', ...q })

/** Webinar → Participants → Pride Student: the people of the Enquiry and / or Student lists (of some courses and branches;
 * none = all), or of some workflow reports (then the other filters don't apply) */
export type AudiencePick = { kinds: ('students' | 'enquiries')[]; courses: string[]; branches: string[]; reports: string[] }
export const erpAudience = (tenantId: string, a: AudiencePick) =>
  call<{ total: number; rows: { name: string; phone: string; email: string }[] }>({
    tenant_id: tenantId,
    action: 'audience',
    kinds: a.kinds,
    courses: a.courses,
    branches: a.branches,
    report_ids: a.reports,
  })
