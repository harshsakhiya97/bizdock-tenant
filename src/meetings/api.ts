import { db } from '@/lib/supabase'
import type { MeetingKind, MeetingMode, MeetingRow, MeetingStatus, RegQuestion, Reschedule } from './types'

export async function listMeetings(tenantId: string, f: { leadId?: string } = {}): Promise<MeetingRow[]> {
  let q = db().from('meetings').select('*').eq('tenant_id', tenantId)
  if (f.leadId) q = q.eq('lead_id', f.leadId)
  const { data, error } = await q.order('meeting_date', { ascending: false }).order('start_time')
  if (error) throw error
  return (data ?? []) as MeetingRow[]
}

export type MeetingInput = {
  kind: MeetingKind
  title: string
  agenda: string
  lead_id: string
  business_id: string
  sub_business_id: string | null
  meeting_date: string
  start_time: string
  end_time: string
  mode: MeetingMode
  link: string
  location: string
  status: MeetingStatus
  outcome_note: string
  /** the team members, in order */
  members: string[]
  /** '' = no Zoom (a pasted link) */
  zoom_account_id: string
  /** Zoom's own registration form before joining */
  needs_registration: boolean
  /** its questions (Zoom asks first name and email itself) */
  reg_questions: RegQuestion[]
  /** a new meeting: once, or every week on these weekdays (0 = Sun … 6 = Sat) until a date */
  recurring: boolean
  repeat_days: number[]
  repeat_until: string
  /** Create short link: <app>/<name> opens the meeting until it's over (a repeating one: its last session) */
  short_link: boolean
  short_slug: string
}

/** the most sessions in one series (Zoom's limit for a recurring meeting is 50) */
export const MAX_SESSIONS = 50
/** the session dates: from the first date, every week on the picked weekdays, until the end date */
export function sessionDates(first: string, days: number[], until: string): string[] {
  const out: string[] = []
  if (!first || !until || !days.length) return out
  const d = new Date(`${first}T00:00:00`)
  const end = new Date(`${until}T00:00:00`)
  while (d <= end && out.length < MAX_SESSIONS) {
    if (days.includes(d.getDay())) out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
    d.setDate(d.getDate() + 1)
  }
  return out
}
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const clean = (v: string) => v.trim() || null

/** Adds or updates a meeting. A changed date or time on a saved meeting is a reschedule: the old slot is kept in its history. */
export async function saveMeeting(tenantId: string, memberId: string | undefined, existing: MeetingRow | null, input: MeetingInput, reason: string, scope: 'one' | 'series' = 'one') {
  const team = input.kind === 'team'
  const row = {
    kind: input.kind,
    // team meetings must have one; a lead meeting may (it becomes the Zoom meeting's name)
    title: clean(input.title),
    agenda: clean(input.agenda),
    lead_id: team ? null : input.lead_id,
    business_id: team ? null : input.business_id,
    sub_business_id: team ? null : input.sub_business_id,
    meeting_date: input.meeting_date,
    start_time: input.start_time,
    end_time: input.end_time,
    mode: input.mode,
    link: input.mode === 'online' ? clean(input.link) : null,
    location: input.mode === 'in_person' ? clean(input.location) : null,
    status: input.status,
    outcome_note: clean(input.outcome_note),
    members: input.members,
    assigned_to: input.members[0] ?? null,
    zoom_account_id: input.mode === 'online' ? input.zoom_account_id || null : null,
    needs_registration: input.mode === 'online' && !!input.zoom_account_id && input.needs_registration,
    reg_questions:
      input.mode === 'online' && !!input.zoom_account_id && input.needs_registration
        ? input.reg_questions
            .filter((q) => q.title.trim())
            .map((q) => {
              const own = !q.field || q.field === 'other'
              return { field: own ? 'other' : q.field, title: q.title.trim(), type: own ? q.type : 'short', required: q.required, answers: own && q.type === 'single' ? q.answers.map((a) => a.trim()).filter(Boolean) : [] }
            })
        : [],
    short_slug: input.mode === 'online' && input.short_link ? input.short_slug.trim().toLowerCase() || null : null,
  }
  if (!existing) {
    // recurring: one row per session, sharing a series id (one Zoom recurring meeting for all of them)
    const dates = input.recurring ? sessionDates(input.meeting_date, input.repeat_days, input.repeat_until) : [input.meeting_date]
    const series = input.recurring && dates.length > 0 ? crypto.randomUUID() : null
    const rows = dates.map((d) => ({
      ...row,
      meeting_date: d,
      series_id: series,
      repeat_days: series ? input.repeat_days : null,
      repeat_until: series ? input.repeat_until || null : null,
      tenant_id: tenantId,
      created_by: memberId ?? null,
    }))
    const { data, error } = await db().from('meetings').insert(rows).select('id, meeting_date')
    if (error) throw error
    // the first session's id (its Zoom meeting is waited for after saving)
    const first = ((data ?? []) as { id: string; meeting_date: string }[]).sort((x, y) => x.meeting_date.localeCompare(y.meeting_date))[0]
    return { n: rows.length, id: first?.id ?? null }
  }
  const moved =
    existing.meeting_date !== input.meeting_date || existing.start_time.slice(0, 5) !== input.start_time.slice(0, 5) || existing.end_time.slice(0, 5) !== input.end_time.slice(0, 5)
  const reschedules: Reschedule[] = moved
    ? [
        ...(existing.reschedules ?? []),
        { date: existing.meeting_date, start: existing.start_time.slice(0, 5), end: existing.end_time.slice(0, 5), reason: clean(reason), at: new Date().toISOString(), by: memberId ?? null },
      ]
    : existing.reschedules
  if (scope === 'series' && existing.series_id) {
    // this session and the later ones of its series (their own dates, times and outcomes stay)
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { meeting_date, start_time, end_time, status, outcome_note, ...shared } = row
    const { error: e2 } = await db()
      .from('meetings')
      .update(shared)
      .eq('series_id', existing.series_id)
      .gte('meeting_date', existing.meeting_date)
      .eq('status', 'scheduled')
      .neq('id', existing.id)
    if (e2) throw e2
  }
  const { error } = await db().from('meetings').update({ ...row, reschedules }).eq('id', existing.id)
  if (error) throw error
  // one short link for the whole series: the other sessions get the same name
  if (existing.series_id && (existing.short_slug ?? null) !== row.short_slug) {
    const { error: e3 } = await db().from('meetings').update({ short_slug: row.short_slug }).eq('series_id', existing.series_id).neq('id', existing.id)
    if (e3) throw e3
  }
  return { n: 1, id: existing.id }
}

export type ZoomMade = { zoom_meeting_id: string | null; link: string | null; zoom_password: string | null; zoom_registration_url: string | null; zoom_error: string | null }
/** a new meeting's Zoom meeting is made on the server: wait for it (or Zoom's error), checking every 2 seconds; null = still not there */
export async function waitForZoom(meetingId: string, maxMs = 60_000): Promise<ZoomMade | null> {
  const until = Date.now() + maxMs
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 2000))
    const { data } = await db().from('meetings').select('zoom_meeting_id, link, zoom_password, zoom_registration_url, zoom_error').eq('id', meetingId).maybeSingle()
    const r = data as ZoomMade | null
    if (r && (r.zoom_meeting_id || r.zoom_error)) return r
  }
  return null
}

/** this session, or it and the later ones of its series */
export type SeriesScope = 'one' | 'series'

/** delete one session, or every session of the series not held yet (done / no-show ones stay, with their attendance and recordings) */
export async function deleteMeeting(m: Pick<MeetingRow, 'id' | 'series_id' | 'meeting_date'>, scope: 'one' | 'all' = 'one') {
  const q = scope === 'all' && m.series_id ? db().from('meetings').delete().eq('series_id', m.series_id).in('status', ['scheduled', 'cancelled']) : db().from('meetings').delete().eq('id', m.id)
  const { error } = await q
  if (error) throw error
}

/** Done (with a comment), No-show or Cancelled (with a reason): the note is the meeting's outcome note; a series can cancel its later sessions too */
export async function closeMeeting(m: Pick<MeetingRow, 'id' | 'series_id' | 'meeting_date'>, status: 'done' | 'no_show' | 'cancelled', note: string, scope: SeriesScope = 'one') {
  const patch = { status, outcome_note: note.trim() || null }
  const q =
    scope === 'series' && m.series_id && status === 'cancelled'
      ? db().from('meetings').update(patch).eq('series_id', m.series_id).gte('meeting_date', m.meeting_date).eq('status', 'scheduled')
      : db().from('meetings').update(patch).eq('id', m.id)
  const { error } = await q
  if (error) throw error
}

/** Reschedule: the same meeting moves to a new date and time (same guest, team member and Zoom — its Zoom meeting moves too); the old slot and the reason go in its history */
export async function rescheduleMeeting(m: MeetingRow, memberId: string | undefined, date: string, start: string, end: string, reason: string) {
  const reschedules: Reschedule[] = [
    ...(m.reschedules ?? []),
    { date: m.meeting_date, start: m.start_time.slice(0, 5), end: m.end_time.slice(0, 5), reason: reason.trim() || null, at: new Date().toISOString(), by: memberId ?? null },
  ]
  const { error } = await db().from('meetings').update({ meeting_date: date, start_time: start, end_time: end, status: 'scheduled', reschedules }).eq('id', m.id)
  if (error) throw error
}

export type Busy = { member_id: string; start_time: string; end_time: string; label: string }
/** who is busy at that time: their meetings (other than this one) and booking-calendar slots */
export async function meetingBusy(tenantId: string, date: string, start: string, end: string, except?: string | null): Promise<Busy[]> {
  const { data, error } = await db().rpc('meeting_busy', { p_tenant: tenantId, p_date: date, p_start: start, p_end: end, p_except: except ?? null })
  if (error) throw error
  return (data ?? []) as Busy[]
}

/** a Studio visit lasts 15 minutes */
export const STUDIO_VISIT_MINUTES = 15
/** "14:30" + 15 minutes → "14:45" (kept within the day) */
const plusMinutes = (t: string, m: number) => {
  const total = Math.min(23 * 60 + 59, Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) + m)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/**
 * Books a Studio visit (Studio Rental, from a follow-up's "Will visit the studio" tick): an in-person lead meeting of
 * 15 minutes for the member who logged the follow-up — no link, no Zoom; it shows in Meetings / the calendar, where it
 * is marked Done / No-show or rescheduled like any meeting.
 */
export async function createStudioVisit(
  tenantId: string,
  memberId: string,
  lead: { id: string; business_id: string | null; sub_business_id: string | null },
  date: string,
  start: string,
) {
  const { error } = await db()
    .from('meetings')
    .insert({
      tenant_id: tenantId,
      kind: 'lead',
      purpose: 'studio_visit',
      // the drawer and the calendar add the lead's name: "Studio visit · <lead>"
      title: 'Studio visit',
      lead_id: lead.id,
      business_id: lead.business_id,
      sub_business_id: lead.sub_business_id,
      meeting_date: date,
      start_time: start,
      end_time: plusMinutes(start, STUDIO_VISIT_MINUTES),
      mode: 'in_person',
      location: 'Studio',
      status: 'scheduled',
      members: [memberId],
      assigned_to: memberId,
      created_by: memberId,
    })
  if (error) throw error
}

/** each lead's Studio visits: booked (planned, not cancelled), done, no-show */
export type StudioVisitFacts = { planned: boolean; done: boolean; noshow: boolean; /** the latest visit (by date): its date, start time and status */ on: string; at: string; status: string }
export async function listStudioVisits(tenantId: string): Promise<Map<string, StudioVisitFacts>> {
  const out = new Map<string, StudioVisitFacts>()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db()
      .from('meetings')
      .select('lead_id, status, meeting_date, start_time')
      .eq('tenant_id', tenantId)
      .eq('purpose', 'studio_visit')
      .neq('status', 'cancelled')
      .not('lead_id', 'is', null)
      .range(from, from + 999)
    if (error) throw error
    const rows = (data ?? []) as { lead_id: string; status: string; meeting_date: string; start_time: string }[]
    for (const r of rows) {
      const f = out.get(r.lead_id) ?? { planned: false, done: false, noshow: false, on: '', at: '', status: '' }
      f.planned = true
      if (`${r.meeting_date} ${r.start_time}` > `${f.on} ${f.at}`) Object.assign(f, { on: r.meeting_date, at: r.start_time, status: r.status })
      if (r.status === 'done') f.done = true
      if (r.status === 'no_show') f.noshow = true
      out.set(r.lead_id, f)
    }
    if (rows.length < 1000) return out
  }
}

/** Create short link: is this name free? (webinar links and other meetings not over yet use the same names) */
export async function meetingLinkTaken(tenantId: string, slug: string, exceptId: string | null, exceptSeries: string | null) {
  const { data, error } = await db().rpc('meeting_link_taken', { p_tenant: tenantId, p_slug: slug, p_except_id: exceptId, p_except_series: exceptSeries })
  if (error) return null
  return !!data
}
