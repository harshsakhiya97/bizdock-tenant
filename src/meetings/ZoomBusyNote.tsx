import { useEffect, useState } from 'react'
import { clock } from '@/components/SlotCalendar'
import { db } from '@/lib/supabase'

type Clash = { kind: string; title: string; start_time: string; end_time: string | null }

/**
 * Under the Zoom account: what else is already on that account at this time (meetings and webinars in this workspace).
 * Only a warning — the meeting can still be made on it.
 */
export function ZoomBusyNote({ tenantId, accountId, date, start, end, excludeId }: { tenantId: string; accountId: string; date: string; start: string; end: string; excludeId?: string | null }) {
  const [list, setList] = useState<Clash[]>([])
  useEffect(() => {
    if (!accountId || !date || !start || !end || end <= start) return setList([])
    let live = true
    const t = window.setTimeout(() => {
      void db()
        .rpc('zoom_account_busy', { p_tenant: tenantId, p_account: accountId, p_date: date, p_start: start, p_end: end, p_exclude: excludeId ?? null })
        .then(({ data }) => live && setList((data ?? []) as Clash[]))
    }, 250)
    return () => {
      live = false
      window.clearTimeout(t)
    }
  }, [tenantId, accountId, date, start, end, excludeId])
  if (!list.length) return null
  return (
    <div className="zoom-busy">
      <b>This Zoom account already has {list.length === 1 ? 'a meeting' : `${list.length} meetings`} at this time:</b>
      {list.map((c, i) => (
        <span key={i}>
          {clock(c.start_time)}
          {c.end_time ? ` – ${clock(c.end_time)}` : ''} · {c.title}
          {c.kind === 'webinar' ? ' (webinar)' : ''}
        </span>
      ))}
      <small>You can still create it on this account.</small>
    </div>
  )
}
