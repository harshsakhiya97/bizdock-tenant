import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/auth/useAuth'
import { useBusiness } from '@/business/useBusiness'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Hint, Label, Select } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { clock } from '@/components/SlotCalendar'
import { fullName } from '@/leads/labels'
import type { LeadRow, MemberOption } from '@/leads/types'
import { useTenant } from '@/tenant/useTenant'
import { listZoomOptions, type ZoomOption } from '@/zoom/api'
import { zoomInviteText, zoomJoinLink } from '@/zoom/ZoomPanel'
import { meetingBusy, saveMeeting, type Busy } from './api'
import { afterZoomSave, InviteToCopy, zoomResultError } from './afterZoom'
import { MemberPicker } from './MemberPicker'
import { ZoomBusyNote } from './ZoomBusyNote'
import type { MeetingKind } from './types'

const pad = (n: number) => String(n).padStart(2, '0')
/** an instant meeting's time: starts 2 minutes from now, ends 1 hour later (not past midnight) */
function instantTime() {
  const s = new Date(Date.now() + 2 * 60_000)
  const date = `${s.getFullYear()}-${pad(s.getMonth() + 1)}-${pad(s.getDate())}`
  const start = `${pad(s.getHours())}:${pad(s.getMinutes())}`
  const endMin = Math.min(s.getHours() * 60 + s.getMinutes() + 60, 23 * 60 + 59)
  return { date, start, end: `${pad(Math.floor(endMin / 60))}:${pad(endMin % 60)}` }
}

/**
 * My Calendar → Instant meeting: only Lead or Team, the lead (or the team members) and the Zoom account.
 * Everything else is the default: online on Zoom, starting 2 minutes from now for 1 hour.
 */
export function InstantMeetingDrawer({
  leads,
  members,
  onClose,
  onSaved,
}: {
  leads: LeadRow[]
  members: MemberOption[]
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const tenant = useTenant()
  const { membership } = useAuth()
  const { sub } = useBusiness()
  const me = membership?.id
  const [kind, setKind] = useState<MeetingKind>('lead')
  const [leadId, setLeadId] = useState<string | null>(null)
  const [team, setTeam] = useState<string[]>(me ? [me] : [])
  const [zooms, setZooms] = useState<ZoomOption[] | null>(null)
  const [zoomId, setZoomId] = useState('')
  const [busyList, setBusyList] = useState<Busy[] | null>(null)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // the panel stays open until the meeting is made on Zoom
  const [zoomWait, setZoomWait] = useState(false)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [inviteText, setInviteText] = useState<string | null>(null)

  useEffect(() => {
    void listZoomOptions(tenant.id).then(
      (z) => {
        setZooms(z)
        if (z.length) setZoomId((z.find((x) => x.is_default) ?? z[0]).id)
      },
      () => setZooms([]),
    )
  }, [tenant.id])
  // who is busy in the next hour (team members)
  useEffect(() => {
    if (kind !== 'team') return
    const t = instantTime()
    setChecking(true)
    meetingBusy(tenant.id, t.date, t.start, t.end)
      .then(setBusyList, () => setBusyList(null))
      .finally(() => setChecking(false))
  }, [tenant.id, kind])

  // the time it would take now (for the Zoom account's clash note)
  const [slot] = useState(instantTime)
  const options = useMemo(() => leads.filter((l) => !l.is_archived).map((l) => ({ value: l.id, label: `${fullName(l)} · ${l.phone}` })), [leads])
  const lead = leads.find((l) => l.id === leadId) ?? null

  async function start(copy = false) {
    if (kind === 'lead' && (!lead || !lead.business_id)) return setError('Pick the lead.')
    if (kind === 'team' && !team.length) return setError('Pick at least one team member.')
    if (!zoomId) return setError('Pick the Zoom account.')
    const t = instantTime()
    setBusy(true)
    setError(null)
    try {
      const { id } = await saveMeeting(
        tenant.id,
        me,
        null,
        {
          kind,
          title: kind === 'team' ? 'Instant meeting' : `Meeting with ${fullName(lead!)}`,
          agenda: '',
          lead_id: kind === 'team' ? '' : lead!.id,
          business_id: kind === 'team' ? '' : lead!.business_id,
          sub_business_id: kind === 'team' ? null : (lead!.sub_business_id ?? sub?.id ?? null),
          meeting_date: t.date,
          start_time: t.start,
          end_time: t.end,
          mode: 'online',
          link: '',
          location: '',
          status: 'scheduled',
          outcome_note: '',
          members: kind === 'team' ? team : me ? [me] : [],
          zoom_account_id: zoomId,
          needs_registration: false,
          reg_questions: [],
          recurring: false,
          repeat_days: [],
          repeat_until: '',
          short_link: false,
          short_slug: '',
        },
        '',
      )
      const topic = kind === 'team' ? 'Instant meeting' : `Meeting with ${fullName(lead!)}`
      const base = `${kind === 'team' ? 'Instant team meeting' : `Instant meeting with ${fullName(lead!)}`} at ${clock(t.start)}.`
      if (!id) return onSaved(base)
      setZoomWait(true)
      const r = await afterZoomSave(id, copy, (z) =>
        zoomInviteText({
          kind: 'meeting',
          accountName: zooms?.find((x) => x.id === zoomId)?.name,
          topic,
          day: t.date,
          time: t.start,
          endTime: t.end,
          link: z.zoom_meeting_id ? zoomJoinLink(z.zoom_meeting_id) : z.link,
          zoomId: z.zoom_meeting_id,
          password: z.zoom_password,
        }),
      )
      setZoomWait(false)
      if (r.state === 'made' && (r.copied || !r.invite)) return onSaved(`${base} Created on Zoom.${r.copied ? ' Invite copied.' : ''}`)
      setSavedMsg(r.state === 'made' ? `${base} Created on Zoom.` : base)
      if (r.state === 'made') setInviteText(r.invite)
      setError(zoomResultError(r))
      setBusy(false)
    } catch (e) {
      setZoomWait(false)
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Drawer
      open
      onClose={zoomWait ? () => undefined : savedMsg !== null ? () => onSaved(savedMsg) : onClose}
      width={560}
      title="Instant meeting"
      footer={
        <>
          <span />
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            {savedMsg !== null ? (
              <Button onClick={() => onSaved(savedMsg)}>Close</Button>
            ) : (
              <>
                <Button variant="outline" onClick={onClose} disabled={zoomWait}>
                  Cancel
                </Button>
                <Button variant="outline" onClick={() => void start(true)} disabled={busy || !zooms?.length}>
                  Start & copy invite
                </Button>
                <Button onClick={() => void start()} disabled={busy || !zooms?.length}>
                  {zoomWait ? 'Creating on Zoom…' : busy ? 'Starting…' : 'Start meeting'}
                </Button>
              </>
            )}
          </div>
        </>
      }
    >
      <div className="stack">
        {inviteText && <InviteToCopy text={inviteText} />}
        <FormSection title="Meeting" description="Starts in 2 minutes, for 1 hour, on Zoom.">
          <div className="form-grid">
            <div className="span-2">
              <Label>Meeting with</Label>
              <div className="seg" role="radiogroup" aria-label="Meeting with">
                {(['lead', 'team'] as MeetingKind[]).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'is-active' : ''} onClick={() => setKind(k)}>
                    {k === 'lead' ? 'Lead' : 'Team'}
                  </button>
                ))}
              </div>
            </div>
            {kind === 'lead' ? (
              <div className="span-2">
                <Label htmlFor="im-lead" required>
                  Lead
                </Label>
                <SearchSelect id="im-lead" value={leadId} onChange={setLeadId} options={options} placeholder="Search a lead…" />
              </div>
            ) : (
              <div className="span-2">
                <Label required>Team members</Label>
                <MemberPicker members={members} value={team} onChange={setTeam} busy={busyList} checking={checking} />
              </div>
            )}
            <div className="span-2">
              <Label htmlFor="im-zoom" required>
                Zoom account
              </Label>
              {zooms && !zooms.length ? (
                <Hint>No Zoom account is connected. Add one in Integrations first.</Hint>
              ) : (
                <Select id="im-zoom" value={zoomId} onChange={(e) => setZoomId(e.target.value)} disabled={!zooms}>
                  {(zooms ?? []).map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                      {z.is_default ? ' (default)' : ''}
                    </option>
                  ))}
                </Select>
              )}
              {zoomId && <ZoomBusyNote tenantId={tenant.id} accountId={zoomId} date={slot.date} start={slot.start} end={slot.end} />}
            </div>
          </div>
        </FormSection>
      </div>
    </Drawer>
  )
}
