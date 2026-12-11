import { Crown, DoorOpen, IndianRupee, Moon, Repeat, ShoppingBag, UserPlus, Users } from 'lucide-react'
import { PageHead } from '@/components/ui'
import { earn, usePrices, CeoActions, CeoBlock, CeoNumbers, CeoHead, CeoTiles, ViewToggle, useReportView, type Health } from './ceo'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, change, monthName, n, Num, Panel, pct, rs, StatCard, Story, usePeople, useRpc, type Point } from './parts'

type Month = { m: string; purchases: number; people: number; new: number; repeat: number; paid_people: number; revenue: number }
type Data = { today: string; months: Month[] }

/** Growth (Amiett, CEO view): month by month, how many people bought and how many of them were really new. */
export function GrowthPage() {
  const { data, error } = useRpc<Data>('mgmt_growth', {}, [])
  const [view, setView] = useReportView()
  const prices = usePrices()
  const icx = useRpc<{ upsell: number }>('mgmt_ic', {}, [])
  const lx = useRpc<{ never: number }>('mgmt_leads', {}, [])
  const xr = useRpc<{ customers: number; doors: { name: string; n: number }[]; dormant: number; dormant_rs: number; top20_rs: number; all_rs: number; months: { m: string; new_rs: number; rep_rs: number }[] }>('mgmt_x_growth', {}, [])
  const gx = (b: string, t: string, dateLabel = 'First bought') => people.open({ title: t, kind: 'gx', b, dateLabel })
  const people = usePeople()
  const months = data?.months ?? []
  const thisM = data?.today.slice(0, 7)
  const full = months.filter((m) => m.m !== thisM)
  const last = full.at(-1)
  const before = full.at(-2)
  const prev6 = full.slice(-7, -1)
  const avgNew = prev6.length ? Math.round(prev6.reduce((s, m) => s + m.new, 0) / prev6.length) : 0
  const yearNew = full.slice(-12).reduce((s, m) => s + m.new, 0)
  // a month's buyers: all / new / repeat, with switch buttons at the top of the list
  const open = (m: string, b: string, _title?: string) => {
    const row = months.find((x) => x.m === m)
    const v = (k: string, title: string, tab: string, count?: number) => ({ title: `${monthName(m)} · ${title}`, kind: 'growth', a: m, b: k, dateLabel: 'First purchase in month', tab, count })
    const views = [v('all', 'People', 'All', row?.people), v('new', 'New (first purchase)', 'New', row?.new), v('repeat', 'Repeat', 'Repeat', row?.repeat)]
    people.openAt(views, Math.max(['all', 'new', 'repeat'].indexOf(b), 0))
  }

  const points: Point[] = []
  if (last) {
    points.push({
      tone: 'info',
      text: (
        <>
          {monthName(last.m)}: <Num v={last.purchases} go={() => open(last.m, 'all')} /> course purchases by <Num v={last.people} go={() => open(last.m, 'all')} /> people, but only <Num v={last.new} go={() => open(last.m, 'new')} /> ({pct(last.new, last.people)}%) were buying from us for the first time.
        </>
      ),
    })
    const ch = change(last.new, avgNew)
    points.push({
      tone: ch >= 0 ? 'good' : 'bad',
      text: (
        <>
          New people in {monthName(last.m)} are <b>{ch >= 0 ? `${ch}% above` : `${-ch}% below`}</b> the 6-month average ({n(avgNew)} a month){before ? <>; {monthName(before.m)} had <Num v={before.new} go={() => open(before.m, 'new')} /></> : null}.
        </>
      ),
    })
    points.push({
      tone: 'info',
      text: (
        <>
          The other <Num v={last.repeat} go={() => open(last.m, 'repeat')} /> were repeat buyers, the same people counted again. A big "people came" number is mostly them.
        </>
      ),
    })
    points.push({ tone: 'info', text: <>Last 12 full months: <b>{n(yearNew)}</b> genuinely new students.</> })
  }

  const exportCsv = () => {
    const out: unknown[][] = [['Month', 'Purchases', 'People', 'New (first purchase)', 'Repeat', 'Revenue']]
    for (const m of months) out.push([m.m, m.purchases, m.people, m.new, m.repeat, m.revenue])
    downloadCsv(out, 'growth-new-vs-repeat')
  }

  return (
    <>
      <PageHead title="Growth: New vs Repeat" subtitle="Month by month: how many people bought, and how many of them were really new." onExport={exportCsv} actions={<ViewToggle view={view} onChange={setView} />} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : (
        <>
          {view === 'classic' && last && <Story title={`${monthName(last.m)}: ${n(last.people)} buyers, ${n(last.new)} really new`} points={points} />}

          {view === 'beta' ? (
            !last ? (
              <div className="card empty">Not enough months yet.</div>
            ) : (
            (() => {
              const chNew = change(last.new, avgNew)
              const health: Health = chNew >= 0 ? 'good' : chNew >= -20 ? 'warn' : 'bad'
              const xm = xr.data?.months.find((m) => m.m === last.m)
              return (
                <>
                  <CeoHead
                    eyebrow={`New vs Repeat · ${monthName(last.m)}`}
                    sentence={
                      <>
                        <b>{n(last.people)}</b> people bought in {monthName(last.m)}, but only <b>{n(last.new)}</b> ({pct(last.new, last.people)}%) were new to us. The rest were customers buying again.
                      </>
                    }
                    health={health}
                    why={`New people are ${chNew >= 0 ? `${chNew}% above` : `${-chNew}% below`} the 6-month average of ${n(avgNew)} a month.`}
                  />
                  <CeoTiles
                    tiles={[
                      { label: `New customers, ${monthName(last.m)}`, value: n(last.new), delta: before ? change(last.new, before.new) : null, sub: `6-month average ${n(avgNew)}`, onClick: () => open(last.m, 'new') },
                      { label: 'Buying again', value: n(last.repeat), delta: before ? change(last.repeat, before.repeat) : null, sub: `${pct(last.repeat, last.people)}% of buyers`, onClick: () => open(last.m, 'repeat') },
                      { label: 'Money', value: rs(last.revenue), delta: before ? change(last.revenue, before.revenue) : null, sub: xm ? `${rs(Number(xm.new_rs))} from new people` : undefined, onClick: () => open(last.m, 'all') },
                      { label: 'Top 20 customers', value: rs(xr.data?.top20_rs ?? 0), sub: xr.data ? `${pct(xr.data.top20_rs, xr.data.all_rs)}% of all money` : undefined, onClick: () => gx('top20', 'Top 20 customers by spend') },
                      { label: 'Sleeping customers', value: n(xr.data?.dormant ?? 0), upIsGood: false, sub: 'nothing bought in 6 months', onClick: () => gx('dormant', 'Sleeping customers: nothing bought in 6 months', 'Last bought') },
                    ]}
                  />
                  <CeoBlock title="What to do now">
                  <CeoActions
                    actions={[
                      { text: <>customers have bought nothing in 6 months. Wake them up with an offer.</>, count: xr.data?.dormant ?? 0, go: () => gx('dormant', 'Sleeping customers: nothing bought in 6 months', 'Last bought'), tone: 'bad', earn: xr.data?.customers ? earn(xr.data.dormant, Math.round(Number(xr.data.all_rs) / xr.data.customers), 10, 'again') : undefined },
                      { text: <>leads have never bought anything. Start with Sampann Sadhana.</>, count: lx.data?.never ?? 0, go: () => people.open({ title: 'Leads who never bought', kind: 'ld', b: 'never', dateLabel: 'Lead since' }), tone: 'bad', earn: earn(lx.data?.never ?? 0, prices.ss, 10, 'Sampann Sadhana') },
                      { text: <>bought from us for the first time in {monthName(last.m)}. Welcome them and offer the next course.</>, count: last.new, go: () => open(last.m, 'new'), tone: 'good', earn: earn(last.new, prices.maa, 20, 'MAA') },
                      { text: <>bought again in {monthName(last.m)}. They trust us: offer the Academy.</>, count: last.repeat, go: () => open(last.m, 'repeat'), tone: 'good', earn: earn(last.repeat, prices.maa, 20, 'MAA') },
                      { text: <>active MAA members don&apos;t have Inner Circle. Offer it.</>, count: icx.data?.upsell ?? 0, go: () => people.open({ title: 'Active MAA members without Inner Circle', kind: 'ic', a: 'all', b: 'upsell', dateLabel: 'MAA joined' }), tone: 'good', earn: earn(icx.data?.upsell ?? 0, prices.ic, 100, 'Inner Circle') },
                      { text: <>are our top 20 customers. Look after them personally.</>, count: 20, go: () => gx('top20', 'Top 20 customers by spend'), tone: 'good' },
                    ]}
                  />
                  </CeoBlock>
                  <CeoBlock title="People who bought, month by month">
                    <Bars
                      legend={[
                        { name: 'New', color: C.new },
                        { name: 'Bought before', color: C.repeat },
                      ]}
                      bars={months.slice(-12).map((m) => ({
                        label: monthName(m.m),
                        dim: m.m === thisM,
                        tip: `${monthName(m.m)}\n${n(m.people)} people\nNew ${n(m.new)}\n${rs(m.revenue)}\nClick for the new people`,
                        onClick: () => open(m.m, 'new'),
                        parts: [
                          { value: m.new, color: C.new, name: 'New' },
                          { value: m.repeat, color: C.repeat, name: 'Bought before' },
                        ],
                      }))}
                    />
                  </CeoBlock>
                  <CeoNumbers
                    groups={[
                      {
                        title: monthName(last.m),
                        rows: [
                          { v: last.purchases, label: 'course purchases', go: () => open(last.m, 'all') },
                          { v: last.people, label: 'people bought', go: () => open(last.m, 'all') },
                          { v: last.new, label: 'new customers', go: () => open(last.m, 'new') },
                          { v: last.repeat, label: 'buying again', go: () => open(last.m, 'repeat') },
                          { v: last.revenue, money: true, label: 'money', go: () => open(last.m, 'all') },
                          !!xm && { v: Number(xm.new_rs), money: true, label: 'from new people', go: () => open(last.m, 'new') },
                          !!xm && { v: Number(xm.rep_rs), money: true, label: 'from people buying again', go: () => open(last.m, 'repeat') },
                          !!before && { v: before!.new, label: `new customers in ${monthName(before!.m)}`, go: () => open(before!.m, 'new') },
                          { v: yearNew, label: 'new customers, last 12 full months' },
                        ],
                      },
                      {
                        title: 'All customers',
                        rows: xr.data
                          ? [
                              { v: xr.data.customers, label: 'customers' },
                              { v: Number(xr.data.all_rs), money: true, label: 'spent with us in all' },
                              { v: xr.data.dormant, label: 'sleeping (nothing in 6 months)', go: () => gx('dormant', 'Sleeping customers', 'Last bought') },
                              { v: Number(xr.data.dormant_rs), money: true, label: 'what the sleeping ones spent before', go: () => gx('dormant', 'Sleeping customers', 'Last bought') },
                              { v: Number(xr.data.top20_rs), money: true, label: `spent by the top 20 (${pct(Number(xr.data.top20_rs), Number(xr.data.all_rs))}%)`, go: () => gx('top20', 'Top 20 customers by spend') },
                            ]
                          : [],
                      },
                      {
                        title: 'First course they buy',
                        rows: (xr.data?.doors ?? []).slice(0, 8).map((d) => ({ v: d.n, label: `${d.name} (${pct(d.n, xr.data!.customers)}%)`, go: () => gx(`door:${d.name}`, `First course: ${d.name}`) })),
                      },
                    ]}
                  />
                </>
              )
            })()
            )
          ) : (
            <>
          {last && (
            <div className="stat-grid">
              <StatCard icon={ShoppingBag} tone="brand" value={n(last.purchases)} label={`Purchases · ${monthName(last.m)}`} hint={`by ${n(last.people)} people`} onClick={() => open(last.m, 'all', 'People')} />
              <StatCard icon={Users} tone="info" value={n(last.people)} label="People" onClick={() => open(last.m, 'all', 'People')} />
              <StatCard icon={UserPlus} tone="success" value={n(last.new)} label="New (first purchase)" hint={`${pct(last.new, last.people)}%`} onClick={() => open(last.m, 'new', 'New')} />
              <StatCard icon={Repeat} tone="warning" value={n(last.repeat)} label="Repeat" hint={`${pct(last.repeat, last.people)}%`} onClick={() => open(last.m, 'repeat', 'Repeat')} />
              <StatCard icon={IndianRupee} tone="teal" value={rs(last.revenue)} label="Revenue" onClick={() => open(last.m, 'all', 'People')} />
            </div>
          )}
          {xr.data && (
            <>
              <div className="stat-grid" style={{ marginTop: 16 }}>
                <StatCard icon={Users} tone="brand" value={n(xr.data.customers)} label="Customers (ever)" hint={`${rs(xr.data.all_rs)} spent in all`} onClick={() => gx('top20', 'Top 20 customers by spend')} />
                <StatCard className="mg-stat-left" icon={Moon} tone="danger" value={n(xr.data.dormant)} label="Sleeping customers" hint={`nothing bought in 6 months · they spent ${rs(xr.data.dormant_rs)} before`} onClick={() => gx('dormant', 'Sleeping customers: nothing bought in 6 months', 'Last bought')} />
                <StatCard icon={Crown} tone="purple" value={rs(xr.data.top20_rs)} label="Top 20 customers" hint={`${pct(Number(xr.data.top20_rs), Number(xr.data.all_rs))}% of all revenue`} onClick={() => gx('top20', 'Top 20 customers by spend')} />
              </div>
              <div className="mg-grid-2">
                <Panel title="The door: first course people buy" hint="Each customer's first purchase from us. Batches, seasons and events count as one course. Click for the people">
                  <div className="table-wrap">
                    <table className="table mg-table">
                      <thead>
                        <tr>
                          <th>First course</th>
                          <th className="num">Customers</th>
                        </tr>
                      </thead>
                      <tbody>
                        {xr.data.doors.map((d) => (
                          <tr key={d.name}>
                            <td>
                              <DoorOpen size={13} style={{ marginRight: 6, verticalAlign: -2 }} />
                              {d.name}
                            </td>
                            <td className="num">
                              <span className="mg-num" onClick={() => gx(`door:${d.name}`, `First course: ${d.name}`)}>
                                {n(d.n)}
                              </span>{' '}
                              <span className="muted small">{pct(d.n, xr.data!.customers)}%</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Panel>
                <Panel title="Revenue: new vs repeat" hint="Month by month: money from people buying for the first time that month vs people who bought before. Click a bar for the people">
                  <Bars
                    money
                    legend={[
                      { name: 'New', color: C.new },
                      { name: 'Repeat', color: C.repeat },
                    ]}
                    bars={xr.data.months.slice(-12).map((m) => ({
                      label: monthName(m.m),
                      tip: `${monthName(m.m)}\nNew ${rs(m.new_rs)}\nRepeat ${rs(m.rep_rs)}\nClick for the people`,
                      onClick: () => open(m.m, 'new'),
                      parts: [
                        { value: Number(m.new_rs), color: C.new, name: 'New' },
                        { value: Number(m.rep_rs), color: C.repeat, name: 'Repeat' },
                      ],
                    }))}
                  />
                </Panel>
              </div>
            </>
          )}
          <div style={{ marginTop: 16 }}>
            <Panel title="People who bought, each month" hint="Cyan = first purchase ever, brown = bought before. Click a bar for its new people.">
              <Bars
                legend={[
                  { name: 'New', color: C.new },
                  { name: 'Repeat', color: C.repeat },
                ]}
                bars={months.map((m) => ({
                  label: monthName(m.m),
                  dim: m.m === thisM,
                  note: `${pct(m.new, m.people)}% new`,
                  onClick: () => open(m.m, 'new', 'New'),
                  parts: [
                    { value: m.new, color: C.new, name: 'New' },
                    { value: m.repeat, color: C.repeat, name: 'Repeat' },
                  ],
                }))}
              />
              <div className="table-wrap" style={{ marginTop: 16 }}>
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th className="num">Purchases</th>
                      <th className="num">People</th>
                      <th className="num">New</th>
                      <th className="num">Repeat</th>
                      <th className="num">Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...months].reverse().map((m) => (
                      <tr key={m.m}>
                        <td>
                          {monthName(m.m)}
                          {m.m === thisM && <span className="badge badge-muted" style={{ marginLeft: 6 }}>so far</span>}
                        </td>
                        <td className="num">
                          <span className="mg-num" onClick={() => open(m.m, 'all', 'People')}>{n(m.purchases)}</span>
                        </td>
                        <td className="num">
                          <span className="mg-num" onClick={() => open(m.m, 'all', 'People')}>{n(m.people)}</span>
                        </td>
                        <td className="num">
                          <span className="mg-num" onClick={() => open(m.m, 'new', 'New')}>{n(m.new)}</span> <span className="muted small">{pct(m.new, m.people)}%</span>
                        </td>
                        <td className="num">
                          <span className="mg-num" onClick={() => open(m.m, 'repeat', 'Repeat')}>{n(m.repeat)}</span>
                        </td>
                        <td className="num">
                          <span className="mg-num" onClick={() => open(m.m, 'all', 'People')}>{rs(m.revenue)}</span>
                        </td>
                      </tr>
                    ))}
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
