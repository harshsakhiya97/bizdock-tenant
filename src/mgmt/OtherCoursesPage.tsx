import { BookOpen, IndianRupee, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import { PageHead, StatCard } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, Num, Panel, Story, day, n, pct, rs, usePeople, useRpc, type Ask, type Point } from './parts'

type Course = { name: string; buyers: number; new: number; old: number; revenue: number; free: number; first: string; last: string }
type Data = { today: string; people: number; new: number; revenue: number; courses: Course[] }

/** Other courses (Amiett, CEO view): every course without a report of its own (not Sampann Sadhana, 21 Days, Magic of Gratitude,
 *  MAA, Inner Circle or Vision Board): buyers, new or old, revenue, when it sold. */
export function OtherCoursesPage() {
  const { data, error } = useRpc<Data>('mgmt_other_courses', {}, [])
  const people = usePeople()
  const [q, setQ] = useState('')
  const courses = data?.courses ?? []
  const shown = courses.filter((c) => !q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase()))

  const ask = (c: Course, b: string, t: string, tab?: string, count?: number): Ask => ({ title: `${c.name} · ${t}`, kind: 'product', a: c.name, b, dateLabel: 'Bought on', tab, count })
  // one course's buyers: all / new / old / free, as switch buttons
  const course = (c: Course, at: number) =>
    people.openAt([ask(c, 'all', 'All buyers', 'All', c.buyers), ask(c, 'new', 'New to Manifest Anything', 'New', c.new), ask(c, 'old', 'Bought from us before', 'Old', c.old), ask(c, 'free', 'Free (₹0)', 'Free', c.free)], at)
  const paid = (c: Course) => people.open(ask(c, 'paid', 'Paid'))
  const everyone = (at: number) =>
    data &&
    people.openAt(
      [
        { title: 'Other courses · everyone who bought one', kind: 'others', b: 'all', dateLabel: 'First bought on', tab: 'All', count: data.people },
        { title: 'Other courses · first purchase from us', kind: 'others', b: 'new', dateLabel: 'First bought on', tab: 'New', count: data.new },
      ],
      at,
    )

  const byRevenue = courses.slice(0, 3)
  const byNew = [...courses].sort((a, b) => b.new - a.new).slice(0, 3)
  const list = (cs: Course[], v: (c: Course) => number, money: boolean, at: number) =>
    cs.map((c, i) => (
      <span key={c.name}>
        {i ? ', ' : ''}
        {c.name} <Num v={v(c)} money={money} go={() => (money ? paid(c) : course(c, at))} />
      </span>
    ))
  const points: Point[] = data
    ? [
        {
          tone: 'info',
          text: (
            <>
              <Num v={courses.length} /> other courses, bought by <Num v={data.people} go={() => everyone(0)} /> people for <Num v={data.revenue} money />. For{' '}
              <Num v={data.new} go={() => everyone(1)} /> ({pct(data.new, data.people)}%) one of these was their first purchase from us.
            </>
          ),
        },
        { tone: 'good', text: <>Most revenue: {list(byRevenue, (c) => c.revenue, true, 0)}.</> },
        { tone: 'good', text: <>Most new people: {list(byNew, (c) => c.new, false, 1)}.</> },
      ]
    : []

  const exportCsv = () => {
    const out: unknown[][] = [['Course', 'Buyers', 'New', 'Old', 'Free', 'Revenue', 'First sale', 'Last sale']]
    for (const c of courses) out.push([c.name, c.buyers, c.new, c.old, c.free, c.revenue, c.first, c.last])
    downloadCsv(out, 'other-courses')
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

  const top = [...courses].sort((a, b) => b.buyers - a.buyers).slice(0, 12)

  return (
    <>
      <PageHead title="Other courses" subtitle="Every course without a report of its own (not Sampann Sadhana, 21 Days, Magic of Gratitude, MAA, Inner Circle or Vision Board)." onExport={exportCsv} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : (
        <>
          <Story title={`${n(courses.length)} other courses · ${n(data.people)} people · ${rs(data.revenue)}`} points={points} />

          <div className="stat-grid">
            <StatCard icon={BookOpen} tone="brand" value={n(courses.length)} label="Courses" hint="with at least one buyer" />
            <StatCard icon={Users} tone="info" value={n(data.people)} label="People" hint="each counted once" onClick={() => everyone(0)} />
            <StatCard icon={UserPlus} tone="success" value={n(data.new)} label="New to Manifest Anything" hint={`their first purchase was one of these · ${pct(data.new, data.people)}%`} onClick={() => everyone(1)} />
            <StatCard icon={IndianRupee} tone="teal" value={rs(data.revenue)} label="Revenue" onClick={() => everyone(0)} />
          </div>

          <div style={{ marginTop: 16 }}>
            <Panel title="Biggest courses by buyers" hint="Cyan = new to us, brown = bought before. Click a bar for its buyers">
              <Bars
                legend={[
                  { name: 'New', color: C.new },
                  { name: 'Old', color: C.repeat },
                ]}
                bars={top.map((c) => ({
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
              title="Course by course"
              hint="Highest revenue first. Click a number for the people"
              actions={<input className="input" style={{ maxWidth: 240 }} placeholder="Search a course" value={q} onChange={(e) => setQ(e.target.value)} />}
            >
              <div className="table-wrap">
                <table className="table mg-table">
                  <thead>
                    <tr>
                      <th>Course</th>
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
                          No course matches.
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
