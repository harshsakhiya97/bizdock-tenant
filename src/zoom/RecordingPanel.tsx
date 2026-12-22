import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ClipboardList, Copy, Download, FileAudio, FileText, HardDrive, Link2, MessageCircleQuestion, MessageSquare, NotebookPen, Plus, RefreshCw, Sparkles, Trash2, Upload, UserCheck, Users } from 'lucide-react'
import { Md } from '@/ai/AiInsights'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Hint, Label, TextInput } from '@/components/Field'
import { ConfirmModal, Tabs } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import { ShareLinkModal } from './ShareLinkModal'
import { checkLinkRecording } from './api'
import { addRecording, listRecordings, recordingCheck, saveRecordingNotes, recordingPlay, redoRecording, REC_BUCKET, removeRecording, type RecPlay, type RecTarget, type Recording } from './recordings'

/** a Zoom meeting's own tabs, shown in each recording's section beside the recording's tabs */
export type MeetingTabs = {
  /** the tab open first */
  first: string
  /** the recording's session: its counts and its tab */
  counts: (r: Recording) => { Attendees?: number; 'Q&A'?: number; Chat?: number }
  render: (tab: 'Attendees' | 'Q&A' | 'Chat', r: Recording) => ReactNode
  /** a tab before them all (a webinar date: Participants, who registered) */
  lead?: { label: string; count?: number; render: () => ReactNode }
  /** a meeting with Zoom registration: a Registrations tab first */
  registrations?: { count?: number; render: () => ReactNode }
}
const ZOOM_TABS = [
  ['Attendees', Users],
  ['Transcript', FileText],
  ['AI Transcript', Sparkles],
  ['AI Summary', Sparkles],
  ['Q&A', MessageCircleQuestion],
  ['Chat', MessageSquare],
  ['Notes', NotebookPen],
] as const

const when = (s: string | null) => (s ? new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '')
const mb = (n: number | null) => (n ? `${(n / 1_048_576).toFixed(n > 10_485_760 ? 0 : 1)} MB` : '')
const mins = (s: number | null) => (s ? `${Math.round(s / 60)} min` : '')

/**
 * A meeting's / webinar date's recordings: the Zoom cloud recording (copied into our storage a few minutes after it
 * ends), or one added by hand (a file or a link); its player and file path, then the summary and the transcript (AI).
 */
export function RecordingPanel({
  target,
  onCount,
  addSignal = 0,
  toolbar = true,
  shareUrl,
  compact = false,
  linkCheck = false,
  meetingTabs,
  onRows,
}: {
  target: RecTarget
  onCount?: (n: number) => void
  /** goes up: open the Add recording form (the Zoom panel's own button) */
  addSignal?: number
  /** false: no Add recording button here (the Zoom panel has it) */
  toolbar?: boolean
  /** the link anyone can open (<app>/zoom/<meeting-id>), shown on a Zoom recording */
  shareUrl?: string
  /** just the recordings (an imported Zoom recording's meeting): no intro line, no Add recording */
  compact?: boolean
  /** a meeting with a pasted Zoom link: a Check Zoom for recording button */
  linkCheck?: boolean
  /** a Zoom meeting: each recording's section has the meeting's tabs too (Attendees, Q&A, Chat) */
  meetingTabs?: MeetingTabs
  /** the recordings, each time they are loaded */
  onRows?: (rows: Recording[]) => void
}) {
  const tenant = useTenant()
  const [rows, setRows] = useState<Recording[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Recording | null>(null)
  const [check, setCheck] = useState<{ state: string | null; at: string | null } | null>(null)
  const [checking, setChecking] = useState(false)
  const [checkNote, setCheckNote] = useState<string | null>(null)
  const { kind, id } = target
  const load = useCallback(() => {
    listRecordings({ kind, id }).then(
      (r) => {
        setRows(r)
        onCount?.(r.length)
        onRows?.(r)
        // none yet: what Zoom said at the last check
        if (!r.length) void recordingCheck({ kind, id }).then(setCheck)
      },
      (e: Error) => setError(e.message),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, id])
  useEffect(load, [load])
  useEffect(() => {
    if (addSignal) setAdding(true)
  }, [addSignal])
  // while something is being copied or summarised, look again every 20 seconds
  const working = rows?.some((r) => r.copy_status === 'waiting' || (r.copy_status === 'done' && r.ai_status === 'waiting'))
  useEffect(() => {
    if (!working) return
    const t = window.setInterval(load, 20_000)
    return () => window.clearInterval(t)
  }, [working, load])

  return (
    <div className="stack rec">
      {!compact && (
      <div className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span className="muted small">The Zoom cloud recording is copied here about 30 minutes after the meeting ends, then its transcript and summary are written (Gemini AI).</span>
        {(toolbar || linkCheck) && (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {linkCheck && (
              <Button
                size="sm"
                variant="outline"
                disabled={checking}
                onClick={async () => {
                  setChecking(true)
                  setCheckNote(null)
                  setError(null)
                  try {
                    const r = await checkLinkRecording(id)
                    setCheckNote(r.note)
                    if (r.added) load()
                  } catch (e) {
                    setError((e as Error).message)
                  } finally {
                    setChecking(false)
                  }
                }}
              >
                <RefreshCw size={14} /> {checking ? 'Checking Zoom…' : 'Check Zoom for recording'}
              </Button>
            )}
            {toolbar && (
              <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
                <Plus size={14} /> Add recording
              </Button>
            )}
          </div>
        )}
      </div>
      )}
      {checkNote && <div className="alert alert-info small">{checkNote}</div>}
      {error && <div className="alert alert-error small">{error}</div>}
      {!rows ? (
        <div className="muted small">Loading…</div>
      ) : !rows.length ? (
        <RecWait check={check} />
      ) : (
        rows.map((r) => <RecordingCard key={r.id} r={r} onChanged={load} onRemove={() => setRemoving(r)} shareUrl={r.source === 'zoom' ? shareUrl : undefined} meetingTabs={meetingTabs} />)
      )}

      {adding && (
        <AddRecordingDrawer
          onClose={() => setAdding(false)}
          onSave={async (input) => {
            await addRecording(tenant.id, target, input)
            setAdding(false)
            load()
          }}
        />
      )}
      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        title="Remove this recording?"
        message={removing ? `“${removing.title ?? 'Recording'}” and its summary and transcript are removed from this meeting.` : ''}
        confirmLabel="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          const r = removing
          setRemoving(null)
          if (!r) return
          try {
            await removeRecording(r)
            load()
          } catch (e) {
            setError((e as Error).message)
          }
        }}
      />
    </div>
  )
}

/** a recording's text tabs, in this order: Zoom's transcript (Zoom recordings), AI transcript, AI summary, notes */
export const recTabs = (r: Pick<Recording, 'source'>) => [...(r.source === 'zoom' ? ['Transcript'] : []), 'AI Transcript', 'AI Summary', 'Notes']

/** one tab of a recording: Transcript (Zoom's own) · AI Transcript · AI Summary · Notes, with Write again on the AI ones */
export function RecText({ r, tab, onChanged }: { r: Recording; tab: string; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const path = r.video_path ?? r.audio_path
  async function redo() {
    setBusy(true)
    setMsg(null)
    try {
      await redoRecording(r.id)
      setMsg('Queued: it runs within a minute.')
      onChanged()
    } catch (e) {
      setMsg((e as Error).message)
    }
    setBusy(false)
  }
  const ai = tab === 'AI Transcript' || tab === 'AI Summary'
  return (
    <div className="stack" style={{ gap: 8 }}>
      {ai && r.copy_status === 'done' && r.ai_status !== 'waiting' && (path || r.source === 'zoom') && (
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void redo()}>
            {r.ai_status === 'done' ? <RefreshCw size={13} /> : <Sparkles size={13} />} {r.ai_status === 'done' ? 'Write again' : 'Write summary'}
          </button>
        </div>
      )}
      {tab === 'Notes' ? (
        <RecNotes r={r} onSaved={onChanged} />
      ) : tab === 'Transcript' ? (
        r.zoom_transcript ? (
          <TranscriptList text={r.zoom_transcript} />
        ) : (
          <div className="muted small">No transcript from Zoom (turn on Audio transcript in Zoom’s cloud recording settings). The AI Transcript is made from the audio.</div>
        )
      ) : r.copy_status === 'waiting' ? (
        <div className="muted small">Copying the recording from Zoom…</div>
      ) : r.ai_status === 'waiting' && r.copy_status === 'done' ? (
        <div className="muted small">Writing the transcript and summary… (a few minutes)</div>
      ) : tab === 'AI Summary' ? (
        r.summary ? <Md text={r.summary} /> : <div className="muted small">{r.ai_error || '—'}</div>
      ) : r.transcript ? (
        <TranscriptList text={r.transcript} />
      ) : (
        <div className="muted small">{r.ai_error || 'No transcript yet.'}</div>
      )}
      {msg && <div className="muted small">{msg}</div>}
    </div>
  )
}

function RecordingCard({ r, onChanged, onRemove, shareUrl, meetingTabs }: { r: Recording; onChanged: () => void; onRemove: () => void; shareUrl?: string; meetingTabs?: MeetingTabs }) {
  const [sharing, setSharing] = useState(false)
  const [play, setPlay] = useState<RecPlay | null>(null)
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState(meetingTabs?.first ?? 'AI Summary')
  const path = r.video_path ?? r.audio_path
  // a Zoom recording can play without our copy: from BizDock Drive, or from Zoom while Drive is being saved
  const playable = !!path || (r.source === 'zoom' && r.copy_status !== 'waiting')
  useEffect(() => {
    if (!playable) return
    recordingPlay(r.id).then(setPlay, () => setPlay(null))
  }, [r.id, playable, path, r.bz_status, r.zoom_deleted_at])
  const url = play?.video_url ?? play?.audio_url ?? null
  const isVideo = !!play?.video_url
  const hasMedia = !!url

  async function redo(copy = false) {
    setBusy(true)
    try {
      await redoRecording(r.id, copy)
      onChanged()
    } catch {
      // shown again on the next load
    }
    setBusy(false)
  }

  const copying = r.source === 'zoom' && r.copy_status === 'waiting'
  return (
    <article className="rec-card">
      <div className="rec-head">
        <FileAudio size={16} />
        <div className="rec-title">
          <b>{r.title ?? 'Recording'}</b>
          <span className="muted small">
            {[r.source === 'zoom' ? 'Zoom cloud recording' : 'Added by hand', when(r.recorded_at), mins(r.duration_sec)].filter(Boolean).join(' · ')}
          </span>
        </div>
        {r.source === 'manual' && (
          <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" title="Remove" onClick={onRemove}>
            <Trash2 size={14} />
          </button>
        )}
      </div>

      {copying ? (
        <div className="muted small">Copying the recording from Zoom…</div>
      ) : r.copy_status === 'error' ? (
        <div className="alert alert-error small">
          Couldn’t copy it from Zoom: {r.copy_error}{' '}
          <button type="button" className="link-btn" disabled={busy} onClick={() => void redo(true)}>
            Try again
          </button>
        </div>
      ) : null}

      {url && (isVideo ? <video className="rec-player" src={url} controls preload="metadata" /> : <audio className="rec-player" src={url} controls preload="metadata" />)}
      {r.source === 'zoom' && !path && playable && play && !url && <div className="muted small">The recording is being saved to BizDock Drive…</div>}
      {(hasMedia || r.link_url) && (
        <div className="rec-file small">
          {hasMedia && (
            <>
              {shareUrl ? (
                <>
                  <span className="muted">Share with anyone:</span>{' '}
                  <button type="button" className="link-btn" onClick={() => setSharing(true)}>
                    <Copy size={13} /> Copy link
                  </button>{' '}
                </>
              ) : (
                <>
                  {path ? (
                    <>
                      <span className="muted">File:</span> <code>{`${REC_BUCKET}/${path}`}</code>{' '}
                    </>
                  ) : null}
                </>
              )}
              {mb(isVideo ? r.video_size : r.audio_size)}
              {play?.from === 'drive' ? <span className="muted">From BizDock Drive · </span> : play?.from === 'zoom' ? <span className="muted">From Zoom · </span> : null}
              {play?.download_url && (
                <a className="link-btn" href={play.download_url} target="_blank" rel="noreferrer" download>
                  <Download size={13} /> Download
                </a>
              )}
              {r.video_path && r.audio_path && <span className="muted"> · audio copy kept too</span>}
            </>
          )}
          {r.link_url && (
            <a href={r.link_url} target="_blank" rel="noreferrer" className="link-btn">
              <Link2 size={13} /> {r.link_url.length > 60 ? `${r.link_url.slice(0, 60)}…` : r.link_url}
            </a>
          )}
        </div>
      )}
      {r.copy_error && r.copy_status === 'done' && <div className="muted small">{r.copy_error}</div>}
      {r.drive_status === 'done' && r.drive_folder_id ? (
        <div className="small">
          <span className="muted">Saved to Google Drive ·</span>{' '}
          <Link className="link-btn" to={`/drive?folder=${r.drive_folder_id}`}>
            <HardDrive size={13} /> Open folder
          </Link>
          {r.zoom_deleted_at ? (
            <span className="muted"> · Deleted from Zoom (in Zoom’s trash for 30 days)</span>
          ) : r.zoom_delete_error ? (
            <span className="muted"> · Couldn’t delete from Zoom: {r.zoom_delete_error}</span>
          ) : null}
        </div>
      ) : r.drive_status === 'waiting' || r.drive_status === 'copying' ? (
        <div className="muted small">Saving to Google Drive…</div>
      ) : r.drive_status === 'error' ? (
        <div className="muted small">Couldn’t save to Google Drive: {r.drive_error}</div>
      ) : null}

      {meetingTabs ? (
        // a Zoom meeting: Attendees, Transcript, AI Transcript, AI Summary, Q&A, Chat, Notes
        <div className="rec-section">
          <div className="tabs zp-tabs" role="tablist">
            {[...(meetingTabs.lead ? ([[meetingTabs.lead.label, UserCheck]] as const) : []), ...(meetingTabs.registrations ? ([['Registrations', ClipboardList]] as const) : []), ...ZOOM_TABS].map(([t, Icon]) => {
              const n = t === meetingTabs.lead?.label ? meetingTabs.lead.count : t === 'Attendees' || t === 'Q&A' || t === 'Chat' ? meetingTabs.counts(r)[t] : t === 'Registrations' ? meetingTabs.registrations?.count : undefined
              return (
                <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? ' is-active' : ''}`} onClick={() => setTab(t)}>
                  <Icon size={14} />
                  {t}
                  {n ? <span className="tab-count">{n}</span> : null}
                </button>
              )
            })}
          </div>
          {meetingTabs.lead && tab === meetingTabs.lead.label ? (
            meetingTabs.lead.render()
          ) : tab === 'Registrations' && meetingTabs.registrations ? (
            meetingTabs.registrations.render()
          ) : tab === 'Attendees' || tab === 'Q&A' || tab === 'Chat' ? (
            meetingTabs.render(tab, r)
          ) : (
            <RecText r={r} tab={tab} onChanged={onChanged} />
          )}
        </div>
      ) : (
        <div className="rec-section">
          <div className="rec-section-head">
            <Tabs tabs={recTabs(r)} value={tab} onChange={setTab} />
          </div>
          <RecText r={r} tab={tab} onChanged={onChanged} />
        </div>
      )}
      {shareUrl && <ShareLinkModal open={sharing} onClose={() => setSharing(false)} recordingId={r.id} title={r.title} />}
    </article>
  )
}

function AddRecordingDrawer({ onClose, onSave }: { onClose: () => void; onSave: (i: { title: string; file: File | null; link: string }) => Promise<void> }) {
  const [title, setTitle] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function save() {
    setError(null)
    if (!file && !link.trim()) return setError('Choose a file or paste a link.')
    if (link.trim() && !/^https?:\/\//i.test(link.trim())) return setError('The link should start with https://')
    setBusy(true)
    try {
      await onSave({ title, file, link })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={520}
      title="Add recording"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={() => void save()} disabled={busy}>
              {busy ? (file ? 'Uploading…' : 'Saving…') : 'Add recording'}
            </Button>
          </div>
        </>
      }
    >
      <div className="stack">
        <div>
          <Label htmlFor="rec-title">Title</Label>
          <TextInput id="rec-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Call recording, phone" />
        </div>
        <div>
          <Label htmlFor="rec-file">Recording file</Label>
          <label className="btn btn-outline btn-sm" htmlFor="rec-file" style={{ width: 'fit-content' }}>
            <Upload size={14} /> {file ? 'Change file' : 'Choose audio or video'}
          </label>
          <input id="rec-file" type="file" accept="audio/*,video/*" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          {file && (
            <div className="small" style={{ marginTop: 6 }}>
              {file.name} · {mb(file.size)}
            </div>
          )}
          <Hint>Saved in BizDock’s storage; its transcript and summary are written by Gemini AI within a few minutes.</Hint>
        </div>
        <div>
          <Label htmlFor="rec-link">Or a link</Label>
          <TextInput id="rec-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://drive.google.com/…" />
          <Hint>A link is saved as it is (no transcript or summary: upload the file for those).</Hint>
        </div>
      </div>
    </Drawer>
  )
}

/**
 * A transcript as a list: "[01:24] Host: …" → one row per line (time · speaker · what was said). Text without the
 * time marks is shown as it is.
 */
export function TranscriptList({ text }: { text: string }) {
  const re = /\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*/g
  const parts = text.split(re)
  // ["before", "00:16", "Host: Hello…", "00:23", "Speaker 2: …"]
  if (parts.length < 3) return <pre className="rec-transcript">{text}</pre>
  const rows: { at: string; who: string; said: string }[] = []
  for (let i = 1; i < parts.length; i += 2) {
    const line = (parts[i + 1] ?? '').trim()
    const m = /^([^:\n]{1,30}):\s+([\s\S]*)$/.exec(line)
    rows.push({ at: parts[i], who: m ? m[1].trim() : '', said: (m ? m[2] : line).trim() })
  }
  return (
    <ol className="tr-list">
      {parts[0].trim() && <li className="tr-row"><span /><span /><span>{parts[0].trim()}</span></li>}
      {rows.map((r, i) => (
        <li key={i} className="tr-row">
          <span className="tr-at">{r.at}</span>
          <b className="tr-who">{r.who}</b>
          <span>{r.said}</span>
        </li>
      ))}
    </ol>
  )
}

const hm = (d: Date) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
/** no recording yet: Zoom's answer at the last check, and when we look again */
function RecWait({ check }: { check: { state: string | null; at: string | null } | null }) {
  if (!check?.at) return <div className="muted small">No recording yet.</div>
  const at = new Date(check.at)
  const next = new Date(at.getTime() + (check.state === 'processing' ? 10 : 30) * 60_000)
  const text =
    check.state === 'processing'
      ? 'Zoom is still processing the recording.'
      : check.state === 'none'
        ? 'Zoom has no cloud recording for this yet. If it was recorded on the computer (not to the cloud), use Add recording.'
        : check.state === 'error'
          ? 'Zoom could not be asked about the recording.'
          : check.state === 'ready'
            ? 'Zoom has the recording — it is being copied here.'
            : 'No recording yet.'
  return (
    <div className={`rec-wait is-${check.state ?? 'none'}`}>
      <b>{text}</b>
      <span className="muted small">
        Checked {hm(at)}
        {check.state !== 'ready' && next.getTime() > Date.now() - 60_000 ? ` · next check about ${hm(next)}` : ''}
      </span>
    </div>
  )
}

/** notes typed on a recording: pointers, decisions… (shown on the shareable page too) */
function RecNotes({ r, onSaved }: { r: Recording; onSaved: () => void }) {
  const [editing, setEditing] = useState(!r.notes)
  const [text, setText] = useState(r.notes ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    setText(r.notes ?? '')
  }, [r.notes])
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      await saveRecordingNotes(r.id, text)
      setEditing(!text.trim())
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  if (!editing)
    return (
      <div className="stack" style={{ gap: 8 }}>
        <Md text={r.notes ?? ''} />
        <div>
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            Edit notes
          </Button>
        </div>
      </div>
    )
  return (
    <div className="stack" style={{ gap: 8 }}>
      <textarea
        className="input"
        rows={8}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'Notes from the meeting — one point per line, e.g.\n- Wants a 3-month plan\n- Send the proposal by Friday'}
      />
      <span className="muted small">Also shown on the shareable link.</span>
      {err && <div className="alert alert-error small">{err}</div>}
      <div className="row" style={{ gap: 8 }}>
        <Button size="sm" disabled={busy || text.trim() === (r.notes ?? '').trim()} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Save notes'}
        </Button>
        {r.notes && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setText(r.notes ?? '')
              setEditing(false)
            }}
          >
            Cancel
          </Button>
        )}
      </div>
    </div>
  )
}
