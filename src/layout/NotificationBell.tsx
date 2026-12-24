import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Bell } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { cn } from '@/lib/cn'
import { db } from '@/lib/supabase'
import { useClickOutside } from '@/lib/useClickOutside'

type Note = { id: string; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null }

/** Header bell: this person's last 30 notifications (payment approvals, creators with no deal) */
export function NotificationBell() {
  const { membership } = useAuth()
  const navigate = useNavigate()
  const me = membership?.id
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState<Note[]>([])
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useClickOutside(ref, open, close)

  const load = useCallback(() => {
    if (!me) return
    void db()
      .from('notifications')
      .select('id, title, body, link, created_at, read_at')
      .eq('member_id', me)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data }) => data && setNotes(data as Note[]))
  }, [me])
  // on opening the app, on coming back to the tab, and every 2 minutes while it is in view
  useEffect(() => {
    load()
    const see = () => {
      if (document.visibilityState === 'visible') load()
    }
    const t = window.setInterval(see, 120000)
    document.addEventListener('visibilitychange', see)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', see)
    }
  }, [load])

  async function read(ids: string[]) {
    const at = new Date().toISOString()
    setNotes((l) => l.map((n) => (ids.includes(n.id) ? { ...n, read_at: n.read_at ?? at } : n)))
    await db().from('notifications').update({ read_at: at }).in('id', ids)
  }
  const unread = notes.filter((n) => !n.read_at)

  return (
    <div className="nb" ref={ref}>
      <button
        type="button"
        className="bell"
        onClick={() => {
          if (!open) load()
          setOpen((o) => !o)
        }}
        aria-label="Notifications"
      >
        <Bell size={19} />
        {unread.length > 0 && <span className="nb-count">{unread.length}</span>}
      </button>
      {open && (
        <div className="nb-menu">
          <div className="nb-head">
            <b>Notifications</b>
            {unread.length > 0 && (
              <button type="button" className="link-btn" onClick={() => void read(unread.map((n) => n.id))}>
                Mark all read
              </button>
            )}
          </div>
          {!notes.length && <div className="muted small nb-empty">You’re all caught up.</div>}
          {notes.map((n) => (
            <button
              key={n.id}
              type="button"
              className={cn('nb-item', !n.read_at && 'is-unread')}
              onClick={() => {
                if (!n.read_at) void read([n.id])
                close()
                if (n.link) navigate(n.link)
              }}
            >
              <span className="nb-text">
                <b>{n.title}</b>
                {n.body && <span>{n.body}</span>}
                <small>{new Date(n.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
