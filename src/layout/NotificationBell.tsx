import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Bell, Target } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { db } from '@/lib/supabase'
import { useClickOutside } from '@/lib/useClickOutside'
import { useTenant } from '@/tenant/useTenant'

type Note = { id: string; kind: string; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null }

/** Header bell: the person's in-app notifications (e.g. Video Editing target reminders). Opening one marks it read. */
export function NotificationBell() {
  const tenant = useTenant()
  const { membership } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState<Note[]>([])
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useClickOutside(ref, open, close)
  const me = membership?.id

  const load = useCallback(() => {
    if (!me) return
    void db()
      .from('notifications')
      .select('id, kind, title, body, link, created_at, read_at')
      .eq('tenant_id', tenant.id)
      .eq('member_id', me)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data }) => setNotes((data ?? []) as Note[]))
  }, [me, tenant.id])
  useEffect(() => {
    load()
    const t = window.setInterval(load, 5 * 60 * 1000)
    return () => window.clearInterval(t)
  }, [load])

  const unread = notes.filter((n) => !n.read_at)
  async function markRead(ids: string[]) {
    if (!ids.length) return
    const at = new Date().toISOString()
    setNotes((l) => l.map((n) => (ids.includes(n.id) ? { ...n, read_at: n.read_at ?? at } : n)))
    await db().from('notifications').update({ read_at: at }).in('id', ids)
  }

  return (
    <div className="nb" ref={ref}>
      <button type="button" className="bell" onClick={() => setOpen((o) => !o)} aria-label="Notifications">
        <Bell size={19} />
        {unread.length > 0 && <span className="nb-count">{unread.length > 9 ? '9+' : unread.length}</span>}
      </button>
      {open && (
        <div className="nb-menu">
          <div className="nb-head">
            <b>Notifications</b>
            {unread.length > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void markRead(unread.map((n) => n.id))}>
                Mark all read
              </button>
            )}
          </div>
          {!notes.length ? (
            <div className="muted small nb-empty">You’re all caught up.</div>
          ) : (
            notes.map((n) => (
              <button
                key={n.id}
                type="button"
                className={n.read_at ? 'nb-item' : 'nb-item is-unread'}
                onClick={() => {
                  void markRead([n.id])
                  setOpen(false)
                  if (n.link) navigate(n.link)
                }}
              >
                <span className="nb-ico">
                  <Target size={15} />
                </span>
                <span className="nb-text">
                  <b>{n.title}</b>
                  {n.body && <span style={{ whiteSpace: 'pre-line' }}>{n.body}</span>}
                  <small>{new Date(n.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
