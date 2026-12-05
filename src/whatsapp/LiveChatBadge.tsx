import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

/**
 * Side menu → WhatsApp → Individual chat: how many live chats wait for our answer
 * (they wrote in the last 24 hours and their message is the last one). Refreshes on every page change and every minute.
 */
export function LiveChatBadge() {
  const tenant = useTenant()
  const { pathname } = useLocation()
  const [n, setN] = useState(0)
  useEffect(() => {
    let off = false
    const from = new Date(Date.now() - 2 * 86_400_000).toLocaleDateString('en-CA')
    const load = () =>
      void db()
        .rpc('wa_chats', { p_tenant: tenant.id, p_from: from, p_to: null, p_q: null, p_offset: 0, p_limit: 1, p_live: true })
        .then(({ data }) => !off && setN(Number((data as { waiting?: number } | null)?.waiting ?? 0)))
    load()
    const t = window.setInterval(load, 60_000)
    return () => {
      off = true
      window.clearInterval(t)
    }
  }, [tenant.id, pathname])
  if (!n) return null
  return (
    <span className="count-pill is-alert" title={`${n} live ${n === 1 ? 'chat waits' : 'chats wait'} for a reply`}>
      {n > 99 ? '99+' : n}
    </span>
  )
}
