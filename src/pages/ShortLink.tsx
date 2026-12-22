import { useEffect, useState } from 'react'
import { Navigate, useParams } from 'react-router'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

/**
 * <app>/<code>: opens the URL of a link made by a workflow's Generate link step, or an affiliate link (no login);
 * <app>/<webinar-link>: a webinar's common join link → the Zoom meeting of its current date (on now, else the next one);
 * <app>/<meeting-link>: a meeting's short link → its link until it's over (a repeating one: the session on now, else the next).
 */
/** one affiliate click per page load and code */
const affOpening = new Map<string, Promise<unknown>>()
/** this browser's visitor id (kept), to tell a new visitor from a repeat one */
function visitorId() {
  try {
    let v = localStorage.getItem('aff.visitor')
    if (!v) {
      v = crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
      localStorage.setItem('aff.visitor', v)
    }
    return v
  } catch {
    return null
  }
}
function affiliateOpen(code: string) {
  let p = affOpening.get(code)
  if (!p) {
    p = Promise.resolve(db().rpc('affiliate_link_open', { p_code: code, p_ua: navigator.userAgent, p_ref: document.referrer || null, p_visitor: visitorId() })).then(({ data }) => data)
    affOpening.set(code, p)
  }
  return p
}

export function ShortLinkPage() {
  const tenant = useTenant()
  const { code = '' } = useParams()
  const isCode = /^[A-Za-z0-9]{6,16}$/.test(code)
  const isSlug = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(code) && code.length >= 3 && code.length <= 60
  const [missing, setMissing] = useState<string | null>(null)

  useEffect(() => {
    if (!isCode && !isSlug) return
    const go = (url: unknown) => typeof url === 'string' && /^https?:\/\//i.test(url) && (window.location.replace(url), true)
    void (async () => {
      try {
        if (isCode) {
          const { data } = await db().rpc('short_link_open', { p_code: code })
          if (go(data)) return
          // an affiliate link (Billing → Affiliate links): counts the click, opens the TagMango checkout with its UTMs
          // (asked once per page load, so the click is counted once even if the page sets up twice)
          const aff = await affiliateOpen(code)
          if (go(aff)) return
        }
        if (isSlug) {
          // an affiliate link with its own code (e.g. diwali-offer)
          if (!isCode && go(await affiliateOpen(code))) return
          const { data } = await db().rpc('webinar_link_open', { p_tenant: tenant.id, p_slug: code })
          if (go(data)) return
          // a meeting's short link (Create short link): its link until it's over
          const { data: m } = await db().rpc('meeting_link_open', { p_tenant: tenant.id, p_slug: code })
          const mt = m as { url?: string | null; ended?: boolean } | null
          if (mt?.ended) return setMissing('This meeting is over, so its link no longer works.')
          if (mt && go(mt.url)) return
          setMissing('This link isn’t ready yet. Please check again a little later.')
          return
        }
        setMissing('This link doesn’t exist or has expired.')
      } catch {
        setMissing('This link doesn’t exist or has expired.')
      }
    })()
  }, [code, isCode, isSlug, tenant.id])

  // not a link: the app's own pages
  if (!isCode && !isSlug) return <Navigate to="/my-day" replace />
  return (
    <div className="empty" style={{ minHeight: '60vh', display: 'grid', placeItems: 'center', textAlign: 'center', padding: 16 }}>
      {missing ?? 'Opening…'}
    </div>
  )
}
