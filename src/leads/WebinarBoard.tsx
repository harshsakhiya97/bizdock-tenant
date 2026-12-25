import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/cn'
import { withRetry } from '@/lib/retry'
import { db } from '@/lib/supabase'
import { categoryLook } from '@/webinars/api'
import { fullName } from './labels'

type Session = {
  id: string
  webinar_id: string
  title: string
  event_date: string
  start_time: string
  end_time: string | null
  started: boolean
  has_zoom: boolean
  reg_on: boolean
}
type Reg = { lead_id: string; event_id: string; category: string | null; category_name: string | null; minutes: number | null }
type BoardData = { sessions: Session[]; regs: Reg[] }
/** a lead as leads_page_tagged gives it (what a card shows) */
type Lead = { id: string; first_name: string; last_name: string | null; phone: string; city: string | null; owner_id: string | null; created_at: string }
type ColState = { rows: Lead[]; total: number; loading: boolean; error?: string }

const NONE = 'none'
const DAYS = 7
const PAGE = 30
const istToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)
const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`)
  x.setUTCDate(x.getUTCDate() + n)
  return x.toISOString().slice(0, 10)
}
const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
const clock = (t: string) =>
  new Date(2000, 0, 1, ...(t.slice(0, 5).split(':').map(Number) as [number, number])).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
const sessionText = (s: Session) => `${fmtDay(s.event_date)} · ${clock(s.start_time)}`

/**
 * Leads → Webinars: a fixed "Not registered" column (no coming webinar session), then one column per webinar session in
 * a 7-day window (from yesterday; the arrows move it a day). Each column is read from the database page by page, with the
 * list's filters. Dragging a lead to a coming session takes them off their other coming session (and its Zoom list) and
 * runs that webinar's registration workflow for it: registered on Zoom with their own link, the joining link on WhatsApp.
 */
export function WebinarBoard({
  tenantId,
  businessId,
  args,
  canMove,
  owner,
  onOpen,
  onDone,
}: {
  tenantId: string
  businessId: string | null
  /** leads_page_tagged arguments for the list's filters (offset, limit) */
  args: (offset: number, limit: number) => Record<string, unknown>
  canMove: boolean
  owner: (id: string | null) => string | undefined
  onOpen: (id: string) => void
  onDone: (msg: string) => void
}) {
  const [from, setFrom] = useState(() => addDays(istToday(), -1))
  const to = addDays(from, DAYS - 1)
  const [data, setData] = useState<BoardData | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [cols, setCols] = useState<Record<string, ColState>>({})
  const [over, setOver] = useState<string | null>(null)
  const drag = useRef<{ lead: Lead; from: string } | null>(null)
  // cards just moved: still being registered on Zoom (lead id → session)
  const [pending, setPending] = useState<Record<string, string>>({})
  // a move that didn't go through (shown above the board, where the card was dropped)
  const [err, setErr] = useState<string | null>(null)
  const gen = useRef(0)

  const sessions = useMemo(() => data?.sessions ?? [], [data])
  const byId = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions])
  const regOf = useMemo(() => new Map((data?.regs ?? []).map((r) => [`${r.lead_id}:${r.event_id}`, r])), [data])
  const boardArg = useCallback((col: string) => (col === NONE ? `no_webinar:${from}` : `webinar:${col}`), [from])

  const loadCol = useCallback(
    async (col: string, offset: number, g: number) => {
      setCols((c) => ({ ...c, [col]: { ...(c[col] ?? { rows: [], total: 0 }), loading: true, error: undefined } }))
      const { data: d, error } = await withRetry(() => db().rpc('leads_page_tagged', { ...args(offset, PAGE), p_board: boardArg(col) }))
      if (g !== gen.current) return
      setCols((c) => {
        const prev = c[col] ?? { rows: [], total: 0, loading: false }
        if (error) return { ...c, [col]: { ...prev, loading: false, error: error.message } }
        const page = d as { total: number; rows: Lead[] }
        return { ...c, [col]: { rows: offset ? [...prev.rows, ...page.rows] : page.rows, total: page.total, loading: false } }
      })
    },
    [args, boardArg],
  )

  // the sessions in the window, then every column's first page
  const load = useCallback(() => {
    const g = ++gen.current
    setLoadErr(null)
    void withRetry(() => db().rpc('webinar_board', { p_tenant: tenantId, p_business: businessId, p_from: from, p_to: to })).then(({ data: d, error }) => {
      if (g !== gen.current) return
      if (error) return setLoadErr(error.message)
      const b = d as BoardData
      setData(b)
      setCols({})
      for (const col of [NONE, ...b.sessions.map((s) => s.id)]) void loadCol(col, 0, g)
    })
  }, [tenantId, businessId, from, to, loadCol])
  useEffect(load, [load])

  const allowed = (lead: Lead, fromCol: string, col: string) => {
    const s = byId.get(col)
    return canMove && !!s && !s.started && col !== fromCol && !regOf.has(`${lead.id}:${col}`)
  }

  /** a column's rows / count changed here (no reload): the card leaves one column and joins another */
  const shift = (lead: Lead, from: string, to: string) =>
    setCols((c) => {
      const out = { ...c }
      const a = out[from]
      if (a) out[from] = { ...a, rows: a.rows.filter((r) => r.id !== lead.id), total: Math.max(0, a.total - 1) }
      const b = out[to]
      if (b) out[to] = { ...b, rows: [lead, ...b.rows.filter((r) => r.id !== lead.id)], total: b.total + 1 }
      return out
    })

  const nice = (msg: string) => (/paid users/i.test(msg) ? 'Zoom only allows registration on a paid plan (Pro or above): upgrade the connected Zoom account.' : msg)

  /** dropped on a coming session: moved there at once; Zoom registration runs in the background (undone if it fails) */
  async function move(lead: Lead, from: string, s: Session) {
    shift(lead, from, s.id)
    setPending((p) => ({ ...p, [lead.id]: s.id }))
    const done = () =>
      setPending((p) => {
        const rest = { ...p }
        delete rest[lead.id]
        return rest
      })
    const undo = (msg: string) => {
      shift(lead, s.id, from)
      done()
      setErr(`${fullName(lead)} couldn’t be moved to ${s.title} · ${sessionText(s)}: ${nice(msg)}`)
    }
    const { data: moved, error } = await db().rpc('webinar_move_lead', { p_lead: lead.id, p_event: s.id })
    if (error) return undo(error.message)
    // the webinar's registration workflow is off: the lead is on the session, without a Zoom link or messages
    if ((moved as { workflow?: boolean } | null)?.workflow === false) {
      done()
      return onDone(`${fullName(lead)} is on ${s.title} · ${sessionText(s)}. Its registration workflow is off, so no Zoom link or WhatsApp is sent.`)
    }
    // the registration workflow registers them on Zoom: wait for their registration (or the run's error), up to a minute
    const since = new Date(Date.now() - 5000).toISOString()
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 3000))
      const [{ data: reg }, { data: run }] = await Promise.all([
        db().from('webinar_registrations').select('join_url').eq('event_id', s.id).eq('lead_id', lead.id).is('moved_to_event', null).maybeSingle(),
        db().from('workflow_runs').select('status, error').eq('lead_id', lead.id).eq('event_id', s.id).gte('updated_at', since).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
      ])
      if (reg?.join_url) {
        done()
        return onDone(`${fullName(lead)} is registered for ${s.title} · ${sessionText(s)}: the joining link goes on WhatsApp.`)
      }
      if (run && (run.status === 'failed' || run.status === 'stopped')) return undo(String(run.error ?? 'the registration failed'))
    }
    done()
  }

  const colList = [
    { key: NONE, title: 'Not registered', sub: 'No coming webinar', color: '#94a3b8' },
    ...sessions.map((s) => ({ key: s.id, title: s.title, sub: `${sessionText(s)}${s.started ? ' · Done' : ''}`, color: s.started ? '#94a3b8' : 'var(--brand)' })),
  ]

  return (
    <div className="wb">
      <div className="wb-nav">
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setFrom(addDays(from, -1))} aria-label="One day back">
          <ChevronLeft size={15} />
        </button>
        <b>
          {fmtDay(from)} – {fmtDay(to)}
        </b>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setFrom(addDays(from, 1))} aria-label="One day ahead">
          <ChevronRight size={15} />
        </button>
        {from !== addDays(istToday(), -1) && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFrom(addDays(istToday(), -1))}>
            This week
          </button>
        )}
        <small className="muted">Drag a lead to a coming session: they're registered on Zoom and get the joining link on WhatsApp.</small>
      </div>
      {err && (
        <div className="alert alert-error wb-err" role="alert">
          <span>{err}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setErr(null)}>
            Close
          </button>
        </div>
      )}
      {loadErr ? (
        <div className="empty">{loadErr}</div>
      ) : !data ? (
        <div className="empty">Loading the webinars…</div>
      ) : (
        <>
          {sessions.length === 0 && <div className="wb-note">No webinar sessions between {fmtDay(from)} and {fmtDay(to)}.</div>}
          <div className="board">
            {colList.map((c) => {
              const st = cols[c.key]
              const rows = st?.rows ?? []
              return (
                <section
                  key={c.key}
                  className={cn('board-col', over === c.key && 'is-over')}
                  onDragOver={(e) => {
                    const d = drag.current
                    if (!d || !allowed(d.lead, d.from, c.key)) return
                    e.preventDefault()
                    setOver(c.key)
                  }}
                  onDragLeave={() => setOver((o) => (o === c.key ? null : o))}
                  onDrop={(e) => {
                    e.preventDefault()
                    setOver(null)
                    const d = drag.current
                    drag.current = null
                    const s = byId.get(c.key)
                    if (d && s && allowed(d.lead, d.from, c.key)) void move(d.lead, d.from, s)
                  }}
                >
                  <header className="board-head" style={{ ['--c' as string]: c.color }}>
                    <span className="board-titles">
                      <span className="board-title cell-clip">{c.title}</span>
                      <small className="board-sub">{c.sub}</small>
                    </span>
                    <span className="badge badge-muted">{st ? st.total.toLocaleString('en-IN') : '…'}</span>
                  </header>
                  <div className="board-cards">
                    {rows.map((l) => {
                      const reg = regOf.get(`${l.id}:${c.key}`)
                      const cat = reg ? categoryLook(reg.category, reg.category_name) : null
                      return (
                        <article
                          key={l.id}
                          className="board-card"
                          draggable={canMove && !pending[l.id]}
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', l.id)
                            e.dataTransfer.effectAllowed = 'move'
                            drag.current = { lead: l, from: c.key }
                          }}
                          onDragEnd={() => {
                            drag.current = null
                            setOver(null)
                          }}
                          onClick={() => onOpen(l.id)}
                        >
                          <div className="row-between" style={{ gap: 6 }}>
                            <b className="cell-clip">{fullName(l)}</b>
                            {cat && (
                              <span className="badge" style={{ background: `${cat.color}1a`, color: cat.color }}>
                                {cat.label}
                              </span>
                            )}
                          </div>
                          <small className="muted">
                            {l.phone}
                            {l.city ? ` · ${l.city}` : ''}
                          </small>
                          <small className="muted cell-clip">
                            {owner(l.owner_id) ?? 'Unassigned'}
                            {reg?.minutes ? ` · attended ${reg.minutes} min` : ''}
                          </small>
                          {pending[l.id] === c.key && <small className="wb-pending">Registering on Zoom…</small>}
                        </article>
                      )
                    })}
                    {st?.error && <div className="board-empty">{st.error}</div>}
                    {st && !st.loading && !st.error && rows.length === 0 && <div className="board-empty">No leads here</div>}
                    {(!st || st.loading) && <div className="board-empty">Loading…</div>}
                    {st && !st.loading && rows.length < st.total && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void loadCol(c.key, rows.length, gen.current)}>
                        Show more ({(st.total - rows.length).toLocaleString('en-IN')})
                      </button>
                    )}
                  </div>
                </section>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
