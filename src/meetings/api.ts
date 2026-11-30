import { db } from '@/lib/supabase'
import type { MeetingKind, MeetingMode, MeetingRow, MeetingStatus, Reschedule } from './types'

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
}

const clean = (v: string) => v.trim() || null

/** Adds or updates a meeting. A changed date or time on a saved meeting is a reschedule: the old slot is kept in its history. */
export async function saveMeeting(tenantId: string, memberId: string | undefined, existing: MeetingRow | null, input: MeetingInput, reason: string) {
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
  }
  if (!existing) {
    const { error } = await db().from('meetings').insert({ ...row, tenant_id: tenantId, created_by: memberId ?? null })
    if (error) throw error
    return
  }
  const moved =
    existing.meeting_date !== input.meeting_date || existing.start_time.slice(0, 5) !== input.start_time.slice(0, 5) || existing.end_time.slice(0, 5) !== input.end_time.slice(0, 5)
  const reschedules: Reschedule[] = moved
    ? [
        ...(existing.reschedules ?? []),
        { date: existing.meeting_date, start: existing.start_time.slice(0, 5), end: existing.end_time.slice(0, 5), reason: clean(reason), at: new Date().toISOString(), by: memberId ?? null },
      ]
    : existing.reschedules
  const { error } = await db().from('meetings').update({ ...row, reschedules }).eq('id', existing.id)
  if (error) throw error
}

export async function deleteMeeting(id: string) {
  const { error } = await db().from('meetings').delete().eq('id', id)
  if (error) throw error
}

/** Done (with a comment), No-show or Cancelled (with a reason): the note is the meeting's outcome note */
export async function closeMeeting(id: string, status: 'done' | 'no_show' | 'cancelled', note: string) {
  const { error } = await db().from('meetings').update({ status, outcome_note: note.trim() || null }).eq('id', id)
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
