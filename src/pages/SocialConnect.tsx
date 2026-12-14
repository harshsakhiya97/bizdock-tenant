import { useEffect, useState } from 'react'

/** <app>/social-connect?yt=…|fb=…: where the Social Media Tracker's Sign in with Google / Continue with Facebook popup ends.
 *  Tells the page that opened it how it went, then closes. */
export function SocialConnectPage() {
  const q = new URLSearchParams(window.location.search)
  const ok = q.get('yt') === 'connected' || q.get('fb') === 'ok'
  const [sent, setSent] = useState(false)

  useEffect(() => {
    try {
      window.opener?.postMessage({ source: 'bizdock-social', query: window.location.search }, window.location.origin)
      setSent(!!window.opener)
    } catch {
      // the page that opened it reloads its numbers when this window closes
    }
    const t = window.setTimeout(() => window.close(), ok ? 1500 : 4000)
    return () => window.clearTimeout(t)
  }, [ok])

  const what = q.get('yt') ? 'YouTube' : 'Facebook'
  const msg = q.get('msg') || (q.get('fb') === 'cancelled' ? 'The Facebook sign-in was cancelled.' : '')
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--bg, #f6f7f9)', padding: 16 }}>
      <div className="card" style={{ maxWidth: 400, width: '100%', padding: '28px 32px', textAlign: 'center' }}>
        <div style={{ fontSize: 34, marginBottom: 8 }}>{ok ? '✅' : '⚠️'}</div>
        <b>{ok ? `${what} connected` : `${what} not connected`}</b>
        {msg && <div className="muted" style={{ marginTop: 6 }}>{msg}</div>}
        <div className="muted small" style={{ marginTop: 6 }}>{sent || ok ? 'This window closes by itself.' : 'You can close this window.'}</div>
      </div>
    </div>
  )
}
