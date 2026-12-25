import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/Button'
import { FormSection } from '@/components/Field'
import { db } from '@/lib/supabase'

type Up = { id: string; part: number; title: string | null; status: 'pending' | 'done' | 'error' | 'no_recording'; error: string | null; updated_at: string }

/** A batch session → TagMango: its recording's chapter(s) on the course, or why not (with Retry) */
export function BatchTagMango({ eventId, courseTitle, canEdit, over }: { eventId: string; courseTitle: string | null; canEdit: boolean; over: boolean }) {
  const [rows, setRows] = useState<Up[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const load = useCallback(() => {
    void db()
      .from('batch_tm_uploads')
      .select('id, part, title, status, error, updated_at')
      .eq('event_id', eventId)
      .order('part')
      .then(({ data }) => setRows((data ?? []) as Up[]))
  }, [eventId])
  useEffect(load, [load])

  async function retry() {
    setBusy(true)
    setMsg(null)
    const { error } = await db().rpc('batch_tm_retry', { p_event: eventId })
    setBusy(false)
    if (error) return setMsg(error.message)
    setMsg('It’s tried again within a minute or two.')
    load()
  }

  const failed = (rows ?? []).some((r) => r.status === 'error' || r.status === 'no_recording')
  return (
    <FormSection title="TagMango">
      {!rows ? (
        <div className="muted small">Loading…</div>
      ) : !rows.length ? (
        <div className="muted small">
          {over
            ? 'Waiting for the Zoom recording: once BizDock has copied it, it goes to TagMango'
            : 'After the session, its Zoom recording goes to TagMango'}
          {courseTitle ? ` (${courseTitle})` : ''}.
        </div>
      ) : (
        <div className="stack" style={{ gap: 6 }}>
          {rows.map((r) => (
            <div key={r.id} className="row" style={{ gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
              <span className={`badge ${r.status === 'done' ? 'badge-success' : r.status === 'pending' ? 'badge-warning' : r.status === 'no_recording' ? 'badge-muted' : 'badge-danger'}`}>
                {r.status === 'done' ? '✓ On TagMango' : r.status === 'pending' ? 'Uploading…' : r.status === 'no_recording' ? 'No recording to upload' : 'Not uploaded'}
              </span>
              {r.title && <b>{r.title}</b>}
              {courseTitle && r.status === 'done' && <span className="muted small">in {courseTitle}</span>}
              {r.status === 'error' && r.error && <span className="err-text small">{r.error}</span>}
            </div>
          ))}
        </div>
      )}
      {canEdit && failed && (
        <div className="row" style={{ gap: 8, alignItems: 'center', marginTop: 8 }}>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void retry()}>
            <RefreshCw size={14} /> Retry
          </Button>
          {msg && <span className="muted small">{msg}</span>}
        </div>
      )}
    </FormSection>
  )
}
