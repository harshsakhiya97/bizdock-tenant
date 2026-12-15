import { useMemo } from 'react'
import { PageHead, Paged } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, change, monthName, n, Num, Panel, pct, pk, rs, Story, usePeople, useRpc, type Point } from './parts'
import { CeoActions, CeoBlock, CeoHead, CeoNumbers, CeoTiles, useReportView, ViewToggle, type Health } from './ceo'

/** New vs Repeat: month by month, how many paid, and how many of them were really new. */

type Month = { m: string; people: number; new: number; repeat: number; revenue: number; new_revenue: number }
type Data = { months: Month[]; customers: number; repeaters: number; all_rs: number; top20_rs: number; dormant: number }

export function GrowthPage() {
  const [view, setView] = useReportView()
  const { data, error } = useRpc<Data>('pk_growth', {}, [])
  const people = usePeople()
  const months = data?.months ?? []
  const last = months[months.length - 1]
  const before = months[months.length - 2]
  const recent = months.slice(-7, -1)
  const avgNew = recent.length ? Math.round(recent.reduce((s, x) => s + x.new, 0) / recent.length) : 0
  const open = (m: string, b: 'all' | 'new' | 'repeat') =>
    people.open(pk(`${m === 'all' ? 'All time' : monthName(m)}: ${b === 'all' ? 'everyone who paid' : b === 'new' ? 'new buyers' : 'bought again'}`, 'growth', m, b, 'Last paid'))
  const gx = (b: 'top20' | 'dormant', title: string) => people.open(pk(title, 'growth', 'all', b, 'Last paid'))

  const points = useMemo<Point[]>(() => {
    if (!data || !last) return []
    return [
      { tone: 'info', text: <><Num v={last.people} go={() => open(last.m, 'all')} /> people paid in {monthName(last.m)}: <Num v={last.new} go={() => open(last.m, 'new')} /> new ({pct(last.new, last.people)}%) and <Num v={last.repeat} go={() => open(last.m, 'repeat')} /> buying again.</> },
      { tone: last.new >= avgNew ? 'good' : 'bad', text: <>New buyers are {last.new >= avgNew ? 'above' : 'below'} the 6-month average of {n(avgNew)} a month.</> },
      { tone: 'info', text: <>{n(data.customers)} customers have paid us so far; {n(data.repeaters)} ({pct(data.repeaters, data.customers)}%) paid in more than one month.</> },
      { tone: 'warn', text: <>The top 20 customers brought {rs(data.top20_rs)}, {pct(data.top20_rs, data.all_rs)}% of all money.</> },
      ...(data.dormant ? [{ tone: 'bad' as const, text: <><Num v={data.dormant} go={() => gx('dormant', 'Sleeping customers: nothing paid in 6 months')} /> customers have paid nothing in 6 months.</> }] : []),
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  const exportCsv = () => downloadCsv([['Month', 'People who paid', 'New', 'Bought again', 'Revenue', 'From new people'], ...months.map((x) => [x.m, x.people, x.new, x.repeat, x.revenue, x.new_revenue])], 'new-vs-repeat')

  const chart = (
    <Bars
      legend={[
        { name: 'New', color: C.new },
        { name: 'Bought again', color: C.repeat },
      ]}
      bars={months.slice(-12).map((x) => ({
        label: monthName(x.m),
        parts: [
          { name: 'New', value: x.new, color: C.new },
          { name: 'Bought again', value: x.repeat, color: C.repeat },
        ],
        onClick: () => open(x.m, 'all'),
      }))}
    />
  )
  const chNew = last ? change(last.new, avgNew) : 0
  const health: Health = chNew >= 0 ? 'good' : chNew >= -20 ? 'warn' : 'bad'

  return (
    <>
      <PageHead title="New vs Repeat" subtitle="Month by month: how many paid, and how many of them were really new." onExport={months.length ? exportCsv : undefined} actions={<ViewToggle view={view} onChange={setView} />} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        !error && <div className="card empty">Loading…</div>
      ) : !last ? (
        <div className="card empty">No payments yet.</div>
      ) : view === 'beta' ? (
        <>
          <CeoHead
            eyebrow={`New vs Repeat · ${monthName(last.m)}`}
            sentence={
              <>
                <b>{n(last.people)}</b> people paid in {monthName(last.m)}, and <b>{n(last.new)}</b> ({pct(last.new, last.people)}%) were new to us.
              </>
            }
            health={health}
            why={`New people are ${chNew >= 0 ? `${chNew}% above` : `${-chNew}% below`} the 6-month average of ${n(avgNew)} a month.`}
          />
          <CeoTiles
            tiles={[
              { label: 'New buyers', value: n(last.new), delta: before ? change(last.new, before.new) : null, sub: `6-month average ${n(avgNew)}`, onClick: () => open(last.m, 'new') },
              { label: 'Buying again', value: n(last.repeat), delta: before ? change(last.repeat, before.repeat) : null, sub: `${pct(last.repeat, last.people)}% of buyers`, onClick: () => open(last.m, 'repeat') },
              { label: 'Money', value: rs(last.revenue), delta: before ? change(last.revenue, before.revenue) : null, sub: `${rs(last.new_revenue)} from new people`, onClick: () => open(last.m, 'all') },
              { label: 'Top 20 customers', value: rs(data.top20_rs), sub: `${pct(data.top20_rs, data.all_rs)}% of all money`, onClick: () => gx('top20', 'Top 20 customers by money') },
              { label: 'Sleeping customers', value: n(data.dormant), upIsGood: false, sub: 'nothing paid in 6 months', onClick: () => gx('dormant', 'Sleeping customers: nothing paid in 6 months') },
            ]}
          />
          <CeoBlock title="What to do now">
            <CeoActions
              actions={[
                { text: <>customers have paid nothing in 6 months. Wake them up with an offer.</>, count: data.dormant, go: () => gx('dormant', 'Sleeping customers: nothing paid in 6 months'), tone: 'bad' },
                { text: <>paid for the first time in {monthName(last.m)}. Welcome them and offer the next course.</>, count: last.new, go: () => open(last.m, 'new'), tone: 'good' },
                { text: <>are our top customers. Look after them personally.</>, count: Math.min(20, data.customers), go: () => gx('top20', 'Top 20 customers by money'), tone: 'good' },
              ]}
            />
          </CeoBlock>
          <CeoBlock title="People who paid, month by month">{chart}</CeoBlock>
          <CeoNumbers
            groups={[
              { title: monthName(last.m), rows: [{ v: last.people, label: 'paid', go: () => open(last.m, 'all') }, { v: last.new, label: 'new', go: () => open(last.m, 'new') }, { v: last.repeat, label: 'bought again', go: () => open(last.m, 'repeat') }] },
              { title: 'All time', rows: [{ v: data.customers, label: 'customers', go: () => open('all', 'all') }, { v: data.repeaters, label: 'paid in more than one month' }, { v: data.dormant, label: 'sleeping: nothing in 6 months', go: () => gx('dormant', 'Sleeping customers: nothing paid in 6 months') }] },
              { title: 'Money', rows: [{ v: data.all_rs, money: true, label: 'all time' }, { v: data.top20_rs, money: true, label: 'from the top 20', go: () => gx('top20', 'Top 20 customers by money') }] },
            ]}
          />
        </>
      ) : (
        <>
          <Story title={`${monthName(last.m)}: ${n(last.people)} paid, ${n(last.new)} really new`} points={points} />
          <Panel title="Month by month" hint="Click a bar for the people">
            {chart}
          </Panel>
          <div style={{ marginTop: 16 }}>
            <Panel title="Every month" hint="Click a number for the people">
              <Paged rows={[...months].reverse()}>
                {(rows) => (
                  <div className="table-wrap">
                    <table className="table mg-table">
                      <thead>
                        <tr>
                          <th>Month</th>
                          <th className="num">People who paid</th>
                          <th className="num">New</th>
                          <th className="num">Bought again</th>
                          <th className="num">New %</th>
                          <th className="num">Revenue</th>
                          <th className="num">From new people</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((x) => (
                          <tr key={x.m}>
                            <td>
                              <b>{monthName(x.m)}</b>
                            </td>
                            <td className="num">
                              <Num v={x.people} go={() => open(x.m, 'all')} />
                            </td>
                            <td className="num">
                              <Num v={x.new} go={() => open(x.m, 'new')} />
                            </td>
                            <td className="num">
                              <Num v={x.repeat} go={() => open(x.m, 'repeat')} />
                            </td>
                            <td className="num">{pct(x.new, x.people)}%</td>
                            <td className="num">{rs(x.revenue)}</td>
                            <td className="num">{rs(x.new_revenue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Paged>
            </Panel>
          </div>
        </>
      )}
      {people.modal}
    </>
  )
}
