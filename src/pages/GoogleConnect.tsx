import { useEffect, useState } from 'react'
import { db } from '@/lib/supabase'
import { cidText, finishGoogle, type GConnectResult } from '@/google/api'

/**
 * <app>/google-connect?state=…: where the Connect Google Ads / Connect Google Drive popup ends (Google Ads: Lists the ad accounts the Google login sees,
 * the person ticks which to bring in and presses Connect; then it shows how it went and closes.
 */
export function GoogleConnectPage() {
  const state = new URLSearchParams(window.location.search).get('state') ?? ''
  const [r, setR] = useState<GConnectResult | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const tell = (ok: boolean, message: string) => {
    try {
      window.opener?.postMessage({ source: 'bizdock-google', ok, message }, window.location.origin)
    } catch {
      // the app also reads the result itself
    }
  }

  useEffect(() => {
    let tries = 0
    let stop = false
    const read = async () => {
      const { data } = await db().rpc('google_oauth_result', { p_state: state })
      const res = (data ?? null) as GConnectResult | null
      if (stop) return
      if (res && (typeof res.ok === 'boolean' || res.pick)) {
        setR(res)
        if (res.pick) {
          // ticked: the accounts already coming in here, else all of them
          const list = res.accounts ?? []
          const had = list.filter((a) => a.already)
          setPicked(new Set((had.length ? had : list).map((a) => a.id)))
        } else if (res.ok) {
          tell(true, String(res.message ?? ''))
          window.setTimeout(() => window.close(), 1500)
        }
      } else if (++tries < 10) window.setTimeout(() => void read(), 800)
      else setR({ ok: false, message: 'Couldn’t read how it went: check System Connections.' })
    }
    void read()
    return () => {
      stop = true
    }
  }, [state])

  async function save() {
    setBusy(true)
    setErr('')
    try {
      const message = await finishGoogle(state, [...picked])
      setR({ ok: true, message })
      tell(true, message)
      window.setTimeout(() => window.close(), 2000)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  if (r?.pick) {
    const list = r.accounts ?? []
    const shown = q.trim() ? list.filter((a) => `${a.name ?? ''} ${a.id} ${cidText(a.id)} ${a.via_name ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())) : list
    const all = shown.length > 0 && shown.every((a) => picked.has(a.id))
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--bg, #f6f7f9)', padding: 16 }}>
        <div className="card" style={{ maxWidth: 520, width: '100%', padding: '24px 28px' }}>
          <b style={{ fontSize: 17 }}>Pick your Google Ads accounts</b>
          <div className="muted small" style={{ marginTop: 4 }}>
            {r.email ? `${r.email} · ` : ''}
            {list.length} account{list.length === 1 ? '' : 's'} found. BizDock only reads spend and results.
          </div>
          {list.length > 6 && (
            <input className="input" style={{ marginTop: 14, width: '100%' }} placeholder="Search by name or ID" value={q} onChange={(e) => setQ(e.target.value)} />
          )}
          <label className="row" style={{ gap: 8, marginTop: 14, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={all}
              onChange={() =>
                setPicked((p) => {
                  const n = new Set(p)
                  for (const a of shown) {
                    if (all) n.delete(a.id)
                    else n.add(a.id)
                  }
                  return n
                })
              }
            />
            <span className="muted">Select all{q.trim() ? ' shown' : ''}</span>
          </label>
          <div style={{ maxHeight: 360, overflowY: 'auto', marginTop: 8, border: '1px solid var(--border, #e5e7eb)', borderRadius: 10 }}>
            {shown.map((a) => (
              <label key={a.id} className="row" style={{ gap: 10, padding: '10px 12px', borderBottom: '1px solid var(--border, #eef0f3)', cursor: 'pointer', alignItems: 'flex-start' }}>
                <input type="checkbox" style={{ marginTop: 3 }} checked={picked.has(a.id)} onChange={() => toggle(a.id)} />
                <span style={{ minWidth: 0 }}>
                  <b style={{ fontWeight: 600 }}>{a.name || cidText(a.id)}</b>
                  <span className="muted small" style={{ display: 'block' }}>
                    {cidText(a.id)}
                    {a.currency ? ` · ${a.currency}` : ''}
                    {a.via ? ` · under ${a.via_name || cidText(a.via)}` : ''}
                    {a.already ? ' · already in BizDock' : ''}
                  </span>
                </span>
              </label>
            ))}
            {!shown.length && <div className="muted small" style={{ padding: 12 }}>No account matches.</div>}
          </div>
          {err && <div className="err-text" style={{ marginTop: 10 }}>{err}</div>}
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => window.close()}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !picked.size} onClick={() => void save()}>
              {busy ? 'Connecting…' : `Connect ${picked.size} account${picked.size === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      </div>
    )
  }

  const icon = !r ? '⏳' : r.ok ? '✅' : '⚠️'
  const what = r?.kind === 'drive' ? 'Google Drive' : r?.kind === 'gmail' ? 'Gmail' : 'Google Ads'
  const title = !r ? 'Connecting Google…' : r.ok ? `${what} connected` : `${what} not connected`
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--bg, #f6f7f9)', padding: 16 }}>
      <div className="card" style={{ maxWidth: 400, width: '100%', padding: '28px 32px', textAlign: 'center' }}>
        <div style={{ fontSize: 34, marginBottom: 8 }}>{icon}</div>
        <b>{title}</b>
        {r?.message && <div className="muted" style={{ marginTop: 6 }}>{r.message}</div>}
        {r?.ok && <div className="muted small" style={{ marginTop: 6 }}>This window closes by itself.</div>}
        {r && !r.ok && <div className="muted small" style={{ marginTop: 6 }}>You can close this window.</div>}
      </div>
    </div>
  )
}
