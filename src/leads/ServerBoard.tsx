import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '@/auth/useAuth'
import { ConfirmModal } from '@/components/ui'
import { CompleteModal } from '@/followups/CompleteModal'
import { clearLeadFollowUps, getFollowUp, listOutcomes, pendingFollowUpId } from '@/followups/api'
import type { FollowUpRow } from '@/followups/types'
import { cn } from '@/lib/cn'
import { withRetry } from '@/lib/retry'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { getLead, updateLeads } from './api'
import { ScheduleModal } from '@/followups/ScheduleModal'
import { fullName, tempOf } from './labels'
import type { Option } from './types'

/** a lead as the server list gives it (only what a card shows) */
export type BoardLead = {
  id: string
  first_name: string
  last_name: string | null
  phone: string
  city: string | null
  source_id: string | null
  temperature: string | null
  next_follow_up_at: string | null
  created_at: string
  owner_id?: string | null
  purchases?: number
  paid?: number
  last_course?: string | null
}
type Col = string
/** a column: its title, colour and what it adds to the leads_page call (e.g. p_board or p_level) */
export type BoardCol = { key: Col; label: string; color: string; arg: Record<string, unknown>; /** Students: the courses at this level (shown when the title is hovered) */ courses?: string[] }
/** Leads: Lead → Follow-ups → Not interested */
export const LEAD_COLS: BoardCol[] = [
  { key: 'leads', label: 'Lead', color: '#94a3b8', arg: { p_board: 'leads' } },
  { key: 'followups', label: 'Follow-ups', color: '#0ea5e9', arg: { p_board: 'followups' } },
  { key: 'not_interested', label: 'Not interested', color: '#ef4444', arg: { p_board: 'not_interested' } },
]
const money = (n: number | undefined) => `₹${Number(n ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
const PAGE = 30
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

/**
 * Leads → Board (Manifest Anything): Lead / Follow-ups / Not interested. Each column is read from the database page by
 * page (the list has tens of thousands), with the list's filters. A card dragged to Follow-ups opens the log call /
 * follow-up popup; to Not interested asks first, then sets the category (pending follow-ups are cancelled).
 */
export function ServerBoard({
  cols: COLS = LEAD_COLS,
  students = false,
  args,
  srcName,
  onOpen,
  onChanged,
  statusCols = false,
}: {
  /** the columns are Lead Statuses (key = status id): a card dragged to another column takes that status */
  statusCols?: boolean
  /** the columns (Leads by default); Students: one per course level, not draggable */
  cols?: BoardCol[]
  students?: boolean
  /** leads_page arguments for the list's filters (offset, limit) */
  args: (offset: number, limit: number) => Record<string, unknown>
  srcName: (id: string | null) => string
  onOpen: (id: string) => void
  onChanged: (msg: string) => void
}) {
  const tenant = useTenant()
  const { can } = useAuth()
  const [cols, setCols] = useState<Record<Col, { rows: BoardLead[]; total: number; loading: boolean; error?: string }>>({})
  const [over, setOver] = useState<Col | null>(null)
  const drag = useRef<{ lead: BoardLead; from: Col } | null>(null)
  const [outcomes, setOutcomes] = useState<Option[]>([])
  const [logFu, setLogFu] = useState<FollowUpRow | null>(null)
  const [notInt, setNotInt] = useState<BoardLead | null>(null)
  // a card dragged to another Lead Status: asks for a comment first
  const [move, setMove] = useState<{ lead: BoardLead; fromKey: string; to: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const gen = useRef(0)
  // Students: every course each one bought (shown when the card is hovered), with its level
  const [bought, setBought] = useState<Map<string, string[]>>(new Map())
  const loadBought = useCallback(
    async (ids: string[]) => {
      if (!students || !ids.length) return
      // their purchases, then the courses' levels (two plain reads)
      const { data, error } = await db().from('purchases').select('lead_id, name, product_id, purchase_date').in('lead_id', ids).eq('status', 'active').order('purchase_date', { ascending: false })
      if (error) return console.error('Courses bought:', error.message)
      const rows = (data ?? []) as { lead_id: string; name: string; product_id: string | null }[]
      const pids = [...new Set(rows.map((x) => x.product_id).filter(Boolean))] as string[]
      const lv = new Map<string, number>()
      if (pids.length) {
        const { data: p } = await db().from('products').select('id, level').in('id', pids)
        for (const x of (p ?? []) as { id: string; level: number | null }[]) lv.set(x.id, x.level ?? 0)
      }
      const m = new Map<string, string[]>()
      for (const x of rows) {
        const line = `L${(x.product_id && lv.get(x.product_id)) || 0} · ${x.name}`
        const list = m.get(x.lead_id) ?? []
        if (!list.includes(line)) list.push(line)
        m.set(x.lead_id, list)
      }
      setBought((b) => new Map([...b, ...m]))
    },
    [students],
  )

  useEffect(() => {
    void listOutcomes(tenant.id).then(setOutcomes, () => setOutcomes([]))
  }, [tenant.id])

  // one column's next page (more = add to what is shown)
  const loadCol = useCallback(
    async (c: Col, offset: number, g: number) => {
      setCols((s) => ({ ...s, [c]: { ...(s[c] ?? { rows: [], total: 0 }), loading: true, error: undefined } }))
      const arg = COLS.find((x) => x.key === c)?.arg ?? {}
      const { data, error } = await withRetry(() => db().rpc('leads_page_tagged', { ...args(offset, PAGE), ...arg }))
      if (g !== gen.current) return
      if (!error) void loadBought(((data as { rows?: BoardLead[] } | null)?.rows ?? []).map((x) => x.id))
      setCols((s) => {
        if (error) return { ...s, [c]: { ...s[c], loading: false, error: error.message } }
        const d = data as { total: number; rows: BoardLead[] }
        return { ...s, [c]: { rows: offset ? [...s[c].rows, ...(d.rows ?? [])] : (d.rows ?? []), total: Number(d.total ?? 0), loading: false } }
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [args, COLS, loadBought],
  )
  // the columns, one after another (not all at once, to spare the database)
  const reload = useCallback(() => {
    const g = ++gen.current
    void (async () => {
      for (const c of COLS) await loadCol(c.key, 0, g)
    })()
  }, [loadCol])
  useEffect(reload, [reload])

  const allowed = (from: Col, to: Col) =>
    statusCols
      ? from !== to && (can('leads', 'edit') || can('follow_ups', 'add'))
      : !students && from !== to && (to === 'followups' ? from === 'leads' && (can('follow_ups', 'add') || can('leads', 'edit')) : to === 'not_interested' && can('leads', 'edit'))

  async function toFollowUp(l: BoardLead) {
    try {
      const full = await getLead(l.id)
      if (!full) return
      const pendingId = await pendingFollowUpId(l.id)
      const row = pendingId ? await getFollowUp(pendingId) : null
      setLogFu(
        row ?? {
          id: '',
          tenant_id: tenant.id,
          lead_id: l.id,
          assigned_to: full.owner_id,
          due_at: new Date().toISOString(),
          mode: 'call',
          purpose: null,
          status: 'pending',
          outcome_id: null,
          result_note: null,
          completed_at: null,
          completed_by: null,
          created_at: new Date().toISOString(),
          leads: {
            id: full.id,
            first_name: full.first_name,
            last_name: full.last_name,
            phone: full.phone,
            whatsapp: full.whatsapp,
            business_id: full.business_id,
            sub_business_id: full.sub_business_id,
            funnel_id: full.funnel_id ?? '',
            stage_id: full.stage_id ?? '',
            owner_id: full.owner_id,
            temperature: full.temperature,
          },
        },
      )
    } catch (e) {
      onChanged(`Couldn’t open the follow-up: ${(e as Error).message}`)
    }
  }

  async function markNotInterested() {
    if (!notInt) return
    setBusy(true)
    try {
      await updateLeads([notInt.id], { temperature: 'not_interested', next_follow_up_at: null })
      // Not interested ends the follow-ups
      await clearLeadFollowUps(notInt.id)
      onChanged(`${fullName(notInt)} marked Not interested.`)
      setNotInt(null)
      reload()
    } catch (e) {
      onChanged(`Couldn’t change it: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="board">
        {COLS.map((c) => {
          const col = cols[c.key] ?? { rows: [], total: 0, loading: true }
          return (
            <section
              key={c.key}
              className={cn('board-col', over === c.key && 'is-over')}
              onDragOver={(e) => {
                if (!drag.current || !allowed(drag.current.from, c.key)) return
                e.preventDefault()
                setOver(c.key)
              }}
              onDragLeave={() => setOver((o) => (o === c.key ? null : o))}
              onDrop={(e) => {
                e.preventDefault()
                setOver(null)
                const d = drag.current
                drag.current = null
                if (!d || !allowed(d.from, c.key)) return
                if (statusCols) {
                  if (d.from === c.key) return
                  setMove({ lead: d.lead, fromKey: d.from, to: c.key })
                  return
                }
                if (c.key === 'followups') void toFollowUp(d.lead)
                else setNotInt(d.lead)
              }}
            >
              <header className={cn('board-head', !!c.courses && 'has-tip')} style={{ ['--c' as string]: c.color }}>
                <span className="board-title">{c.label}</span>
                <span className="badge badge-muted">{col.total.toLocaleString('en-IN')}</span>
                {c.courses && (
                  <div className="board-head-tip">
                    <small className="muted">{c.label} courses</small>
                    {c.courses.length ? c.courses.map((x) => <small key={x}>{x}</small>) : <small className="muted">No course at this level</small>}
                  </div>
                )}
              </header>
              <div className="board-cards">
                {col.rows.map((l) => {
                  const t = tempOf(l.temperature as never)
                  return (
                    <article
                      key={l.id}
                      className="board-card"
                      draggable={statusCols ? can('leads', 'edit') || can('follow_ups', 'add') : !students && c.key !== 'not_interested'}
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
                      <b className="cell-clip">{fullName(l)}</b>
                      <small className="muted cell-clip">{[l.phone, l.city].filter(Boolean).join(' · ') || '—'}</small>
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        {!students && t && <span className={cn('badge', t.tone)}>{t.label}</span>}
                        {srcName(l.source_id) && <small className="muted">{srcName(l.source_id)}</small>}
                      </div>
                      {students && (
                        <small className="muted cell-clip">
                          {l.last_course ?? '—'}
                          {l.purchases ? ` · ${l.purchases} bought · ${money(l.paid)}` : ''}
                        </small>
                      )}
                      {/* hover: every course they bought, with its level */}
                      {students && !!bought.get(l.id)?.length && (
                        <div className="board-courses">
                          <small className="muted">Courses bought</small>
                          {bought.get(l.id)!.map((x) => (
                            <small key={x}>{x}</small>
                          ))}
                        </div>
                      )}
                      {c.key === 'followups' && l.next_follow_up_at && <small className="muted">Next follow-up {day(l.next_follow_up_at)}</small>}
                    </article>
                  )
                })}
                {col.error && <div className="alert alert-error">{col.error}</div>}
                {col.loading ? (
                  <div className="board-empty">Loading…</div>
                ) : col.rows.length < col.total ? (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void loadCol(c.key, col.rows.length, gen.current)}>
                    Show more ({(col.total - col.rows.length).toLocaleString('en-IN')})
                  </button>
                ) : (
                  !col.rows.length && <div className="board-empty">{students ? 'No customers here' : 'No leads here'}</div>
                )}
              </div>
            </section>
          )
        })}
      </div>

      {logFu && (
        <CompleteModal
          followUp={logFu}
          outcomes={outcomes}
          onClose={() => setLogFu(null)}
          onSaved={(msg) => {
            setLogFu(null)
            onChanged(msg)
            reload()
          }}
        />
      )}
      {move && (
        // the "followup modal", with the column's status picked and a comment needed
        <ScheduleModal
          title="Follow-up"
          lead={{ id: move.lead.id, name: fullName(move.lead), owner_id: move.lead.owner_id ?? null, lead_status_id: move.fromKey }}
          moveTo={move.to}
          onClose={() => setMove(null)}
          onSaved={(msg) => {
            onChanged(`${fullName(move.lead)}: ${msg}`)
            setMove(null)
            reload()
          }}
        />
      )}
      {notInt && (
        <ConfirmModal
          open
          title="Mark as Not interested?"
          message={`${fullName(notInt)} moves to Not interested; any follow-up planned for them is cancelled.`}
          confirmLabel="Not interested"
          danger
          busy={busy}
          onConfirm={() => void markNotInterested()}
          onCancel={() => setNotInt(null)}
        />
      )}
    </>
  )
}
