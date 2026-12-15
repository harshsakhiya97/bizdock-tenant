import { useEffect, useState } from 'react'
import { Download, History, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/Button'
import { Hint, Label, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal } from '@/components/ui'
import { Modal } from '@/components/Modal'
import { listMemberOptions } from '@/leads/api'
import type { MemberOption } from '@/leads/types'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

type Watched = { id: string; zoom_meeting_id: string; member_id: string }
/** the recordings popup: a watched meeting ID (Import past), or any meeting ID + member (Manual import) */
type PastFor = Watched & { manual?: boolean }
/** a cloud recording of a watched meeting ID on Zoom (Import past recordings) */
type Past = { uuid: string; topic: string; start_time: string; duration: number; size: number; ready: boolean; imported: boolean }

async function zoomCall<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().functions.invoke('zoom', { body })
  if (error || data?.error) {
    const ctx = (error as { context?: Response } | null)?.context
    const payload = ctx && typeof ctx.json === 'function' ? await ctx.json().catch(() => null) : null
    throw new Error(String(payload?.error ?? data?.error ?? error?.message ?? 'Something went wrong'))
  }
  return data as T
}
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const mb = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : `${Math.max(1, Math.round(n / 1024 ** 2))} MB`)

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
  // Import past recordings: one watched meeting ID's recordings on Zoom (last 60 days), tick → import
  const [past, setPast] = useState<{ row: PastFor; list: Past[] | null; error?: string } | null>(null)
  // Manual import: any meeting ID of this Zoom account into a member's account, once (not added to the list above)
  const [manId, setManId] = useState('')
  const [manMember, setManMember] = useState<string | null>(null)
  const [manError, setManError] = useState<string | null>(null)
  const [pick, setPick] = useState<Set<string>>(new Set())
  const [importing, setImporting] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  const forWho = (row: PastFor) => (row.manual ? { member_id: row.member_id } : {})
  async function openPast(row: PastFor) {
    setPast({ row, list: null })
    setPick(new Set())
    setDone(null)
    try {
      const r = await zoomCall<{ recordings: Past[] }>({ action: 'past_list', integration_id: integrationId, zoom_meeting_id: row.zoom_meeting_id, ...forWho(row) })
      setPast({ row, list: r.recordings })
    } catch (e) {
      setPast({ row, list: [], error: (e as Error).message })
    }
  }
  async function importPast() {
    if (!past || !pick.size) return
    setImporting(true)
    try {
      const r = await zoomCall<{ imported: number }>({ action: 'past_import', integration_id: integrationId, zoom_meeting_id: past.row.zoom_meeting_id, uuids: [...pick], ...forWho(past.row) })
      setDone(`${r.imported} recording${r.imported === 1 ? '' : 's'} imported into ${nameOf(past.row.member_id)}’s account: video, AI summary and transcript follow in a few minutes.`)
      setPick(new Set())
      const again = await zoomCall<{ recordings: Past[] }>({ action: 'past_list', integration_id: integrationId, zoom_meeting_id: past.row.zoom_meeting_id, ...forWho(past.row) })
      setPast({ row: past.row, list: again.recordings })
    } catch (e) {
      setPast({ ...past, error: (e as Error).message })
    } finally {
      setImporting(false)
    }
  }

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

  function findManual() {
    const id = manId.replace(/\D/g, '')
    if (!/^[0-9]{9,12}$/.test(id)) return setManError('Enter the Zoom meeting ID (9–12 digits).')
    if (!manMember) return setManError('Pick the team member.')
    setManError(null)
    void openPast({ id: 'manual', zoom_meeting_id: id, member_id: manMember, manual: true })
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
              <button type="button" className="btn btn-outline btn-sm" title="Recordings of this meeting from before it was added" onClick={() => void openPast(r)}>
                <History size={14} /> Import past
              </button>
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

      <div className="zw-manual">
        <Label>Manual import</Label>
        <Hint>Import recordings of any meeting ID on this Zoom account into a member’s account, once. The ID isn’t added to the list above, so its future recordings don’t come in by themselves.</Hint>
        <div className="zw-add">
          <TextInput placeholder="Meeting ID, e.g. 859 7888 1735" inputMode="numeric" value={manId} onChange={(e) => setManId(e.target.value)} />
          <SearchSelect
            value={manMember}
            placeholder="Team member"
            searchPlaceholder="Search team members…"
            options={members.map((m) => ({ value: m.id, label: m.name }))}
            onChange={(v) => setManMember(v ?? null)}
          />
          <Button variant="outline" onClick={findManual}>
            <Download size={14} /> Find recordings
          </Button>
        </div>
        {manError && <p className="err-text">{manError}</p>}
      </div>
      <Modal
        open={!!past}
        onClose={() => setPast(null)}
        width={640}
        title={past ? `${past.row.manual ? 'Manual import' : 'Import past recordings'} · ${showId(past.row.zoom_meeting_id)}` : ''}
        footer={
          past?.list?.some((x) => !x.imported && x.ready) ? (
            <>
              <Button variant="outline" onClick={() => setPast(null)}>
                Close
              </Button>
              <div className="foot-end">
                <Button onClick={() => void importPast()} disabled={importing || !pick.size}>
                  {importing ? 'Importing…' : `Import ${pick.size || ''} recording${pick.size === 1 ? '' : 's'}`}
                </Button>
              </div>
            </>
          ) : undefined
        }
      >
        <p className="muted small" style={{ marginTop: 0 }}>
          Cloud recordings of this meeting on Zoom from the last 60 days. Each one you import becomes a Done meeting in {past ? nameOf(past.row.member_id) : ''}’s account, with video, AI summary and transcript — like a new recording.
        </p>
        {done && <div className="alert alert-success" style={{ marginBottom: 10 }}>{done}</div>}
        {past?.error && <div className="alert alert-error" style={{ marginBottom: 10 }}>{past.error}</div>}
        {past && past.list === null ? (
          <p className="muted small">Asking Zoom…</p>
        ) : past && !past.list?.length && !past.error ? (
          <p className="muted small">No cloud recordings of this meeting on Zoom in the last 60 days.</p>
        ) : (
          <div className="int-accounts">
            {past?.list?.map((x) => (
              <label key={x.uuid} className="int-account" style={{ cursor: x.imported || !x.ready ? 'default' : 'pointer' }}>
                <input
                  type="checkbox"
                  disabled={x.imported || !x.ready}
                  checked={x.imported || pick.has(x.uuid)}
                  onChange={() =>
                    setPick((s) => {
                      const n = new Set(s)
                      if (n.has(x.uuid)) n.delete(x.uuid)
                      else n.add(x.uuid)
                      return n
                    })
                  }
                />
                <span className="int-account-main">
                  <b>{x.topic || 'Zoom meeting'}</b>
                  <span className="muted small">
                    {when(x.start_time)} · {x.duration} min{x.size ? ` · ${mb(x.size)}` : ''}
                  </span>
                </span>
                {x.imported ? (
                  <span className="badge badge-muted">Already in BizDock</span>
                ) : !x.ready ? (
                  <span className="badge badge-muted">Zoom is still processing it</span>
                ) : null}
              </label>
            ))}
          </div>
        )}
      </Modal>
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
