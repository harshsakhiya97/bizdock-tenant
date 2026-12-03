import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/Button'
import { Hint, Label, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal } from '@/components/ui'
import { listMemberOptions } from '@/leads/api'
import type { MemberOption } from '@/leads/types'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

type Watched = { id: string; zoom_meeting_id: string; member_id: string }

/** 82320530268 → 823 2053 0268 */
const showId = (id: string) => (id.length === 11 ? `${id.slice(0, 3)} ${id.slice(3, 7)} ${id.slice(7)}` : id.length === 10 ? `${id.slice(0, 3)} ${id.slice(3, 6)} ${id.slice(6)}` : id)

/**
 * A Zoom account's "Auto-import recordings": meeting IDs (e.g. someone's personal meeting, made outside BizDock)
 * whose every cloud recording is copied into a team member's account as its own Done meeting (zoom-webhook).
 * Saved straight away, separate from the account's Save.
 */
export function WatchedMeetings({ integrationId }: { integrationId: string }) {
  const tenant = useTenant()
  const [rows, setRows] = useState<Watched[] | null>(null)
  const [members, setMembers] = useState<MemberOption[]>([])
  const [meetingId, setMeetingId] = useState('')
  const [member, setMember] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<Watched | null>(null)

  async function load() {
    const { data, error: e } = await db()
      .from('zoom_watched_meetings')
      .select('id, zoom_meeting_id, member_id')
      .eq('integration_id', integrationId)
      .order('created_at')
    if (e) return setError(e.message)
    setRows((data ?? []) as Watched[])
  }
  useEffect(() => {
    void load()
    void listMemberOptions(tenant.id).then(setMembers)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [integrationId, tenant.id])

  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? 'Team member'

  async function add() {
    const id = meetingId.replace(/\D/g, '')
    if (!/^[0-9]{9,12}$/.test(id)) return setError('Enter the Zoom meeting ID (9–12 digits).')
    if (!member) return setError('Pick the team member.')
    if (rows?.some((r) => r.zoom_meeting_id === id)) return setError('This meeting ID is already on the list.')
    setBusy(true)
    setError(null)
    const { error: e } = await db().from('zoom_watched_meetings').insert({ tenant_id: tenant.id, integration_id: integrationId, zoom_meeting_id: id, member_id: member })
    setBusy(false)
    if (e) return setError(/duplicate|unique/i.test(e.message) ? 'This meeting ID is already on the list.' : e.message)
    setMeetingId('')
    setMember(null)
    void load()
  }

  async function remove() {
    if (!removing) return
    setBusy(true)
    const { error: e } = await db().from('zoom_watched_meetings').delete().eq('id', removing.id)
    setBusy(false)
    setRemoving(null)
    if (e) return setError(e.message)
    void load()
  }

  return (
    <div className="zw">
      <Label>Auto-import recordings</Label>
      <Hint>Every cloud recording of these Zoom meetings is copied into that member’s account as its own Done meeting, with video, AI summary and transcript (needs this account’s Zoom webhook).</Hint>
      {rows === null ? (
        <p className="muted small">Loading…</p>
      ) : (
        <div className="zw-list">
          {rows.map((r) => (
            <div key={r.id} className="zw-row">
              <span className="zw-id">{showId(r.zoom_meeting_id)}</span>
              <span className="zw-member">{nameOf(r.member_id)}</span>
              <button type="button" className="btn btn-ghost btn-sm" title="Remove" onClick={() => setRemoving(r)}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {!rows.length && <p className="muted small">No meetings yet.</p>}
        </div>
      )}
      <div className="zw-add">
        <TextInput placeholder="Meeting ID, e.g. 823 2053 0268" inputMode="numeric" value={meetingId} onChange={(e) => setMeetingId(e.target.value)} />
        <SearchSelect
          value={member}
          placeholder="Team member"
          searchPlaceholder="Search team members…"
          options={members.map((m) => ({ value: m.id, label: m.name }))}
          onChange={(v) => setMember(v ?? null)}
        />
        <Button variant="outline" onClick={add} disabled={busy}>
          <Plus size={14} /> Add
        </Button>
      </div>
      {error && <p className="err-text">{error}</p>}
      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        busy={busy}
        title="Stop auto-importing this meeting?"
        message={removing ? `New recordings of ${showId(removing.zoom_meeting_id)} won’t be copied to ${nameOf(removing.member_id)} any more. Recordings already copied stay.` : ''}
        confirmLabel="Remove"
        onConfirm={() => void remove()}
        onCancel={() => setRemoving(null)}
      />
    </div>
  )
}
