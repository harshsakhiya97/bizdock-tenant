import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Check, Copy, Download, RefreshCw } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { csvTime, downloadCsvAs } from '@/lib/csv'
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
  join_url: string | null
  /** their own Zoom joining link as our short link: <app>/<code> */
  short_link: string | null
}

const at = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—')

/** the registrations by email (the Attendees tab adds their phone and answers), and the questions in order */
export async function registrationsByEmail(meetingId: string) {
  const { data } = await db().from('meeting_registrations').select('email, phone, answers, registered_at').eq('meeting_id', meetingId).order('registered_at')
  const byEmail = new Map<string, { phone: string | null; answers: { title?: string; value?: string }[] }>()
  const questions: string[] = []
  for (const r of (data ?? []) as { email: string | null; phone: string | null; answers: { title?: string; value?: string }[] | null }[]) {
    for (const a of r.answers ?? []) {
      const t = (a.title ?? '').trim()
      if (t && !questions.includes(t)) questions.push(t)
    }
    if (r.email) byEmail.set(r.email.trim().toLowerCase(), { phone: r.phone, answers: r.answers ?? [] })
  }
  return { byEmail, questions }
}

/** how many registered (the tab's count) */
export async function countRegistrations(meetingId: string) {
  const { count } = await db().from('meeting_registrations').select('id', { count: 'exact', head: true }).eq('meeting_id', meetingId)
  return count ?? 0
}

/**
 * A meeting with Zoom registration ("Needs registration"): who registered on Zoom's form, with their answers
 * (read from Zoom every 5 minutes by the zoom-registrants function). Refresh reads Zoom now.
 */
export function MeetingRegistrations({ meetingId, onCount, fileName }: { meetingId: string; onCount?: (n: number) => void; fileName?: string }) {
  const { can } = useAuth()
  const [rows, setRows] = useState<Reg[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({})
  const [copied, setCopied] = useState<string | null>(null)
  const load = useCallback(() => {
    void db()
      .from('meeting_registrations')
      .select('id, lead_id, first_name, last_name, email, phone, answers, registered_at, join_url, short_link')
      .eq('meeting_id', meetingId)
      .order('registered_at', { ascending: false })
      .then(({ data }) => {
        const list = (data as Reg[]) ?? []
        setRows(list)
        onCount?.(list.length)
      })
  }, [meetingId, onCount])
  useEffect(load, [load])

  // one column per question on Zoom's form, in the order they first appear
  const questions = useMemo(() => {
    const seen: string[] = []
    for (const r of rows ?? []) for (const a of r.answers ?? []) {
      const t = (a.title ?? '').trim()
      if (t && !seen.includes(t)) seen.push(t)
    }
    return seen
  }, [rows])

  function exportCsv() {
    if (!rows) return
    downloadCsvAs(`${fileName ?? 'meeting'} - registrations.csv`, [
      ['Registered', 'First name', 'Last name', 'Email', 'Phone', ...questions, 'Joining link'],
      ...rows.map((r) => [
        csvTime(r.registered_at),
        r.first_name,
        r.last_name,
        r.email,
        r.phone,
        ...questions.map((q) => String((r.answers ?? []).find((a) => (a.title ?? '').trim() === q)?.value ?? '').trim()),
        r.short_link ?? r.join_url,
      ]),
    ])
  }

  async function refresh() {
    setBusy(true)
    setMsg({})
    const { data, error } = await db().functions.invoke('zoom-registrants', { body: { action: 'pull', meeting_id: meetingId } })
    setBusy(false)
    const r = (data ?? {}) as { error?: string; found?: number; added?: number; new_leads?: number }
    if (error || r.error) return setMsg({ error: r.error ?? error?.message ?? 'Could not read Zoom.' })
    setMsg({ ok: `Zoom has ${r.found ?? 0} registered · ${r.added ?? 0} new here · ${r.new_leads ?? 0} new leads.` })
    load()
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row-between">
        <span className="small muted">{rows ? `${rows.length} registered on Zoom’s form · new ones come in every 5 minutes` : 'Loading…'}</span>
        <div className="row" style={{ gap: 8 }}>
          {can('leads', 'export') && (
            <Button size="sm" variant="outline" onClick={exportCsv} disabled={!rows?.length}>
              <Download size={14} /> Export CSV
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => void refresh()} disabled={busy}>
            <RefreshCw size={14} /> {busy ? 'Reading Zoom…' : 'Refresh'}
          </Button>
        </div>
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
                    <th>Registered</th>
                    <th>Name</th>
                    {questions.map((q) => (
                      <th key={q}>{q}</th>
                    ))}
                    <th>Link</th>
                  </tr>
                </thead>
                <tbody>
                  {page.map((r) => {
                    const name = [r.first_name, r.last_name].filter(Boolean).join(' ') || '—'
                    const contact = [r.email, r.phone].filter(Boolean).join(' · ')
                    return (
                      <tr key={r.id}>
                        <td className="small nowrap">{at(r.registered_at)}</td>
                        <td>
                          <div>{r.lead_id ? <Link to={`/leads/${r.lead_id}`}>{name}</Link> : name}</div>
                          {contact && <div className="small muted">{contact}</div>}
                        </td>
                        {questions.map((q) => (
                          <td key={q} className="small">
                            {String((r.answers ?? []).find((a) => (a.title ?? '').trim() === q)?.value ?? '').trim() || '—'}
                          </td>
                        ))}
                        <td className="nowrap">
                          {r.short_link || r.join_url ? (
                            <button
                              type="button"
                              className="link-btn small"
                              title={`Their own Zoom joining link: ${r.short_link ?? r.join_url}`}
                              onClick={() =>
                                void navigator.clipboard.writeText(r.short_link ?? r.join_url ?? '').then(() => {
                                  setCopied(r.id)
                                  window.setTimeout(() => setCopied((c) => (c === r.id ? null : c)), 1500)
                                })
                              }
                            >
                              {copied === r.id ? <Check size={13} /> : <Copy size={13} />} {copied === r.id ? 'Copied' : 'Copy'}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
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
