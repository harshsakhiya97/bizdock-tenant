import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { AlertTriangle, ChevronRight, Filter, IndianRupee, Target, Timer, type LucideIcon } from 'lucide-react'
import { DateRangePicker, presetRange, type Range } from '@/components/DateRange'
import { PageHead } from '@/components/ui'
import { StatRecords, type StatShow } from '@/components/StatRecords'
import { useBusiness } from '@/business/useBusiness'
import { db } from '@/lib/supabase'
import { freshRange, useKept } from '@/lib/useKept'
import { useTenant } from '@/tenant/useTenant'

// ---------- data (ceo_report) ----------
type Money = { revenue: number; revenue_prev: number; ad_spend: number; ad_spend_prev: number; expense_rows: number }
type Fun = { id: string; name: string; spend: number; leads: number; closed: number }
type Lead = {
  id: string
  name: string | null
  phone: string | null
  created_at: string
  funnel: string | null
  owner_id: string | null
  owner: string | null
  closed: boolean
  called: boolean
  first_call_min: number | null
  connected: boolean
  met: boolean
  met_done: boolean
  funnel_id: string | null
  ai_called: boolean
  /** a studio booking (not cancelled) · with some money paid · paid in full */
  booked: boolean
  booking_paid: boolean
  booking_full: boolean
  /** any money from the lead: a booking, an invoice payment or a Razorpay payment */
  paid_any: boolean
  /** Studio Rental: a Studio visit booked from a follow-up (not cancelled) · marked Done in Meetings */
  sv_planned: boolean
  sv_done: boolean
}
type Member = { id: string; name: string; fu_done: number; overdue: number; meetings_done: number }
type Stuck = { lead_id: string | null; name: string | null; phone: string | null; what: string | null; at: string | null; amount: number | null }
type Data = { money: Money; funnels: Fun[]; unlinked_spend: number; leads: Lead[]; team: Member[]; stuck: { hot: Stuck[]; overdue: Stuck[]; meetings: Stuck[]; unpaid: Stuck[] } }

/** a funnel's steps: label, the leads that reached it, and (on hover) where the number comes from */
type Step = { label: string; f: (l: Lead) => boolean; hint: string }
const ALL: Step = { label: 'Leads', f: () => true, hint: 'Leads that came in on these dates (Leads → created date).' }
/** the automatic AI call (HelloRix Voice API) — in every funnel, right after the lead comes in */
const AI: Step = { label: 'AI call done', f: (l) => l.ai_called, hint: 'An automatic AI call (HelloRix) placed to the lead — answered or not; failed / expired calls are left out (AI Calls).' }
const FUNNEL_STEPS: { match: RegExp; steps: Step[] }[] = [
  {
    match: /studio/i,
    steps: [
      ALL,
      AI,
      { label: 'Studio visit planned', f: (l) => l.sv_planned, hint: 'A Studio visit booked for the lead — the “Will visit the studio” tick when a follow-up is logged (Meetings; cancelled ones left out).' },
      { label: 'Studio visit done', f: (l) => l.sv_done, hint: 'A Studio visit marked Done in Meetings.' },
      { label: 'Token received', f: (l) => l.booking_paid, hint: 'A studio booking for the lead with an advance paid above ₹199 (Bookings → paid amount; ₹99 / ₹199 meeting-booking fees are left out).' },
      { label: 'Shoot done', f: (l) => l.booking_full, hint: 'A studio booking for the lead paid in full (Bookings → paid amount = total amount).' },
    ],
  },
  {
    match: /smi/i,
    steps: [
      ALL,
      AI,
      { label: 'Talked (connected)', f: (l) => l.connected, hint: 'A connected call: a Callyzer call the lead picked up, or a follow-up logged as “Connected – …”.' },
      { label: 'Meeting scheduled', f: (l) => l.met, hint: 'A lead meeting booked in Meetings (not cancelled).' },
      { label: 'Meeting done', f: (l) => l.met_done, hint: 'A lead meeting marked Done in Meetings.' },
      { label: 'Token received', f: (l) => l.paid_any, hint: 'A payment above ₹199 from the lead: a booking advance, an invoice payment or a Razorpay payment linked to the lead (₹99 / ₹199 meeting-booking fees are left out).' },
      { label: 'Closed', f: (l) => l.closed, hint: 'The lead is Closed (temperature Closed, or in the funnel’s Won stage).' },
    ],
  },
  {
    match: /vsl/i,
    steps: [
      ALL,
      AI,
      { label: 'Meeting scheduled', f: (l) => l.met, hint: 'A lead meeting booked in Meetings (not cancelled).' },
      { label: 'Meeting done', f: (l) => l.met_done, hint: 'A lead meeting marked Done in Meetings.' },
      { label: 'Token received', f: (l) => l.paid_any, hint: 'A payment above ₹199 from the lead: a booking advance, an invoice payment or a Razorpay payment linked to the lead (₹99 / ₹199 meeting-booking fees are left out).' },
      { label: 'Shoot planned', f: (l) => l.booked, hint: 'A studio booking made for the lead (Bookings, not cancelled).' },
    ],
  },
]

/** a row of a popup: a lead, a funnel, a team member or something stuck */
type Rec = { key: string; lead_id: string | null; cells: ReactNode[] }

const num = (v: unknown) => Number(v) || 0
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
/** ₹1.2L / ₹45.3K / ₹900 */
const short = (v: number) => {
  const a = Math.abs(v)
  const s = a >= 1e7 ? `${(a / 1e7).toFixed(1)}Cr` : a >= 1e5 ? `${(a / 1e5).toFixed(1)}L` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}K` : `${Math.round(a)}`
  return `${v < 0 ? '−' : ''}₹${s}`
}
const inr = (v: number) => `₹${Math.round(v).toLocaleString('en-IN')}`
const n = (v: number) => v.toLocaleString('en-IN')
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—')
const after = (m: number | null) => (m == null ? 'Not called' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d`)
/** "Previous 8 days (23 – 30 Nov)": the same number of days just before the dates picked */
const prevLabel = (r: Range) => {
  const day = 86400000
  const f = new Date(`${r.from}T00:00:00`).getTime()
  const days = Math.round((new Date(`${r.to}T00:00:00`).getTime() - f) / day) + 1
  const d = (t: number) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  return `Previous ${days} day${days > 1 ? 's' : ''} (${d(f - days * day)} – ${d(f - day)})`
}
const who = (name: string | null, phone: string | null) => (
  <>
    <b>{name ?? phone ?? 'Lead'}</b>
    {name && phone && <div className="muted small">{phone}</div>}
  </>
)

/**
 * Reports → CEO report: one page that answers — are we making money, what does a sale cost, where do leads leak,
 * do we call fast enough, who is performing, and what money is stuck right now. Boxes only; a number opens its records.
 */
export function CeoReportPage() {
  const tenant = useTenant()
  const navigate = useNavigate()
  const { selected } = useBusiness()
  const [range, setRange] = useKept<Range>(`ceo-report.${tenant.id}.range`, () => presetRange('thisMonth'), freshRange)
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [show, setShow] = useState<StatShow<Rec> | null>(null)

  const load = useCallback(() => {
    setData(null)
    setError(null)
    db()
      .rpc('ceo_report', { p_tenant: tenant.id, p_from: range.from, p_to: range.to, p_business: selected?.id ?? null })
      .then(({ data: d, error: e }) => {
        if (e) return setError(e.message)
        if (!d) return setError('You don’t have access to the CEO report.')
        setData(d as Data)
      })
  }, [tenant.id, range.from, range.to, selected?.id])
  useEffect(load, [load])

  /** a popup of records */
  const open = (title: string, labels: { label: string; num?: boolean }[], rows: Rec[]) =>
    setShow({ title, rows, cols: labels.map((l, i) => ({ label: l.label, num: l.num, render: (r: Rec) => r.cells[i] })) })
  /** a popup of leads, with one detail column */
  const openLeads = (title: string, list: Lead[], detail: (l: Lead) => ReactNode) =>
    open(
      title,
      [{ label: 'Lead' }, { label: 'Lead date & time' }, { label: 'Funnel' }, { label: 'Owner' }, { label: 'Details' }],
      list.map((l) => ({ key: l.id, lead_id: l.id, cells: [who(l.name, l.phone), when(l.created_at), l.funnel ?? '—', l.owner ?? '—', detail(l)] })),
    )
  /** a popup of what's stuck */
  const openStuck = (title: string, list: Stuck[], whatLabel: string, atLabel: string) =>
    open(
      title,
      [{ label: 'Lead' }, { label: whatLabel }, { label: atLabel }, { label: 'Amount', num: true }],
      list.map((s, i) => ({ key: `${s.lead_id ?? ''}-${i}`, lead_id: s.lead_id, cells: [who(s.name, s.phone), s.what ?? '—', when(s.at), s.amount ? inr(num(s.amount)) : '—'] })),
    )

  const m = data?.money
  const leads = data?.leads ?? []
  const total = leads.length

  // 4. speed to lead
  const fast = leads.filter((l) => l.first_call_min != null && l.first_call_min <= 60)
  const slow = leads.filter((l) => l.first_call_min != null && l.first_call_min > 60)
  const meetRate = (list: Lead[]) => pct(list.filter((l) => l.met).length, list.length)

  // 2. cost per sale
  const funnels = data?.funnels ?? []
  const spendAll = funnels.reduce((s, f) => s + num(f.spend), 0)
  const closedAll = funnels.reduce((s, f) => s + num(f.closed), 0)

  const stuck = data?.stuck
  const stuckRows = stuck
    ? [
        { label: 'Hot leads not called in 48 hours', list: stuck.hot, what: 'Temperature', at: 'Last contact' },
        { label: 'Overdue follow-ups', list: stuck.overdue, what: 'Assigned to', at: 'Was due' },
        { label: 'Meetings not marked done', list: stuck.meetings, what: 'Assigned to', at: 'Meeting was on' },
        { label: 'Unpaid invoices (overdue)', list: stuck.unpaid, what: 'Invoice', at: 'Was due' },
      ]
    : []
  const stuckValue = stuckRows.reduce((s, r) => s + r.list.reduce((x, y) => x + num(y.amount), 0), 0)

  return (
    <div className="stack ceo-page">
      <PageHead title="CEO Report" subtitle={`Money, the funnel, the team and what’s stuck${selected ? ` · ${selected.name}` : ' · all businesses'}`} actions={<DateRangePicker value={range} onChange={setRange} />} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        !error && <div className="muted small">Loading…</div>
      ) : (
        <div className="tp-tiles ceo-tiles ceo-top">
          {/* 1. marketing ROI: for every ₹1 spent on ads, how much came back */}
          <Box
            title="Marketing ROI"
            icon={IndianRupee}
            big={num(m!.ad_spend) ? `₹${(num(m!.revenue) / num(m!.ad_spend)).toFixed(1)} back per ₹1` : '—'}
            sub="for every ₹1 spent on ads, this much money came in"
            status={num(m!.ad_spend) ? (num(m!.revenue) >= num(m!.ad_spend) ? ['good', 'Profit'] : ['bad', 'Loss']) : undefined}
          >
            <Part label="Spent on ads (Meta + Google, with GST)" value={short(num(m!.ad_spend))} />
            <Part label="Money came in (payments received)" value={short(num(m!.revenue))} />
            <Part
              label={num(m!.revenue) >= num(m!.ad_spend) ? 'Profit after ads' : 'Loss after ads'}
              value={short(num(m!.revenue) - num(m!.ad_spend))}
              tone={num(m!.revenue) >= num(m!.ad_spend) ? 'good' : 'bad'}
            />
            <div className="ceo-compare">
              <b>{prevLabel(range)}</b>
              <span>
                Spent {short(num(m!.ad_spend_prev))} · came in {short(num(m!.revenue_prev))} ·{' '}
                {num(m!.ad_spend_prev) ? `₹${(num(m!.revenue_prev) / num(m!.ad_spend_prev)).toFixed(1)} back per ₹1` : 'no ad spend'}
              </span>
            </div>
            {!num(m!.expense_rows) && <div className="muted small">Other expenses (salary, rent …) are not entered, so only ads are counted.</div>}
          </Box>

          {/* 2. cost per sale */}
          <Box
            title="Cost per sale"
            icon={Target}
            accent="#6366f1"
            big={closedAll ? short(spendAll / closedAll) : 'No sale yet'}
            status={closedAll ? undefined : ['warn', 'No sale yet']}
            sub={`${short(spendAll)} ad spend · ${n(closedAll)} sale${closedAll === 1 ? '' : 's'} (slot booked or closed)`}
            onBig={() =>
              open(
                'Cost per sale · by funnel',
                [{ label: 'Funnel' }, { label: 'Ad spend', num: true }, { label: 'Leads', num: true }, { label: 'Cost per lead', num: true }, { label: 'Sales', num: true }, { label: 'Cost per sale', num: true }],
                funnels.map((f) => ({
                  key: f.id,
                  lead_id: null,
                  cells: [f.name, inr(num(f.spend)), n(num(f.leads)), num(f.leads) ? inr(num(f.spend) / num(f.leads)) : '—', n(num(f.closed)), num(f.closed) ? inr(num(f.spend) / num(f.closed)) : '—'],
                })),
              )
            }
          >
            {funnels.map((f) => (
              <Part
                key={f.id}
                label={f.name}
                value={num(f.closed) ? `${short(num(f.spend) / num(f.closed))} / sale` : num(f.leads) ? `${short(num(f.spend) / num(f.leads))} / lead` : short(num(f.spend))}
                tone={num(f.spend) > 0 && !num(f.closed) ? 'warn' : undefined}
                onClick={() => openLeads(`Cost per sale · ${f.name} · leads`, leads.filter((l) => l.funnel === f.name), (l) => (l.closed ? 'Closed' : 'Open'))}
              />
            ))}
            {num(data.unlinked_spend) > 0 && <Part label="Ad spend not linked to a funnel" value={short(num(data.unlinked_spend))} tone="warn" />}
          </Box>

          {/* 4. speed to lead */}
          <Box
            title="Speed to lead"
            icon={Timer}
            accent="#f59e0b"
            big={`${pct(fast.length, total)}%`}
            status={pct(fast.length, total) >= 70 ? ['good', 'On track'] : pct(fast.length, total) >= 40 ? ['warn', 'Slow'] : ['bad', 'Too slow']}
            sub="of leads called by the team within 1 hour (Callyzer or follow-up call · AI calls not counted)"
            onBig={() => openLeads('Called within 1 hour', fast, (l) => `First call ${after(l.first_call_min)} after`)}
          >
            {(
              [
                ['Within 1 hour', (l: Lead) => l.first_call_min != null && l.first_call_min <= 60, 'good'],
                ['1 – 3 hours', (l: Lead) => l.first_call_min != null && l.first_call_min > 60 && l.first_call_min <= 180],
                ['3 – 24 hours', (l: Lead) => l.first_call_min != null && l.first_call_min > 180 && l.first_call_min <= 1440, 'warn'],
                ['After 24 hours', (l: Lead) => l.first_call_min != null && l.first_call_min > 1440, 'bad'],
                ['Not called yet', (l: Lead) => l.first_call_min == null, 'bad'],
              ] as [string, (l: Lead) => boolean, Tone?][]
            ).map(([label, f, tone]) => {
              const list = leads.filter(f)
              return <Part key={label} label={label} value={n(list.length)} tone={tone} bar={pct(list.length, total)} onClick={() => openLeads(`Speed to lead · ${label}`, list, (l) => (l.first_call_min == null ? 'Not called' : `First call ${after(l.first_call_min)} after`))} />
            })}
            <div className="muted small">
              Meeting booked: <b>{meetRate(fast)}%</b> of leads called within 1 hour vs <b>{meetRate(slow)}%</b> called later.
            </div>
          </Box>

          {/* 6. money stuck */}
          <Box title="Money stuck now" icon={AlertTriangle} accent="#dc2626" status={stuckRows.some((r) => r.list.length) ? ['bad', 'Act today'] : ['good', 'All clear']} big={n(stuckRows.reduce((s, r) => s + r.list.length, 0))} sub={`things to fix today${stuckValue ? ` · ${short(stuckValue)} at stake` : ''}`}>
            {stuckRows.map((r) => (
              <Part key={r.label} label={r.label} value={n(r.list.length)} tone={r.list.length ? (r.list === stuck!.unpaid || r.list === stuck!.meetings ? 'warn' : 'bad') : 'good'} onClick={() => openStuck(r.label, r.list, r.what, r.at)} />
            ))}
            <div className="muted small">Right now, whatever the dates picked.</div>
          </Box>
        </div>
      )}
      {data && (
        <>
          <h3 className="ceo-section">Funnel stages</h3>
          <div className="tp-tiles ceo-tiles ceo-funnels">
            {(data.funnels ?? [])
              .map((f) => ({ f, def: FUNNEL_STEPS.find((d) => d.match.test(f.name)) }))
              .filter((x) => x.def)
              .map(({ f, def }) => {
                const own = leads.filter((l) => l.funnel_id === f.id)
                const st = def!.steps.map((x) => ({ ...x, list: own.filter(x.f) }))
                // the biggest drop from one step to the next (a step not tracked yet doesn't count)
                let low = -1
                let lowDrop = 0
                for (let i = 1; i < st.length; i++) {
                  const prev = st[i - 1].list.length
                  const drop = prev ? 100 - pct(st[i].list.length, prev) : 0
                  if (prev && drop > lowDrop && !st[i].hint.startsWith('Not tracked')) {
                    lowDrop = drop
                    low = i
                  }
                }
                const last = st[st.length - 1]
                const reached = (l: Lead) => st.filter((x) => x.f(l)).map((x) => x.label).slice(1).join(' → ') || 'Lead only'
                return (
                  <Box
                    key={f.id}
                    title={f.name}
                    icon={Filter}
                    big={`${pct(last.list.length, own.length)}%`}
                    sub={`of ${n(own.length)} leads reached ${last.label}`}
                    status={low > 0 ? ['bad', `Drop at ${st[low].label}`] : undefined}
                    onBig={() => openLeads(`${f.name} · ${last.label}`, last.list, reached)}
                  >
                    {st.map((x, i) => (
                      <Part
                        key={x.label}
                        label={i ? `${x.label} · ${pct(x.list.length, st[i - 1].list.length)}%` : x.label}
                        value={n(x.list.length)}
                        tone={i === low ? 'bad' : undefined}
                        bar={pct(x.list.length, own.length)}
                        hint={x.hint}
                        onClick={() => openLeads(`${f.name} · ${x.label}`, x.list, reached)}
                      />
                    ))}
                  </Box>
                )
              })}
          </div>
        </>
      )}
      <StatRecords show={show} onClose={() => setShow(null)} rowKey={(r) => r.key} onRow={(r) => r.lead_id && navigate(`/leads/${r.lead_id}`)} />
    </div>
  )
}

type Tone = 'good' | 'warn' | 'bad'

/** `status`: a small pill beside the title (On track / Needs attention …) */
function Box({ title, icon: Icon, big, sub, status, onBig, children }: { title: string; icon: LucideIcon; accent?: string; big: string; bigTone?: Tone; sub: string; status?: [Tone, string]; onBig?: () => void; children: ReactNode }) {
  const main = (
    <>
      <span className="tp-tile-pct">{big}</span>
      <span className="muted small">{sub}</span>
    </>
  )
  return (
    <div className="tp-tile ceo-box">
      <div className="ceo-box-head">
        <span className="ceo-ico">
          <Icon size={15} />
        </span>
        <span className="tp-tile-title">{title}</span>
        {status && <span className={`ceo-pill is-${status[0]}`}>{status[1]}</span>}
      </div>
      {onBig ? (
        <button type="button" className="tp-tile-main" onClick={onBig} title="See the details">
          {main}
        </button>
      ) : (
        <div className="tp-tile-main">{main}</div>
      )}
      <div className="tp-parts">{children}</div>
    </div>
  )
}

/** a breakdown row; `bar`: a 0–100 bar under it */
function Part({ label, value, tone, bar, hint, onClick }: { label: string; value: string; tone?: Tone; bar?: number; hint?: string; onClick?: () => void }) {
  return (
    <button type="button" className={`tp-part${tone ? ` is-${tone}` : ''}${onClick ? '' : ' is-static'}${bar != null ? ' has-bar' : ''}`} onClick={onClick} disabled={!onClick} title={hint}>
      <span>{label}</span>
      <b>{value}</b>
      <ChevronRight size={13} />
      {bar != null && (
        <span className="ceo-bar">
          <i style={{ width: `${Math.max(0, Math.min(100, bar))}%` }} />
        </span>
      )}
    </button>
  )
}
