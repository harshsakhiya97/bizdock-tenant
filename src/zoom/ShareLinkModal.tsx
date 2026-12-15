import { APP_BASE } from '@/lib/base'
import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/Button'
import { Checkbox, Hint, Label, Select, TextInput } from '@/components/Field'
import { Modal } from '@/components/Modal'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

const EXPIRY: { value: string; label: string; ms: number | null }[] = [
  { value: 'all', label: 'All time (never expires)', ms: null },
  { value: '1h', label: '1 hour', ms: 3_600_000 },
  { value: '1d', label: '1 day', ms: 86_400_000 },
  { value: '7d', label: '7 days', ms: 7 * 86_400_000 },
  { value: '30d', label: '30 days', ms: 30 * 86_400_000 },
  { value: 'custom', label: 'Pick date & time', ms: null },
]

// the recording's tabs, in the same order (Transcript = Zoom's own; AI Transcript = show_transcript)
const SHOW = [
  { key: 'video', label: 'Video', col: 'show_video' },
  { key: 'attendees', label: 'Attendees', col: 'show_attendees' },
  { key: 'zoom_transcript', label: 'Transcript', col: 'show_zoom_transcript' },
  { key: 'transcript', label: 'AI Transcript', col: 'show_transcript' },
  { key: 'summary', label: 'AI Summary', col: 'show_summary' },
  { key: 'qa', label: 'Q&A', col: 'show_qa' },
  { key: 'chat', label: 'Chat', col: 'show_chat' },
  { key: 'notes', label: 'Notes', col: 'show_notes' },
] as const
type ShowKey = (typeof SHOW)[number]['key']
const NONE = Object.fromEntries(SHOW.map((s) => [s.key, s.key === 'video'])) as Record<ShowKey, boolean>

/** Recording → Copy link: a link for anyone, with its own expiry and what it shows (the watch page shows only those). */
export function ShareLinkModal({ open, onClose, recordingId, title }: { open: boolean; onClose: () => void; recordingId: string; title?: string | null }) {
  const tenant = useTenant()
  const [expiry, setExpiry] = useState('all')
  const [until, setUntil] = useState('')
  const [show, setShow] = useState<Record<ShowKey, boolean>>(NONE)
  const [download, setDownload] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!open) return
    setExpiry('all')
    setUntil('')
    setDownload(false)
    setShow(NONE)
    setError(null)
    setUrl(null)
    setCopied(false)
  }, [open])

  const copy = (u: string) =>
    navigator.clipboard.writeText(u).then(
      () => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1500)
      },
      () => undefined,
    )

  async function create() {
    setError(null)
    if (!SHOW.some((s) => show[s.key])) return setError('Tick at least one thing to show.')
    let expires_at: string | null = null
    if (expiry === 'custom') {
      if (!until) return setError('Pick the date and time the link stops working.')
      const t = new Date(until)
      if (Number.isNaN(t.getTime()) || t.getTime() <= Date.now()) return setError('Pick a date and time in the future.')
      expires_at = t.toISOString()
    } else {
      const ms = EXPIRY.find((e) => e.value === expiry)?.ms
      if (ms) expires_at = new Date(Date.now() + ms).toISOString()
    }
    setBusy(true)
    const { data, error: e } = await db()
      .from('recording_share_links')
      .insert({
        tenant_id: tenant.id,
        recording_id: recordingId,
        expires_at,
        ...Object.fromEntries(SHOW.map((s) => [s.col, show[s.key]])),
        allow_download: show.video && download,
      })
      .select('token')
      .single()
    setBusy(false)
    if (e || !data) return setError(e?.message ?? 'Couldn’t make the link.')
    const u = `${window.location.origin}${APP_BASE}zoom/${data.token}`
    setUrl(u)
    void copy(u)
  }

  const until24 = expiry === 'custom' && until ? new Date(until).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''
  return (
    <Modal
      open={open}
      onClose={onClose}
      width={460}
      title={`Share recording${title ? ` · ${title}` : ''}`}
      footer={
        url ? (
          <div className="foot-end">
            <Button onClick={onClose}>Done</Button>
          </div>
        ) : (
          <>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <div className="foot-end">
              <Button onClick={() => void create()} disabled={busy}>
                <Copy size={14} /> {busy ? 'Making link…' : 'Create & copy link'}
              </Button>
            </div>
          </>
        )
      }
    >
      {url ? (
        <div className="share-done">
          <Label>Link (anyone with it can watch)</Label>
          <div className="share-url">
            <code>{url}</code>
            <button type="button" className="link-btn" onClick={() => void copy(url)}>
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy link'}
            </button>
          </div>
          <Hint>
            {expiry === 'all' ? 'It never expires.' : `It stops working ${expiry === 'custom' ? `on ${until24}` : `after ${EXPIRY.find((e) => e.value === expiry)?.label}`}.`} Shows:{' '}
            {SHOW.filter((s) => show[s.key])
              .map((s) => s.label)
              .join(', ')}
            {show.video ? (download ? ' · download allowed' : ' · no download') : ''}.
          </Hint>
        </div>
      ) : (
        <div className="share-form">
          <div>
            <Label htmlFor="share-exp">Link works for</Label>
            <Select id="share-exp" value={expiry} onChange={(e) => setExpiry(e.target.value)}>
              {EXPIRY.map((e) => (
                <option key={e.value} value={e.value}>
                  {e.label}
                </option>
              ))}
            </Select>
            {expiry === 'custom' && <TextInput type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} style={{ marginTop: 8 }} />}
          </div>
          <div>
            <Label>Show on the page</Label>
            <div className="share-checks">
              {SHOW.map((s) => (
                <Checkbox key={s.key} id={`share-${s.key}`} label={s.label} checked={show[s.key]} onChange={(v) => setShow((x) => ({ ...x, [s.key]: v }))} />
              ))}
            </div>
          </div>
          {show.video && (
            <Checkbox id="share-download" label="Allow download" description="Off: the video player has no Download option." checked={download} onChange={setDownload} />
          )}
          {error && <div className="alert alert-error small">{error}</div>}
        </div>
      )}
    </Modal>
  )
}
