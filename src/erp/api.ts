import { db } from '@/lib/supabase'

/** Pride Computer Education's ERP (pridecomputer.com MySQL), read live through the pride-erp function: nothing is stored in BizDock */
export type ErpBranch = { id: number; name: string }
export type ErpMeta = { branches: ErpBranch[]; statuses: string[] }
export type ErpQuery = { from?: string; to?: string; branch?: string; status?: string; q?: string; page: number; per: number }

export type ErpEnquiry = {
  id: number
  name: string | null
  phone: string | null
  whatsapp: string | null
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
  next_call: string | null
}
export type ErpStudent = {
  id: number
  student_id: number
  admission_no: string | null
  name: string | null
  phone: string | null
  whatsapp: string | null
  email: string | null
  admitted_at: string | null
  course: string | null
  course_short: string | null
  branch: string | null
  price: number | null
  admitted_by: string | null
  total_payable: number | null
  total_paid: number | null
  balance: number | null
  last_paid_at: string | null
  last_paid_amount: number | null
  last_present_at: string | null
  source: string | null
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
export const erpEnquiries = (tenantId: string, q: ErpQuery) =>
  call<{ rows: ErpEnquiry[]; total: number; counts: { status: string; n: number }[] }>({ tenant_id: tenantId, action: 'enquiries', ...q })
export const erpStudents = (tenantId: string, q: ErpQuery) =>
  call<{ rows: ErpStudent[]; total: number; sums: { price: number; students: number } | null }>({ tenant_id: tenantId, action: 'students', ...q })
