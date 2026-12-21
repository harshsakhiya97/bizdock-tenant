import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { TextArea } from '@/components/Field'
import { waitForZoom, type ZoomMade } from './api'

export type ZoomResult =
  /** made on Zoom; copied: the invite went to the clipboard (false = the browser blocked it: show it to copy by hand) */
  | { state: 'made'; copied: boolean; invite: string | null }
  | { state: 'error'; error: string }
  /** still not there after a minute */
  | { state: 'slow' }

/** after saving a new Zoom meeting: wait until it's made on Zoom, then (Save & copy invite) copy its invitation */
export async function afterZoomSave(id: string, copy: boolean, invite: (z: ZoomMade) => string): Promise<ZoomResult> {
  const z = await waitForZoom(id)
  if (!z) return { state: 'slow' }
  if (!z.zoom_meeting_id) return { state: 'error', error: z.zoom_error ?? 'Zoom didn’t create it.' }
  if (!copy) return { state: 'made', copied: false, invite: null }
  const text = invite(z)
  try {
    await navigator.clipboard.writeText(text)
    return { state: 'made', copied: true, invite: text }
  } catch {
    return { state: 'made', copied: false, invite: text }
  }
}

/** the panel stays open: why (Zoom's error / still waiting), or the invite to copy when the browser blocked copying */
export function zoomResultError(r: ZoomResult) {
  if (r.state === 'error') return `Saved, but Zoom couldn’t create it: ${r.error} Open the meeting to try again.`
  if (r.state === 'slow') return 'Saved. Zoom is taking longer than usual; its link will show in the meeting shortly.'
  return null
}

export function InviteToCopy({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="alert alert-info stack" style={{ gap: 8 }}>
      <b>Created on Zoom. Copy the invite:</b>
      <TextArea rows={8} readOnly value={text} onFocus={(e) => e.currentTarget.select()} />
      <div>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() =>
            void navigator.clipboard.writeText(text).then(() => {
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1500)
            })
          }
        >
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy invite'}
        </button>
      </div>
    </div>
  )
}
