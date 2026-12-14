import { db } from '@/lib/supabase'

/** HR settings (hr_settings): late marks, extra days, leave policy, per-day salary, pay slip details */
export type HrSettings = {
  tenant_id: string
  /** null = late marks are only counted; N = every N late marks cut half a day's pay */
  late_marks_per_half_day: number | null
  /** working on a weekly off / holiday: paid one day's salary, or not paid */
  extra_day_pay: 'per_day' | 'none'
  paid_leaves_per_month: number
  carry_forward_leaves: boolean
  /** one day's salary = basic ÷ working days in the month | ÷ 30 | ÷ days in the month */
  per_day_basis: 'working_days' | 'thirty' | 'month_days'
  slip_company: string | null
  slip_regd_no: string | null
  slip_address: string | null
  /** data: URL of the logo */
  slip_logo: string | null
  slip_signatory: string | null
  slip_signatory_title: string
  /** data: URL of the signature */
  slip_signature: string | null
}

export const HR_DEFAULTS: Omit<HrSettings, 'tenant_id'> = {
  late_marks_per_half_day: null,
  extra_day_pay: 'per_day',
  paid_leaves_per_month: 0,
  carry_forward_leaves: false,
  per_day_basis: 'working_days',
  slip_company: null,
  slip_regd_no: null,
  slip_address: null,
  slip_logo: null,
  slip_signatory: null,
  slip_signatory_title: 'Managing Director',
  slip_signature: null,
}

export const PER_DAY_LABEL: Record<HrSettings['per_day_basis'], string> = {
  working_days: 'Basic ÷ working days in the month',
  thirty: 'Basic ÷ 30',
  month_days: 'Basic ÷ days in the month',
}

export async function getHrSettings(tenantId: string): Promise<HrSettings> {
  const { data, error } = await db().from('hr_settings').select('*').eq('tenant_id', tenantId).maybeSingle()
  if (error) throw error
  const s = (data ?? { tenant_id: tenantId, ...HR_DEFAULTS }) as HrSettings
  return { ...s, paid_leaves_per_month: Number(s.paid_leaves_per_month) }
}

export async function saveHrSettings(s: HrSettings) {
  const { error } = await db().from('hr_settings').upsert({ ...s, updated_at: new Date().toISOString() })
  if (error) throw error
}

/** a team member's HR details (hr_staff) */
export type HrStaff = {
  member_id: string
  tenant_id: string
  employee_code: string | null
  basic_salary: number | null
  uan: string | null
  pf_no: string | null
  pan: string | null
  bank_name: string | null
  bank_account: string | null
  bank_ifsc: string | null
}

export async function listHrStaff(tenantId: string): Promise<HrStaff[]> {
  const { data, error } = await db().from('hr_staff').select('*').eq('tenant_id', tenantId)
  if (error) throw error
  return ((data ?? []) as HrStaff[]).map((r) => ({ ...r, basic_salary: r.basic_salary == null ? null : Number(r.basic_salary) }))
}

export async function saveHrStaff(r: HrStaff) {
  const { error } = await db().from('hr_staff').upsert({ ...r, updated_at: new Date().toISOString() })
  if (error) throw error
}

/** days of a month (yyyy-mm) that aren't in the weekly off */
export function workingDaysIn(ym: string, weeklyOff: number[]) {
  const [y, m] = ym.split('-').map(Number)
  const n = new Date(y, m, 0).getDate()
  let w = 0
  for (let d = 1; d <= n; d++) if (!weeklyOff.includes(new Date(y, m - 1, d).getDay())) w++
  return w
}

/** one day's salary for this month */
export function perDaySalary(basic: number, ym: string, weeklyOff: number[], basis: HrSettings['per_day_basis']) {
  const [y, m] = ym.split('-').map(Number)
  const days = basis === 'thirty' ? 30 : basis === 'month_days' ? new Date(y, m, 0).getDate() : workingDaysIn(ym, weeklyOff)
  return days > 0 ? Math.round((basic / days) * 100) / 100 : 0
}

export const inr = (n: number | null | undefined) => (n == null ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`)

/** a picked image → a small PNG data: URL (longest side ≤ max px) */
export function imageToDataUrl(file: File, max = 600): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Pick an image (PNG or JPG).'))
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k)
      c.height = Math.round(img.height * k)
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      resolve(c.toDataURL('image/png'))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('That image could not be read.'))
    }
    img.src = url
  })
}

// ---------------- holidays ----------------
export type Holiday = { id: string; tenant_id: string; name: string; holiday_date: string; kind: 'full' | 'half'; start_time: string | null; end_time: string | null }

export async function listHolidays(tenantId: string, year: number): Promise<Holiday[]> {
  const { data, error } = await db().from('hr_holidays').select('id, tenant_id, name, holiday_date, kind, start_time, end_time').eq('tenant_id', tenantId).gte('holiday_date', `${year}-01-01`).lte('holiday_date', `${year}-12-31`).order('holiday_date')
  if (error) throw error
  return (data ?? []) as Holiday[]
}

/** holidays between two dates (empty = no limit on that side) */
export async function listHolidaysBetween(tenantId: string, from: string, to: string): Promise<Holiday[]> {
  let q = db().from('hr_holidays').select('id, tenant_id, name, holiday_date, kind, start_time, end_time').eq('tenant_id', tenantId)
  if (from) q = q.gte('holiday_date', from)
  if (to) q = q.lte('holiday_date', to)
  const { data, error } = await q.order('holiday_date')
  if (error) throw error
  return (data ?? []) as Holiday[]
}

export async function saveHoliday(h: Omit<Holiday, 'id'> & { id?: string }, by: string | undefined) {
  const row = { tenant_id: h.tenant_id, name: h.name.trim(), holiday_date: h.holiday_date, kind: h.kind, start_time: h.kind === 'half' ? h.start_time || null : null, end_time: h.kind === 'half' ? h.end_time || null : null, updated_at: new Date().toISOString() }
  const { error } = h.id ? await db().from('hr_holidays').update(row).eq('id', h.id) : await db().from('hr_holidays').insert({ ...row, created_by: by ?? null })
  if (error) throw error
}

export async function deleteHoliday(id: string) {
  const { error } = await db().from('hr_holidays').delete().eq('id', id)
  if (error) throw error
}

// ---------------- leave requests ----------------
export type LeaveStatus = 'requested' | 'approved' | 'rejected' | 'cancelled'
export type Leave = {
  id: string
  member_id: string
  from_date: string
  to_date: string
  kind: 'full' | 'half'
  start_time: string | null
  end_time: string | null
  reason: string
  status: LeaveStatus
  comment: string | null
  decided_by: string | null
  decided_at: string | null
  created_at: string
}
export const LEAVE_STATUS: Record<LeaveStatus, { label: string; tone: string }> = {
  requested: { label: 'Requested', tone: 'badge-warning' },
  approved: { label: 'Approved', tone: 'badge-success' },
  rejected: { label: 'Rejected', tone: 'badge-danger' },
  cancelled: { label: 'Cancelled', tone: 'badge-muted' },
}

export async function listLeaves(tenantId: string, from: string, to: string): Promise<Leave[]> {
  const { data, error } = await db()
    .from('hr_leaves')
    .select('id, member_id, from_date, to_date, kind, start_time, end_time, reason, status, comment, decided_by, decided_at, created_at')
    .eq('tenant_id', tenantId)
    .lte('from_date', to)
    .gte('to_date', from)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as Leave[]
}

const rpc = async (fn: string, args: Record<string, unknown>) => {
  const { error } = await db().rpc(fn, args)
  if (error) throw new Error(error.message)
}
export const requestLeave = (tenantId: string, f: { from: string; to: string; kind: 'full' | 'half'; start: string; end: string; reason: string }) =>
  rpc('hr_leave_request', { p_tenant: tenantId, p_from: f.from, p_to: f.kind === 'half' ? f.from : f.to, p_kind: f.kind, p_start: f.start || null, p_end: f.end || null, p_reason: f.reason })
export const decideLeave = (id: string, status: 'approved' | 'rejected', comment: string) => rpc('hr_leave_decide', { p_id: id, p_status: status, p_comment: comment })
export const cancelLeave = (id: string) => rpc('hr_leave_cancel', { p_id: id })

// ---------------- salaries ----------------
export type Salary = {
  id: string
  tenant_id: string
  member_id: string
  month: string
  basic: number
  per_day: number
  total_days: number
  paid_days: number
  present: number
  absent: number
  half_days: number
  late_marks: number
  extra_days: number
  holidays: number
  leaves_taken: number
  paid_leaves_used: number
  leave_left: number
  absent_amt: number
  extra_amt: number
  other_allowances: number
  incentives: number
  deduction: number
  net: number
  remark: string | null
  status: 'pending' | 'paid'
  payment_type: string | null
  payment_remark: string | null
  paid_at: string | null
}
const NUM: (keyof Salary)[] = ['basic', 'per_day', 'total_days', 'paid_days', 'present', 'absent', 'half_days', 'late_marks', 'extra_days', 'holidays', 'leaves_taken', 'paid_leaves_used', 'leave_left', 'absent_amt', 'extra_amt', 'other_allowances', 'incentives', 'deduction', 'net']

export async function listSalaries(tenantId: string, months: string[]): Promise<Salary[]> {
  const { data, error } = await db().from('hr_salaries').select('*').eq('tenant_id', tenantId).in('month', months)
  if (error) throw error
  return ((data ?? []) as Salary[]).map((r) => {
    const o = { ...r } as Record<string, unknown>
    for (const k of NUM) o[k] = Number(o[k] ?? 0)
    return o as unknown as Salary
  })
}

export async function getSalary(id: string): Promise<Salary | null> {
  const { data, error } = await db().from('hr_salaries').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) return null
  const o = { ...data } as Record<string, unknown>
  for (const k of NUM) o[k] = Number(o[k] ?? 0)
  return o as unknown as Salary
}

export async function insertSalaries(rows: Omit<Salary, 'id'>[], by: string | undefined) {
  if (!rows.length) return
  const { error } = await db().from('hr_salaries').insert(rows.map((r) => ({ ...r, created_by: by ?? null })))
  if (error) throw error
}

export async function updateSalary(id: string, patch: Partial<Salary>) {
  const { error } = await db().from('hr_salaries').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

export const PAYMENT_TYPES = ['Bank transfer', 'UPI', 'Cash', 'Cheque']
