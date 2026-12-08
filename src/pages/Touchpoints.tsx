import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { ChevronRight, Route } from 'lucide-react'
import { SearchSelect } from '@/components/SearchSelect'
import { StatRecords, type StatShow } from '@/components/StatRecords'
import { listFunnels } from '@/funnels/api'
import type { FunnelRow } from '@/funnels/types'
import { useBusiness } from '@/business/useBusiness'
import { db } from '@/lib/supabase'
import { useKept } from '@/lib/useKept'

/** a human call (Callyzer) within this many hours of the lead coming in */
const FIRST_CALL_HOURS = 3
/** connected calls a lead should get */
const CONNECTED_TARGET = 5

type Lead = { id: string; first_name: string | null; last_name: string | null; phone: string | null; created_at: string; funnel_id: string | null; business_id: string | null; sub_business_id: string | null }
type Msg = { lead_id: string; sent_at: string | null; status: string | null }
type Ai = { lead_id: string; status: string | null; created_at: string }
type Call = { lead_id: string; started_at: string | null; direction: string | null; outcome: string | null; duration_sec: number | null }
/** a meeting booked with the lead */
type Meet = { lead_id: string; meeting_date: string; start_time: string | null; status: string | null; reschedules: unknown[] | null }
/** where the lead's meetings stand: done, upcoming, not happened (no show / date passed), cancelled */
type MeetState = 'done' | 'upcoming' | 'missed' | 'cancelled'
/** a follow-up call the team logged (done, with its outcome) */
type Fu = { lead_id: string; completed_at: string | null; outcome_id: string | null }

/** one lead's touchpoints */
type Row = {
  lead: Lead
  msg: boolean
  /** the best of the lead's messages: read, delivered or sent */
  msgStatus: 'read' | 'delivered' | 'sent' | null
  msgMins: number | null
  ai: boolean
  aiAnswered: boolean
  call3h: boolean
  firstCallMins: number | null
  /** where the first human call came from */
  firstCallVia: 'Callyzer' | 'Follow-up' | null
  connected: number
  /** every call: Callyzer calls + logged follow-up calls (connected, not answered, busy …) */
  total: number
  /** the same, split by where they came from */
  cz: { total: number; connected: number }
  fu: { total: number; connected: number }
  /** meetings: none booked = null */
  meet: { state: MeetState; count: number; rescheduled: number; date: string; time: string | null } | null
}

/** a call that went out, or one that connected (an incoming call the lead made and someone picked) */
const isConnected = (c: Call) => c.outcome === 'Connected' || (!c.outcome && (c.duration_sec ?? 0) > 0 && (c.direction === 'outgoing' || c.direction === 'incoming'))
const isHumanCall = (c: Call) => c.direction === 'outgoing' || isConnected(c)

const dayStart = (d: string) => new Date(`${d}T00:00:00`).toISOString()
const dayEnd = (d: string) => new Date(`${d}T23:59:59.999`).toISOString()
const mins = (from: string, to: string) => Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60000)
const after = (m: number | null) => (m == null ? '' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d`)
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
const nameOf = (l: Lead) => [l.first_name, l.last_name].filter(Boolean).join(' ') || l.phone || 'Lead'

/** every row of a query (1000 a page) */
async function all<T>(q: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await q(i, i + 999)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < 1000) return out
  }
}
/** the rows of a table for these leads (a few hundred ids a request) */
async function forLeads<T>(ids: string[], q: (chunk: string[], from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += 150) {
    const chunk = ids.slice(i, i + 150)
    out.push(...(await all<T>((a, b) => q(chunk, a, b))))
  }
  return out
}

/**
 * Lead touchpoints for the dates: of the leads that came in, how many got a message, an AI call (the funnel's flow),
 * a human call within 3 hours, and 5 connected calls. Narrowed to one funnel and the business picked in the top bar.
 */
export function TouchpointsCard({ tenantId, from, to }: { tenantId: string; from: string; to: string }) {
  const navigate = useNavigate()
  const { selected, inScope } = useBusiness()
  const [funnel, setFunnel] = useKept<string | null>(`touchpoints.${tenantId}.funnel`, null)
  const [funnels, setFunnels] = useState<FunnelRow[] | null>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // box 4: off (default) = total calls (every call, not answered and missed too), on = connected calls
  const [onlyConnected, setOnlyConnected] = useState(false)

  useEffect(() => {
    listFunnels(tenantId).then(setFunnels, () => setFunnels([]))
  }, [tenantId])
  const funnelOpts = useMemo(
    () => [{ value: '', label: 'All funnels' }, ...(funnels ?? []).filter((f) => !selected || inScope(f.business_id, f.sub_business_id)).map((f) => ({ value: f.id, label: f.name }))],
    [funnels, selected, inScope],
  )
  useEffect(() => {
    if (funnels && funnel && !funnelOpts.some((o) => o.value === funnel)) setFunnel(null)
  }, [funnels, funnel, funnelOpts, setFunnel])

  useEffect(() => {
    let live = true
    setRows(null)
    setError(null)
    ;(async () => {
      let leads = await all<Lead>((a, b) => {
        let q = db()
          .from('leads')
          .select('id, first_name, last_name, phone, created_at, funnel_id, business_id, sub_business_id')
          .eq('tenant_id', tenantId)
          .gte('created_at', dayStart(from))
          .lte('created_at', dayEnd(to))
          .order('created_at', { ascending: false })
        if (funnel) q = q.eq('funnel_id', funnel)
        return q.range(a, b)
      })
      leads = leads.filter((l) => !selected || inScope(l.business_id, l.sub_business_id))
      const ids = leads.map((l) => l.id)
      const [msgs, ais, calls, fus, outcomes, meets] = await Promise.all([
        forLeads<Msg>(ids, (c, a, b) => db().from('whatsapp_logs').select('lead_id, sent_at, status').eq('tenant_id', tenantId).eq('direction', 'out').in('lead_id', c).range(a, b)),
        forLeads<Ai>(ids, (c, a, b) => db().from('ai_calls').select('lead_id, status, created_at').eq('tenant_id', tenantId).eq('via', 'workflow').in('lead_id', c).range(a, b)),
        forLeads<Call>(ids, (c, a, b) => db().from('calls').select('lead_id, started_at, direction, outcome, duration_sec').eq('tenant_id', tenantId).in('lead_id', c).range(a, b)),
        forLeads<Fu>(ids, (c, a, b) => db().from('follow_ups').select('lead_id, completed_at, outcome_id').eq('tenant_id', tenantId).eq('mode', 'call').eq('status', 'done').in('lead_id', c).range(a, b)),
        all<{ id: string; name: string }>((a, b) => db().from('follow_up_outcomes').select('id, name').eq('tenant_id', tenantId).range(a, b)),
        forLeads<Meet>(ids, (c, a, b) => db().from('meetings').select('lead_id, meeting_date, start_time, status, reschedules').eq('tenant_id', tenantId).eq('kind', 'lead').in('lead_id', c).range(a, b)),
      ])
      const today = new Date().toLocaleDateString('en-CA')
      // a logged call is connected when its outcome starts with "Connected" (Connected – interested / not interested)
      const connectedOutcome = new Set(outcomes.filter((o) => /^connected/i.test(o.name.trim())).map((o) => o.id))
      const by = <T extends { lead_id: string }>(list: T[]) => {
        const m = new Map<string, T[]>()
        for (const x of list) m.set(x.lead_id, [...(m.get(x.lead_id) ?? []), x])
        return m
      }
      const M = by(msgs.filter((m) => m.status !== 'failed'))
      const A = by(ais)
      const C = by(calls)
      const F = by(fus)
      const MT = by(meets)
      const meetOf = (id: string): Row['meet'] => {
        const list = [...(MT.get(id) ?? [])].sort((a, b) => b.meeting_date.localeCompare(a.meeting_date))
        if (!list.length) return null
        const latest = list[0]
        const state: MeetState = list.some((m) => m.status === 'done')
          ? 'done'
          : list.some((m) => m.status === 'scheduled' && m.meeting_date >= today)
            ? 'upcoming'
            : list.some((m) => m.status === 'no_show' || m.status === 'scheduled')
              ? 'missed'
              : 'cancelled'
        return {
          state,
          count: list.length,
          rescheduled: list.reduce((n, m) => n + (Array.isArray(m.reschedules) ? m.reschedules.length : 0), 0),
          date: latest.meeting_date,
          time: latest.start_time,
        }
      }
      const out: Row[] = leads.map((l) => {
        const sent = (M.get(l.id) ?? []).map((m) => m.sent_at).filter((t): t is string => !!t).sort()
        const ai = A.get(l.id) ?? []
        // the first human call: a Callyzer call or a logged follow-up call, whichever came first
        const human = [
          ...(C.get(l.id) ?? []).filter((c) => isHumanCall(c) && c.started_at).map((c) => ({ at: c.started_at as string, via: 'Callyzer' as const })),
          ...(F.get(l.id) ?? []).filter((f) => !!f.completed_at).map((f) => ({ at: f.completed_at as string, via: 'Follow-up' as const })),
        ]
          .filter((x) => x.at >= l.created_at)
          .sort((a, b) => a.at.localeCompare(b.at))
        const first = human[0] ? mins(l.created_at, human[0].at) : null
        const czCalls = C.get(l.id) ?? []
        const fuCalls = F.get(l.id) ?? []
        const cz = { total: czCalls.length, connected: czCalls.filter(isConnected).length }
        const fu = { total: fuCalls.length, connected: fuCalls.filter((f) => f.outcome_id && connectedOutcome.has(f.outcome_id)).length }
        return {
          lead: l,
          msg: (M.get(l.id) ?? []).length > 0,
          msgStatus: (() => {
            const st = (M.get(l.id) ?? []).map((m) => m.status)
            return st.includes('read') ? 'read' : st.includes('delivered') ? 'delivered' : st.length ? 'sent' : null
          })(),
          msgMins: sent[0] ? Math.max(0, mins(l.created_at, sent[0])) : null,
          ai: ai.some((x) => x.status !== 'failed' && x.status !== 'expired'),
          aiAnswered: ai.some((x) => x.status === 'completed'),
          call3h: first != null && first <= FIRST_CALL_HOURS * 60,
          firstCallMins: first,
          firstCallVia: human[0]?.via ?? null,
          // box 4: Callyzer calls + logged follow-up calls together
          connected: cz.connected + fu.connected,
          total: cz.total + fu.total,
          cz,
          fu,
          meet: meetOf(l.id),
        }
      })
      if (live) setRows(out)
    })().catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [tenantId, from, to, funnel, selected, inScope])

  const n = rows?.length ?? 0
  const count = (f: (r: Row) => boolean) => rows?.filter(f).length ?? 0
  const [show, setShow] = useState<StatShow<Row> | null>(null)
  const open = (title: string, f: (r: Row) => boolean, detail: (r: Row) => React.ReactNode) =>
    setShow({
      title,
      rows: (rows ?? []).filter(f),
      cols: [
        {
          label: 'Lead',
          render: (r) => (
            <>
              <b>{nameOf(r.lead)}</b>
              {r.lead.phone && <div className="muted small">{r.lead.phone}</div>}
            </>
          ),
        },
        { label: 'Lead date & time', render: (r) => new Date(r.lead.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) },
        { label: 'Funnel', render: (r) => (funnels ?? []).find((f) => f.id === r.lead.funnel_id)?.name ?? <span className="muted">—</span> },
        { label: 'Details', render: detail },
      ],
    })

  const msgDetail = (r: Row) => (r.msg ? `${r.msgStatus === 'read' ? 'Read' : r.msgStatus === 'delivered' ? 'Delivered' : 'Sent'} · ${after(r.msgMins)} after the lead came in` : 'No message sent')
  const aiDetail = (r: Row) => (!r.ai ? 'No AI call' : r.aiAnswered ? 'Answered' : 'Not answered')
  const callDetail = (r: Row) => (r.firstCallMins == null ? 'No call yet' : `First call ${after(r.firstCallMins)} after the lead came in · via ${r.firstCallVia}`)
  const calls = (r: Row) => (onlyConnected ? r.connected : r.total)
  const connDetail = (r: Row) => (
    <>
      {r.connected} connected · {r.total} total calls
      <div className="muted small">
        Callyzer {r.cz.total} ({r.cz.connected} connected) · Follow-up {r.fu.total} ({r.fu.connected} connected)
      </div>
    </>
  )

  const meetDetail = (r: Row) => {
    const m = r.meet
    if (!m) return 'No meeting booked'
    const state = { done: 'Meeting done', upcoming: 'Upcoming', missed: 'Not happened', cancelled: 'Cancelled' }[m.state]
    const when = new Date(`${m.date}T${(m.time ?? '00:00').slice(0, 5)}:00`).toLocaleString('en-IN', { day: 'numeric', month: 'short', ...(m.time ? { hour: 'numeric', minute: '2-digit' } : {}) })
    return (
      <>
        {state} · {when}
        {(m.count > 1 || m.rescheduled > 0) && (
          <div className="muted small">
            {m.count} meeting{m.count > 1 ? 's' : ''}
            {m.rescheduled > 0 ? ` · rescheduled ${m.rescheduled} time${m.rescheduled > 1 ? 's' : ''}` : ''}
          </div>
        )}
      </>
    )
  }

  type Part = { label: string; f: (r: Row) => boolean; tone?: 'good' | 'bad' }
  const box = (title: string, done: (r: Row) => boolean, parts: Part[], detail: (r: Row) => React.ReactNode, extra?: React.ReactNode, doneLabel?: string) => {
    const d = count(done)
    return (
      <div className="tp-tile">
        <div className="row-between">
          <span className="tp-tile-title">{title}</span>
          {extra}
        </div>
        <button type="button" className="tp-tile-main" onClick={() => open(`${title} · ${doneLabel ?? 'Done'}`, done, detail)} title="See the leads">
          <span className="tp-tile-pct">{pct(d, n)}%</span>
          <span className="muted small">
            {d.toLocaleString('en-IN')} of {n.toLocaleString('en-IN')} leads
          </span>
        </button>
        <div className="tp-parts">
          {parts.map((p) => {
            const c = count(p.f)
            return (
              <button key={p.label} type="button" className={`tp-part${p.tone ? ` is-${p.tone}` : ''}`} disabled={!c} onClick={() => open(`${title} · ${p.label}`, p.f, detail)}>
                <span>{p.label}</span>
                <b>{c.toLocaleString('en-IN')}</b>
                <ChevronRight size={13} />
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <section className="od-card">
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h3 className="od-card-title">
          <Route size={16} /> Lead touchpoints
        </h3>
        <SearchSelect value={funnel ?? ''} onChange={(v) => setFunnel(v || null)} options={funnelOpts} className="input-sm filter-select" style={{ minWidth: 200 }} ariaLabel="Funnel" searchPlaceholder="Search funnels…" />
      </div>
      {error && <div className="alert alert-error small">{error}</div>}
      {!rows ? (
        !error && <div className="muted small">Loading…</div>
      ) : !n ? (
        <div className="muted small">No leads in these dates.</div>
      ) : (
        <div className="tp-tiles">
          {box(
            '1 · Message sent',
            (r) => r.msg,
            [
              { label: 'Read', f: (r) => r.msgStatus === 'read', tone: 'good' },
              { label: 'Delivered', f: (r) => r.msgStatus === 'delivered' },
              { label: 'Sent', f: (r) => r.msgStatus === 'sent' },
              { label: 'Not sent', f: (r) => !r.msg, tone: 'bad' },
            ],
            msgDetail,
          )}
          {box(
            '2 · AI call',
            (r) => r.ai,
            [
              { label: 'Answered', f: (r) => r.aiAnswered, tone: 'good' },
              { label: 'Not answered', f: (r) => r.ai && !r.aiAnswered },
              { label: 'No AI call', f: (r) => !r.ai, tone: 'bad' },
            ],
            aiDetail,
          )}
          {box(
            `3 · Human call within ${FIRST_CALL_HOURS} hours`,
            (r) => r.call3h,
            [
              { label: 'Within 1 hour', f: (r) => r.firstCallMins != null && r.firstCallMins <= 60, tone: 'good' },
              { label: `1 – ${FIRST_CALL_HOURS} hours`, f: (r) => r.firstCallMins != null && r.firstCallMins > 60 && r.firstCallMins <= FIRST_CALL_HOURS * 60 },
              { label: `${FIRST_CALL_HOURS} – 6 hours`, f: (r) => r.firstCallMins != null && r.firstCallMins > FIRST_CALL_HOURS * 60 && r.firstCallMins <= 6 * 60 },
              { label: '6 – 12 hours', f: (r) => r.firstCallMins != null && r.firstCallMins > 6 * 60 && r.firstCallMins <= 12 * 60 },
              { label: 'After 12 hours', f: (r) => r.firstCallMins != null && r.firstCallMins > 12 * 60 },
              { label: 'No call yet', f: (r) => r.firstCallMins == null, tone: 'bad' },
            ],
            callDetail,
          )}
          {box(
            `4 · ${onlyConnected ? 'Connected' : 'Total'} calls should be ${CONNECTED_TARGET}`,
            (r) => calls(r) >= CONNECTED_TARGET,
            [
              { label: `${CONNECTED_TARGET}+ calls`, f: (r) => calls(r) >= CONNECTED_TARGET, tone: 'good' },
              { label: `3 – ${CONNECTED_TARGET - 1} calls`, f: (r) => calls(r) >= 3 && calls(r) < CONNECTED_TARGET },
              { label: '1 – 2 calls', f: (r) => calls(r) >= 1 && calls(r) <= 2 },
              { label: 'No call', f: (r) => calls(r) === 0, tone: 'bad' },
            ],
            connDetail,
            <label className="tp-toggle small" title={onlyConnected ? 'Showing connected calls · turn off for total calls' : 'Showing total calls · turn on for connected calls'}>
              <span className="muted">{onlyConnected ? 'Connected' : 'Total'}</span>
              <input type="checkbox" className="tp-switch" checked={onlyConnected} onChange={() => setOnlyConnected((v) => !v)} aria-label="Connected calls / total calls" />
            </label>,
            `${CONNECTED_TARGET}+ ${onlyConnected ? 'connected' : ''} calls`.replace('  ', ' '),
          )}
          {box(
            '5 · Meeting',
            (r) => !!r.meet,
            [
              { label: 'Meeting done', f: (r) => r.meet?.state === 'done', tone: 'good' },
              { label: 'Upcoming', f: (r) => r.meet?.state === 'upcoming' },
              { label: 'Not happened', f: (r) => r.meet?.state === 'missed', tone: 'bad' },
              { label: 'Cancelled', f: (r) => r.meet?.state === 'cancelled' },
              { label: 'Rescheduled', f: (r) => (r.meet?.rescheduled ?? 0) > 0 },
              { label: 'No meeting booked', f: (r) => !r.meet },
            ],
            meetDetail,
            undefined,
            'Booked',
          )}
        </div>
      )}
      {rows && n > 0 && <div className="muted small">{onlyConnected ? 'Connected calls: Callyzer calls the lead picked up + follow-up calls logged as Connected.' : 'Total calls: every Callyzer call + every follow-up call logged on the lead, whatever its outcome.'} Click a number to see its leads.</div>}
      <StatRecords show={show} onClose={() => setShow(null)} rowKey={(r) => r.lead.id} onRow={(r) => navigate(`/leads/${r.lead.id}`)} />
    </section>
  )
}
