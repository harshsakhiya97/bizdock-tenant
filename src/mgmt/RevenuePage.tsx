import { useMemo, useState } from 'react'
import { BadgeIndianRupee, CalendarDays, CalendarRange, Receipt, ShoppingBag, Sparkles, UserPlus, Users } from 'lucide-react'
import { PageHead, Paged, StatCard } from '@/components/ui'
import { DateRangePicker, isoDay, presetRange, type Range } from '@/components/DateRange'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, change, day, longDay, MonthChips, monthName, n, Num, Panel, PALETTE, pct, rs, ShareBar, Story, usePeople, useRpc, type Point } from './parts'
import { CeoBlock, CeoHead, CeoNumbers, CeoTiles, useReportView, ViewToggle, vsWords, type Health } from './ceo'

/** Reports → Revenue Report: the money that came in (payments received), for the dates picked,
 *  against the same number of days before, and broken up by course, source, team member, city and state. */

type Totals = { amount: number; gst: number; payments: number; buyers: number; new_buyers: number; new_amount?: number }
type Row = { name: string; amount: number; count: number; buyers: number; prev: number }
type Dim = 'product' | 'source' | 'team' | 'city' | 'state'
type Report = {
  from: string
  to: string
  prev_from: string
  prev_to: string
  days: number
  cur: Totals
  prev: Totals
  quick: { today: number; yesterday: number; week: number; month: number; last_month: number; fy: number; fy_from: string }
  months: { m: string; amount: number }[]
  days_list: { d: string; amount: number; count: number }[] | null
  by: Partial<Record<Dim, Row[]>>
}

const DIMS: { key: Dim; title: string; col: string; empty: string }[] = [
  { key: 'product', title: 'Course-wise', col: 'Course', empty: '' },
  { key: 'source', title: 'Source-wise', col: 'Source', empty: 'Not set' },
  { key: 'team', title: 'Team-wise', col: 'Team member', empty: 'Not assigned' },
  { key: 'city', title: 'City-wise', col: 'City', empty: 'Not set' },
  { key: 'state', title: 'State-wise', col: 'State', empty: 'Not set' },
]

/** a fixed period as of today (Today, This week, …) */
function period(key: 'today' | 'yesterday' | 'week' | 'month' | 'last_month' | 'fy', fyFrom: string): [string, string] {
  const t = new Date()
  const today = isoDay(t)
  if (key === 'today') return [today, today]
  if (key === 'yesterday') {
    const y = isoDay(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1))
    return [y, y]
  }
  // the week starts on Monday (as on the server)
  if (key === 'week') return [isoDay(new Date(t.getFullYear(), t.getMonth(), t.getDate() - ((t.getDay() + 6) % 7))), today]
  if (key === 'month') return [isoDay(new Date(t.getFullYear(), t.getMonth(), 1)), today]
  if (key === 'last_month') return [isoDay(new Date(t.getFullYear(), t.getMonth() - 1, 1)), isoDay(new Date(t.getFullYear(), t.getMonth(), 0))]
  return [fyFrom, today]
}

const span = (a: string, b: string) => (a === b ? longDay(a) : `${longDay(a)} to ${longDay(b)}`)

export function RevenuePage() {
  const [range, setRange] = useState<Range>(() => presetRange('thisMonth'))
  const [view, setView] = useReportView()
  const { data, error } = useRpc<Report>('rev_report', { p_from: range.from, p_to: range.to }, [range.from, range.to])
  const people = usePeople()
  const first = useRpc<string | null>('rev_first_day', {}, []).data

  /** the payments behind a number */
  const open = (title: string, dim: string, key: string | null = null, from = range.from, to = range.to) =>
    people.open({ title, fn: 'rev_report_people_fast', args: { p_from: from, p_to: to, p_dim: dim, p_key: key }, dateLabel: 'Paid on' })

  const r = data
  const cur = r?.cur
  const prev = r?.prev
  const d = cur && prev ? change(cur.amount, prev.amount) : 0
  const prevWords = r ? `the ${r.days === 1 ? 'day' : `${n(r.days)} days`} before` : ''
  const products = r?.by.product ?? []
  const top = products[0]

  const points = useMemo<Point[]>(() => {
    if (!r || !cur || !prev) return []
    const out: Point[] = []
    out.push({
      tone: d > 0 ? 'good' : d < 0 ? 'bad' : 'flat',
      text: (
        <>
          <Num v={cur.amount} money go={() => open('All payments received', 'all')} /> came in from {n(cur.buyers)} buyers ({n(cur.payments)} payments), {vsWords(d, `${prevWords} (${rs(prev.amount)})`)}.
        </>
      ),
    })
    if (cur.new_buyers)
      out.push({
        tone: 'info',
        text: (
          <>
            <Num v={cur.new_buyers} go={() => open('New buyers: their first payment ever', 'new')} /> people paid us for the first time ({pct(cur.new_buyers, cur.buyers)}% of buyers), bringing {rs(cur.new_amount ?? 0)}.
          </>
        ),
      })
    if (top)
      out.push({
        tone: 'info',
        text: (
          <>
            The biggest course was <b className="mg-num" onClick={() => open(top.name, 'product', top.name)}>{top.name}</b>: {rs(top.amount)}, {pct(top.amount, cur.amount)}% of the money.
          </>
        ),
      })
    if (cur.gst) out.push({ tone: 'flat', text: <>{rs(cur.gst)} of it is GST, so {rs(cur.amount - cur.gst)} before GST.</> })
    // breakups that can't be read yet: the leads don't have that field filled
    const blank = DIMS.filter((x) => x.empty && (r.by[x.key] ?? []).length && (r.by[x.key] ?? []).every((y) => y.name === x.empty || !y.amount)).map((x) => x.title.replace('-wise', '').toLowerCase())
    if (blank.length && cur.amount) out.push({ tone: 'warn', text: <>The {blank.join(', ')} breakup is empty: these buyers&apos; leads don&apos;t have it filled yet.</> })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r])

  const exportCsv = () => {
    if (!r) return
    const rows: unknown[][] = [['Breakup', 'Name', 'Revenue', 'Share %', 'Payments', 'Buyers', `Revenue ${r.prev_from} to ${r.prev_to}`, 'Change %']]
    for (const x of DIMS) for (const y of r.by[x.key] ?? []) rows.push([x.title, y.name, y.amount, pct(y.amount, r.cur.amount), y.count, y.buyers, y.prev, y.prev ? change(y.amount, y.prev) : ''])
    downloadCsv(rows, `revenue-report-${r.from}-to-${r.to}`)
  }

  /** the chart of the dates picked: day by day (up to 62 days), else month by month */
  const chart = r ? (
    r.days_list ? (
      <Bars
        money
        bars={r.days_list.map((x) => ({
          label: day(x.d),
          parts: [{ name: 'Revenue', value: Number(x.amount), color: C.new }],
          tip: `${longDay(x.d)}\n${rs(x.amount)} · ${n(x.count)} payments`,
          onClick: () => open(`Payments on ${longDay(x.d)}`, 'day', x.d),
        }))}
      />
    ) : null
  ) : null
  const monthsChart = r ? (
    <Bars
      money
      bars={r.months.map((m) => {
        const from = `${m.m}-01`
        const end = new Date(Number(m.m.slice(0, 4)), Number(m.m.slice(5, 7)), 0)
        return { label: monthName(m.m), parts: [{ name: 'Revenue', value: Number(m.amount), color: C.violet }], onClick: () => open(`Payments in ${monthName(m.m)}`, 'all', null, from, isoDay(end)) }
      })}
    />
  ) : null

  const health: Health = d >= 0 ? 'good' : d >= -15 ? 'warn' : 'bad'
  const q = r?.quick
  const quickCards = q
    ? ([
        ['today', 'Today', q.today],
        ['yesterday', 'Yesterday', q.yesterday],
        ['week', 'This week', q.week],
        ['month', 'This month', q.month],
        ['last_month', 'Last month', q.last_month],
        ['fy', 'This financial year', q.fy],
      ] as const)
    : []

  return (
    <>
      <PageHead
        title="Revenue Report"
        subtitle="The money that came in: by course, source, team member, city and state, against the days before."
        onExport={exportCsv}
        actions={
          <>
            <DateRangePicker value={range} onChange={setRange} />
            <ViewToggle view={view} onChange={setView} />
          </>
        }
      />
      <MonthChips first={first} value={range} onChange={setRange} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!r || !cur || !prev ? (
        !error && <div className="card empty">Loading…</div>
      ) : view === 'beta' ? (
        <>
          <CeoHead
            eyebrow={`Revenue · ${span(r.from, r.to)}`}
            sentence={
              <>
                <b>{rs(cur.amount)}</b> came in from <b>{n(cur.buyers)}</b> buyers, {vsWords(d, prevWords)}.
                {top ? (
                  <>
                    {' '}
                    Most of it from <b>{top.name}</b> ({pct(top.amount, cur.amount)}%).
                  </>
                ) : null}
              </>
            }
            health={health}
            why={`${span(r.prev_from, r.prev_to)}: ${rs(prev.amount)} from ${n(prev.buyers)} buyers.`}
          />
          <CeoTiles
            tiles={[
              { label: 'Money in', value: rs(cur.amount), delta: change(cur.amount, prev.amount), sub: `${rs(cur.gst)} GST in it`, onClick: () => open('All payments received', 'all') },
              { label: 'Buyers', value: n(cur.buyers), delta: change(cur.buyers, prev.buyers), sub: `${n(cur.payments)} payments`, onClick: () => open('All payments received', 'all') },
              { label: 'New buyers', value: n(cur.new_buyers), delta: change(cur.new_buyers, prev.new_buyers), sub: 'first payment ever', onClick: () => open('New buyers: their first payment ever', 'new') },
              { label: 'Average per buyer', value: rs(cur.buyers ? cur.amount / cur.buyers : 0), delta: prev.buyers && cur.buyers ? change(cur.amount / cur.buyers, prev.amount / prev.buyers) : null },
              ...(top ? [{ label: 'Top course', value: rs(top.amount), sub: top.name, delta: top.prev ? change(top.amount, top.prev) : null, onClick: () => open(top.name, 'product', top.name) }] : []),
            ]}
          />
          {products.length > 0 && (
            <CeoBlock title="Where the money came from">
              <ShareBar
                money
                parts={[
                  ...products.slice(0, 6).map((p, i) => ({ name: p.name, value: Number(p.amount), color: PALETTE[i], onClick: () => open(p.name, 'product', p.name) })),
                  ...(products.length > 6 ? [{ name: 'Other courses', value: products.slice(6).reduce((s, p) => s + Number(p.amount), 0), color: C.muted }] : []),
                ]}
              />
            </CeoBlock>
          )}
          <CeoBlock title="Last 12 months">{monthsChart}</CeoBlock>
          <CeoNumbers
            groups={[
              {
                title: 'Dates picked',
                rows: [
                  { v: cur.amount, money: true, label: 'money in', go: () => open('All payments received', 'all') },
                  { v: cur.amount - cur.gst, money: true, label: 'before GST' },
                  { v: cur.gst, money: true, label: 'GST' },
                  { v: cur.new_amount ?? 0, money: true, label: 'from new buyers', go: () => open('New buyers: their first payment ever', 'new') },
                  { v: prev.amount, money: true, label: `${span(r.prev_from, r.prev_to)}` },
                ],
              },
              {
                title: 'Quick view',
                rows: quickCards.map(([k, label, v]) => {
                  const [a, b] = period(k, q!.fy_from)
                  return { v: Number(v), money: true, label, go: () => open(`Payments: ${label}`, 'all', null, a, b), bar: false as const }
                }),
              },
              ...DIMS.map((x) => {
                const rows = r.by[x.key] ?? []
                return {
                  title: x.title,
                  rows: [
                    { v: cur.amount, money: true, label: 'all', bar: false as const },
                    ...rows.slice(0, 8).map((y) => ({ v: Number(y.amount), money: true, label: y.name, go: () => open(`${x.col}: ${y.name}`, x.key, y.name) })),
                  ],
                }
              }),
            ]}
          />
        </>
      ) : (
        <>
          <Story title={`${rs(cur.amount)} came in, ${span(r.from, r.to)}`} points={points} />

          <div className="mg-row-title">Quick view (as of today)</div>
          <div className="stat-grid">
            {quickCards.map(([k, label, v]) => {
              const [a, b] = period(k, q!.fy_from)
              return <StatCard key={k} icon={k === 'fy' ? CalendarRange : CalendarDays} tone={k === 'today' ? 'brand' : 'ink'} value={rs(v)} label={label} hint={span(a, b)} onClick={Number(v) ? () => open(`Payments: ${label}`, 'all', null, a, b) : undefined} />
            })}
          </div>

          <div className="mg-row-title">Dates picked: {span(r.from, r.to)}</div>
          <div className="stat-grid">
            <StatCard icon={BadgeIndianRupee} tone="success" value={rs(cur.amount)} label="Revenue" hint={`${d >= 0 ? '+' : ''}${d}% vs ${rs(prev.amount)} before`} onClick={cur.payments ? () => open('All payments received', 'all') : undefined} />
            <StatCard icon={Receipt} tone="warning" value={rs(cur.gst)} label="GST in it" hint={`${rs(cur.amount - cur.gst)} before GST`} />
            <StatCard icon={ShoppingBag} tone="info" value={n(cur.payments)} label="Payments" hint={`${n(prev.payments)} before`} onClick={cur.payments ? () => open('All payments received', 'all') : undefined} />
            <StatCard icon={Users} tone="purple" value={n(cur.buyers)} label="Buyers" hint={`${n(prev.buyers)} before`} onClick={cur.payments ? () => open('All payments received', 'all') : undefined} />
            <StatCard icon={UserPlus} tone="teal" value={n(cur.new_buyers)} label="New buyers" hint={`first payment ever · ${rs(cur.new_amount ?? 0)}`} onClick={cur.new_buyers ? () => open('New buyers: their first payment ever', 'new') : undefined} />
            <StatCard icon={Sparkles} tone="orange" value={rs(cur.buyers ? cur.amount / cur.buyers : 0)} label="Average per buyer" hint={prev.buyers ? `${rs(prev.amount / prev.buyers)} before` : undefined} />
          </div>

          <div className="mg-grid-2">
            {chart && (
              <Panel title="Day by day" hint="Click a day for its payments">
                {chart}
              </Panel>
            )}
            <Panel title="Last 12 months" hint="Click a month for its payments">
              {monthsChart}
            </Panel>
          </div>

          {DIMS.map((x) => {
            const rows = r.by[x.key] ?? []
            return (
              <div key={x.key} style={{ marginTop: 16 }}>
                <Panel title={`${x.title} revenue`} hint={`Against ${span(r.prev_from, r.prev_to)}. Click a number for the payments.`}>
                  {!rows.length ? (
                    <div className="muted small">No payments in these dates.</div>
                  ) : (
                    <Paged rows={rows} reset={[x.key, r.from, r.to]}>
                      {(paged) => (
                        <div className="table-wrap">
                          <table className="table mg-table">
                            <thead>
                              <tr>
                                <th>{x.col}</th>
                                <th className="num">Revenue</th>
                                <th className="num">Share</th>
                                <th className="num">Payments</th>
                                <th className="num">Buyers</th>
                                <th className="num">Before</th>
                                <th className="num">Change</th>
                              </tr>
                            </thead>
                            <tbody>
                              {paged.map((y) => {
                                const ch = y.prev ? change(y.amount, y.prev) : null
                                return (
                                  <tr key={y.name}>
                                    <td>{y.name === x.empty ? <span className="muted">{y.name}</span> : <b>{y.name}</b>}</td>
                                    <td className="num">
                                      <Num v={Number(y.amount)} money go={() => open(`${x.col}: ${y.name}`, x.key, y.name)} />
                                    </td>
                                    <td className="num">{pct(y.amount, cur.amount)}%</td>
                                    <td className="num">{n(y.count)}</td>
                                    <td className="num">{n(y.buyers)}</td>
                                    <td className="num">
                                      <Num v={Number(y.prev)} money go={() => open(`${x.col}: ${y.name} (before)`, x.key, y.name, r.prev_from, r.prev_to)} />
                                    </td>
                                    <td className="num" style={{ color: ch == null ? undefined : ch >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                                      {ch == null ? (y.amount ? 'New' : '-') : `${ch > 0 ? '+' : ''}${ch}%`}
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </Paged>
                  )}
                </Panel>
              </div>
            )
          })}
        </>
      )}
      {people.modal}
    </>
  )
}
