import { db } from '@/lib/supabase'

/** Video Editing: videos given like tasks, points from the final length (point tables per video type), targets. */

export type VeType = { id: string; code: string | null; name: string; sort_order: number; active: boolean }
export type VeSlab = { id: string; type_id: string; effective_from: string; up_to_sec: number; points: number }
export type VeTarget = { id: string; effective_from: string; daily: number; weekly: number; mid_month: number; monthly: number; yearly: number }
export type VePerson = { id: string; name: string; lead: boolean; in_team: boolean; editor: boolean; tracked_before: boolean; status: string }
export type VeMe = { me: string | null; lead: boolean; in_team: boolean; editor: boolean; team_id: string | null; people: VePerson[] }
/** a month's total from before the module (the client's sheet), no videos behind it; member_id null = has left */
export type VePast = { member_id: string | null; person_name: string; month: string; points: number; counted_from: string | null; partial: boolean }
/** someone whose points show: a current editor, or a past one known only from the sheet */
export type VeWho = { key: string; id: string | null; name: string; left: boolean; start: string | null; end: string | null }
export type EditStatus = 'not_started' | 'in_progress' | 'completed'
export type SubStatus = 'pending' | 'submitted' | 'quality_check'
export type ApprStatus = 'pending' | 'approved' | 'revision'
export type Priority = 'high' | 'medium' | 'low'
export type VeVideo = {
  id: string
  tenant_id: string
  task_no: number
  title: string
  project: string | null
  type_id: string
  priority: Priority
  assigned_to: string
  assigned_by: string | null
  assigned_on: string
  deadline: string | null
  assigned_at: string | null
  deadline_at: string | null
  est_sec: number | null
  raw_sec: number | null
  final_sec: number | null
  editing_status: EditStatus
  submission_status: SubStatus
  approval_status: ApprStatus
  done_on: string | null
  submitted_on: string | null
  submitted_at: string | null
  points: number | null
  points_manual: boolean
  notes: string | null
  created_at: string
  updated_at: string
}
export type OffDay = { member_id: string | null; off_day: string; portion: number; reason: string }
export type VeChange = { id: string; video_id: string; task_no: number; title: string; field: string; old_value: string | null; new_value: string | null; changed_by: string | null; changed_at: string }

export const EDIT: Record<EditStatus, { label: string; badge: string }> = {
  not_started: { label: 'Not started', badge: 'badge-muted' },
  in_progress: { label: 'In progress', badge: 'badge-info' },
  completed: { label: 'Completed', badge: 'badge-success' },
}
export const SUB: Record<SubStatus, { label: string; badge: string }> = {
  pending: { label: 'Pending', badge: 'badge-muted' },
  submitted: { label: 'Submitted', badge: 'badge-info' },
  quality_check: { label: 'Quality check', badge: 'badge-warning' },
}
export const APPR: Record<ApprStatus, { label: string; badge: string }> = {
  pending: { label: 'Pending approval', badge: 'badge-muted' },
  approved: { label: 'Approved', badge: 'badge-success' },
  revision: { label: 'Revision required', badge: 'badge-danger' },
}
export const PRIO: Record<Priority, { label: string; badge: string }> = {
  high: { label: 'High', badge: 'badge-danger' },
  medium: { label: 'Medium', badge: 'badge-warning' },
  low: { label: 'Low', badge: 'badge-muted' },
}

// ---- dates (India) ----
export const todayIso = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const d0 = (s: string) => new Date(`${s}T00:00:00`)
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const addDays = (s: string, n: number) => {
  const d = d0(s)
  d.setDate(d.getDate() + n)
  return iso(d)
}
export const fmtDay = (s: string | null | undefined) => (s ? d0(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
export const fmtShort = (s: string) => d0(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
/** Monday to Friday of the week holding the day */
export const weekOf = (s: string) => {
  const dow = (d0(s).getDay() + 6) % 7
  const from = addDays(s, -dow)
  return { from, to: addDays(from, 4) }
}
export const monthOf = (s: string) => {
  const d = d0(s)
  return { from: iso(new Date(d.getFullYear(), d.getMonth(), 1)), to: iso(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }
}
export const midOf = (s: string) => {
  const m = monthOf(s)
  return { from: m.from, to: addDays(m.from, 14) }
}
export const prevMonth = (s: string) => monthOf(addDays(monthOf(s).from, -1))
export const isWeekend = (s: string) => [0, 6].includes(d0(s).getDay())
export const daysBetween = (from: string, to: string) => {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

// ---- durations ----
/** "1:15", "12:30", "1:02:03" or minutes ("15") → seconds; '' → null; bad → NaN */
export function parseDur(v: string): number | null {
  const s = v.trim()
  if (!s) return null
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s) * 60)
  const p = s.split(':')
  if (p.length < 2 || p.length > 3 || p.some((x) => !/^\d+$/.test(x))) return NaN
  const n = p.map(Number)
  if (n.slice(1).some((x) => x > 59)) return NaN
  return p.length === 2 ? n[0] * 60 + n[1] : n[0] * 3600 + n[1] * 60 + n[2]
}
export function fmtDur(sec: number | null | undefined) {
  if (sec == null) return '—'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}
export const pts = (n: number | null | undefined) => (n == null ? '—' : String(Math.round(Number(n) * 10) / 10))

// ---- points: the table version in force on a day; longer than the table = its last value ----
export function versionOn(slabs: VeSlab[], typeId: string, day: string) {
  const own = slabs.filter((s) => s.type_id === typeId)
  const dates = [...new Set(own.map((s) => s.effective_from))].sort()
  const ef = [...dates].reverse().find((d) => d <= day) ?? dates[0]
  return own.filter((s) => s.effective_from === ef).sort((a, b) => a.up_to_sec - b.up_to_sec)
}
export function pointsFor(slabs: VeSlab[], typeId: string, sec: number, day: string) {
  const rows = versionOn(slabs, typeId, day)
  if (!rows.length) return null
  return Number((rows.find((r) => r.up_to_sec >= sec) ?? rows[rows.length - 1]).points)
}
export const targetOn = (targets: VeTarget[], day: string) =>
  [...targets].sort((a, b) => b.effective_from.localeCompare(a.effective_from)).find((t) => t.effective_from <= day) ?? targets[targets.length - 1] ?? null

/**
 * What a target becomes for one editor in a period: target × their working days ÷ the period's weekdays.
 * Weekends never count; holidays (everyone) and approved leave (theirs) take days off (half a day = 0.5).
 */
export function expected(target: number, from: string, to: string, member: string, off: OffDay[], start?: string | null, end?: string | null) {
  const days = daysBetween(from, to).filter((d) => !isWeekend(d))
  if (!days.length) return 0
  // only the days they were with the team (joined / left in the period lowers the target too)
  const active = days.filter((d) => (!start || d >= start) && (!end || d <= end))
  let offN = 0
  for (const d of active) offN += Math.min(1, off.filter((o) => o.off_day === d && (o.member_id === null || o.member_id === member)).reduce((s, o) => s + Number(o.portion), 0))
  return Math.round(((target * (active.length - offN)) / days.length) * 10) / 10
}

/** the yearly target in whole months: the year's target ÷ 12 × the months they were with the team (a joining or leaving month counts in full) */
export function yearTarget(yearly: number, year: string, who: { start: string | null; end: string | null }) {
  let n = 0
  for (let m = 1; m <= 12; m++) {
    const mo = monthOf(`${year}-${String(m).padStart(2, '0')}-01`)
    if ((!who.end || mo.from <= who.end) && (!who.start || mo.to >= who.start)) n++
  }
  return Math.round(((yearly * n) / 12) * 10) / 10
}

/** the sheet's points for someone in a period: a month counts when the whole month is inside it (month and year columns) */
export function pastSum(past: VePast[], who: VeWho, from: string, to: string) {
  return past
    .filter((p) => (who.id ? p.member_id === who.id : p.member_id === null && p.person_name === who.name) && p.month >= from && monthOf(p.month).to <= to)
    .reduce((s, p) => s + p.points, 0)
}

/** current editors (with the day their points start, from the sheet), then the people who left (from the sheet) */
export function whoList(editors: VePerson[], past: VePast[]): VeWho[] {
  const first = (rows: VePast[]) => {
    const r = [...rows].sort((a, b) => a.month.localeCompare(b.month))[0]
    return r ? (r.counted_from ?? r.month) : null
  }
  const now = editors.map((e) => ({ key: e.id, id: e.id, name: e.name, left: false, start: first(past.filter((p) => p.member_id === e.id)), end: null }))
  const gone = [...new Set(past.filter((p) => p.member_id === null).map((p) => p.person_name))].sort().map((name) => {
    const rows = past.filter((p) => p.member_id === null && p.person_name === name)
    const last = [...rows].sort((a, b) => b.month.localeCompare(a.month))[0]
    return { key: `past:${name}`, id: null, name, left: true, start: first(rows), end: monthOf(last.month).to }
  })
  return [...now, ...gone]
}

// past the deadline time (or, for older videos with only a date, past that day)
export const isOverdue = (v: VeVideo, today = todayIso()) =>
  v.editing_status !== 'completed' && (v.deadline_at ? new Date(v.deadline_at).getTime() < Date.now() : !!v.deadline && v.deadline < today)
/** time of day, e.g. 6:30 pm */
export const fmtTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '')

// ---- loads ----
export async function loadVe(tenantId: string, since: string, offFrom: string, offTo: string) {
  // the editors follow the Video Editing team (Team Members → Teams)
  await db().rpc('ve_sync_editors', { p_tenant: tenantId })
  const [me, types, slabs, targets, videos, off, past, settings] = await Promise.all([
    db().rpc('ve_people', { p_tenant: tenantId }),
    db().from('ve_types').select('id, code, name, sort_order, active').eq('tenant_id', tenantId).order('sort_order').order('name'),
    db().from('ve_slabs').select('id, type_id, effective_from, up_to_sec, points').eq('tenant_id', tenantId).order('effective_from').order('up_to_sec'),
    db().from('ve_targets').select('id, effective_from, daily, weekly, mid_month, monthly, yearly').eq('tenant_id', tenantId).order('effective_from'),
    db().rpc('ve_videos_list', { p_tenant: tenantId, p_since: since }),
    db().rpc('ve_offdays', { p_tenant: tenantId, p_from: offFrom, p_to: offTo }),
    db().from('ve_past_points').select('member_id, person_name, month, points, counted_from, partial').eq('tenant_id', tenantId).order('month'),
    db().from('ve_settings').select('started_on').eq('tenant_id', tenantId).maybeSingle(),
  ])
  const err = me.error ?? types.error ?? slabs.error ?? targets.error ?? videos.error ?? off.error
  if (err) throw new Error(err.message)
  return {
    me: me.data as VeMe,
    types: (types.data ?? []) as VeType[],
    slabs: ((slabs.data ?? []) as VeSlab[]).map((s) => ({ ...s, points: Number(s.points) })),
    targets: ((targets.data ?? []) as VeTarget[]).map((t) => ({ ...t, daily: Number(t.daily), weekly: Number(t.weekly), mid_month: Number(t.mid_month), monthly: Number(t.monthly), yearly: Number(t.yearly) })),
    videos: ((videos.data ?? []) as VeVideo[]).map((v) => ({ ...v, points: v.points == null ? null : Number(v.points) })),
    off: (off.data ?? []) as OffDay[],
    past: ((past.data ?? []) as VePast[]).map((p) => ({ ...p, points: Number(p.points) })),
    /** the day points started being tracked in the app (before it: only the sheet's monthly totals) */
    startedOn: ((settings.data as { started_on: string | null } | null)?.started_on ?? null) as string | null,
  }
}
export type VeData = Awaited<ReturnType<typeof loadVe>>

export const FIELD_LABEL: Record<string, string> = {
  title: 'Video name',
  project: 'Project',
  type_id: 'Video type',
  priority: 'Priority',
  assigned_to: 'Editor',
  deadline: 'Deadline',
  est_sec: 'Estimated length',
  raw_sec: 'Raw length',
  final_sec: 'Final length',
  editing_status: 'Editing status',
  submission_status: 'Submission status',
  approval_status: 'Approval status',
  done_on: 'Done on',
  points: 'Points',
  points_manual: 'Points set by hand',
  notes: 'Notes',
  archived_at: 'Deleted',
}
