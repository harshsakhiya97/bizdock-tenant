import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

/** <app>/join/<meeting-id>: the common link of a (recurring) Zoom meeting, for anyone (no login).
 *  Opens the session that's on now or the next one — or Zoom's registration form when it needs registration. */
export function ZoomJoinPage() {
  const tenant = useTenant()
  const { id = '' } = useParams()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      const { data, error: e } = await db().functions.invoke('zoom', { body: { action: 'join', tenant_id: tenant.id, zoom_id: id } })
      let why = data?.error as string | undefined
      if (e && !why) {
        const ctx = (e as { context?: Response }).context
        why = (await ctx?.json?.().catch(() => null))?.error ?? 'Meeting not found.'
      }
      if (why) return setError(why)
      if (data?.url) window.location.replace(String(data.url))
    })()
  }, [tenant.id, id])

  return (
    <div className="watch-page">
      <div className="watch-card" style={{ textAlign: 'center' }}>
        <h1>{tenant.app_name || tenant.name}</h1>
        <p className="muted">{error ?? 'Opening the meeting in Zoom…'}</p>
      </div>
    </div>
  )
}
