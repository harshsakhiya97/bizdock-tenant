import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { Md } from '@/ai/AiInsights'
import { Tabs } from '@/components/ui'
import { TranscriptList } from '@/zoom/RecordingPanel'

type Said = { name: string | null; body: string; answer: string | null; said_at: string | null }
type Watch = {
  title: string | null
  recorded_at: string | null
  duration_sec: number | null
  video_url: string | null
  audio_url: string | null
  summary: string | null
  transcript: string | null
  zoom_transcript?: string | null
  notes?: string | null
  attendees?: { name: string | null; join_time: string | null; leave_time: string | null; minutes: number }[] | null
  qa?: Said[] | null
  chat?: Said[] | null
  show?: { video: boolean; attendees?: boolean; zoom_transcript?: boolean; transcript: boolean; summary: boolean; qa?: boolean; chat?: boolean; notes: boolean }
  allow_download?: boolean
}
const clock = (s: string | null) => (s ? new Date(s).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }) : '—')

function SaidList({ list, empty }: { list: Said[] | null | undefined; empty: string }) {
  if (!list?.length) return <p className="muted small">{empty}</p>
  return (
    <ul className="zp-comments">
      {list.map((c, i) => (
        <li key={i}>
          <div className="zp-who">
            <b>{c.name || 'Someone'}</b> <span className="muted small">{clock(c.said_at)}</span>
          </div>
          <div>{c.body}</div>
          {c.answer && <div className="muted small">Answer: {c.answer}</div>}
        </li>
      ))}
    </ul>
  )
}

/** <app>/zoom/<meeting-id>: a Zoom meeting's / webinar's recording, for anyone with the link (no login) */
export function ZoomWatchPage() {
  const tenant = useTenant()
  const { id = '' } = useParams()
  const [rec, setRec] = useState<Watch | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState('')

  useEffect(() => {
    void (async () => {
      const { data, error: e } = await db().functions.invoke('zoom', { body: { action: 'watch', tenant_id: tenant.id, zoom_id: id } })
      let why = data?.error as string | undefined
      if (e && !why) {
        const ctx = (e as { context?: Response }).context
        why = (await ctx?.json?.().catch(() => null))?.error ?? 'Recording not found.'
      }
      if (why) setError(why)
      else setRec(data as Watch)
    })()
  }, [tenant.id, id])

  const when = rec?.recorded_at
    ? new Date(rec.recorded_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
    : ''
  return (
    <div className="watch-page">
      <div className="watch-card">
        {error ? (
          <p className="muted">{error}</p>
        ) : !rec ? (
          <p className="muted">Loading the recording…</p>
        ) : (
          <>
            <h1>{rec.title || 'Meeting recording'}</h1>
            <p className="muted small">
              {[when, rec.duration_sec ? `${Math.round(rec.duration_sec / 60)} min` : '', tenant.app_name || tenant.name].filter(Boolean).join(' · ')}
            </p>
            {(() => {
              // a share link shows only what was ticked; an old link (no choices) shows everything there is
              const show = rec.show ?? { video: true, summary: true, notes: !!rec.notes, transcript: true }
              const tabs = [
                show.attendees && 'Attendees',
                show.zoom_transcript && 'Transcript',
                show.transcript && (rec.show ? 'AI Transcript' : 'Transcript'),
                show.summary && 'AI Summary',
                show.qa && 'Q&A',
                show.chat && 'Chat',
                show.notes && 'Notes',
              ].filter(Boolean) as string[]
              const media = show.video && (rec.video_url || rec.audio_url)
              const current = tabs.includes(tab) ? tab : tabs[0]
              // a share link without Allow download: no Download in the player's menu, no right-click Save
              const noDl = rec.show ? !rec.allow_download : false
              const player = rec.video_url ? (
                <video className="watch-media" src={rec.video_url} controls playsInline preload="metadata" {...(noDl ? { controlsList: 'nodownload', onContextMenu: (e: React.MouseEvent) => e.preventDefault() } : {})} />
              ) : (
                <audio className="watch-media" src={rec.audio_url!} controls preload="metadata" {...(noDl ? { controlsList: 'nodownload', onContextMenu: (e: React.MouseEvent) => e.preventDefault() } : {})} />
              )
              const side = tabs.length > 0 && (
                <div className="watch-side">
                  {tabs.length > 1 ? <Tabs tabs={tabs} value={current} onChange={setTab} /> : <b>{tabs[0]}</b>}
                  <div className="watch-side-body">
                    {current === 'Notes' ? (
                      rec.notes ? <Md text={rec.notes} /> : <p className="muted small">No notes.</p>
                    ) : current === 'Attendees' ? (
                      rec.attendees?.length ? (
                        <table className="table table-compact zp-table">
                          <thead>
                            <tr>
                              <th>Name</th>
                              <th>Joined</th>
                              <th>Left</th>
                              <th style={{ textAlign: 'right' }}>Minutes</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rec.attendees.map((a, i) => (
                              <tr key={i}>
                                <td>{a.name || '—'}</td>
                                <td className="nowrap">{clock(a.join_time)}</td>
                                <td className="nowrap">{clock(a.leave_time)}</td>
                                <td style={{ textAlign: 'right' }}>{a.minutes}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <p className="muted small">No attendance.</p>
                      )
                    ) : current === 'Q&A' ? (
                      <SaidList list={rec.qa} empty="No questions." />
                    ) : current === 'Chat' ? (
                      <SaidList list={rec.chat} empty="No chat." />
                    ) : current === 'Transcript' && rec.show ? (
                      rec.zoom_transcript ? <TranscriptList text={rec.zoom_transcript} /> : <p className="muted small">No transcript from Zoom.</p>
                    ) : current === 'AI Summary' ? (
                      rec.summary ? <Md text={rec.summary} /> : <p className="muted small">No summary yet.</p>
                    ) : rec.transcript ? (
                      <TranscriptList text={rec.transcript} />
                    ) : (
                      <p className="muted small">No transcript yet.</p>
                    )}
                  </div>
                </div>
              )
              // the video on the left, the rest on the right (below it on a phone); one of them alone takes the full width
              return media && side ? (
                <div className="watch-grid">
                  <div>{player}</div>
                  {side}
                </div>
              ) : media ? (
                player
              ) : (
                <div className="watch-solo">{side}</div>
              )
            })()}
          </>
        )}
      </div>
    </div>
  )
}
