import { BookOpen, CreditCard, IndianRupee, Repeat, Ticket, UserPlus, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { PageHead } from '@/components/ui'
import { earn, usePrices, CeoActions, CeoBlock, CeoNumbers, CeoHead, CeoTiles, ViewToggle, useReportView, type Health } from './ceo'
import { downloadCsv } from '@/lib/csv'
import { CoursePicker, courseLink } from './CoursePage'
import { Bars, C, change, day, monthName, n, Num, Panel, pct, rs, ShareBar, StatCard, Story, usePeople, useRpc, type Ask, type Point } from './parts'

type Course = { name: string; buyers: number; new: number; old: number; revenue: number; free: number; first: string; last: string }
type Src = 'ic' | 'maa' | 'ss' | 'mog' | 'dmm' | 'other' | 'new'
type Data = {
  today: string
  people: number
  new: number
  old: number
  repeat: number
  revenue: number
  src: Record<Src, number>
  months: { m: string; people: number; new: number; revenue: number }[]
  courses: Course[]
}

/** the groups: Dark Meditation (city events), Aadhyaa Shakti (episodes), Advanced / high-ticket courses, and every other course */
export type Group = 'dm' | 'as' | 'adv' | 'other'

const SOURCES: { key: Src; name: string; tab: string; color: string }[] = [
  { key: 'ss', name: 'Had Sampann Sadhana', tab: 'Sampann Sadhana', color: C.info },
  { key: 'maa', name: 'Had MAA', tab: 'MAA', color: C.maa },
  { key: 'ic', name: 'Had Inner Circle', tab: 'Inner Circle', color: C.ic },
  { key: 'mog', name: 'Had Magic of Gratitude', tab: 'Magic of Gratitude', color: C.e1 },
  { key: 'other', name: 'Other courses only', tab: 'Other courses', color: C.repeat },
  { key: 'new', name: 'First purchase from us', tab: 'First purchase', color: C.new },
]

/** A group of courses (Amiett, CEO view): who bought, new or old, where they came from, month by month, course by course. */
export function GroupPage({ group, title, subtitle, unit, byRevenue, top }: { group: Group; title: string; subtitle: string; unit: string; byRevenue?: boolean; top?: ReactNode }) {
  const nav = useNavigate()
  const { data, error } = useRpc<Data>('mgmt_group', { p_group: group }, [group])
  const [view, setView] = useReportView()
  const prices = usePrices()
  const lx = useRpc<{ never: number }>('mgmt_leads', {}, [])
  const xr = useRpc<{ failed: number; coupons: number; t1: number; t2: number; t3: number; episodes: { e: number; n: number; next: number; has_next: boolean }[] }>('mgmt_x_group', { p_group: group }, [group])
  const grx = (b: string, t: string, tab?: string, count?: number): Ask => ({ title: `${title} · ${t}`, kind: 'grx', a: group, b, dateLabel: 'Bought on', tab, count })
  const timing = (at: number) =>
    xr.data &&
    people.openAt(
      [grx('t1', 'Bought in the last 7 days of the sale', 'Last 7 days', xr.data.t1), grx('t2', 'Bought 8 to 30 days before', '8 to 30 days', xr.data.t2), grx('t3', 'Bought over 30 days before', '30+ days', xr.data.t3)],
      at,
    )
  const people = usePeople()
  const [q, setQ] = useState('')
  const courses = data ? (byRevenue ? [...data.courses].sort((a, b) => b.revenue - a.revenue) : data.courses) : []
  const shown = courses.filter((c) => !q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase()))
  const units = `${unit.toLowerCase()}s`

  const g = (b: string, t: string, tab?: string, count?: number): Ask => ({ title: `${title} · ${t}`, kind: 'group', a: group, b, dateLabel: 'First bought on', tab, count })
  const everyone = (at: number) =>
    data && people.openAt([g('all', 'Everyone', 'All', data.people), g('new', 'New to Manifest Anything', 'New', data.new), g('old', 'Bought from us before', 'Old', data.old), g('repeat', `Came to 2+ ${units}`, `2+ ${units}`, data.repeat)], at)
  const sources = (at: number) => data && people.openAt(SOURCES.map((s) => g(`src:${s.key}`, s.name, s.tab, data.src[s.key])), at)
  // one month's buyers: all / new
  const month = (m: { m: string; people: number; new: number }, at: number) =>
    people.openAt(
      [
        { title: `${title} · ${monthName(m.m)} · bought`, kind: 'group_month', a: group, b: 'all', from: `${m.m}-01`, dateLabel: 'Bought on', tab: 'All', count: m.people },
        { title: `${title} · ${monthName(m.m)} · first purchase from us`, kind: 'group_month', a: group, b: 'new', from: `${m.m}-01`, dateLabel: 'Bought on', tab: 'New', count: m.new },
      ],
      at,
    )

  const ask = (c: Course, b: string, t: string, tab?: string, count?: number): Ask => ({ title: `${c.name} · ${t}`, kind: 'product', a: c.name, b, dateLabel: 'Bought on', tab, count })
  const course = (c: Course, at: number) =>
    people.openAt([ask(c, 'all', 'All buyers', 'All', c.buyers), ask(c, 'new', 'New to Manifest Anything', 'New', c.new), ask(c, 'old', 'Bought from us before', 'Old', c.old), ask(c, 'free', 'Free (₹0)', 'Free', c.free)], at)
  const paid = (c: Course) => people.open(ask(c, 'paid', 'Paid'))

  const best = [...courses].sort((a, b) => b.buyers - a.buyers)[0]
  const bestMoney = [...courses].sort((a, b) => b.revenue - a.revenue)[0]
  const points: Point[] = data
    ? [
        {
          tone: 'info',
          text: (
            <>
              <Num v={data.people} go={() => everyone(0)} /> people bought from {n(courses.length)} {units}, for <Num v={data.revenue} money go={() => everyone(0)} />.{' '}
              <Num v={data.repeat} go={() => everyone(3)} /> of them came to 2 or more.
            </>
          ),
        },
        {
          tone: pct(data.new, data.people) >= 20 ? 'good' : 'warn',
          text: (
            <>
              For <Num v={data.new} go={() => everyone(1)} /> ({pct(data.new, data.people)}%) this was their first purchase from us; <Num v={data.old} go={() => everyone(2)} /> had bought before.
            </>
          ),
        },
        ...(best && bestMoney
          ? [
              {
                tone: 'info' as const,
                text: (
                  <>
                    Most buyers: {best.name} (<Num v={best.buyers} go={() => course(best, 0)} />). Most revenue: {bestMoney.name} (<Num v={bestMoney.revenue} money go={() => paid(bestMoney)} />).
                  </>
                ),
              },
            ]
          : []),
      ]
    : []

  const exportCsv = () => {
    const out: unknown[][] = [[unit, 'Buyers', 'New', 'Old', 'Free', 'Revenue', 'First sale', 'Last sale']]
    for (const c of courses) out.push([c.name, c.buyers, c.new, c.old, c.free, c.revenue, c.first, c.last])
    downloadCsv(out, title.toLowerCase().replace(/[^a-z0-9]+/g, '-'))
  }

  const num = (v: number, go: () => void, money = false) =>
    v ? (
      <span className="mg-num" onClick={go}>
        {money ? rs(v) : n(v)}
      </span>
    ) : money ? (
      rs(0)
    ) : (
      '0'
    )
  const chart = byRevenue ? [...courses].sort((a, b) => b.buyers - a.buyers).slice(0, 12) : [...courses].reverse()

  return (
    <>
      <PageHead
        title={title}
        subtitle={subtitle}
        onExport={exportCsv}
        actions={
          <>
            <CoursePicker from={group} />
            <ViewToggle view={view} onChange={setView} />
          </>
        }
      />
      {top}
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : (
        <>
          {view === 'classic' && <Story title={`${title}: ${n(data.people)} people · ${rs(data.revenue)}`} points={points} />}

          {view === 'beta' ? (
            (() => {
              const best = [...courses].sort((a, b) => b.buyers - a.buyers)[0]
              const bestMoney = [...courses].sort((a, b) => b.revenue - a.revenue)[0]
              const ms = data.months
              const lastM = ms.at(-1)
              const prevM = ms.at(-2)
              const health: Health = pct(data.new, data.people) >= 20 ? 'good' : pct(data.new, data.people) >= 10 ? 'warn' : 'bad'
              return (
                <>
                  <CeoHead
                    eyebrow={`${title} · all ${units}`}
                    sentence={
                      <>
                        <b>{n(data.people)}</b> people bought from {n(courses.length)} {units} for <b>{rs(data.revenue)}</b>. For <b>{pct(data.new, data.people)}%</b> it was their first purchase from us.
                      </>
                    }
                    health={health}
                    why={`${n(data.repeat)} came to 2 or more ${units}${best ? `; most buyers: ${best.name}` : ''}.`}
                  />
                  <CeoTiles
                    tiles={[
                      { label: 'People', value: n(data.people), sub: 'each counted once', onClick: () => everyone(0) },
                      { label: 'New to Manifest Anything', value: n(data.new), sub: `${pct(data.new, data.people)}%`, onClick: () => everyone(1) },
                      { label: `Came to 2 or more ${units}`, value: n(data.repeat), sub: `${pct(data.repeat, data.people)}% of people`, onClick: () => everyone(3) },
                      { label: 'Money', value: rs(data.revenue), sub: data.people ? `≈ ${rs(Math.round(data.revenue / data.people))} per person` : undefined, onClick: () => everyone(0) },
                      ...(lastM ? [{ label: `${monthName(lastM.m)}`, value: n(lastM.people), delta: prevM ? change(lastM.people, prevM.people) : null, sub: `people · ${rs(Number(lastM.revenue))}`, onClick: () => month(lastM, 0) }] : []),
                    ]}
                  />
                  <CeoBlock title="What to do now">
                  <CeoActions
                    actions={[
                      ...(xr.data ? [{ text: <>tried to pay and did not finish. Call them.</>, count: xr.data.failed, go: () => people.open(grx('failed', 'Failed payments: tried, did not buy')), tone: 'bad' as const, earn: earn(xr.data.failed, data.people ? Math.round(data.revenue / data.people) : 0, 1, 'if they all finish paying') }] : []),
                      { text: <>came here as their first purchase from us. Offer them Sampann Sadhana next.</>, count: data.new, go: () => everyone(1), tone: 'good', earn: earn(data.new, prices.ss, 10, 'Sampann Sadhana') },
                      { text: <>bought from us before too. They trust us: offer the Academy.</>, count: data.old, go: () => everyone(2), tone: 'good', earn: earn(data.old, prices.maa, 20, 'MAA') },
                      { text: <>came to 2 or more {units}. Your fans: invite them first to the next one.</>, count: data.repeat, go: () => everyone(3), tone: 'good', earn: earn(data.repeat, data.people ? Math.round(data.revenue / data.people) : 0, 2, 'the next one') },
                      { text: <>leads have never bought anything. Offer them {title}.</>, count: lx.data?.never ?? 0, go: () => people.open({ title: 'Leads who never bought', kind: 'ld', b: 'never', dateLabel: 'Lead since' }), earn: earn(lx.data?.never ?? 0, data.people ? Math.round(data.revenue / data.people) : 0, 10, title) },
                    ]}
                  />
                  </CeoBlock>
                  <CeoBlock title="People who bought, month by month">
                    <Bars
                      legend={[
                        { name: 'New', color: C.new },
                        { name: 'Old', color: C.repeat },
                      ]}
                      bars={ms.map((m) => ({
                        label: monthName(m.m),
                        tip: `${monthName(m.m)}\n${n(m.people)} people\nNew ${n(m.new)}\n${rs(Number(m.revenue))}\nClick for the people`,
                        onClick: () => month(m, 0),
                        parts: [
                          { value: m.new, color: C.new, name: 'New' },
                          { value: m.people - m.new, color: C.repeat, name: 'Old' },
                        ],
                      }))}
                    />
                  </CeoBlock>
                  <CeoNumbers
                    groups={[
                      {
                        title: 'People',
                        rows: [
                          { v: data.people, label: 'people', go: () => everyone(0) },
                          { v: data.new, label: 'new to us', go: () => everyone(1) },
                          { v: data.old, label: 'bought from us before', go: () => everyone(2) },
                          { v: data.repeat, label: `came to 2 or more ${units}`, go: () => everyone(3) },
                          ...SOURCES.map((s, i) => ({ v: data.src[s.key], label: `came from ${s.tab}`, go: () => sources(i) })),
                        ],
                      },
                      {
                        title: 'Money',
                        rows: [
                          { v: data.revenue, money: true, label: 'in all', go: () => everyone(0) },
                          !!bestMoney && { v: bestMoney!.revenue, money: true, label: `from ${bestMoney!.name}, the most`, go: () => paid(bestMoney!) },
                          !!xr.data && { v: xr.data!.failed, label: 'tried to pay and did not', go: () => people.open(grx('failed', 'Failed payments')) },
                          !!xr.data && { v: xr.data!.coupons, label: 'purchases used a coupon', go: () => people.open(grx('coupon', 'Used a coupon')) },
                        ],
                      },
                      {
                        title: `Top ${units}`,
                        rows: [...courses].sort((a, b) => b.buyers - a.buyers).slice(0, 8).map((c) => ({ v: c.buyers, label: `${c.name} · ${n(c.new)} new · ${rs(c.revenue)}`, go: () => course(c, 0) })),
                      },
                      {
                        title: 'When they buy',
                        rows:
                          xr.data && (group === 'dm' || group === 'as')
                            ? [
                                { v: xr.data.t1, label: 'in the last 7 days of a sale', go: () => timing(0) },
                                { v: xr.data.t2, label: '8 to 30 days before', go: () => timing(1) },
                                { v: xr.data.t3, label: 'earlier', go: () => timing(2) },
                              ]
                            : [],
                      },
                    ]}
                  />
                </>
              )
            })()
          ) : (
            <>

          <div className="stat-grid">
            <StatCard icon={BookOpen} tone="brand" value={n(courses.length)} label={unit === 'Course' ? 'Courses' : units[0].toUpperCase() + units.slice(1)} hint="with at least one buyer" />
            <StatCard icon={Users} tone="info" value={n(data.people)} label="People" hint="each counted once" onClick={() => everyone(0)} />
            <StatCard icon={UserPlus} tone="success" value={n(data.new)} label="New to Manifest Anything" hint={`first purchase from us · ${pct(data.new, data.people)}%`} onClick={() => everyone(1)} />
            <StatCard icon={Repeat} tone="warning" value={n(data.repeat)} label={`Came to 2+ ${units}`} onClick={() => everyone(3)} />
            <StatCard icon={IndianRupee} tone="teal" value={rs(data.revenue)} label="Revenue" hint={data.people ? `≈ ${rs(Math.round(data.revenue / data.people))} per person` : undefined} onClick={() => everyone(0)} />
            {xr.data && <StatCard className="mg-stat-left" icon={CreditCard} tone="danger" value={n(xr.data.failed)} label="Failed payments" hint="tried to buy, did not: call them" onClick={() => people.open(grx('failed', 'Failed payments: tried, did not buy'))} />}
            {xr.data && <StatCard icon={Ticket} tone="info" value={n(xr.data.coupons)} label="Purchases with a coupon" onClick={() => people.open(grx('coupon', 'Used a coupon'))} />}
          </div>

          <div className="mg-grid-2">
            <Panel title="Who they are" hint="Click a part for the people">
              <div className="mg-row-title" style={{ marginTop: 0 }}>New to us, or bought before?</div>
              <ShareBar
                parts={[
                  { name: 'New to Manifest Anything', value: data.new, color: C.new, onClick: () => everyone(1) },
                  { name: 'Bought from us before', value: data.old, color: C.repeat, onClick: () => everyone(2) },
                ]}
              />
              <div className="mg-row-title">Where they came from (the biggest thing they had before)</div>
              <ShareBar parts={SOURCES.map((s, i) => ({ name: s.name, value: data.src[s.key], color: s.color, onClick: () => sources(i) }))} />
              {xr.data && (group === 'dm' || group === 'as') && (
                <>
                  <div className="mg-row-title">When they buy (days before the {unit.toLowerCase()}&apos;s last sale)</div>
                  <ShareBar
                    parts={[
                      { name: 'Last 7 days', value: xr.data.t1, color: C.bad, onClick: () => timing(0) },
                      { name: '8 to 30 days before', value: xr.data.t2, color: C.e6, onClick: () => timing(1) },
                      { name: 'Over 30 days before', value: xr.data.t3, color: C.info, onClick: () => timing(2) },
                    ]}
                  />
                </>
              )}
            </Panel>

            {xr.data && group === 'as' && xr.data.episodes.length > 0 ? (
              <Panel title="Episode to episode" hint="Of each episode's buyers, how many bought the next episode too. Click for the people">
                <div className="table-wrap">
                  <table className="table mg-table">
                    <thead>
                      <tr>
                        <th>Episode</th>
                        <th className="num">Buyers</th>
                        <th className="num">Bought the next one</th>
                      </tr>
                    </thead>
                    <tbody>
                      {xr.data.episodes.map((e) => (
                        <tr key={e.e}>
                          <td>Episode {e.e}</td>
                          <td className="num">{num(e.n, () => people.open(grx(`ep:${e.e}`, `Episode ${e.e} buyers`)))}</td>
                          <td className="num">
                            {e.has_next ? (
                              <>
                                {num(e.next, () => people.open(grx(`epnext:${e.e}`, `Episode ${e.e} buyers who bought Episode ${e.e + 1}`)))} <span className="muted small">{pct(e.next, e.n)}%</span>
                              </>
                            ) : (
                              <span className="muted small">next not out yet</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            ) : null}
            <Panel title="Month by month" hint="People who bought here each month (cyan = first purchase from us). Hover a bar for its revenue, click it for the people">
              <Bars
                legend={[
                  { name: 'New', color: C.new },
                  { name: 'Old', color: C.repeat },
                ]}
                bars={data.months.map((m) => ({
                  label: monthName(m.m),
                  tip: `${monthName(m.m)}\n${n(m.people)} people\nNew ${n(m.new)}\n${rs(m.revenue)}\nClick for the list`,
                  onClick: () => month(m, 0),
                  parts: [
                    { value: m.new, color: C.new, name: 'New' },
                    { value: m.people - m.new, color: C.repeat, name: 'Old' },
                  ],
                }))}
              />
            </Panel>
          </div>

          <div style={{ marginTop: 16 }}>
            <Panel title={byRevenue ? `Biggest ${units} by buyers` : `${unit} by ${unit.toLowerCase()}`} hint="Cyan = new to us, brown = bought before. Click a bar for its buyers">
              <Bars
                legend={[
                  { name: 'New', color: C.new },
                  { name: 'Old', color: C.repeat },
                ]}
                bars={chart.map((c) => ({
                  label: c.name.length > 14 ? `${c.name.slice(0, 13)}…` : c.name,
                  tip: `${c.name}\n${n(c.buyers)} buyers\nNew ${n(c.new)}\nOld ${n(c.old)}\n${rs(c.revenue)}`,
                  onClick: () => course(c, 0),
                  parts: [
                    { value: c.new, color: C.new, name: 'New' },
                    { value: c.old, color: C.repeat, name: 'Old' },
                  ],
                }))}
              />
            </Panel>
          </div>

          <div style={{ marginTop: 16 }}>
            <Panel
              title={`${unit} by ${unit.toLowerCase()}`}
              hint={`${byRevenue ? 'Highest revenue first' : 'Newest first'}. Click a name for its full report, a number for the people`}
              actions={<input className="input" style={{ maxWidth: 240 }} placeholder={`Search a ${unit.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} />}
            >
              <div className="table-wrap">
                <table className="table mg-table">
                  <thead>
                    <tr>
                      <th>{unit}</th>
                      <th className="num">Buyers</th>
                      <th className="num">New</th>
                      <th className="num">Old</th>
                      <th className="num">Free (₹0)</th>
                      <th className="num">Revenue</th>
                      <th className="num">Per buyer</th>
                      <th>Sale</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((c) => (
                      <tr key={c.name}>
                        <td>
                          <button type="button" className="link-btn" style={{ fontSize: 'inherit', textAlign: 'left' }} title="Open its full report" onClick={() => nav(courseLink(c.name, group))}>
                            {c.name}
                          </button>
                        </td>
                        <td className="num">
                          <b>{num(c.buyers, () => course(c, 0))}</b>
                        </td>
                        <td className="num">
                          {num(c.new, () => course(c, 1))} <span className="muted small">{pct(c.new, c.buyers)}%</span>
                        </td>
                        <td className="num">{num(c.old, () => course(c, 2))}</td>
                        <td className="num">{num(c.free, () => course(c, 3))}</td>
                        <td className="num">{num(c.revenue, () => paid(c), true)}</td>
                        <td className="num">{c.buyers ? rs(Math.round(c.revenue / c.buyers)) : '-'}</td>
                        <td className="small">{c.first === c.last ? day(c.first) : `${day(c.first)} – ${day(c.last)}`}</td>
                      </tr>
                    ))}
                    {!shown.length && (
                      <tr>
                        <td colSpan={8} className="muted">
                          Nothing matches.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
            </>
          )}
        </>
      )}
      {people.modal}
    </>
  )
}
