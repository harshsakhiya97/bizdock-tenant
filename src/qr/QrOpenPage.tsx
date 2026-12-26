import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

type Open = {
  state: 'go' | 'not_yet' | 'inactive' | 'unknown'
  url: string | null
  starts_at: string | null
  brand: string
  color: string
  logo: string | null
  fallback: string | null
  contact: string
  timezone: string
}

/**
 * <app>/q/<qr_id> (public, no login): a QR code's scan. Live → straight to its destination (the page is replaced, so Back
 * doesn't return here); not started yet / not active → a small branded page. Every scan is counted.
 */
export function QrOpenPage() {
  const tenant = useTenant()
  const { qr = '' } = useParams()
  const [res, setRes] = useState<Open | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!/^[A-Za-z]{0,4}\d{1,8}$/.test(qr)) {
      setRes({ state: 'unknown', url: null, starts_at: null, brand: 'Pride Computer Education', color: '#1E4FD8', logo: null, fallback: null, contact: 'Please contact the organiser.', timezone: 'Asia/Kolkata' })
      return
    }
    void db()
      .rpc('qr_open', { p_tenant: tenant.id, p_qr: qr, p_agent: navigator.userAgent.slice(0, 300) })
      .then(({ data, error: e }) => {
        if (e || !data) return setError(true)
        const o = data as Open
        if (o.state === 'go' && o.url && /^https?:\/\//i.test(o.url)) return window.location.replace(o.url)
        // not active, with a fallback link set: there instead of the page
        if ((o.state === 'inactive' || o.state === 'unknown') && o.fallback && /^https?:\/\//i.test(o.fallback)) return window.location.replace(o.fallback)
        setRes(o)
      })
  }, [qr, tenant.id])

  if (error) return <Shell color="#1E4FD8" brand="" logo={null}>Something went wrong. Please scan again.</Shell>
  if (!res) return <Shell color="#1E4FD8" brand="" logo={null}>Opening…</Shell>
  const when = res.starts_at
    ? new Date(res.starts_at).toLocaleString('en-IN', { timeZone: res.timezone || 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    : ''
  return (
    <Shell color={res.color} brand={res.brand} logo={res.logo}>
      {res.state === 'not_yet' ? (
        <>
          <h1 style={{ fontSize: 20, margin: '0 0 8px' }}>This QR code is not active yet</h1>
          <p style={{ margin: 0 }}>It opens on {when}. Please scan again then.</p>
        </>
      ) : (
        <>
          <h1 style={{ fontSize: 20, margin: '0 0 8px' }}>This QR code is currently not active</h1>
          <p style={{ margin: 0 }}>{res.contact}</p>
        </>
      )}
      {res.fallback && (
        <a href={res.fallback} style={{ display: 'inline-block', marginTop: 18, background: res.color, color: '#fff', padding: '10px 18px', borderRadius: 10, textDecoration: 'none', fontWeight: 600 }}>
          Contact us
        </a>
      )}
    </Shell>
  )
}

function Shell({ color, brand, logo, children }: { color: string; brand: string; logo: string | null; children: React.ReactNode }) {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#fff', padding: 20, fontFamily: 'Inter, Arial, sans-serif' }}>
      <div style={{ maxWidth: 420, width: '100%', textAlign: 'center', border: `2px solid ${color}`, borderRadius: 16, padding: '28px 22px', color: '#1f2937' }}>
        {logo ? <img src={logo} alt={brand} style={{ maxHeight: 56, maxWidth: '70%', marginBottom: 12 }} /> : null}
        {brand && <div style={{ color, fontWeight: 700, fontSize: 15, marginBottom: 14 }}>{brand}</div>}
        {children}
      </div>
    </div>
  )
}
