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
