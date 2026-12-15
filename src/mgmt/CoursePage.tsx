import { useEffect, useMemo, useState } from 'react'
import { ArrowRightLeft, BadgeIndianRupee, Gift, History, Repeat, TrendingUp, UserPlus, Users } from 'lucide-react'
import { PageHead, StatCard } from '@/components/ui'
import { SearchSelect } from '@/components/SearchSelect'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, longDay, monthName, n, Num, Panel, pct, pk, rs, Story, usePeople, useRpc, type Point } from './parts'
import { CeoBlock, CeoHead, CeoNumbers, CeoTiles, useReportView, ViewToggle, type Health } from './ceo'

/** Course by course: pick any course: its people, money, month by month, and what its people bought before and after.
 *  New courses appear in the picker by themselves. */

type Product = { name: string; people: number; paid: number; revenue: number; last: string }
type Course = {
  name: string
  people: number
  paid: number
  free: number
  revenue: number
  payments: number
  first: string
  last: string
  new: number
  repeat: number
  bought_before: number
  bought_after: number
  after_revenue: number
  months: { m: string; paid: number; free: number; revenue: number }[]
  before: { name: string; count: number }[]
  after: { name: string; count: number; revenue: number }[]
}

export function CoursePage() {
  const [view, setView] = useReportView()
  const list = useRpc<Product[]>('pk_products', {}, []).data
  const [name, setName] = useState<string | null>(null)
  useEffect(() => {
    if (list?.length && !name) setName(list[0].name)
  }, [list, name])
  const { data: c, error } = useRpc<Course>(name ? 'pk_course' : '', { p_product: name }, [name])
  const people = usePeople()
  const open = (title: string, b: string, dateLabel = 'Joined') => name && people.open(pk(`${name}: ${title}`, 'course', name, b, dateLabel))

  const points = useMemo<Point[]>(() => {
    if (!c) return []
    const out: Point[] = [
      { tone: 'info', text: <><Num v={c.people} go={() => open('everyone', 'all')} /> people have it: <Num v={c.paid} go={() => open('paid', 'paid')} /> paid and <Num v={c.free} go={() => open('got it free', 'free')} /> got it free (₹0). It brought {rs(c.revenue)}.</> },
      { tone: 'info', text: <><Num v={c.new} go={() => open('new: first payment ever', 'new')} /> paid us for the first time with this course ({pct(c.new, c.paid)}% of payers).</> },
    ]
    if (c.paid) out.push({ tone: c.bought_after ? 'good' : 'warn', text: <><Num v={c.bought_after} go={() => open('bought something after', 'after', 'Joined')} /> bought another course after it, bringing {rs(c.after_revenue)} more.</> })
    if (c.repeat) out.push({ tone: 'good', text: <><Num v={c.repeat} go={() => open('bought it more than once', 'repeat')} /> bought it more than once.</> })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c])

  const exportCsv = () => {
    if (!c) return
    downloadCsv(
      [['Month', 'Paid people', 'Free people', 'Revenue'], ...c.months.map((m) => [m.m, m.paid, m.free, m.revenue])],
      `course-${c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    )
  }

  const chart = c ? (
    <Bars
      legend={[
        { name: 'Paid', color: C.new },
        { name: 'Free', color: C.muted },
      ]}
      bars={c.months.slice(-12).map((m) => ({ label: monthName(m.m), parts: [{ name: 'Paid', value: m.paid, color: C.new }, { name: 'Free', value: m.free, color: C.muted }], tip: `${monthName(m.m)}\nPaid ${n(m.paid)} · Free ${n(m.free)}\n${rs(m.revenue)}` }))}
    />
  ) : null
  const health: Health = !c ? 'warn' : pct(c.bought_after, c.paid) >= 15 ? 'good' : pct(c.bought_after, c.paid) >= 5 ? 'warn' : 'bad'

  const lists = c && (
    <div className="mg-grid-2">
      <Panel title="What they bought before" hint="Paid, before they first took this course">
        {!c.before.length ? (
          <div className="muted small">Nothing before.</div>
        ) : (
          <table className="table mg-table">
            <tbody>
              {c.before.map((x) => (
                <tr key={x.name}>
                  <td>{x.name}</td>
                  <td className="num">
                    <Num v={x.count} go={() => open(`bought ${x.name} before`, `bought:${x.name}`, 'Bought on')} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <Panel title="What they bought after" hint="Paid, after they first took this course">
        {!c.after.length ? (
          <div className="muted small">Nothing after yet.</div>
        ) : (
          <table className="table mg-table">
            <tbody>
              {c.after.map((x) => (
                <tr key={x.name}>
                  <td>{x.name}</td>
                  <td className="num">
                    <Num v={x.count} go={() => open(`then bought ${x.name}`, `then:${x.name}`, 'Bought on')} />
                  </td>
                  <td className="num">{rs(x.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  )

  return (
    <>
      <PageHead
        title="Course by course"
        subtitle="Pick any course: its people, money, month by month, and what they bought before and after."
        onExport={c ? exportCsv : undefined}
        actions={
          <>
            <div style={{ minWidth: 300 }}>
              <SearchSelect value={name} onChange={(x) => x && setName(x)} options={(list ?? []).map((x) => ({ value: x.name, label: `${x.name} · ${n(x.people)} people · ${rs(x.revenue)}` }))} placeholder="Pick a course" />
            </div>
            <ViewToggle view={view} onChange={setView} />
          </>
        }
      />
      {error && <div className="alert alert-error small">{error}</div>}
      {!c ? (
        !error && <div className="card empty">Loading…</div>
      ) : view === 'beta' ? (
        <>
          <CeoHead
            eyebrow={`Course · ${c.name}`}
            sentence={
              <>
                <b>{n(c.people)}</b> people, <b>{rs(c.revenue)}</b>. {pct(c.bought_after, c.paid)}% of payers went on to buy another course.
              </>
            }
            health={health}
            why={`Sold from ${longDay(c.first)} to ${longDay(c.last)}; ${n(c.free)} got it free.`}
          />
          <CeoTiles
            tiles={[
              { label: 'People', value: n(c.people), sub: `${n(c.paid)} paid · ${n(c.free)} free`, onClick: () => open('everyone', 'all') },
              { label: 'Money', value: rs(c.revenue), sub: `${n(c.payments)} payments`, onClick: () => open('paid', 'paid') },
              { label: 'New to us', value: n(c.new), sub: 'first payment ever', onClick: () => open('new: first payment ever', 'new') },
              { label: 'Bought after', value: n(c.bought_after), sub: rs(c.after_revenue), onClick: () => open('bought something after', 'after') },
            ]}
          />
          <CeoBlock title="Month by month">{chart}</CeoBlock>
          {lists}
          <div style={{ marginTop: 16 }}>
            <CeoNumbers
              groups={[
                {
                  title: 'People',
                  rows: [
                    { v: c.people, label: 'everyone', go: () => open('everyone', 'all') },
                    { v: c.paid, label: 'paid', go: () => open('paid', 'paid') },
                    { v: c.free, label: 'got it free', go: () => open('got it free', 'free') },
                    { v: c.new, label: 'new to us', go: () => open('new: first payment ever', 'new') },
                    { v: c.repeat, label: 'bought it more than once', go: () => open('bought it more than once', 'repeat') },
                    { v: c.bought_before, label: 'paid for something before', go: () => open('bought something before', 'before') },
                    { v: c.bought_after, label: 'bought something after', go: () => open('bought something after', 'after') },
                  ],
                },
                { title: 'Money', rows: [{ v: c.revenue, money: true, label: 'from this course' }, { v: c.after_revenue, money: true, label: 'from what they bought after' }] },
              ]}
            />
          </div>
        </>
      ) : (
        <>
          <Story title={`${c.name}: ${n(c.people)} people, ${rs(c.revenue)}`} points={points} />
          <div className="stat-grid">
            <StatCard icon={Users} tone="ink" value={n(c.people)} label="People" hint={`${longDay(c.first)} to ${longDay(c.last)}`} onClick={() => open('everyone', 'all')} />
            <StatCard icon={BadgeIndianRupee} tone="success" value={rs(c.revenue)} label="Revenue" hint={`${n(c.payments)} payments · avg ${rs(c.payments ? c.revenue / c.payments : 0)}`} onClick={c.paid ? () => open('paid', 'paid') : undefined} />
            <StatCard icon={Gift} tone="warning" value={n(c.free)} label="Got it free (₹0)" hint="offer them a paid course" onClick={c.free ? () => open('got it free', 'free') : undefined} />
            <StatCard icon={UserPlus} tone="teal" value={n(c.new)} label="New to us" hint="first payment ever" onClick={c.new ? () => open('new: first payment ever', 'new') : undefined} />
            <StatCard icon={Repeat} tone="info" value={n(c.repeat)} label="Bought it more than once" onClick={c.repeat ? () => open('bought it more than once', 'repeat') : undefined} />
            <StatCard icon={History} tone="purple" value={n(c.bought_before)} label="Paid for something before" onClick={c.bought_before ? () => open('bought something before', 'before') : undefined} />
            <StatCard icon={TrendingUp} tone="brand" value={n(c.bought_after)} label="Bought something after" hint={`${rs(c.after_revenue)} more`} onClick={c.bought_after ? () => open('bought something after', 'after') : undefined} />
            <StatCard icon={ArrowRightLeft} tone="orange" value={`${pct(c.bought_after, c.paid)}%`} label="Of payers bought after" />
          </div>
          <div style={{ marginTop: 16 }}>
            <Panel title="Month by month" hint="People who got it each month">
              {chart}
            </Panel>
          </div>
          {lists}
        </>
      )}
      {people.modal}
    </>
  )
}
