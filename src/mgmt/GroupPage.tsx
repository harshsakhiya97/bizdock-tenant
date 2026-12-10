import { BookOpen, IndianRupee, Repeat, TrendingUp, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import { PageHead, StatCard } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, Num, Panel, ShareBar, Story, day, n, pct, rs, usePeople, useRpc, type Ask, type Point } from './parts'

type Course = { name: string; buyers: number; new: number; old: number; revenue: number; free: number; first: string; last: string }
type Src = 'ic' | 'maa' | 'ss' | 'mog' | 'dmm' | 'other' | 'new'
type After = 'ss' | 'mog' | 'maa' | 'ic'
type Data = {
  today: string
  people: number
  new: number
  old: number
  repeat: number
  revenue: number
  src: Record<Src, number>
  after: Record<After | 'any', number>
  new_after: number
  courses: Course[]
}

/** the groups: Dark Meditation (city events), Aadhyaa Shakti (episodes), Advanced / high-ticket courses, and every other course */
export type Group = 'dm' | 'as' | 'adv' | 'other'

const SOURCES: { key: Src; name: string; tab: string; color: string }[] = [
  { key: 'ss', name: 'Had Sampann Sadhana', tab: 'Sampann Sadhana', color: C.info },
  { key: 'maa', name: 'Had MAA', tab: 'MAA', color: C.maa },
  { key: 'ic', name: 'Had Inner Circle', tab: 'Inner Circle', color: C.ic },
  { key: 'mog', name: 'Had Magic of Gratitude', tab: 'Magic of Gratitude', color: C.e1 },
  { key: 'dmm', name: 'Had 21 Days', tab: '21 Days', color: C.e6 },
  { key: 'other', name: 'Other courses only', tab: 'Other courses', color: C.repeat },
  { key: 'new', name: 'First purchase from us', tab: 'First purchase', color: C.new },
]
const AFTER: { key: After; name: string }[] = [
  { key: 'ss', name: 'Sampann Sadhana' },
  { key: 'mog', name: 'Magic of Gratitude' },
  { key: 'maa', name: 'MAA' },
  { key: 'ic', name: 'Inner Circle' },
]

/** A group of courses (Amiett, CEO view): who bought, new or old, where they came from, what they bought later, course by course. */
export function GroupPage({ group, title, subtitle, unit, byRevenue }: { group: Group; title: string; subtitle: string; unit: string; byRevenue?: boolean }) {
  const { data, error } = useRpc<Data>('mgmt_group', { p_group: group }, [group])
  const people = usePeople()
  const [q, setQ] = useState('')
  const courses = data ? (byRevenue ? [...data.courses].sort((a, b) => b.revenue - a.revenue) : data.courses) : []
  const shown = courses.filter((c) => !q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase()))
  const units = `${unit.toLowerCase()}s`

  const g = (b: string, t: string, tab?: string, count?: number): Ask => ({ title: `${title} · ${t}`, kind: 'group', a: group, b, dateLabel: 'First bought on', tab, count })
  const everyone = (at: number) =>
    data && people.openAt([g('all', 'Everyone', 'All', data.people), g('new', 'New to Manifest Anything', 'New', data.new), g('old', 'Bought from us before', 'Old', data.old), g('repeat', `Came to 2+ ${units}`, `2+ ${units}`, data.repeat)], at)
  const sources = (at: number) => data && people.openAt(SOURCES.map((s) => g(`src:${s.key}`, s.name, s.tab, data.src[s.key])), at)
  const later = (at: number) =>
    data && people.openAt([g('after:any', 'Bought one of them later', 'Any', data.after.any), ...AFTER.map((a) => g(`after:${a.key}`, `Bought ${a.name} later`, a.name, data.after[a.key]))], at)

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
        {
          tone: 'good',
          text: (
            <>
              After it, <Num v={data.after.any} go={() => later(0)} /> ({pct(data.after.any, data.people)}%) bought Sampann Sadhana, Magic of Gratitude, MAA or Inner Circle; of the new people,{' '}
              <Num v={data.new_after} go={() => people.open(g('new_after', 'New people who later bought a main program'))} /> did.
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
      <PageHead title={title} subtitle={subtitle} onExport={exportCsv} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : (
        <>
          <Story title={`${title}: ${n(data.people)} people · ${rs(data.revenue)}`} points={points} />

          <div className="stat-grid">
            <StatCard icon={BookOpen} tone="brand" value={n(courses.length)} label={unit === 'Course' ? 'Courses' : units[0].toUpperCase() + units.slice(1)} hint="with at least one buyer" />
            <StatCard icon={Users} tone="info" value={n(data.people)} label="People" hint="each counted once" onClick={() => everyone(0)} />
            <StatCard icon={UserPlus} tone="success" value={n(data.new)} label="New to Manifest Anything" hint={`first purchase from us · ${pct(data.new, data.people)}%`} onClick={() => everyone(1)} />
            <StatCard icon={Repeat} tone="warning" value={n(data.repeat)} label={`Came to 2+ ${units}`} onClick={() => everyone(3)} />
            <StatCard icon={TrendingUp} tone="purple" value={n(data.after.any)} label="Bought a main program later" hint="Sampann Sadhana, Magic of Gratitude, MAA or Inner Circle" onClick={() => later(0)} />
            <StatCard icon={IndianRupee} tone="teal" value={rs(data.revenue)} label="Revenue" onClick={() => everyone(0)} />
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
            </Panel>

            <Panel title="What they bought later" hint="After their first purchase here. A person can be in more than one row">
              <div className="table-wrap">
                <table className="table mg-table">
                  <thead>
                    <tr>
                      <th>Bought later</th>
                      <th className="num">People</th>
                    </tr>
                  </thead>
                  <tbody>
                    {AFTER.map((a, i) => (
                      <tr key={a.key}>
                        <td>{a.name}</td>
                        <td className="num">
                          {num(data.after[a.key], () => later(i + 1))} <span className="muted small">{pct(data.after[a.key], data.people)}%</span>
                        </td>
                      </tr>
                    ))}
                    <tr>
                      <td>
                        <b>Any of these</b>
                      </td>
                      <td className="num">
                        <b>{num(data.after.any, () => later(0))}</b> <span className="muted small">{pct(data.after.any, data.people)}%</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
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
              hint={`${byRevenue ? 'Highest revenue first' : 'Newest first'}. Click a number for the people`}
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
                      <th>Sale</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((c) => (
                      <tr key={c.name}>
                        <td>
                          <b>{c.name}</b>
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
                        <td className="small">{c.first === c.last ? day(c.first) : `${day(c.first)} – ${day(c.last)}`}</td>
                      </tr>
                    ))}
                    {!shown.length && (
                      <tr>
                        <td colSpan={7} className="muted">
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
      {people.modal}
    </>
  )
}
