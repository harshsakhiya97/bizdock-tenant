import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { ArrowDownRight, ArrowRight, ArrowUpRight, BadgeIndianRupee, CalendarDays, ChevronRight, Crown, Hourglass, Landmark, Receipt, Sparkles, TrendingUp, Users, type LucideIcon } from 'lucide-react'
import { PageHead } from '@/components/ui'
import { DateRangePicker, isoDay, presetRange, type Range } from '@/components/DateRange'
import { Bars, change, longDay, monthName, n, pct, pk, rs, rsShort, usePeople, useRpc } from './parts'
import { vsWords, type Health } from './ceo'

/** Dashboard → New (CEO view): the whole business on one screen, from the requirements meeting:
 *  sales for the dates picked (Yesterday / This week / This month / This year / any dates), where the money came from
 *  (course, source, team, city), the two course funnels, memberships, and what to do now. Every number opens its people
 *  or its report. Built on the same server reports as Reports (kept ready, refreshed every 15 minutes). */

type Totals = { amount: number; gst: number; payments: number; buyers: number; new_buyers: number; new_amount?: number }
type Row = { name: string; amount: number; count: number; buyers: number; prev: number }
type Dim = 'product' | 'source' | 'team' | 'city' | 'state'
type Rev = {
  from: string
  to: string
  days: number
  cur: Totals
  prev: Totals
  quick: { today: number; yesterday: number; week: number; month: number; last_month: number; fy: number; fy_from: string }
  months: { m: string; amount: number }[]
  by: Partial<Record<Dim, Row[]>>
}
type Pair = { from: number; yes: number; no: number; revenue: number; median_days?: number | null }
type Ups = { pairs: Record<string, Pair>; steps?: Record<string, { people: number; revenue: number }> }
type Top = Record<'coach' | 'osp', { people: number; yes: number }>
type Mem = { all: number; active: number; soon: number; expired: number; renewed: number }

const STEP: Record<string, string> = {
  bootcamp: '3 Days Bootcamp',
  coach: 'Coach Certification',
  master: 'Master Coach',
  mcc_life: 'MCC Lifetime',
  pcc_life: 'PCC Lifetime',
  vip: 'Happy Parenting VIP',
  diamond: 'Diamond Membership',
}
/** the ladders as a chain of steps (the last pair branches off the chain) */
const FUNNELS: { title: string; top: 'coach' | 'osp'; topLabel: string; chain: string[]; extra?: string[]; color: string }[] = [
  { title: 'Coach funnel', top: 'coach', topLabel: 'Coach webinar', chain: ['bootcamp', 'coach', 'master', 'mcc_life'], extra: ['coach>pcc_life'], color: '#7c3aed' },
  { title: 'Parenting funnel', top: 'osp', topLabel: 'Parenting webinar (OSP)', chain: ['vip', 'diamond', 'master'], color: '#0891b2' },
]
/** the price of each step, as said in the requirements meeting */
const PRICE: Record<string, string> = {
  bootcamp: '₹3,000 + GST',
  coach: '₹50,000 + GST',
  master: '₹2,00,000 + GST',
  mcc_life: '₹50,000',
  pcc_life: '₹30,000',
  vip: '₹4,000 + GST',
  diamond: '₹30,000',
}

/** the arrow between two funnel steps: how many went on, in %, how long it took, and who hasn't yet */
function FunnelLink({ pctV, text, days, notYet, onNotYet, onYes }: { pctV: number; text: ReactNode; days?: number | null; notYet?: number; onNotYet?: () => void; onYes?: () => void }) {
  const tone = pctV >= 20 ? 'good' : pctV >= 5 ? 'warn' : 'bad'
  return (
    <div className="cf-link">
      <span className="cf-line" aria-hidden />
      <button type="button" className={`cf-pct is-${tone}`} onClick={onYes} disabled={!onYes}>
        <ArrowDownRight size={13} style={{ transform: 'rotate(45deg)' }} /> {pctV}%
      </button>
      <span className="cf-link-text">
        {text}
        {days != null && days > 0 && <em> · usually {n(days)} days</em>}
      </span>
      {notYet != null && notYet > 0 && (
        <button type="button" className="cf-notyet" onClick={onNotYet}>
          {n(notYet)} not yet <ChevronRight size={13} />
        </button>
      )}
    </div>
  )
}
const MEMBERSHIPS: { key: string; label: string; color: string }[] = [
  { key: 'diamond', label: 'Diamond Membership', color: '#0891b2' },
  { key: 'vip', label: 'Happy Parenting VIP', color: '#db2777' },
  { key: 'coach', label: 'Coach Certification', color: '#7c3aed' },
  { key: 'master', label: 'Master Coach', color: '#f59e0b' },
  { key: 'ashtlaxmi', label: 'AshtLaxmi (monthly)', color: '#16a34a' },
]
const BREAKUPS: { key: Dim; title: string; empty: string }[] = [
  { key: 'product', title: 'Course', empty: '' },
  { key: 'source', title: 'Source', empty: 'Not set' },
  { key: 'team', title: 'Team member', empty: 'Not assigned' },
  { key: 'city', title: 'City', empty: 'Not set' },
  { key: 'state', title: 'State', empty: 'Not set' },
]
const REPORTS: { to: string; label: string }[] = [
  { to: '/mgmt/revenue', label: 'Revenue Report' },
  { to: '/mgmt/bootcamp', label: 'Coach Bootcamp' },
  { to: '/mgmt/ashtlaxmi', label: 'AshtLaxmi Challenge' },
  { to: '/mgmt/upgrades', label: 'Upgrades' },
  { to: '/mgmt/free', label: 'Free to Paid' },
  { to: '/mgmt/vip', label: 'Happy Parenting VIP' },
  { to: '/mgmt/diamond', label: 'Diamond Membership' },
  { to: '/mgmt/value', label: 'Customer value' },
  { to: '/mgmt/course', label: 'Course by course' },
  { to: '/mgmt/expired', label: 'Expired & Renewals' },
  { to: '/mgmt/growth', label: 'New vs Repeat' },
  { to: '/mgmt/leads', label: 'Leads to Students' },
]
const COLORS = ['#7c3aed', '#0891b2', '#16a34a', '#f59e0b', '#db2777', '#2563eb', '#94a3b8']

/** the quick picks of the meeting: Yesterday, This week, This month, Last month, This year (financial year) */
type Pick = 'yesterday' | 'week' | 'month' | 'last_month' | 'fy'
const PICKS: { key: Pick; label: string }[] = [
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
  { key: 'fy', label: 'This year' },
]
function pickRange(key: Pick): Range {
  if (key === 'yesterday') return presetRange('yesterday')
  if (key === 'week') return presetRange('thisWeek')
  if (key === 'last_month') return presetRange('lastMonth')
  if (key === 'fy') {
    // the financial year starts on 1 April
    const t = new Date()
    const y = t.getMonth() >= 3 ? t.getFullYear() : t.getFullYear() - 1
    return { key: 'custom', from: `${y}-04-01`, to: isoDay(t) }
  }
  return presetRange('thisMonth')
}
const span = (a: string, b: string) => (a === b ? longDay(a) : `${longDay(a)} to ${longDay(b)}`)

/** a number that counts up from 0 when it appears */
function Count({ v, money, short }: { v: number; money?: boolean; short?: boolean }) {
  const [x, setX] = useState(0)
  useEffect(() => {
    let raf = 0
    const t0 = performance.now()
    const tick = (t: number) => {
      const k = Math.min((t - t0) / 1000, 1)
      setX(v * (1 - Math.pow(1 - k, 3)))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [v])
  const r = Math.round(x)
  return <>{money ? (short ? rs(r) : `₹${r.toLocaleString('en-IN')}`) : n(r)}</>
}

/** the change in %, as a pill */
function Delta({ d, light }: { d: number | null | undefined; light?: boolean }) {
  if (d == null) return null
  const Icon = d > 0 ? ArrowUpRight : d < 0 ? ArrowDownRight : ArrowRight
  return (
    <span className={`cd-delta ${d > 0 ? 'is-up' : d < 0 ? 'is-down' : ''}${light ? ' is-light' : ''}`}>
      <Icon size={13} /> {d > 0 ? '+' : ''}
      {d}%
    </span>
  )
}

/** the last 12 months as a soft area line (for the hero) */
function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const w = 300
  const h = 90
  const max = Math.max(1, ...values)
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 6 - (v / max) * (h - 16)] as const)
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const last = pts[pts.length - 1]
  return (
    <svg className="cd-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="cd-spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity=".45" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill="url(#cd-spark-fill)" />
      <path d={line} fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" className="cd-spark-line" />
      <circle cx={last[0]} cy={last[1]} r="4.5" fill="#fff" className="cd-spark-dot" />
    </svg>
  )
}

/** a donut with the total in the middle; slices click through */
function Donut({ parts, total, label }: { parts: { name: string; value: number; color: string; onClick?: () => void }[]; total: number; label: string }) {
  const r = 70
  const c = 2 * Math.PI * r
  let off = 0
  return (
    <div className="cd-donut">
      <svg viewBox="0 0 180 180">
        <circle cx="90" cy="90" r={r} fill="none" stroke="var(--line)" strokeWidth="22" />
        {parts.map((p, i) => {
          const len = total ? (p.value / total) * c : 0
          const el = (
            <circle
              key={p.name}
              cx="90"
              cy="90"
              r={r}
              fill="none"
              stroke={p.color}
              strokeWidth="22"
              strokeDasharray={`${Math.max(len - 2, 0)} ${c}`}
              strokeDashoffset={-off}
              transform="rotate(-90 90 90)"
              className={p.onClick ? 'is-clickable' : undefined}
              onClick={p.onClick}
              style={{ animationDelay: `${i * 90}ms` }}
            >
              <title>{`${p.name}: ${rs(p.value)} (${pct(p.value, total)}%)`}</title>
            </circle>
          )
          off += len
          return el
        })}
      </svg>
      <div className="cd-donut-mid">
        <b>{rs(total)}</b>
        <span>{label}</span>
      </div>
    </div>
  )
}

/** a white card with a coloured icon */
function Tile({ icon: Icon, color, label, value, delta, sub, onClick, i }: { icon: LucideIcon; color: string; label: string; value: ReactNode; delta?: number | null; sub?: ReactNode; onClick?: () => void; i: number }) {
  return (
    <div className={`cd-tile${onClick ? ' is-clickable' : ''}`} style={{ ['--c' as string]: color, animationDelay: `${i * 60}ms` }} onClick={onClick} role={onClick ? 'button' : undefined}>
      <div className="cd-tile-top">
        <span className="cd-tile-icon">
          <Icon size={18} />
        </span>
        <Delta d={delta} />
      </div>
      <div className="cd-tile-value">{value}</div>
      <div className="cd-tile-label">{label}</div>
      {sub && <div className="cd-tile-sub">{sub}</div>}
    </div>
  )
}

/** a card section with a title */
function Card({ title, hint, children, action, i = 0, className }: { title: ReactNode; hint?: ReactNode; children: ReactNode; action?: ReactNode; i?: number; className?: string }) {
  return (
    <section className={`cd-card${className ? ` ${className}` : ''}`} style={{ animationDelay: `${i * 70}ms` }}>
      <div className="cd-card-head">
        <div>
          <h3>{title}</h3>
          {hint && <div className="cd-card-hint">{hint}</div>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

export function CeoDashboard({ toggle }: { toggle?: ReactNode }) {
  const navigate = useNavigate()
  const [range, setRange] = useState<Range>(() => presetRange('thisMonth'))
  const [pick, setPick] = useState<Pick | null>('month')
  const [dim, setDim] = useState<Dim>('product')
  const rev = useRpc<Rev>('rev_report', { p_from: range.from, p_to: range.to }, [range.from, range.to])
  const ups = useRpc<Ups>('pk_upgrades', {}, [])
  const mem = useRpc<Record<string, Mem>>('pk_expiry', {}, [])
  const top_ = useRpc<Top>('pk_funnel_top', {}, []).data
  const people = usePeople()

  const r = rev.data
  const cur = r?.cur
  const prev = r?.prev
  const d = cur && prev ? change(cur.amount, prev.amount) : 0
  const before = r ? `the ${r.days === 1 ? 'day' : `${n(r.days)} days`} before (${rs(prev?.amount ?? 0)})` : ''

  /** the payments behind a number */
  const pay = (title: string, dm: string, key: string | null = null, from = range.from, to = range.to) =>
    people.open({ title, fn: 'rev_report_people_fast', args: { p_from: from, p_to: to, p_dim: dm, p_key: key }, dateLabel: 'Paid on' })
  const up = (k: string): Pair => ups.data?.pairs[k] ?? { from: 0, yes: 0, no: 0, revenue: 0 }
  const upName = (k: string) => k.split('>').map((s) => STEP[s] ?? s)
  const openUp = (k: string, seg: 'from' | 'yes' | 'no') => {
    const [a, b] = upName(k)
    const title = seg === 'from' ? a : seg === 'yes' ? `${a}, then ${b}` : `${a}, not yet ${b}`
    people.open(pk(title, 'upgrade', k, seg, seg === 'yes' ? `Took ${b}` : 'Joined'))
  }
  const m = (k: string): Mem => mem.data?.[k] ?? { all: 0, active: 0, soon: 0, expired: 0, renewed: 0 }
  const openMem = (k: string, seg: 'active' | 'soon' | 'expired' | 'renewed') => {
    const label = MEMBERSHIPS.find((x) => x.key === k)?.label ?? k
    const words = { active: 'active', soon: 'ending soon', expired: 'ended, not renewed', renewed: 'renewed' }[seg]
    people.open(pk(`${label}: ${words}`, 'member', k, seg, 'Last purchase'))
  }

  const health: Health = d >= 0 ? 'good' : d > -20 ? 'warn' : 'bad'
  const products = r?.by.product ?? []
  const top = products[0]

  /** AI insights: what the numbers say, in plain sentences */
  const points = useMemo<{ tone: 'good' | 'bad' | 'info' | 'warn'; text: ReactNode }[]>(() => {
    if (!r || !cur || !prev) return []
    const out: { tone: 'good' | 'bad' | 'info' | 'warn'; text: ReactNode }[] = []
    const q = r.quick
    if (q.month || q.last_month) {
      const dm = change(q.month, q.last_month)
      out.push({ tone: dm >= 0 ? 'good' : 'bad', text: <>This month so far: <b>{rs(q.month)}</b>, {vsWords(dm, `the whole of last month (${rs(q.last_month)})`)}.</> })
    }
    out.push({ tone: 'info', text: <>This week <b>{rs(q.week)}</b>, yesterday <b>{rs(q.yesterday)}</b>, today so far <b>{rs(q.today)}</b>.</> })
    if (cur.new_buyers)
      out.push({ tone: 'good', text: <><b className="mg-num" onClick={() => pay('New buyers: their first payment ever', 'new')}>{n(cur.new_buyers)}</b> people paid for the first time ({pct(cur.new_buyers, cur.buyers)}% of buyers), bringing {rs(cur.new_amount ?? 0)}.</> })
    if (top) out.push({ tone: 'info', text: <><b className="mg-num" onClick={() => pay(top.name, 'product', top.name)}>{top.name}</b> brought the most: {rs(top.amount)} ({pct(top.amount, cur.amount)}%).</> })
    const soon = MEMBERSHIPS.reduce((t, x) => t + m(x.key).soon, 0)
    if (soon) out.push({ tone: 'warn', text: <>{n(soon)} memberships end soon. Remind them before they lapse.</> })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, mem.data])

  /** what to do now: the people to call, from the funnels and the memberships */
  const actions = [
    ...MEMBERSHIPS.map((x) => ({ text: `${x.label}: ending soon. Remind them to renew.`, count: m(x.key).soon, go: () => openMem(x.key, 'soon'), tone: 'warn' })),
    ...MEMBERSHIPS.map((x) => ({ text: `${x.label}: ended, did not renew. Call them back.`, count: m(x.key).expired, go: () => openMem(x.key, 'expired'), tone: 'bad' })),
    ...['bootcamp>coach', 'vip>diamond'].map((k) => ({ text: `Did ${upName(k)[0]}, not ${upName(k)[1]} yet. Offer it.`, count: up(k).no, go: () => openUp(k, 'no'), tone: 'info' })),
  ]
    .filter((a) => a.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)

  const filled = r ? BREAKUPS.filter((b) => (r.by[b.key] ?? []).some((x) => x.name !== b.empty && x.amount > 0)) : []
  const shown = filled.some((b) => b.key === dim) ? dim : 'product'
  const rows = [...(r?.by[shown] ?? [])].filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount)
  const slices = [
    ...rows.slice(0, 6).map((x, i) => ({ name: x.name, value: Number(x.amount), color: COLORS[i], onClick: () => pay(x.name, shown, x.name), prev: Number(x.prev) })),
    ...(rows.length > 6 ? [{ name: 'Others', value: rows.slice(6).reduce((t, x) => t + Number(x.amount), 0), color: COLORS[6], onClick: undefined, prev: 0 }] : []),
  ]
  const sliceTotal = slices.reduce((t, x) => t + x.value, 0)

  return (
    <div className="cd">
      <PageHead
        title="Dashboard"
        subtitle="CEO view: the business on one screen. Click any number for the people behind it."
        actions={
          <>
            {toggle}
            <DateRangePicker
              value={range}
              onChange={(x) => {
                setRange(x)
                setPick(null)
              }}
            />
          </>
        }
      />
      <div className="cd-picks">
        {PICKS.map((p) => (
          <button
            key={p.key}
            type="button"
            className={pick === p.key ? 'is-on' : undefined}
            onClick={() => {
              setPick(p.key)
              setRange(pickRange(p.key))
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      {rev.error && <div className="alert alert-error small">{rev.error}</div>}
      {!r || !cur ? (
        !rev.error && (
          <div className="cd-hero cd-skeleton">
            <div className="cd-hero-eyebrow">Loading the numbers…</div>
          </div>
        )
      ) : (
        <>
          {/* hero: the answer in one look */}
          <section className={`cd-hero cd-${health}`} key={`${r.from}-${r.to}`}>
            <div className="cd-hero-glow" aria-hidden />
            <div className="cd-hero-main">
              <div className="cd-hero-eyebrow">
                <Sparkles size={14} /> Sales · {span(r.from, r.to)}
              </div>
              <div className="cd-hero-number" onClick={() => pay('All payments received', 'all')} role="button" title="See the payments">
                <Count v={Number(cur.amount)} money />
              </div>
              <div className="cd-hero-line">
                <Delta d={d} light /> from <b>{n(cur.buyers)}</b> buyers, {vsWords(d, before)}.
              </div>
              <div className="cd-hero-chips">
                <span>
                  <i className={`cd-dot cd-dot-${health}`} /> {health === 'good' ? 'Going well' : health === 'warn' ? 'Needs attention' : 'Needs action now'}
                </span>
                {cur.gst > 0 && <span>GST {rs(cur.gst)} · {rs(cur.amount - cur.gst)} before GST</span>}
                <span>{n(cur.payments)} payments</span>
              </div>
            </div>
            <div className="cd-hero-side">
              <div className="cd-hero-side-label">Last 12 months</div>
              <Spark values={r.months.map((x) => Number(x.amount))} />
              <div className="cd-hero-side-foot">
                <span>{r.months[0] ? monthName(r.months[0].m) : ''}</span>
                <b>{rs(r.quick.fy)} this financial year</b>
                <span>{r.months.length ? monthName(r.months[r.months.length - 1].m) : ''}</span>
              </div>
            </div>
          </section>

          {/* the big numbers */}
          <div className="cd-tiles">
            <Tile i={0} icon={BadgeIndianRupee} color="#7c3aed" label="Revenue" value={<Count v={Number(cur.amount)} money short />} delta={d} sub={`vs ${rs(prev?.amount ?? 0)} before`} onClick={() => navigate('/mgmt/revenue')} />
            <Tile i={1} icon={Users} color="#0891b2" label="Buyers" value={<Count v={Number(cur.buyers)} />} delta={prev ? change(cur.buyers, prev.buyers) : null} sub={`${n(cur.new_buyers)} paid for the first time`} onClick={() => pay('All payments received', 'all')} />
            <Tile i={2} icon={Receipt} color="#16a34a" label="Average sale" value={<Count v={cur.payments ? Math.round(cur.amount / cur.payments) : 0} money />} sub={`${n(cur.payments)} payments`} />
            <Tile i={3} icon={CalendarDays} color="#f59e0b" label="Today" value={<Count v={Number(r.quick.today)} money short />} sub={`Yesterday ${rs(r.quick.yesterday)}`} />
            <Tile i={4} icon={TrendingUp} color="#db2777" label="This month" value={<Count v={Number(r.quick.month)} money short />} delta={change(r.quick.month, r.quick.last_month)} sub={`Last month ${rs(r.quick.last_month)}`} />
            <Tile i={5} icon={Landmark} color="#2563eb" label="This financial year" value={<Count v={Number(r.quick.fy)} money short />} sub={`since ${longDay(r.quick.fy_from)}`} />
          </div>

          <div className="cd-grid cd-grid-2">
            {/* AI insights */}
            <Card i={1} title={<><Sparkles size={16} className="cd-ai-icon" /> What stands out</>} hint="AI insights from these numbers" className="cd-ai">
              <ul className="cd-points">
                {points.map((p, i) => (
                  <li key={i} className={`is-${p.tone}`} style={{ animationDelay: `${200 + i * 90}ms` }}>
                    <i />
                    <span>{p.text}</span>
                  </li>
                ))}
              </ul>
            </Card>

            {/* what to do */}
            <Card i={2} title="What to do now" hint="The people to call today. Click for the list.">
              {actions.length ? (
                <div className="cd-actions">
                  {actions.map((a, i) => (
                    <button key={i} type="button" className={`cd-action is-${a.tone}`} onClick={a.go} style={{ animationDelay: `${250 + i * 70}ms` }}>
                      <b>{n(a.count)}</b>
                      <span>{a.text}</span>
                      <ChevronRight size={16} />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="muted small">Nothing urgent right now.</div>
              )}
            </Card>
          </div>

          <div className="cd-grid cd-grid-2">
            {/* where the money came from */}
            <Card
              i={3}
              title="Where the money came from"
              hint={filled.length < BREAKUPS.length ? `${BREAKUPS.filter((b) => !filled.includes(b)).map((b) => b.title).join(', ')}: not filled on the leads yet` : undefined}
              action={
                filled.length > 1 ? (
                  <div className="cd-seg">
                    {filled.map((b) => (
                      <button key={b.key} type="button" className={shown === b.key ? 'is-on' : undefined} onClick={() => setDim(b.key)}>
                        {b.title}
                      </button>
                    ))}
                  </div>
                ) : undefined
              }
            >
              {slices.length ? (
                <div className="cd-split">
                  <Donut parts={slices} total={sliceTotal} label={span(r.from, r.to)} />
                  <div className="cd-legend">
                    {slices.map((s) => (
                      <div key={s.name} className={`cd-legend-row${s.onClick ? ' is-clickable' : ''}`} onClick={s.onClick}>
                        <div className="cd-legend-line">
                          <i style={{ background: s.color }} />
                          <span title={s.name}>{s.name}</span>
                          <b>{rs(s.value)}</b>
                          <em>{pct(s.value, sliceTotal)}%</em>
                        </div>
                        <div className="cd-legend-bar">
                          <i style={{ width: `${Math.max(pct(s.value, slices[0].value), 2)}%`, background: s.color }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="muted small">No sales in these dates.</div>
              )}
            </Card>

            {/* memberships */}
            <Card i={4} title="Memberships right now" hint="Click a number for the people." action={<button type="button" className="link-btn small" onClick={() => navigate('/mgmt/expired')}>Expired & Renewals <ChevronRight size={13} /></button>}>
              {!mem.data ? (
                <div className="muted small">{mem.error ?? 'Loading…'}</div>
              ) : (
                <div className="cd-mems">
                  {MEMBERSHIPS.filter((x) => m(x.key).all).map((x) => {
                    const v = m(x.key)
                    const live = pct(v.active, v.all)
                    return (
                      <div key={x.key} className="cd-mem" style={{ ['--c' as string]: x.color }}>
                        <div className="cd-ring" style={{ ['--p' as string]: live }} onClick={() => openMem(x.key, 'active')} role="button" title="Active members">
                          <b>{n(v.active)}</b>
                        </div>
                        <div className="cd-mem-body">
                          <div className="cd-mem-name">{x.label}</div>
                          <div className="cd-mem-chips">
                            {v.soon > 0 && (
                              <button type="button" className="is-warn" onClick={() => openMem(x.key, 'soon')}>
                                <Hourglass size={12} /> {n(v.soon)} ending soon
                              </button>
                            )}
                            {v.expired > 0 && (
                              <button type="button" className="is-bad" onClick={() => openMem(x.key, 'expired')}>
                                {n(v.expired)} not renewed
                              </button>
                            )}
                            {v.renewed > 0 && (
                              <button type="button" className="is-good" onClick={() => openMem(x.key, 'renewed')}>
                                {n(v.renewed)} renewed
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </Card>
          </div>

          {/* funnels: the two ladders the business runs on, top to bottom */}
          <Card
            i={5}
            title="Course funnels"
            hint="Each box: everyone who bought that step. Between boxes: of the box above, how many bought the next step."
            action={<button type="button" className="link-btn small" onClick={() => navigate('/mgmt/upgrades')}>Upgrades report <ChevronRight size={13} /></button>}
          >
            {!ups.data ? (
              <div className="muted small">{ups.error ?? 'Loading…'}</div>
            ) : (
              <div className="cf-wrap">
                {FUNNELS.map((f) => {
                  const total = f.chain.reduce((t, s) => t + Number(ups.data?.steps?.[s]?.revenue ?? 0), 0)
                  const w = top_?.[f.top]
                  return (
                    <div key={f.title} className="cf" style={{ ['--c' as string]: f.color }}>
                      <div className="cf-head">
                        <span className="cf-title">{f.title}</span>
                        <span className="cf-total">{rs(total)} earned</span>
                      </div>
                      {/* the free webinar on top */}
                      <div className="cf-stage cf-free" style={{ ['--w' as string]: '100%' }}>
                        <div className="cf-stage-body">
                          <span className="cf-name">{f.topLabel}</span>
                          <span className="cf-price">Free</span>
                        </div>
                        <b className="cf-num">{w ? n(w.people) : '…'}</b>
                        <span className="cf-sub">registered</span>
                      </div>
                      {w && <FunnelLink pctV={pct(w.yes, w.people)} text={<>{n(w.yes)} of them bought {STEP[f.chain[0]]}</>} />}
                      {f.chain.map((s, i) => {
                        const st = ups.data?.steps?.[s] ?? { people: 0, revenue: 0 }
                        const next = f.chain[i + 1]
                        const k = next ? `${s}>${next}` : null
                        const x = k ? up(k) : null
                        return (
                          <div key={s} className="cf-block">
                            <button type="button" className="cf-stage" style={{ ['--w' as string]: `${92 - i * 11}%`, animationDelay: `${(i + 1) * 120}ms` }} onClick={() => k ? openUp(k, 'from') : openUp(`${f.chain[i - 1]}>${s}`, 'yes')}>
                              <div className="cf-stage-body">
                                <span className="cf-name">{STEP[s]}</span>
                                <span className="cf-price">{PRICE[s]}</span>
                              </div>
                              <b className="cf-num">{n(st.people)}</b>
                              <span className="cf-sub">{rs(st.revenue)}</span>
                            </button>
                            {k && x && (
                              <FunnelLink
                                pctV={pct(x.yes, x.from)}
                                text={<>{n(x.yes)} of {n(x.from)} went on to {STEP[next!]}</>}
                                days={x.median_days}
                                notYet={x.no}
                                onNotYet={() => openUp(k, 'no')}
                                onYes={() => openUp(k, 'yes')}
                              />
                            )}
                          </div>
                        )
                      })}
                      {f.extra?.map((k) => (
                        <div key={k} className="cf-branch">
                          Side step: {upName(k)[0]} <ArrowRight size={13} /> {upName(k)[1]} ({PRICE[k.split('>')[1]]}): <b className="mg-num" onClick={() => openUp(k, 'yes')}>{n(up(k).yes)}</b> of {n(up(k).from)} ({pct(up(k).yes, up(k).from)}%)
                        </div>
                      ))}
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          {/* 12 months */}
          <Card i={6} title="Revenue, month by month" hint="Click a month for its payments.">
            <Bars
              money
              bars={r.months.map((x) => {
                const end = new Date(Number(x.m.slice(0, 4)), Number(x.m.slice(5, 7)), 0)
                return { label: monthName(x.m), tip: `${monthName(x.m)}\n${rsShort(x.amount)}`, parts: [{ name: 'Revenue', value: Number(x.amount), color: '#7c3aed' }], onClick: () => pay(`Payments in ${monthName(x.m)}`, 'all', null, `${x.m}-01`, isoDay(end)) }
              })}
            />
          </Card>

          <div className="cd-grid cd-grid-2">
            <Card i={7} title="Waiting for data" hint="Shown here as soon as the data comes in.">
              <div className="cd-wait">
                <div><Users size={15} /> Team performance and targets: no lead owners or monthly targets yet.</div>
                <div><Receipt size={15} /> Expenses, balance, GST / TDS (P&amp;L): no expenses recorded yet.</div>
                <div><Crown size={15} /> Webinar numbers (attended, pitch heard, hot / warm / cold): no attendance data yet.</div>
                <div><TrendingUp size={15} /> Ads: no ad account connected yet.</div>
              </div>
            </Card>
            <Card i={8} title="All reports">
              <div className="cd-reports">
                {REPORTS.map((x) => (
                  <button key={x.to} type="button" onClick={() => navigate(x.to)}>
                    {x.label} <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}
      {people.modal}
    </div>
  )
}
