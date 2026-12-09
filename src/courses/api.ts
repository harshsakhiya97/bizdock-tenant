import { db } from '@/lib/supabase'

/** a card on the Dashboard: a major course (every batch / season of it) or one course */
export type CourseItem = { group: string } | { course: string }
export type ItemStat = { idx: number; kind: 'group' | 'course'; key: string; label: string; courses: number; students: number; leads: number; revenue: number }
export type GroupStudent = {
  lead_id: string
  first_name: string
  last_name: string | null
  phone: string | null
  email: string | null
  city: string | null
  courses: string
  purchases: number
  paid: number
  first_date: string
  last_date: string
  /** when they last bought (date and time) */
  last_bought_at?: string | null
}
export type GroupLead = {
  lead_id: string
  first_name: string
  last_name: string | null
  phone: string | null
  email: string | null
  city: string | null
  course: string
  tries: number
  last_at: string
  amount: number | null
  currency: string | null
  /** the amount in rupees (a dollar / euro try at that day's rate) */
  amount_inr?: number | null
}
export type Kind = 'students' | 'leads'

/** the counts per card, for these dates (IST days, '' = no limit); items null = every major course */
export async function itemStats(tenantId: string, items: CourseItem[] | null, from: string, to: string): Promise<ItemStat[]> {
  const { data, error } = await db().rpc('course_items_stats', { p_tenant: tenantId, p_items: items, p_from: from || null, p_to: to || null })
  if (error) throw new Error(error.message)
  return (data ?? []) as ItemStat[]
}

/** a major course's (or one course's) students or leads */
export async function groupPeople<T = GroupStudent | GroupLead>(
  tenantId: string,
  target: CourseItem,
  kind: Kind,
  q: string,
  limit: number,
  offset: number,
  from: string,
  to: string,
) {
  const { data, error } = await db().rpc('course_group_people', {
    p_tenant: tenantId,
    p_group: 'group' in target ? target.group : null,
    p_course: 'course' in target ? target.course : null,
    p_kind: kind,
    p_q: q || null,
    p_limit: limit,
    p_offset: offset,
    p_from: from || null,
    p_to: to || null,
  })
  if (error) throw new Error(error.message)
  const d = (data ?? { total: 0, rows: [] }) as { total: number; rows: T[] }
  return { total: Number(d.total ?? 0), rows: d.rows ?? [] }
}

/** this person's own card list (null = not set: every major course) */
export async function myCourseList(memberId: string): Promise<CourseItem[] | null> {
  const { data, error } = await db().from('member_prefs').select('prefs').eq('member_id', memberId).maybeSingle()
  if (error) throw new Error(error.message)
  const v = (data?.prefs as { dash_courses?: CourseItem[] } | undefined)?.dash_courses
  return Array.isArray(v) ? v : null
}
export async function saveMyCourseList(tenantId: string, memberId: string, items: CourseItem[] | null) {
  const { data } = await db().from('member_prefs').select('prefs').eq('member_id', memberId).maybeSingle()
  const prefs = { ...((data?.prefs as Record<string, unknown>) ?? {}) }
  if (items) prefs.dash_courses = items
  else delete prefs.dash_courses
  const { error } = await db().from('member_prefs').upsert({ member_id: memberId, tenant_id: tenantId, prefs, updated_at: new Date().toISOString() })
  if (error) throw new Error(error.message)
}

export const itemKey = (i: CourseItem) => ('group' in i ? `g:${i.group}` : `c:${i.course}`)
/** the course page's address for a card */
export const itemHref = (i: CourseItem, q: Record<string, string>) =>
  'group' in i ? `/major-courses/${encodeURIComponent(i.group)}?${new URLSearchParams(q)}` : `/major-courses/course?${new URLSearchParams({ ...q, course: i.course })}`
