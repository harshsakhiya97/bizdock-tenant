import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/Button'
import { Paged } from '@/components/ui'
import { db } from '@/lib/supabase'

type Reg = {
  id: string
  lead_id: string | null
  first_name: string | null
  last_name: string | null
  email: string | null
  phone: string | null
  answers: { title?: string; value?: string }[] | null
  registered_at: string | null
}

const at = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—')

/** how many registered (the tab's count) */
export async function countRegistrations(meetingId: string) {
  const { count } = await db().from('meeting_registrations').select('id', { count: 'exact', head: true }).eq('meeting_id', meetingId)
  return count ?? 0
}

/**
 * A meeting with Zoom registration ("Needs registration"): who registered on Zoom's form, with their answers
 * (read from Zoom every 5 minutes by the zoom-registrants function). Refresh reads Zoom now.
 */
export function MeetingRegistrations({ meetingId, onCount }: { meetingId: string; onCount?: (n: number) => void }) {
  const [rows, setRows] = useState<Reg[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({})
  const load = useCallback(() => {
    void db()
      .from('meeting_registrations')
      .select('id, lead_id, first_name, last_name, email, phone, answers, registered_at')
      .eq('meeting_id', meetingId)
      .order('registered_at', { ascending: false })
      .then(({ data }) => {
        const list = (data as Reg[]) ?? []
        setRows(list)
        onCount?.(list.length)
      })
  }, [meetingId, onCount])
  useEffect(load, [load])

  async function refresh() {
    setBusy(true)
    setMsg({})
    const { data, error } = await db().functions.invoke('zoom-registrants', { body: { action: 'pull', meeting_id: meetingId } })
    setBusy(false)
    const r = (data ?? {}) as { error?: string; found?: number; added?: number }
    if (error || r.error) return setMsg({ error: r.error ?? error?.message ?? 'Could not read Zoom.' })
    setMsg({ ok: `Zoom has ${r.found ?? 0} registered · ${r.added ?? 0} new here.` })
    load()
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row-between">
        <span className="small muted">{rows ? `${rows.length} registered on Zoom’s form · new ones come in every 5 minutes` : 'Loading…'}</span>
        <Button size="sm" variant="outline" onClick={() => void refresh()} disabled={busy}>
          <RefreshCw size={14} /> {busy ? 'Reading Zoom…' : 'Refresh'}
        </Button>
      </div>
      {msg.ok && <p className="small tone-success">{msg.ok}</p>}
      {msg.error && <p className="err-text">{msg.error}</p>}
      {rows && rows.length === 0 && <div className="muted small">No one has registered yet.</div>}
      {rows && rows.length > 0 && (
        <Paged rows={rows}>
          {(page: Reg[]) => (
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Phone / email</th>
                    <th>Answers</th>
                    <th>Registered</th>
                  </tr>
                </thead>
                <tbody>
                  {page.map((r) => {
                    const name = [r.first_name, r.last_name].filter(Boolean).join(' ') || '—'
                    return (
                      <tr key={r.id}>
                        <td>{r.lead_id ? <Link to={`/leads/${r.lead_id}`}>{name}</Link> : name}</td>
                        <td className="small">{[r.phone, r.email].filter(Boolean).join(' · ') || '—'}</td>
                        <td className="small">
                          {(r.answers ?? [])
                            .filter((a) => String(a.value ?? '').trim())
                            .map((a) => `${a.title}: ${a.value}`)
                            .join(' · ') || '—'}
                        </td>
                        <td className="small nowrap">{at(r.registered_at)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Paged>
      )}
    </div>
  )
}
