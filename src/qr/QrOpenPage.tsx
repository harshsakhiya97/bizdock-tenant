import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { assignQrs, okUrl, updateQr } from './api'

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
type Staff = { id: string; qr_id: string; qr_type: 'permanent' | 'reusable'; label: string | null; default_minutes: number }

const BLANK: Open = { state: 'unknown', url: null, starts_at: null, brand: 'Pride Computer Education', color: '#1E4FD8', logo: null, fallback: null, contact: 'Please contact the organiser.', timezone: 'Asia/Kolkata' }

/**
 * <app>/q/<qr_id> (public, no login): a QR code's scan.
 * - it has a link now → straight there (the page is replaced, so Back doesn't return here)
 * - not started yet → "not active yet" with the start time
 * - no link (free / ended): a logged-in team member who can change QR links is asked for one right here (it works from
 *   the next scan); everyone else sees the "not active" page (or goes to the fallback link), with a team login link.
 * Every scan is counted.
 */
export function QrOpenPage() {
  const tenant = useTenant()
  const { qr = '' } = useParams()
  const [res, setRes] = useState<Open | null>(null)
  const [staff, setStaff] = useState<Staff | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!/^[A-Za-z]{0,4}\d{1,8}$/.test(qr)) return setRes(BLANK)
    void (async () => {
      const { data, error: e } = await db().rpc('qr_open', { p_tenant: tenant.id, p_qr: qr, p_agent: navigator.userAgent.slice(0, 300) })
      if (e || !data) return setError(true)
      const o = data as Open
      if (o.state === 'go' && o.url && /^https?:\/\//i.test(o.url)) return window.location.replace(o.url)
      // no link: a team member who can set one is asked for it
      if (o.state === 'inactive') {
        const { data: s } = await db().auth.getSession()
        if (s.session) {
          const { data: info } = await db().rpc('qr_staff_info', { p_tenant: tenant.id, p_qr: qr })
          if (info) {
            setStaff(info as Staff)
            return setRes(o)
          }
        }
      }
      if ((o.state === 'inactive' || o.state === 'unknown') && o.fallback && /^https?:\/\//i.test(o.fallback)) return window.location.replace(o.fallback)
      setRes(o)
    })()
  }, [qr, tenant.id])

  if (error) return <Shell color="#1E4FD8" brand="" logo={null}>Something went wrong. Please scan again.</Shell>
  if (!res) return <Shell color="#1E4FD8" brand="" logo={null}>Opening…</Shell>
  if (staff) return <SetLink staff={staff} res={res} tenantId={tenant.id} />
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
      {res.state === 'inactive' && (
        <div style={{ marginTop: 22, fontSize: 12 }}>
          <Link to="/login" state={{ from: `/q/${qr}` }} style={{ color: '#6b7280' }}>
            Team: log in to set this QR’s link
          </Link>
        </div>
      )}
    </Shell>
  )
}

/** a team member scanned a QR with no link: paste where it should go (reusable: for how long) */
function SetLink({ staff, res, tenantId }: { staff: Staff; res: Open; tenantId: string }) {
  const [url, setUrl] = useState('')
  const [until, setUntil] = useState<string>('day')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const endIso = () => {
    const now = Date.now()
    if (until === 'none') return null
    if (until === 'today') {
      const d = new Date()
      d.setHours(23, 59, 0, 0)
      return d.toISOString()
    }
    const mins = until === 'default' ? staff.default_minutes : until === 'day' ? 1440 : until === 'week' ? 10080 : 60
    return new Date(now + mins * 60000).toISOString()
  }
  async function save() {
    const link = url.trim()
    if (!okUrl(link)) return setErr('The link must start with http:// or https://')
    setBusy(true)
    setErr(null)
    try {
      if (staff.qr_type === 'permanent') await updateQr(staff.id, { destination_url: link })
      else await assignQrs(tenantId, { ids: [staff.id], url: link, starts: null, ends: endIso(), name: `Set from scan (${staff.qr_id})` })
      setDone(link)
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy(false)
  }
  const box: React.CSSProperties = { width: '100%', padding: '11px 12px', borderRadius: 10, border: '1px solid #d1d5db', fontSize: 15, boxSizing: 'border-box' }
  return (
    <Shell color={res.color} brand={res.brand} logo={res.logo}>
      {done ? (
        <>
          <h1 style={{ fontSize: 19, margin: '0 0 8px' }}>Done ✅</h1>
          <p style={{ margin: '0 0 6px' }}>
            QR <b>{staff.qr_id}</b> now opens:
          </p>
          <p style={{ margin: 0, wordBreak: 'break-all', fontSize: 14 }}>{done}</p>
          <a href={done} style={{ display: 'inline-block', marginTop: 18, background: res.color, color: '#fff', padding: '10px 18px', borderRadius: 10, textDecoration: 'none', fontWeight: 600 }}>
            Open it
          </a>
        </>
      ) : (
        <div style={{ textAlign: 'left' }}>
          <h1 style={{ fontSize: 19, margin: '0 0 4px', textAlign: 'center' }}>QR {staff.qr_id} has no link</h1>
          <p style={{ margin: '0 0 14px', fontSize: 13, color: '#6b7280', textAlign: 'center' }}>
            {staff.label ? `${staff.label} · ` : ''}
            {staff.qr_type === 'permanent' ? 'Permanent QR' : 'Reusable QR'}. Paste where everyone who scans it should go.
          </p>
          <label style={{ fontSize: 13, fontWeight: 600 }}>Link</label>
          <input style={box} type="url" inputMode="url" placeholder="https://…" value={url} autoFocus onChange={(e) => setUrl(e.target.value)} />
          {staff.qr_type === 'reusable' && (
            <>
              <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginTop: 12 }}>Works for</label>
              <select style={box} value={until} onChange={(e) => setUntil(e.target.value)}>
                <option value="default">{staff.default_minutes} minutes</option>
                <option value="60">1 hour</option>
                <option value="today">Till 11:59 PM today</option>
                <option value="day">1 day</option>
                <option value="week">7 days</option>
                <option value="none">No end (until released)</option>
              </select>
              <p style={{ margin: '6px 0 0', fontSize: 12, color: '#6b7280' }}>After that it is free again.</p>
            </>
          )}
          {err && <p style={{ color: '#dc2626', fontSize: 13, margin: '10px 0 0' }}>{err}</p>}
          <button
            type="button"
            disabled={busy}
            onClick={() => void save()}
            style={{ marginTop: 16, width: '100%', background: res.color, color: '#fff', border: 0, padding: '12px', borderRadius: 10, fontWeight: 700, fontSize: 15, cursor: 'pointer' }}
          >
            {busy ? 'Saving…' : 'Set the link'}
          </button>
          <p style={{ margin: '10px 0 0', fontSize: 12, color: '#6b7280', textAlign: 'center' }}>Only your team sees this; others see the “not active” page.</p>
        </div>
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
