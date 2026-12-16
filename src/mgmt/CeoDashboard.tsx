import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { ArrowRight, ChevronRight } from 'lucide-react'
import { PageHead } from '@/components/ui'
import { DateRangePicker, isoDay, presetRange, type Range } from '@/components/DateRange'
import { Bars, C, change, longDay, monthName, n, PALETTE, pct, pk, rs, ShareBar, Story, usePeople, useRpc, type Point } from './parts'
import { CeoActions, CeoBlock, CeoHead, CeoTiles, vsWords, type Action, type Health } from './ceo'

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
type Ups = { pairs: Record<string, Pair> }
type Mem = { all: number; active: number; soon: number; expired: number; renewed: number }

const STEP: Record<string, string> = {
  webinar: 'Free webinar',
  bootcamp: '3 Days Bootcamp',
  coach: 'Coach Certification',
  master: 'Master Coach',
  mcc_life: 'MCC Lifetime',
  pcc_life: 'PCC Lifetime',
  vip: 'Happy Parenting VIP',
  diamond: 'Diamond Membership',
}
const FUNNELS: { title: string; pairs: string[] }[] = [
  { title: 'Coach funnel', pairs: ['bootcamp>coach', 'coach>master', 'master>mcc_life', 'coach>pcc_life'] },
  { title: 'Parenting funnel', pairs: ['vip>diamond', 'diamond>master'] },
]
const MEMBERSHIPS: { key: string; label: string }[] = [
  { key: 'diamond', label: 'Diamond Membership' },
  { key: 'vip', label: 'Happy Parenting VIP' },
  { key: 'coach', label: 'Coach Certification' },
  { key: 'master', label: 'Master Coach' },
  { key: 'ashtlaxmi', label: 'AshtLaxmi (monthly)' },
]
const BREAKUPS: { key: Dim; title: string; empty: string }[] = [
  { key: 'source', title: 'By source', empty: 'Not set' },
  { key: 'team', title: 'By team member', empty: 'Not assigned' },
  { key: 'city', title: 'By city', empty: 'Not set' },
  { key: 'state', title: 'By state', empty: 'Not set' },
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

export function CeoDashboard({ toggle }: { toggle?: ReactNode }) {
  const navigate = useNavigate()
  const [range, setRange] = useState<Range>(() => presetRange('thisMonth'))
  const [pick, setPick] = useState<Pick | null>('month')
  const rev = useRpc<Rev>('rev_report', { p_from: range.from, p_to: range.to }, [range.from, range.to])
  const ups = useRpc<Ups>('pk_upgrades', {}, [])
  const mem = useRpc<Record<string, Mem>>('pk_expiry', {}, [])
  const people = usePeople()

  const r = rev.data
  const cur = r?.cur
  const prev = r?.prev
  const d = cur && prev ? change(cur.amount, prev.amount) : 0
  const before = r ? `the ${r.days === 1 ? 'day' : `${n(r.days)} days`} before (${rs(prev?.amount ?? 0)})` : ''

  /** the payments behind a number */
  const pay = (title: string, dim: string, key: string | null = null, from = range.from, to = range.to) =>
    people.open({ title, fn: 'rev_report_people_fast', args: { p_from: from, p_to: to, p_dim: dim, p_key: key }, dateLabel: 'Paid on' })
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
  const points = useMemo<Point[]>(() => {
    if (!r || !cur || !prev) return []
    const out: Point[] = []
    const q = r.quick
    if (q.month || q.last_month) {
      const dm = change(q.month, q.last_month)
      out.push({ tone: dm >= 0 ? 'good' : 'bad', text: <>This month so far: <b>{rs(q.month)}</b>, {vsWords(dm, `the whole of last month (${rs(q.last_month)})`)}.</> })
    }
    out.push({ tone: 'info', text: <>This week: <b>{rs(q.week)}</b>. Yesterday: <b>{rs(q.yesterday)}</b>. Today so far: <b>{rs(q.today)}</b>.</> })
    if (cur.new_buyers)
      out.push({ tone: 'info', text: <><b className="mg-num" onClick={() => pay('New buyers: their first payment ever', 'new')}>{n(cur.new_buyers)}</b> people paid for the first time ({pct(cur.new_buyers, cur.buyers)}% of buyers), bringing {rs(cur.new_amount ?? 0)}.</> })
    if (top) out.push({ tone: 'info', text: <><b className="mg-num" onClick={() => pay(top.name, 'product', top.name)}>{top.name}</b> brought the most: {rs(top.amount)} ({pct(top.amount, cur.amount)}%).</> })
    const soon = MEMBERSHIPS.reduce((t, x) => t + m(x.key).soon, 0)
    if (soon) out.push({ tone: 'warn', text: <>{n(soon)} memberships end soon. Remind them before they lapse.</> })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, mem.data])

  /** what to do now: the people to call, from the funnels and the memberships */
  const actions: Action[] = [
    ...MEMBERSHIPS.map((x) => ({ text: <>{x.label} {m(x.key).soon === 1 ? 'membership ends' : 'memberships end'} soon. Remind them to renew.</>, count: m(x.key).soon, go: () => openMem(x.key, 'soon'), tone: 'warn' as Health })),
    ...MEMBERSHIPS.map((x) => ({ text: <>{x.label}: ended and did not renew. Call them back.</>, count: m(x.key).expired, go: () => openMem(x.key, 'expired'), tone: 'bad' as Health })),
    ...['bootcamp>coach', 'vip>diamond'].map((k) => ({ text: <>did {upName(k)[0]} but not {upName(k)[1]} yet. Offer it.</>, count: up(k).no, go: () => openUp(k, 'no'), tone: 'warn' as Health })),
  ]
    .filter((a) => a.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)

  const shareOf = (rows: Row[], dim: Dim) => {
    const sorted = [...rows].filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount)
    const main = sorted.slice(0, 6).map((x, i) => ({ name: x.name, value: Number(x.amount), color: PALETTE[i % PALETTE.length], onClick: () => pay(x.name, dim, x.name) }))
    const rest = sorted.slice(6).reduce((t, x) => t + Number(x.amount), 0)
    return rest ? [...main, { name: 'Others', value: rest, color: '#94a3b8' }] : main
  }
  const filledBreakups = r ? BREAKUPS.filter((b) => (r.by[b.key] ?? []).some((x) => x.name !== b.empty && x.amount > 0)) : []
  const emptyBreakups = r ? BREAKUPS.filter((b) => !filledBreakups.includes(b)) : []

  return (
    <>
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
      <div className="mg-chips" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {PICKS.map((p) => (
          <button
            key={p.key}
            type="button"
            className={pick === p.key ? 'btn btn-primary btn-sm' : 'btn btn-outline btn-sm'}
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
        !rev.error && <div className="card empty">Loading…</div>
      ) : (
        <>
          <CeoHead
            eyebrow={`Sales · ${span(r.from, r.to)}`}
            sentence={
              <>
                <b>{rs(cur.amount)}</b> came in from {n(cur.buyers)} buyers, {vsWords(d, before)}.
              </>
            }
            health={health}
            why={cur.gst ? `${rs(cur.gst)} of it is GST, so ${rs(cur.amount - cur.gst)} before GST.` : `${n(cur.payments)} payments.`}
          />

          <CeoTiles
            tiles={[
              { label: 'Revenue', value: rs(cur.amount), delta: d, sub: `vs ${rs(prev?.amount ?? 0)} before`, onClick: () => navigate('/mgmt/revenue') },
              { label: 'Buyers', value: n(cur.buyers), delta: prev ? change(cur.buyers, prev.buyers) : null, sub: `${n(cur.new_buyers)} new`, onClick: () => pay('All payments received', 'all') },
              { label: 'Average sale', value: rs(cur.payments ? Math.round(cur.amount / cur.payments) : 0), sub: `${n(cur.payments)} payments` },
              { label: 'Today', value: rs(r.quick.today), sub: `Yesterday ${rs(r.quick.yesterday)}` },
              { label: 'This month', value: rs(r.quick.month), delta: change(r.quick.month, r.quick.last_month), sub: `Last month ${rs(r.quick.last_month)}` },
              { label: 'This financial year', value: rs(r.quick.fy), sub: `since ${longDay(r.quick.fy_from)}` },
            ]}
          />

          {points.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <Story title="What stands out" points={points} />
            </div>
          )}

          <CeoBlock title="What to do now">
            <CeoActions actions={actions} />
          </CeoBlock>

          <CeoBlock title="Where the money came from">
            {products.length ? <ShareBar money parts={shareOf(products, 'product')} /> : <div className="muted small">No sales in these dates.</div>}
            {filledBreakups.map((b) => (
              <div key={b.key} style={{ marginTop: 16 }}>
                <div className="muted small" style={{ marginBottom: 6 }}>
                  {b.title}
                </div>
                <ShareBar money parts={shareOf(r.by[b.key] ?? [], b.key)} />
              </div>
            ))}
            {emptyBreakups.length > 0 && cur.amount > 0 && (
              <div className="muted small" style={{ marginTop: 12 }}>
                {emptyBreakups.map((b) => b.title.replace('By ', '')).join(', ')}: not filled on these buyers&apos; leads yet, so no breakup.
              </div>
            )}
          </CeoBlock>

          <CeoBlock title="Revenue, last 12 months">
            <Bars
              money
              bars={r.months.map((x) => {
                const end = new Date(Number(x.m.slice(0, 4)), Number(x.m.slice(5, 7)), 0)
                return { label: monthName(x.m), parts: [{ name: 'Revenue', value: Number(x.amount), color: C.violet }], onClick: () => pay(`Payments in ${monthName(x.m)}`, 'all', null, `${x.m}-01`, isoDay(end)) }
              })}
            />
          </CeoBlock>

          <CeoBlock title="Course funnels">
            {!ups.data ? (
              <div className="muted small">{ups.error ?? 'Loading…'}</div>
            ) : (
              <div style={{ display: 'grid', gap: 18 }}>
                {FUNNELS.map((f) => (
                  <div key={f.title}>
                    <div style={{ fontWeight: 700, marginBottom: 8 }}>{f.title}</div>
                    <div style={{ display: 'grid', gap: 10 }}>
                      {f.pairs.map((k) => {
                        const [a, b] = upName(k)
                        const x = up(k)
                        if (!x.from) return null
                        return (
                          <div key={k}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }} className="small">
                              <b className="mg-num" onClick={() => openUp(k, 'from')}>
                                {a} ({n(x.from)})
                              </b>
                              <ArrowRight size={14} className="muted" />
                              <b>{b}</b>
                              <span className="muted" style={{ marginLeft: 'auto' }}>
                                {pct(x.yes, x.from)}% went on{x.median_days != null ? ` · usually ${n(x.median_days)} days` : ''}
                              </span>
                            </div>
                            <ShareBar
                              parts={[
                                { name: 'Went on', value: x.yes, color: C.good, onClick: x.yes ? () => openUp(k, 'yes') : undefined },
                                { name: 'Not yet', value: x.no, color: C.amber, onClick: x.no ? () => openUp(k, 'no') : undefined },
                              ]}
                            />
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CeoBlock>

          <CeoBlock title="Memberships right now">
            {!mem.data ? (
              <div className="muted small">{mem.error ?? 'Loading…'}</div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Membership</th>
                      <th style={{ textAlign: 'right' }}>Active</th>
                      <th style={{ textAlign: 'right' }}>Ending soon</th>
                      <th style={{ textAlign: 'right' }}>Ended, not renewed</th>
                      <th style={{ textAlign: 'right' }}>Renewed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {MEMBERSHIPS.filter((x) => m(x.key).all).map((x) => (
                      <tr key={x.key}>
                        <td>{x.label}</td>
                        {(['active', 'soon', 'expired', 'renewed'] as const).map((seg) => (
                          <td key={seg} style={{ textAlign: 'right' }}>
                            {m(x.key)[seg] ? (
                              <b className="mg-num" onClick={() => openMem(x.key, seg)}>
                                {n(m(x.key)[seg])}
                              </b>
                            ) : (
                              <span className="muted">0</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CeoBlock>

          <CeoBlock title="Waiting for data">
            <div className="muted small" style={{ display: 'grid', gap: 4 }}>
              <div>Team performance and targets: leads have no owner and members have no monthly target yet.</div>
              <div>Expenses, balance, GST / TDS (P&amp;L): no expenses are recorded yet.</div>
              <div>Webinar numbers (attended, pitch heard, hot / warm / cold): no attendance data yet.</div>
              <div>Ads: no ad account connected yet.</div>
            </div>
          </CeoBlock>

          <CeoBlock title="All reports">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {REPORTS.map((x) => (
                <button key={x.to} type="button" className="btn btn-outline btn-sm" onClick={() => navigate(x.to)}>
                  {x.label} <ChevronRight size={13} />
                </button>
              ))}
            </div>
          </CeoBlock>
        </>
      )}
      {people.modal}
    </>
  )
}
