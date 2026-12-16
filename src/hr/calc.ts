import { type AttRow, type AttSettings, type DayOff, type Person, workedMinutes } from '@/attendance/api'
import { partsOf, perDaySalary, statutoryOf, type HrSettings, type HrStaff, type Leave, type Salary } from './api'

export const monthDays = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)
}
export const monthLabel = (ym: string) => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
export const shiftYm = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** one person's month: what the salary and the summary are worked out from */
export type MonthStats = {
  /** working days in the month (weekly off and holidays left out) */
  totalDays: number
  present: number
  /** absent without approved leave */
  absent: number
  /** of those: a leave was asked but not approved (requested / rejected) */
  absentAsked: number
  half: number
  late: number
  /** worked on a weekly off or holiday */
  extra: number
  holidays: number
  /** approved leave days (½ for a half-day leave) */
  leave: number
}

/** every day from one date to another (YYYY-MM-DD) */
export function daysBetween(from: string, to: string) {
  const out: string[] = []
  const d = new Date(`${from}T00:00:00`)
  const end = new Date(`${to}T00:00:00`)
  while (d <= end && out.length < 3700) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
    d.setDate(d.getDate() + 1)
  }
  return out
}

export function monthStats(ym: string, today: string, person: Person, rows: AttRow[], offs: DayOff[], leaves: Leave[], s: AttSettings): MonthStats {
  return rangeStats(monthDays(ym), today, person, rows, offs, leaves, s)
}

/** one person's numbers over any days (Monthly summary with a date range) */
export function rangeStats(days: string[], today: string, person: Person, rows: AttRow[], offs: DayOff[], leaves: Leave[], s: AttSettings): MonthStats {
  const st: MonthStats = { totalDays: 0, present: 0, absent: 0, absentAsked: 0, half: 0, late: 0, extra: 0, holidays: 0, leave: 0 }
  const weeklyOff = person.weekly_off.length ? person.weekly_off : s.weekly_off
  for (const d of days) {
    const r = rows.find((x) => x.member_id === person.id && x.work_date === d)
    const worked = !!r?.check_in
    const holiday = offs.find((o) => o.kind === 'holiday' && o.from <= d && o.to >= d && (!o.members.length || o.members.includes(person.id)))
    const off = weeklyOff.includes(new Date(`${d}T00:00:00`).getDay())
    if (holiday || off) {
      if (holiday) st.holidays++
      if (worked) st.extra++
      continue
    }
    st.totalDays++
    if (d > today) continue
    const leave = offs.find((o) => o.kind === 'leave' && o.from <= d && o.to >= d && o.members.includes(person.id))
    if (leave) {
      if (leave.half) {
        st.leave += 0.5
        if (worked) st.present += 0.5
        else st.absent += 0.5
      } else if (worked) st.present += 1
      else st.leave += 1
      continue
    }
    if (worked) {
      if (r?.check_out && workedMinutes(r) < s.half_day_hours * 60) {
        st.half++
        st.present += 0.5
      } else st.present += 1
      if (r?.is_late) st.late++
      continue
    }
    st.absent += 1
    if (leaves.some((l) => l.member_id === person.id && (l.status === 'requested' || l.status === 'rejected') && l.from_date <= d && l.to_date >= d)) st.absentAsked += 1
  }
  return st
}

const r2 = (n: number) => Math.round(n * 100) / 100

/** a month's salary from the attendance (what Generate saves; Edit can change allowances, incentives, deduction) */
export function computeSalary(
  ym: string,
  person: Person,
  basic: number,
  st: MonthStats,
  s: AttSettings,
  hr: HrSettings,
  prevLeft: number,
  extra: { other_allowances?: number; incentives?: number; deduction?: number } = {},
  /** for the split: their TDS and CTC */
  staff: HrStaff | null = null,
): Omit<Salary, 'id' | 'tenant_id' | 'member_id' | 'month' | 'remark' | 'status' | 'payment_type' | 'payment_remark' | 'paid_at'> {
  const weeklyOff = person.weekly_off.length ? person.weekly_off : s.weekly_off
  const perDay = perDaySalary(basic, ym, weeklyOff, hr.per_day_basis)
  const available = hr.paid_leaves_per_month + (hr.carry_forward_leaves ? prevLeft : 0)
  const paidUsed = Math.min(st.leave, available)
  const unpaidLeave = st.leave - paidUsed
  const lateCut = hr.late_marks_per_half_day ? Math.floor(st.late / hr.late_marks_per_half_day) * 0.5 : 0
  const cutDays = st.absent + unpaidLeave + st.half * 0.5 + lateCut
  const absentAmt = r2(cutDays * perDay)
  const extraAmt = hr.extra_day_pay === 'per_day' ? r2(st.extra * perDay) : 0
  const other = extra.other_allowances ?? 0
  const inc = extra.incentives ?? 0
  const ded = extra.deduction ?? 0
  // split salaries (HR settings): the month's earned gross in parts, PF / ESIC / PT / TDS taken off
  const parts = hr.pay_structure ? partsOf(basic - absentAmt, hr.pay_structure, staff, basic) : null
  const statutory = statutoryOf(parts)
  return {
    basic,
    per_day: perDay,
    total_days: st.totalDays,
    paid_days: Math.max(0, st.totalDays - cutDays),
    present: st.present,
    absent: cutDays,
    half_days: st.half,
    late_marks: st.late,
    extra_days: st.extra,
    holidays: st.holidays,
    leaves_taken: st.absent + st.leave + st.half * 0.5,
    paid_leaves_used: paidUsed,
    leave_left: Math.max(0, available - paidUsed),
    absent_amt: absentAmt,
    extra_amt: extraAmt,
    other_allowances: other,
    incentives: inc,
    deduction: ded,
    statutory,
    parts,
    net: r2(basic - absentAmt + extraAmt + other + inc - ded - statutory),
  }
}

/** net from a saved row's amounts (after Edit) */
export const netOf = (r: Pick<Salary, 'basic' | 'absent_amt' | 'extra_amt' | 'other_allowances' | 'incentives' | 'deduction'> & { statutory?: number }) =>
  r2(r.basic - r.absent_amt + r.extra_amt + r.other_allowances + r.incentives - r.deduction - (r.statutory ?? 0))
