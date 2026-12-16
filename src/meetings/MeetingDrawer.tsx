import { useEffect, useMemo, useState } from 'react'
import { Ban, CalendarCheck, CalendarClock, Check, CircleCheck, Copy, History, Trash2, UserX } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { useBusiness } from '@/business/useBusiness'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { ConfirmModal } from '@/components/ui'
import { FormSection, Hint, Label, Select, TextArea, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { clock, fmtDay, minutesOf } from '@/components/SlotCalendar'
import { callCategoriesFor, fullName, useCategoriesVersion } from '@/leads/labels'
import { setLeadCategory } from '@/leads/CategorySelect'
import type { LeadRow, MemberOption, Temperature } from '@/leads/types'
import { useTenant } from '@/tenant/useTenant'
import { listZoomOptions, type ZoomOption } from '@/zoom/api'
import { RecordingPanel } from '@/zoom/RecordingPanel'
import { ZoomPanel, zoomInviteText, zoomJoinLink } from '@/zoom/ZoomPanel'
import { shortBase } from '@/workflows/api'
import { slugify } from '@/webinars/api'
import { cn } from '@/lib/cn'
import { closeMeeting, deleteMeeting, MAX_SESSIONS, meetingBusy, meetingLinkTaken, rescheduleMeeting, saveMeeting, sessionDates, WEEKDAYS, type Busy, type MeetingInput, type SeriesScope } from './api'
import { afterZoomSave, InviteToCopy, zoomResultError } from './afterZoom'
import { MemberPicker } from './MemberPicker'
import { ZoomBusyNote } from './ZoomBusyNote'
import { RegQuestions } from './RegQuestions'
import { KIND_LABEL, MEETING_STATUS, MODE_LABEL, type MeetingKind, type MeetingMode, type MeetingRow, type RegQuestion } from './types'

const hm = (t: string | null | undefined) => (t ? t.slice(0, 5) : '')
/** today / now on this device (local time) */
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const nowHm = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/**
 * Schedule / edit a meeting: with a lead, or a team (internal, company-level) meeting; with one or more team members,
 * each shown as available or busy at that time. An upcoming meeting has three buttons: Done (a comment; a lead meeting
 * can change the lead's category), Reschedule (a reason and the new date and time: the same meeting moves, Zoom too,
 * the old slot stays in its history) and No-show (lead) / Cancelled (team), with a reason. Meetings never change the lead's stage.
 */
export type MeetingAction = 'done' | 'reschedule' | 'no_show' | 'cancelled'


/** "Meeting · <title> · <guest>", without the guest's name twice when the title already has it ("Meeting with Aashish shah") */
function meetingTitle(title: string | null | undefined, guest: string) {
  const t = String(title ?? '').trim()
  const g = guest.trim()
  const parts = [t, g && !t.toLowerCase().includes(g.toLowerCase()) ? g : ''].filter(Boolean)
  return ['Meeting', ...parts].join(' · ')
}

export function MeetingDrawer({
  meeting,
  initialAction,
  defaults,
  lead,
  leads,
  members = [],
  onClose,
  onSaved,
  onBook,
  onWebinar,
  initialKind,
}: {
  meeting: MeetingRow | null
  /** open with Done / Reschedule / No-show already picked */
  initialAction?: MeetingAction
  defaults?: { date?: string; start?: string; end?: string }
  /** fixed guest (lead page) */
  lead?: LeadRow | null
  /** leads to pick from (calendar) */
  leads: LeadRow[]
  /** names for the reschedule history */
  members?: MemberOption[]
  onClose: () => void
  onSaved: (msg: string) => void
  /** qualified: book the podcast for this guest */
  onBook?: (lead: LeadRow) => void
  /** My Calendar: the third option, Webinar (opens the webinar setup with the same date and time) */
  onWebinar?: (d: { date: string; start: string; end: string }) => void
  /** a new one: Lead or Team (internal) picked first */
  initialKind?: MeetingKind
}) {
  const tenant = useTenant()
  const { can, membership } = useAuth()
  const { sub } = useBusiness()
  const me = membership?.id
  const mine = !!meeting && !!me && (meeting.members.includes(me) || meeting.created_by === me)
  // anyone can add one; a meeting can be changed by its members and who added it (or with the Meetings permissions)
  const canEdit = meeting ? mine || (meeting.kind === 'lead' && can('meetings', 'edit')) : true
  const canDelete = !!meeting && ((!!me && meeting.created_by === me) || can('meetings', 'delete'))
  const [f, setF] = useState<MeetingInput>(() => ({
    kind: meeting?.kind ?? initialKind ?? 'lead',
    // a lead meeting starts as "Meeting with <lead>" (changeable)
    title: meeting?.title ?? (meeting?.kind !== 'team' && (initialKind ?? 'lead') !== 'team' && lead ? `Meeting with ${fullName(lead)}` : ''),
    agenda: meeting?.agenda ?? '',
    lead_id: meeting?.lead_id ?? lead?.id ?? '',
    business_id: meeting?.business_id ?? lead?.business_id ?? '',
    sub_business_id: meeting?.sub_business_id ?? lead?.sub_business_id ?? sub?.id ?? null,
    meeting_date: meeting?.meeting_date ?? defaults?.date ?? today(),
    start_time: hm(meeting?.start_time) || defaults?.start || '11:00',
    end_time: hm(meeting?.end_time) || defaults?.end || '11:30',
    mode: meeting?.mode ?? 'online',
    link: meeting?.link ?? '',
    location: meeting?.location ?? '',
    status: meeting?.status ?? 'scheduled',
    outcome_note: meeting?.outcome_note ?? '',
    members: meeting ? (meeting.members ?? []) : me ? [me] : [],
    zoom_account_id: meeting ? (meeting.zoom_account_id ?? '') : '',
    needs_registration: meeting?.needs_registration ?? false,
    reg_questions: meeting?.reg_questions ?? [],
    recurring: false,
    repeat_days: meeting?.repeat_days ?? [],
    repeat_until: meeting?.repeat_until ?? '',
    short_link: !!meeting?.short_slug,
    short_slug: meeting?.short_slug ?? '',
  }))
  // a session of a recurring meeting: changes to this one, or to it and the later ones (as for a webinar series)
  const [scope, setScope] = useState<SeriesScope>('one')
  const dates = !meeting && f.recurring ? sessionDates(f.meeting_date, f.repeat_days, f.repeat_until) : []
  // Zoom accounts; a new meeting starts on the default one
  const [zooms, setZooms] = useState<ZoomOption[]>([])
  useEffect(() => {
    void listZoomOptions(tenant.id).then((z) => {
      setZooms(z)
      if (!meeting && z.length) setF((p) => (p.zoom_account_id ? p : { ...p, zoom_account_id: (z.find((x) => x.is_default) ?? z[0]).id }))
    }, () => setZooms([]))
  }, [tenant.id, meeting])
  // an imported Zoom recording's meeting: its Zoom account only copies the files, nothing is made on Zoom
  const imported = !!meeting?.zoom_import
  // its Zoom meeting ID (from "Zoom meeting 82320530268") and share-link key: that ID + day + start time
  const importedZoomId = imported ? (meeting?.agenda?.match(/Zoom meeting (\d+)/)?.[1] ?? null) : null
  const importedKey = importedZoomId && meeting ? `${importedZoomId}-${meeting.meeting_date.replace(/-/g, '')}-${meeting.start_time.slice(0, 5).replace(':', '')}` : undefined
  const onZoom = f.mode === 'online' && !!f.zoom_account_id && !imported
  // a done meeting opens short (2–3 lines on top, then its recording); Edit details shows the whole form
  const [expand, setExpand] = useState(false)
  const brief = !!meeting && (imported || (meeting.status === 'done' && !expand))
  const team = f.kind === 'team'
  // who is busy at the meeting's time
  const [busyList, setBusyList] = useState<Busy[] | null>(null)
  const [checking, setChecking] = useState(false)
  useEffect(() => {
    if (!f.meeting_date || !f.start_time || !f.end_time || minutesOf(f.end_time) <= minutesOf(f.start_time)) return setBusyList(null)
    let live = true
    setChecking(true)
    const t = setTimeout(() => {
      meetingBusy(tenant.id, f.meeting_date, f.start_time, f.end_time, meeting?.id)
        .then((b) => live && setBusyList(b), () => live && setBusyList(null))
        .finally(() => live && setChecking(false))
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [tenant.id, f.meeting_date, f.start_time, f.end_time, meeting?.id])
  const set = <K extends keyof MeetingInput>(k: K, v: MeetingInput[K]) => setF((p) => ({ ...p, [k]: v }))
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  // delete a session of a recurring meeting: only this one, or all of them (as for a webinar)
  const [delScope, setDelScope] = useState<'one' | 'all'>('one')
  const [confirmCancel, setConfirmCancel] = useState(false)
  // the upcoming meeting's action: Done / Reschedule / No-show
  const [act, setAct] = useState<'' | MeetingAction>(meeting?.status === 'scheduled' ? (initialAction ?? '') : '')
  const [note, setNote] = useState('')
  const [cat, setCat] = useState<Temperature | ''>('')
  const [nd, setNd] = useState({ date: '', start: hm(meeting?.start_time), end: hm(meeting?.end_time) })
  const upcoming = meeting?.status === 'scheduled'
  // Done on a lead meeting: the lead's category (its own, unless New, until changed here)
  const leadCat = (): Temperature | '' => (guest?.temperature && guest.temperature !== 'new' ? guest.temperature : '')
  function pickAct(a: '' | MeetingAction) {
    setAct(a)
    setError(null)
    setNote('')
    setCat('')
    if (a === 'reschedule' && meeting) setNd({ date: '', start: hm(meeting.start_time), end: hm(meeting.end_time) })
  }
  async function runAct(sure = false) {
    if (!meeting || !act) return
    const name = team ? f.title || 'the team meeting' : guest ? fullName(guest) : 'the guest'
    if (act === 'reschedule') {
      if (!reason.trim()) return setError('Write why it’s rescheduled.')
      if (!nd.date || !nd.start || !nd.end) return setError('Pick the new date and time.')
      if (minutesOf(nd.end) <= minutesOf(nd.start)) return setError('End time must be after the start time.')
      if (nd.date < today() || (nd.date === today() && nd.start < nowHm())) return setError('Pick a date and time that hasn’t passed yet.')
    } else if (!note.trim()) return setError(act === 'done' ? (team ? 'Write the comments / description of the meeting.' : 'Write a comment about the meeting.') : 'Write the reason.')
    if (act === 'done' && !team && guest && !(cat || leadCat())) return setError('Pick the lead category.')
    // cancelling removes its Zoom meeting: asked once more
    if (act === 'cancelled' && !sure) return setConfirmCancel(true)
    setConfirmCancel(false)
    setBusy(true)
    setError(null)
    try {
      if (act === 'reschedule') {
        await rescheduleMeeting(meeting, membership?.id, nd.date, nd.start, nd.end, reason)
        onSaved(`${team ? `Team meeting “${name}”` : `Meeting with ${name}`} rescheduled to ${fmtDay(nd.date, { day: 'numeric', month: 'short' })}, ${clock(nd.start)}.${meeting.zoom_meeting_id ? ' Its Zoom meeting moves too.' : ''}`)
      } else {
        await closeMeeting(meeting, act, note, scope)
        const nextCat = cat || leadCat()
        if (!team && act === 'done' && nextCat && guest && nextCat !== guest.temperature) await setLeadCategory(tenant.id, membership?.id, guest.id, nextCat)
        onSaved(
          act === 'done'
            ? `${team ? `Team meeting “${name}”` : `Meeting with ${name}`} marked done.`
            : act === 'cancelled'
              ? `${team ? `Team meeting “${name}”` : `Meeting with ${name}`} cancelled.${meeting.zoom_meeting_id ? ' Its Zoom meeting is deleted.' : ''}`
              : `${name} marked no-show.`,
        )
      }
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const guest = leads.find((l) => l.id === f.lead_id) ?? lead ?? null
  // Create short link: <app>/<name>; the name follows the title until it's typed
  const [slugTyped, setSlugTyped] = useState(!!meeting?.short_slug)
  const slug = slugify(slugTyped ? f.short_slug : f.title.trim() || (guest ? `meeting-with-${fullName(guest)}` : ''))
  const [slugCheck, setSlugCheck] = useState<{ v: string; s: 'ok' | 'taken' } | null>(null)
  const slugSaved = !!meeting?.short_slug && slug === meeting.short_slug
  useEffect(() => {
    if (!f.short_link || slugSaved || slug.length < 3) return
    let live = true
    const t = window.setTimeout(() => {
      void meetingLinkTaken(tenant.id, slug, meeting?.id ?? null, meeting?.series_id ?? null).then((taken) => {
        if (live && taken !== null) setSlugCheck({ v: slug, s: taken ? 'taken' : 'ok' })
      })
    }, 400)
    return () => {
      live = false
      window.clearTimeout(t)
    }
  }, [f.short_link, slug, slugSaved, tenant.id, meeting?.id, meeting?.series_id])
  const slugState = !f.short_link || slugSaved ? 'idle' : slug.length < 3 ? 'short' : slugCheck?.v === slug ? slugCheck.s : 'checking'
  const [slugCopied, setSlugCopied] = useState(false)
  const doneCat = cat || leadCat()
  useCategoriesVersion()
  const options = useMemo(() => leads.filter((l) => !l.is_archived).map((l) => ({ value: l.id, label: `${fullName(l)} · ${l.phone}` })), [leads])
  const moved =
    !!meeting && (meeting.meeting_date !== f.meeting_date || hm(meeting.start_time) !== f.start_time || hm(meeting.end_time) !== f.end_time)
  const history = meeting?.reschedules ?? []
  const who = (id: string | null) => (id && members.find((m) => m.id === id)?.name) || null

  function pickLead(id: string | null) {
    const l = leads.find((x) => x.id === id)
    setF((p) => {
      // the title follows the lead while it's still empty or the default "Meeting with …"
      const was = leads.find((x) => x.id === p.lead_id)
      const auto = !p.title.trim() || (was && p.title === `Meeting with ${fullName(was)}`)
      return { ...p, lead_id: l?.id ?? '', business_id: l?.business_id ?? '', sub_business_id: l?.sub_business_id ?? sub?.id ?? null, title: auto && l ? `Meeting with ${fullName(l)}` : p.title }
    })
  }
  // an older lead meeting saved without a title: show the default
  useEffect(() => {
    if (meeting && meeting.kind !== 'team' && !meeting.title && guest) setF((p) => (p.title ? p : { ...p, title: `Meeting with ${fullName(guest)}` }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guest?.id])

  // a new Zoom meeting: the panel stays open until it's made on Zoom
  const [zoomWait, setZoomWait] = useState(false)
  // saved, but Zoom failed / is slow, or the invite to copy by hand: only Close (with this message) is left
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [inviteText, setInviteText] = useState<string | null>(null)

  async function save(copy = false) {
    if (!f.title.trim()) return setError('Write the meeting’s title.')
    if (!team && (!f.lead_id || !f.business_id)) return setError('Pick the lead.')
    if (!f.members.length) return setError('Pick at least one team member.')
    if (!f.meeting_date) return setError('Pick the date.')
    if (f.needs_registration && f.mode === 'online' && f.zoom_account_id) {
      const own = (q: RegQuestion) => !q.field || q.field === 'other'
      const bad = f.reg_questions.findIndex((q) => (!q.field && !q.title.trim()) || (own(q) && (!q.title.trim() || (q.type === 'single' && q.answers.filter((a) => a.trim()).length < 2))))
      if (bad >= 0) {
        const q = f.reg_questions[bad]
        return setError(`Question ${bad + 1}: ${!q.field && !q.title.trim() ? 'pick a field or Other' : !q.title.trim() ? 'write the question' : 'give at least two options'}.`)
      }
    }
    if (!meeting && f.recurring) {
      if (!f.repeat_days.length) return setError('Pick the weekdays it repeats on.')
      if (!f.repeat_until) return setError('Pick the end date.')
      if (!dates.length) return setError('No session falls on the picked weekdays between the start and end dates.')
    }
    if (!f.start_time || !f.end_time || minutesOf(f.end_time) <= minutesOf(f.start_time)) return setError('End time must be after the start time.')
    // a new meeting, or a new date / time, can't be in the past
    if ((!meeting || moved) && (f.meeting_date < today() || (f.meeting_date === today() && f.start_time < nowHm())))
      return setError('Pick a date and time that hasn’t passed yet.')
    setBusy(true)
    setError(null)
    try {
      if (f.mode === 'online' && f.short_link && (slugState === 'short' || slugState === 'taken')) {
        setBusy(false)
        return setError(slugState === 'short' ? 'Short link: use at least 3 letters or numbers.' : `The short link “${slug}” is already used. Pick another name.`)
      }
      const { n, id } = await saveMeeting(tenant.id, membership?.id, meeting, { ...f, short_slug: slug }, reason, scope)
      const name = guest ? fullName(guest) : 'the guest'
      const what = team ? `Team meeting “${f.title.trim()}”` : f.title.trim() ? `“${f.title.trim()}” with ${name}` : `Meeting with ${name}`
      const when = `${fmtDay(f.meeting_date, { day: 'numeric', month: 'short' })}, ${clock(f.start_time)}`
      const base = !meeting
        ? n > 1
          ? `${what}: ${n} sessions, every ${f.repeat_days.map((d) => WEEKDAYS[d]).join(', ')} from ${when}.`
          : `${what} on ${when}.`
        : moved
          ? `Meeting rescheduled to ${when}.`
          : 'Meeting updated.'
      if (meeting || !onZoom || !id) return onSaved(base)
      // a new Zoom meeting: wait until Zoom has made it (then copy its invite)
      setZoomWait(true)
      const r = await afterZoomSave(id, copy, (z) =>
        zoomInviteText({
          kind: 'meeting',
          accountName: zooms.find((x) => x.id === f.zoom_account_id)?.name,
          topic: team ? f.title.trim() || 'Team meeting' : f.title.trim() || `Meeting with ${name}`,
          day: f.meeting_date,
          time: f.start_time,
          endTime: f.end_time,
          series: n > 1 ? { days: f.repeat_days, until: f.repeat_until || null } : null,
          registrationUrl: f.needs_registration ? z.zoom_registration_url : null,
          link: f.short_link && slug ? `${shortBase()}/${slug}` : z.zoom_meeting_id ? zoomJoinLink(z.zoom_meeting_id) : (f.needs_registration && z.zoom_registration_url) || z.link,
          zoomId: z.zoom_meeting_id,
          password: z.zoom_password,
        }),
      )
      setZoomWait(false)
      const err = zoomResultError(r)
      if (r.state === 'made' && (r.copied || !r.invite)) return onSaved(`${base} Created on Zoom.${r.copied ? ' Invite copied.' : ''}`)
      setSavedMsg(r.state === 'made' ? `${base} Created on Zoom.` : base)
      if (r.state === 'made') setInviteText(r.invite)
      setError(err)
      setBusy(false)
    } catch (e) {
      setZoomWait(false)
      setError((e as Error).message)
      setBusy(false)
    }
  }

  async function remove() {
    if (!meeting) return
    setBusy(true)
    try {
      await deleteMeeting(meeting, delScope)
      onSaved(delScope === 'all' && meeting.series_id ? 'All upcoming sessions deleted.' : 'Meeting deleted.')
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Drawer
      open
      onClose={zoomWait ? () => undefined : savedMsg !== null ? () => onSaved(savedMsg) : onClose}
      width={meeting ? 760 : 620}
      title={meeting ? (imported ? (meeting.title ?? 'Meeting') : meeting.kind === 'team' ? `Team meeting · ${meeting.title ?? ''}` : meetingTitle(meeting.title, guest ? fullName(guest) : '')) : onWebinar ? 'Schedule' : 'Schedule meeting'}
      footer={
        <>
          {canDelete ? (
            <Button variant="ghost" className="danger-text" onClick={() => setConfirmDel(true)} disabled={busy}>
              <Trash2 size={15} /> Delete
            </Button>
          ) : (
            <span />
          )}
          <ConfirmModal
            open={confirmDel}
            icon={Trash2}
            danger
            title={meeting?.series_id ? 'Delete recurring meeting?' : 'Delete this meeting?'}
            message={
              meeting?.series_id ? (
                <span style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', gap: 10 }}>
                  <label className="radio-row">
                    <input type="radio" checked={delScope === 'one'} onChange={() => setDelScope('one')} />
                    <span>
                      <b>Only this session</b> ({fmtDay(meeting.meeting_date, { day: 'numeric', month: 'short' })}): removed{meeting.zoom_meeting_id ? ', and from Zoom' : ''}; the other sessions stay.
                    </span>
                  </label>
                  <label className="radio-row">
                    <input type="radio" checked={delScope === 'all'} onChange={() => setDelScope('all')} />
                    <span>
                      <b>All sessions</b> of “{f.title}” not held yet{meeting.zoom_meeting_id ? ', and from Zoom' : ''}. Sessions already held stay, with their attendance and recordings.
                    </span>
                  </label>
                  <span className="muted small">This can’t be undone.</span>
                </span>
              ) : (
                `The ${team ? `team meeting${f.title ? ` “${f.title}”` : ''}` : `meeting${guest ? ` with ${fullName(guest)}` : ''}`} is removed for good${meeting?.zoom_meeting_id ? ', and its Zoom meeting too' : ''}. This can’t be undone.`
              )
            }
            confirmLabel={busy ? 'Deleting…' : 'Delete'}
            busy={busy}
            onCancel={() => setConfirmDel(false)}
            onConfirm={() => void remove()}
          />
          <ConfirmModal
            open={confirmCancel}
            icon={Ban}
            danger
            title={scope === 'series' && meeting?.series_id ? 'Cancel this and the later sessions?' : 'Cancel this meeting?'}
            message={`The ${team ? `team meeting${f.title ? ` “${f.title}”` : ''}` : `meeting${guest ? ` with ${fullName(guest)}` : ''}`} is marked Cancelled (it stays in the history with your reason)${meeting?.zoom_meeting_id ? ', and its Zoom meeting is deleted — its link stops working' : ''}.`}
            confirmLabel={busy ? 'Cancelling…' : 'Cancel meeting'}
            busy={busy}
            onCancel={() => setConfirmCancel(false)}
            onConfirm={() => void runAct(true)}
          />
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            {savedMsg !== null ? (
              <Button onClick={() => onSaved(savedMsg)}>Close</Button>
            ) : (
            <Button variant="outline" onClick={onClose} disabled={zoomWait}>
              {canEdit && !imported ? 'Cancel' : 'Close'}
            </Button>
            )}
            {meeting?.status === 'done' && !team && guest && onBook && can('bookings', 'add') && (
              <Button variant="outline" onClick={() => onBook(guest)}>
                <CalendarCheck size={15} /> Book podcast
              </Button>
            )}
            {canEdit && act && (
              <Button onClick={() => void runAct()} disabled={busy}>
                {busy ? 'Saving…' : act === 'done' ? 'Mark done' : act === 'no_show' ? 'Mark no-show' : act === 'cancelled' ? 'Cancel meeting' : 'Reschedule'}
              </Button>
            )}
            {canEdit && !act && !imported && savedMsg === null && (
              <>
                {!meeting && onZoom && (
                  <Button variant="outline" onClick={() => void save(true)} disabled={busy}>
                    Save & copy invite
                  </Button>
                )}
                <Button onClick={() => void save()} disabled={busy}>
                  {zoomWait ? 'Creating on Zoom…' : busy ? 'Saving…' : meeting ? 'Save meeting' : 'Schedule meeting'}
                </Button>
              </>
            )}
          </div>
        </>
      }
    >
      <div className="stack">
        {inviteText && <InviteToCopy text={inviteText} />}
        {meeting?.series_id && canEdit && meeting.status === 'scheduled' && (
          <div className="alert alert-info row-between">
            <span>
              This meeting repeats{meeting.repeat_days?.length ? ` every ${meeting.repeat_days.map((d) => WEEKDAYS[d]).join(', ')}` : ''}
              {meeting.repeat_until ? ` until ${fmtDay(meeting.repeat_until, { day: 'numeric', month: 'short' })}` : ''}.
            </span>
            <span className="seg seg-sm">
              <button type="button" className={scope === 'one' ? 'is-active' : ''} onClick={() => setScope('one')}>
                This session
              </button>
              <button type="button" className={scope === 'series' ? 'is-active' : ''} onClick={() => setScope('series')}>
                This and following
              </button>
            </span>
          </div>
        )}
        {meeting && history.length > 0 && (
          <div className="alert alert-info">
            Previously scheduled {fmtDay(history[history.length - 1].date, { day: 'numeric', month: 'short' })}, {clock(history[history.length - 1].start)}; rescheduled
            {history[history.length - 1].reason ? `: ${history[history.length - 1].reason}` : ''}
            {history.length > 1 ? ` (rescheduled ${history.length}×, see the history below)` : ''}.
          </div>
        )}
        {meeting && brief && (
          <div className="mt-imported">
            {meeting.kind !== 'team' && guest && (
              <div>
                <b>{fullName(guest)}</b>
                {guest.phone ? ` · ${guest.phone}` : ''}
              </div>
            )}
            <div>
              <b>{fmtDay(meeting.meeting_date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</b>, {clock(meeting.start_time)} – {clock(meeting.end_time)}
              {(() => {
                const names = (meeting.members?.length ? meeting.members : [meeting.assigned_to]).map((id) => who(id)).filter(Boolean)
                return names.length ? ` · ${names.join(', ')}` : ''
              })()}
            </div>
            <div className="muted small">
              {imported ? `Imported from ${meeting.agenda?.match(/Zoom meeting \d+/)?.[0] ?? 'Zoom'}` : meeting.zoom_meeting_id ? `Zoom meeting ${meeting.zoom_meeting_id}` : MODE_LABEL[meeting.mode]}
              {meeting.link?.startsWith('http') && (
                <>
                  {' · '}
                  <a className="link" href={meeting.link} target="_blank" rel="noreferrer">
                    {imported ? 'Open in Zoom' : 'Open link'}
                  </a>
                </>
              )}
              {!imported && (
                <>
                  {' · '}
                  <button type="button" className="link-btn small" onClick={() => setExpand(true)}>
                    {canEdit ? 'Edit details' : 'All details'}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
        {!brief && (
        <FormSection title="Meeting" description={meeting ? KIND_LABEL[meeting.kind] : undefined}>
          <div className="form-grid">
            {!meeting && !lead && (
              <div className="span-2">
                <Label>Meeting with</Label>
                <div className="seg" role="radiogroup" aria-label="Meeting with">
                  {(['lead', 'team'] as MeetingKind[]).map((k) => (
                    <button key={k} type="button" role="radio" aria-checked={f.kind === k} className={f.kind === k ? 'is-active' : ''} onClick={() => set('kind', k)}>
                      {k === 'lead' ? 'Lead' : 'Team (internal)'}
                    </button>
                  ))}
                  {onWebinar && (
                    <button type="button" role="radio" aria-checked={false} onClick={() => onWebinar({ date: f.meeting_date, start: f.start_time, end: f.end_time })}>
                      Webinar
                    </button>
                  )}
                </div>
                <Hint>{team ? 'An internal meeting of the team, at company level (no lead, not tied to a business).' : 'A meeting with a lead of this business.'}</Hint>
              </div>
            )}
            {team ? (
              <div className="span-2">
                <Label htmlFor="mt-title" required>
                  Title
                </Label>
                <TextInput id="mt-title" placeholder="e.g. Weekly sales review" value={f.title} onChange={(e) => set('title', e.target.value)} disabled={!canEdit} />
                <Hint>Also the Zoom meeting’s name.</Hint>
              </div>
            ) : (
              <div className="span-2">
                <Label htmlFor="mt-lead" required>
                  Lead
                </Label>
                {meeting || lead ? (
                  <div className="bk-who">
                    <b>{guest ? `${fullName(guest)} · ${guest.phone}` : '—'}</b>
                  </div>
                ) : (
                  <SearchSelect id="mt-lead" value={f.lead_id || null} onChange={pickLead} options={options} placeholder="Search a lead…" />
                )}
              </div>
            )}
            {!team && (
              <div className="span-2">
                <Label htmlFor="mt-title2" required>
                  Title
                </Label>
                <TextInput
                  id="mt-title2"
                  placeholder="e.g. Weekly sales review"
                  value={f.title}
                  onChange={(e) => set('title', e.target.value)}
                  disabled={!canEdit}
                />
                <Hint>Also the Zoom meeting’s name.</Hint>
              </div>
            )}
            {!meeting && (
              <div className="span-2">
                <Label>Happens</Label>
                <div className="seg" role="radiogroup" aria-label="Happens">
                  <button type="button" role="radio" aria-checked={!f.recurring} className={!f.recurring ? 'is-active' : ''} onClick={() => set('recurring', false)}>
                    Once
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={f.recurring}
                    className={f.recurring ? 'is-active' : ''}
                    onClick={() => setF((p) => ({ ...p, recurring: true, repeat_days: p.repeat_days.length ? p.repeat_days : [new Date(`${p.meeting_date}T00:00:00`).getDay()] }))}
                  >
                    Recurring
                  </button>
                </div>
              </div>
            )}
            <div className="span-2">
              <Label htmlFor="mt-date" required>
                {!meeting && f.recurring ? 'Starts on' : 'Date'}
              </Label>
              <TextInput id="mt-date" type="date" min={today()} value={f.meeting_date} onChange={(e) => set('meeting_date', e.target.value)} disabled={!canEdit || !!meeting} />
            </div>
            <div>
              <Label htmlFor="mt-start" required>
                Start time
              </Label>
              <TextInput id="mt-start" type="time" step={900} min={f.meeting_date === today() ? nowHm() : undefined} value={f.start_time} onChange={(e) => set('start_time', e.target.value)} disabled={!canEdit || !!meeting} />
            </div>
            <div>
              <Label htmlFor="mt-end" required>
                End time
              </Label>
              <TextInput id="mt-end" type="time" step={900} value={f.end_time} onChange={(e) => set('end_time', e.target.value)} disabled={!canEdit || !!meeting} />
            </div>
            {!meeting && f.recurring && (
              <>
                <div className="span-2">
                  <Label required>Every week on</Label>
                  <div className="day-chips" role="group" aria-label="Weekdays">
                    {WEEKDAYS.map((w, d) => {
                      const on = f.repeat_days.includes(d)
                      return (
                        <button
                          key={w}
                          type="button"
                          aria-pressed={on}
                          className={on ? 'day-chip is-on' : 'day-chip'}
                          onClick={() => set('repeat_days', on ? f.repeat_days.filter((x) => x !== d) : [...f.repeat_days, d].sort())}
                        >
                          {w}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <div className="span-2">
                  <Label htmlFor="mt-until" required>
                    Ends on
                  </Label>
                  <TextInput id="mt-until" type="date" min={f.meeting_date} value={f.repeat_until} onChange={(e) => set('repeat_until', e.target.value)} />
                  {f.repeat_until && (
                    <Hint>
                      {dates.length} session{dates.length === 1 ? '' : 's'}
                      {dates.length >= MAX_SESSIONS ? ` (the most at once — Zoom allows ${MAX_SESSIONS})` : ''}
                      {dates.length ? `, ${fmtDay(dates[0], { day: 'numeric', month: 'short' })} to ${fmtDay(dates[dates.length - 1], { day: 'numeric', month: 'short' })}` : ''}. One Zoom link for all of them.
                    </Hint>
                  )}
                </div>
              </>
            )}
            <div className="span-2">
              <Label htmlFor="mt-agenda">Agenda</Label>
              <TextArea id="mt-agenda" rows={2} placeholder="Optional — what the meeting is about, points to cover" value={f.agenda} onChange={(e) => set('agenda', e.target.value)} disabled={!canEdit} />
            </div>
            <div className="span-2">
              <Label required>Team members</Label>
              <MemberPicker members={members} value={f.members} onChange={(ids) => set('members', ids)} busy={busyList} checking={checking} disabled={!canEdit} />
              {busyList === null && canEdit && <Hint>Pick the date and time to see who is available.</Hint>}
            </div>
            <div>
              <Label htmlFor="mt-mode">Mode</Label>
              <Select id="mt-mode" value={f.mode} onChange={(e) => set('mode', e.target.value as MeetingMode)} disabled={!canEdit}>
                {(Object.keys(MODE_LABEL) as MeetingMode[]).map((m) => (
                  <option key={m} value={m}>
                    {MODE_LABEL[m]}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              {f.mode === 'online' && zooms.length > 0 && !imported && (
                <>
                  <Label htmlFor="mt-zoom">Zoom</Label>
                  <Select
                    id="mt-zoom"
                    value={f.zoom_account_id}
                    disabled={!canEdit}
                    onChange={(e) => {
                      const v = e.target.value
                      // leaving Zoom: its link goes too
                      setF((p) => ({ ...p, zoom_account_id: v, link: !v && meeting?.zoom_meeting_id && p.link === meeting.link ? '' : p.link }))
                    }}
                  >
                    <option value="">No Zoom — paste a link</option>
                    {zooms.map((z) => (
                      <option key={z.id} value={z.id}>
                        Create on {z.name}
                        {z.is_default ? ' (default)' : ''}
                      </option>
                    ))}
                  </Select>
                  {onZoom && canEdit && f.status === 'scheduled' && (
                    <ZoomBusyNote tenantId={tenant.id} accountId={f.zoom_account_id} date={f.meeting_date} start={f.start_time} end={f.end_time} excludeId={meeting?.id} />
                  )}
                </>
              )}
              {f.mode === 'online' && onZoom ? null : f.mode === 'online' ? (
                <>
                  <Label htmlFor="mt-link">Meeting link</Label>
                  <TextInput id="mt-link" placeholder="https://meet.google.com/…" value={f.link} onChange={(e) => set('link', e.target.value)} disabled={!canEdit} />
                  {f.link.startsWith('http') && (
                    <a className="link small" href={f.link} target="_blank" rel="noreferrer">
                      Open link
                    </a>
                  )}
                </>
              ) : (
                <>
                  <Label htmlFor="mt-loc">Location</Label>
                  <TextInput id="mt-loc" placeholder="e.g. Studio, Andheri" value={f.location} onChange={(e) => set('location', e.target.value)} disabled={!canEdit} />
                </>
              )}
            </div>
            {f.mode === 'online' && (
              <div className="span-2">
                <label className="check" style={{ marginTop: 10 }}>
                  <input type="checkbox" checked={f.short_link} disabled={!canEdit} onChange={(e) => set('short_link', e.target.checked)} />
                  <span>
                    <b>Create short link</b>
                    <small>An easy link to share; it stops working once the meeting is over{f.recurring || meeting?.series_id ? ' (after the last session)' : ''}.</small>
                  </span>
                </label>
                {f.short_link && (
                  <>
                    <div className={cn('wb-link', (slugState === 'taken' || slugState === 'short') && 'is-bad')} style={{ marginTop: 8 }}>
                      <span className="wb-link-base">{shortBase()}/</span>
                      <input
                        className="wb-link-slug"
                        aria-label="Short link name"
                        value={slug}
                        maxLength={60}
                        disabled={!canEdit}
                        placeholder="meeting-with-client"
                        onChange={(e) => {
                          setSlugTyped(true)
                          set('short_slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-'))
                        }}
                        onBlur={() => slugTyped && set('short_slug', slugify(f.short_slug))}
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        title="Copy link"
                        disabled={!slug}
                        onClick={() =>
                          void navigator.clipboard.writeText(`${shortBase()}/${slug}`).then(() => {
                            setSlugCopied(true)
                            window.setTimeout(() => setSlugCopied(false), 1500)
                          })
                        }
                      >
                        {slugCopied ? <Check size={15} /> : <Copy size={15} />}
                      </button>
                    </div>
                    {slugState !== 'idle' && (
                      <div className={cn('link-status', slugState === 'ok' && 'is-ok', (slugState === 'taken' || slugState === 'short') && 'is-bad')}>
                        {slugState === 'checking' ? 'Checking…' : slugState === 'ok' ? '✓ Available' : slugState === 'short' ? 'Too short: use at least 3 letters or numbers.' : '✗ This link is already used. Try something else.'}
                      </div>
                    )}
                    <Hint>
                      {f.recurring || meeting?.series_id
                        ? 'One link for every session: it opens the session that’s on now, else the next one.'
                        : 'Opens this meeting'}
                      {f.needs_registration ? ' (Zoom’s registration form first)' : ''}. Copy invite uses it.
                    </Hint>
                  </>
                )}
              </div>
            )}
            {onZoom && (
              <div className="span-2">
                <label className="check" style={{ marginTop: 10 }}>
                  <input type="checkbox" checked={f.needs_registration} disabled={!canEdit} onChange={(e) => set('needs_registration', e.target.checked)} />
                  <span>
                    <b>Needs registration</b>
                    <small>Zoom shows its registration form first{f.recurring || meeting?.series_id ? ', for the session they pick' : ''}.</small>
                  </span>
                </label>
                {f.needs_registration && (
                  <>
                    <Label>Registration questions</Label>
                    <Hint>First name, last name and email are always asked. Add Zoom’s own fields (Phone, City …) or Other for your own question (short text or single choice).</Hint>
                    <RegQuestions value={f.reg_questions} onChange={(v) => set('reg_questions', v)} disabled={!canEdit} />
                  </>
                )}
              </div>
            )}
          </div>
        </FormSection>
        )}

        {meeting && upcoming && canEdit && (
          <FormSection
            title="Outcome"
            description={
              meeting.zoom_meeting_id
                ? `Marked Done by itself 5 minutes after it ends. Reschedule${team ? '' : ', No-show'} or Cancel (its Zoom meeting is deleted too).`
                : team
                  ? 'Done, Reschedule or Cancel.'
                  : 'Done, Reschedule, No-show or Cancel. The lead’s stage doesn’t change.'
            }
          >
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              {/* a Zoom meeting turns Done by itself after it ends */}
              {!meeting.zoom_meeting_id && (
                <button type="button" className={`btn btn-sm ${act === 'done' ? 'btn-primary' : 'btn-outline'}`} onClick={() => pickAct(act === 'done' ? '' : 'done')}>
                  <CircleCheck size={15} /> Done
                </button>
              )}
              <button type="button" className={`btn btn-sm ${act === 'reschedule' ? 'btn-primary' : 'btn-outline'}`} onClick={() => pickAct(act === 'reschedule' ? '' : 'reschedule')}>
                <CalendarClock size={15} /> Reschedule
              </button>
              {!team && (
                <button type="button" className={`btn btn-sm ${act === 'no_show' ? 'btn-primary' : 'btn-outline'}`} onClick={() => pickAct(act === 'no_show' ? '' : 'no_show')}>
                  <UserX size={15} /> No-show
                </button>
              )}
              <button type="button" className={`btn btn-sm ${act === 'cancelled' ? 'btn-primary' : 'btn-outline'}`} onClick={() => pickAct(act === 'cancelled' ? '' : 'cancelled')}>
                <Ban size={15} /> Cancel
              </button>
            </div>
            {act === 'done' && (
              <div className="form-grid" style={{ marginTop: 12 }}>
                <div className="span-2">
                  <Label htmlFor="mt-done" required>
                    {team ? 'Comments / description' : 'Comment'}
                  </Label>
                  <TextArea id="mt-done" placeholder="What was discussed, what’s next" value={note} onChange={(e) => setNote(e.target.value)} />
                </div>
                {!team && (
                <div className="span-2">
                  <Label htmlFor="mt-cat" required>
                    Lead category
                  </Label>
                  <SearchSelect
                    id="mt-cat"
                    value={doneCat || null}
                    onChange={(v) => setCat((v ?? '') as Temperature | '')}
                    options={callCategoriesFor(guest?.funnel_id, leadCat() || null).map((t) => ({ value: t.value, label: t.label }))}
                    placeholder="— select —"
                    searchPlaceholder="Search…"
                  />
                  <Hint>The lead’s category field: change it if the meeting changed how warm the lead is.</Hint>
                </div>
                )}
              </div>
            )}
            {act === 'reschedule' && (
              <div className="form-grid" style={{ marginTop: 12 }}>
                <div className="span-2">
                  <Label htmlFor="mt-nd" required>
                    New date
                  </Label>
                  <TextInput id="mt-nd" type="date" min={today()} value={nd.date} onChange={(e) => setNd((p) => ({ ...p, date: e.target.value }))} />
                </div>
                <div>
                  <Label htmlFor="mt-ns" required>
                    Start time
                  </Label>
                  <TextInput id="mt-ns" type="time" step={900} value={nd.start} onChange={(e) => setNd((p) => ({ ...p, start: e.target.value }))} />
                </div>
                <div>
                  <Label htmlFor="mt-ne" required>
                    End time
                  </Label>
                  <TextInput id="mt-ne" type="time" step={900} value={nd.end} onChange={(e) => setNd((p) => ({ ...p, end: e.target.value }))} />
                </div>
                <div className="span-2">
                  <Label htmlFor="mt-reason" required>
                    Reason
                  </Label>
                  <TextInput id="mt-reason" placeholder="e.g. Guest asked for next week" value={reason} onChange={(e) => setReason(e.target.value)} />
                  <Hint>Same {team ? '' : 'lead, '}team members and Zoom; {meeting.zoom_meeting_id ? 'the Zoom meeting moves to the new time.' : 'only the date and time change.'}</Hint>
                </div>
              </div>
            )}
            {(act === 'no_show' || act === 'cancelled') && (
              <div className="form-grid" style={{ marginTop: 12 }}>
                <div className="span-2">
                  <Label htmlFor="mt-ns-reason" required>
                    Reason
                  </Label>
                  <TextArea id="mt-ns-reason" placeholder={act === 'cancelled' ? 'e.g. Moved to next week’s review' : 'e.g. Didn’t join, phone switched off'} value={note} onChange={(e) => setNote(e.target.value)} />
                </div>
              </div>
            )}
          </FormSection>
        )}

        {meeting && !upcoming && !imported && (
          <FormSection title={MEETING_STATUS[meeting.status].label}>
            <div className="form-grid">
              <div className="span-2">
                <Label htmlFor="mt-note">{meeting.status === 'no_show' || meeting.status === 'cancelled' ? 'Reason' : meeting.kind === 'team' ? 'Comments / description' : 'Comment'}</Label>
                <TextArea id="mt-note" value={f.outcome_note} onChange={(e) => set('outcome_note', e.target.value)} disabled={!canEdit} />
              </div>
            </div>
          </FormSection>
        )}

        {/* a cancelled meeting's Zoom meeting is deleted: no Zoom section */}
        {meeting && (imported ? !!importedZoomId : true) && meeting.zoom_account_id && meeting.mode === 'online' && meeting.status !== 'cancelled' && (
          <FormSection title="Zoom" description="Attendance, Q&A, chat and the recording from Zoom.">
            <ZoomPanel
              target={{ kind: 'meeting', id: meeting.id }}
              zoomId={imported ? importedZoomId : meeting.zoom_meeting_id}
              watchKey={importedKey}
              shortLink={meeting.short_slug ? `${shortBase()}/${meeting.short_slug}` : null}
              registrations={!!meeting.needs_registration && !imported}
              fileName={`${(meeting.title ?? 'Meeting').trim()} ${meeting.meeting_date}`}
              joinUrl={meeting.link}
              startUrl={meeting.zoom_start_url}
              password={meeting.zoom_password}
              error={meeting.zoom_error}
              pulledAt={meeting.zoom_pulled_at}
              accountName={zooms.find((z) => z.id === meeting.zoom_account_id)?.name}
              topic={meeting.kind === 'team' ? (meeting.title ?? 'Team meeting') : meeting.title || `Meeting with ${guest ? fullName(guest) : 'us'}`}
              day={meeting.meeting_date}
              time={meeting.start_time}
              endTime={meeting.end_time}
              series={meeting.series_id ? { days: meeting.repeat_days ?? [], until: meeting.repeat_until } : null}
              registrationUrl={meeting.needs_registration ? meeting.zoom_registration_url : null}
              ended={imported || meeting.status !== 'scheduled' || new Date(`${meeting.meeting_date}T${(meeting.end_time || meeting.start_time).slice(0, 5)}:00+05:30`).getTime() < Date.now()}
            />
          </FormSection>
        )}

        {/* not on Zoom: a recording can still be added by hand (Zoom meetings have it in the Zoom panel's Recording tab) */}
        {meeting && ((imported && !importedZoomId) || (!imported && !(meeting.zoom_account_id && meeting.mode === 'online'))) && (
          <FormSection title="Recording" description={imported ? undefined : 'A recording added by hand (a file or a link), with its summary and transcript.'}>
            <RecordingPanel
              target={{ kind: 'meeting', id: meeting.id }}
              compact={imported}
              linkCheck={!imported && !meeting.zoom_meeting_id && /zoom\.us\/(j|w|s|wc)\/\d{9}/.test(meeting.link ?? '')}
            />
          </FormSection>
        )}

        {history.length > 0 && (
          <FormSection title="Reschedule history">
            <ul className="mt-history">
              {[...history].reverse().map((h, i) => (
                <li key={i}>
                  <History size={14} />
                  <span>
                    <s>
                      {fmtDay(h.date, { day: 'numeric', month: 'short' })}, {clock(h.start)} – {clock(h.end)}
                    </s>
                    {h.reason ? ` · ${h.reason}` : ''}
                    <span className="muted small">
                      {' '}
                      · changed {new Date(h.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                      {who(h.by) ? ` by ${who(h.by)}` : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </FormSection>
        )}
      </div>
    </Drawer>
  )
}
