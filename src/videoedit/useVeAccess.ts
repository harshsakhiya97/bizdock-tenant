import { useEffect, useState } from 'react'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

/** For the side menu: is the person in the Video Editing team (or an editor), and do they lead it (or are Owner / Admin)? */
export function useVeAccess() {
  const tenant = useTenant()
  const on = (tenant.extra_pages ?? []).includes('/video-editing')
  const [acc, setAcc] = useState({ team: false, lead: false })
  useEffect(() => {
    if (!on) return
    let live = true
    void db()
      .rpc('ve_people', { p_tenant: tenant.id })
      .then(({ data }) => {
        const d = data as { lead: boolean; in_team: boolean; editor: boolean } | null
        if (live && d) setAcc({ team: d.in_team || d.editor || d.lead, lead: d.lead })
      })
    return () => {
      live = false
    }
  }, [on, tenant.id])
  return acc
}
