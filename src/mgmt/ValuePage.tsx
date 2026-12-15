import { useMemo } from 'react'
import { PageHead } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { n, Num, Panel, PALETTE, pct, pk, rs, ShareBar, Story, usePeople, useRpc, type Point } from './parts'
import { CeoActions, CeoBlock, CeoHead, CeoNumbers, CeoTiles, useReportView, ViewToggle, type Health } from './ceo'

/** Customer value: every paying customer by what they spent in all and how many courses they paid for; the top customers. */

type Data = {
  customers: number
  total: number
  median: number
  top50_rs: number
  top10_rs: number
  buckets: Partial<Record<'a' | 'b' | 'c' | 'd', { people: number; revenue: number }>>
  courses: { n: number; people: number; revenue: number }[]
}
const BUCKETS: { key: 'a' | 'b' | 'c' | 'd'; label: string }[] = [
  { key: 'a', label: 'Up to ₹5K' },
  { key: 'b', label: '₹5K to ₹25K' },
  { key: 'c', label: '₹25K to ₹1L' },
  { key: 'd', label: '₹1L and more' },
]
const coursesLabel = (k: number) => (k >= 4 ? '4 or more courses' : k === 1 ? '1 course' : `${k} courses`)

export function ValuePage() {
  const [view, setView] = useReportView()
  const { data: d, error } = useRpc<Data>('pk_value', {}, [])
  const people = usePeople()
  const bucket = (k: string) => d?.buckets[k as 'a'] ?? { people: 0, revenue: 0 }
  const openB = (k: string, label: string) => people.open(pk(`Customers who spent ${label.toLowerCase()}`, 'value', 'bucket', k, 'Last paid'))
  const openC = (k: number) => people.open(pk(`Customers who paid for ${coursesLabel(k)}`, 'value', 'courses', String(k), 'Last paid'))
  const openTop = (k: number) => people.open(pk(`Top ${k} customers by money`, 'value', 'top', String(k), 'Last paid'))
  const one = d?.courses.find((x) => x.n === 1)

  const points = useMemo<Point[]>(() => {
    if (!d) return []
    return [
      { tone: 'info', text: <>{n(d.customers)} customers paid us {rs(d.total)}: {rs(d.customers ? d.total / d.customers : 0)} each on average, but half spent {rs(d.median)} or less.</> },
      { tone: 'warn', text: <>The <b className="mg-num" onClick={() => openTop(10)}>top 10</b> brought {rs(d.top10_rs)} ({pct(d.top10_rs, d.total)}%), the <b className="mg-num" onClick={() => openTop(50)}>top 50</b> {rs(d.top50_rs)} ({pct(d.top50_rs, d.total)}%).</> },
      ...(one ? [{ tone: 'bad' as const, text: <><Num v={one.people} go={() => openC(1)} /> customers ({pct(one.people, d.customers)}%) paid for only one course. They are the easiest to sell a second one to.</> }] : []),
      { tone: 'good', text: <><Num v={bucket('d').people} go={() => openB('d', BUCKETS[3].label)} /> customers spent ₹1L or more and <Num v={bucket('c').people} go={() => openB('c', BUCKETS[2].label)} /> spent ₹25K to ₹1L.</> },
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d])

  const exportCsv = () =>
    d && downloadCsv([['Group', 'Customers', 'Share of customers %', 'Revenue', 'Share of money %'], ...BUCKETS.map((b) => [b.label, bucket(b.key).people, pct(bucket(b.key).people, d.customers), bucket(b.key).revenue, pct(bucket(b.key).revenue, d.total)]), ...d.courses.map((x) => [coursesLabel(x.n), x.people, pct(x.people, d.customers), x.revenue, pct(x.revenue, d.total)])], 'customer-value')

  const tables = d && (
    <div className="mg-grid-2">
      <Panel title="By money spent" hint="Click a number for the customers">
        <ShareBar money parts={BUCKETS.map((b, i) => ({ name: b.label, value: Number(bucket(b.key).revenue), color: PALETTE[i], onClick: () => openB(b.key, b.label) }))} />
        <table className="table mg-table" style={{ marginTop: 12 }}>
          <thead>
            <tr>
              <th>Spent</th>
              <th className="num">Customers</th>
              <th className="num">% of customers</th>
              <th className="num">Money</th>
              <th className="num">% of money</th>
            </tr>
          </thead>
          <tbody>
            {BUCKETS.map((b) => (
              <tr key={b.key}>
                <td>
                  <b>{b.label}</b>
                </td>
                <td className="num">
                  <Num v={bucket(b.key).people} go={() => openB(b.key, b.label)} />
                </td>
                <td className="num">{pct(bucket(b.key).people, d.customers)}%</td>
                <td className="num">{rs(bucket(b.key).revenue)}</td>
                <td className="num">{pct(bucket(b.key).revenue, d.total)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title="By courses paid for" hint="Click a number for the customers">
        <ShareBar parts={d.courses.map((x, i) => ({ name: coursesLabel(x.n), value: x.people, color: PALETTE[i], onClick: () => openC(x.n) }))} />
        <table className="table mg-table" style={{ marginTop: 12 }}>
          <thead>
            <tr>
              <th>Paid for</th>
              <th className="num">Customers</th>
              <th className="num">Money</th>
              <th className="num">Average each</th>
            </tr>
          </thead>
          <tbody>
            {d.courses.map((x) => (
              <tr key={x.n}>
                <td>
                  <b>{coursesLabel(x.n)}</b>
                </td>
                <td className="num">
                  <Num v={x.people} go={() => openC(x.n)} />
                </td>
                <td className="num">{rs(x.revenue)}</td>
                <td className="num">{rs(x.people ? x.revenue / x.people : 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  )

  const health: Health = !d || !one ? 'warn' : pct(one.people, d.customers) > 70 ? 'bad' : pct(one.people, d.customers) > 50 ? 'warn' : 'good'

  return (
    <>
      <PageHead
        title="Customer value"
        subtitle="What every paying customer spent in all, how many courses they paid for, and who the top customers are."
        onExport={d ? () => void exportCsv() : undefined}
        actions={
          <>
            <button type="button" className="btn btn-outline" onClick={() => openTop(50)}>
              Top 50 customers
            </button>
            <ViewToggle view={view} onChange={setView} />
          </>
        }
      />
      {error && <div className="alert alert-error small">{error}</div>}
      {!d ? (
        !error && <div className="card empty">Loading…</div>
      ) : view === 'beta' ? (
        <>
          <CeoHead
            eyebrow="Customer value"
            sentence={
              <>
                The top 50 customers brought <b>{pct(d.top50_rs, d.total)}%</b> of all money. <b>{one ? pct(one.people, d.customers) : 0}%</b> of customers paid for only one course.
              </>
            }
            health={health}
            why={`${n(d.customers)} customers, ${rs(d.total)}; half spent ${rs(d.median)} or less.`}
          />
          <CeoTiles
            tiles={[
              { label: 'Customers', value: n(d.customers), sub: rs(d.total), onClick: () => people.open(pk('All paying customers', 'value', 'all', '', 'Last paid')) },
              { label: 'Average spend', value: rs(d.customers ? d.total / d.customers : 0), sub: `half spent ${rs(d.median)} or less` },
              { label: 'Top 10', value: rs(d.top10_rs), sub: `${pct(d.top10_rs, d.total)}% of all money`, onClick: () => openTop(10) },
              { label: 'Top 50', value: rs(d.top50_rs), sub: `${pct(d.top50_rs, d.total)}% of all money`, onClick: () => openTop(50) },
              ...(one ? [{ label: 'Only one course', value: n(one.people), upIsGood: false, sub: `${pct(one.people, d.customers)}% of customers`, onClick: () => openC(1) }] : []),
            ]}
          />
          <CeoBlock title="What to do now">
            <CeoActions
              actions={[
                { text: <>customers paid for only one course. Offer them a second one.</>, count: one?.people ?? 0, go: () => openC(1), tone: 'warn' },
                { text: <>customers spent ₹1L or more. Look after them personally.</>, count: bucket('d').people, go: () => openB('d', BUCKETS[3].label), tone: 'good' },
                { text: <>are the top customers. Thank them and ask for a review or a referral.</>, count: Math.min(50, d.customers), go: () => openTop(50), tone: 'good' },
              ]}
            />
          </CeoBlock>
          {tables}
          <div style={{ marginTop: 16 }}>
            <CeoNumbers
              groups={[
                { title: 'By money spent', rows: [{ v: d.customers, label: 'customers', bar: false }, ...BUCKETS.map((b) => ({ v: bucket(b.key).people, label: b.label, go: () => openB(b.key, b.label) }))] },
                { title: 'By courses', rows: [{ v: d.customers, label: 'customers', bar: false }, ...d.courses.map((x) => ({ v: x.people, label: coursesLabel(x.n), go: () => openC(x.n) }))] },
                { title: 'Money', rows: [{ v: d.total, money: true, label: 'all customers' }, { v: d.top50_rs, money: true, label: 'top 50', go: () => openTop(50) }, { v: d.top10_rs, money: true, label: 'top 10', go: () => openTop(10) }] },
              ]}
            />
          </div>
        </>
      ) : (
        <>
          <Story title={`${n(d.customers)} customers, ${rs(d.total)}`} points={points} />
          {tables}
        </>
      )}
      {people.modal}
    </>
  )
}
