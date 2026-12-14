import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { Globe, Video } from 'lucide-react'
import { errText } from '@/aicalls/api'
import { db } from '@/lib/supabase'

/** <app>/connect/<token> (no login): the owner of the accounts connects their own YouTube / Facebook to the workspace's Social media report. */
export function ConnectPage() {
  const { token = '' } = useParams()
  const [info, setInfo] = useState<{ company: string; grp: string | null; note: string | null; youtube: boolean; facebook: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState('')
  const q = new URLSearchParams(window.location.search)
  const done =
    q.get('yt') === 'connected'
      ? `YouTube connected: ${q.get('name') ?? ''}. Thank you! You can connect another channel or close this page.`
      : q.get('fb') === 'ok'
        ? `Facebook connected: ${q.get('pages') ?? 0} page(s). Thank you! You can close this page.`
        : null
  const failed = q.get('yt') === 'error' ? q.get('msg') : q.get('fb') === 'cancelled' ? 'Facebook connect was cancelled.' : null

  useEffect(() => {
    void db()
      .functions.invoke('social-tracker', { body: { action: 'pub_info', token } })
      .then(async ({ data, error: e }) => {
        const why = (data as { error?: string } | null)?.error ?? (e ? await errText(e) : null)
        if (why) setError(why)
        else setInfo(data as typeof info)
      })
  }, [token])

  const go = async (kind: 'youtube' | 'facebook') => {
    setBusy(kind)
    setError(null)
    const { data, error: e } = await db().functions.invoke('social-tracker', { body: { action: 'pub_connect', token, kind, return_to: window.location.href.split('?')[0] } })
    const why = (data as { error?: string } | null)?.error ?? (e ? await errText(e) : null)
    if (why || !(data as { url?: string } | null)?.url) {
      setError(why ?? 'Could not start the sign-in.')
      setBusy('')
      return
    }
    window.location.href = (data as { url: string }).url
  }

  return (
    <div style={{ maxWidth: 520, margin: '40px auto', padding: 24, fontFamily: 'inherit' }}>
      <div className="panel" style={{ padding: 24 }}>
        <h2 style={{ marginTop: 0 }}>Connect your accounts</h2>
        {info && (
          <p className="muted">
            {info.company} tracks the numbers of your social accounts{info.grp ? ` (${info.grp})` : ''}. Connecting gives the exact YouTube subscriber count and Facebook post views. It is read only: nothing is posted or changed.
          </p>
        )}
        {info?.note && <p>{info.note}</p>}
        {done && <div className="alert alert-success small">{done}</div>}
        {failed && <div className="alert alert-error small">{failed}</div>}
        {error && <div className="alert alert-error small">{error}</div>}
        {!info && !error && <div className="muted small">Loading…</div>}
        {info && (
          <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
            {info.youtube && (
              <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => go('youtube')}>
                <Video size={16} /> {busy === 'youtube' ? 'Opening Google…' : 'Connect YouTube'}
              </button>
            )}
            {info.youtube && <div className="muted small">Pick the channel on Google’s screen and tick both boxes. One channel per click: click again for the next channel.</div>}
            {info.facebook && (
              <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => go('facebook')}>
                <Globe size={16} /> {busy === 'facebook' ? 'Opening Facebook…' : 'Connect Facebook pages'}
              </button>
            )}
            {info.facebook && <div className="muted small">Sign in with the personal profile that is admin of the pages, and keep the pages ticked.</div>}
            {!info.youtube && !info.facebook && <div className="muted small">Connecting is not set up yet. Please ask the team.</div>}
          </div>
        )}
      </div>
    </div>
  )
}
