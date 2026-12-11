import { UserCheck, UserX, Users } from 'lucide-react'
import { PageHead } from '@/components/ui'
import { earn, usePrices, CeoActions, CeoBlock, CeoNumbers, CeoHead, CeoTiles, ViewToggle, useReportView, type Health } from './ceo'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, change, monthName, n, Num, Panel, pct, StatCard, Story, usePeople, useRpc, type Ask, type Point } from './parts'

type Data = {
  today: string
  leads: number
  customers: number
  never: number
  sources: { id: string | null; name: string; leads: number; customers: number }[]
  months: { m: string; leads: number; customers: number }[]
}

/** Leads -> Customers (Amiett, CEO view): how many leads ever bought, by source and by the month they came in; who never bought. */
export function LeadsPage() {
  const { data, error } = useRpc<Data>('mgmt_leads', {}, [])
  const [view, setView] = useReportView()
  const prices = usePrices()
  const people = usePeople()

  const ld = (b: string, t: string, tab?: string, count?: number): Ask => ({ title: `Leads · ${t}`, kind: 'ld', b, dateLabel: 'Lead since', tab, count })
  const everyone = (at: number) =>
    data && people.openAt([ld('all', 'All leads', 'All', data.leads), ld('cust', 'Became customers', 'Customers', data.customers), ld('never', 'Never bought', 'Never bought', data.never)], at)
  const source = (s: Data['sources'][number], at: number) => {
    const k = s.id ?? 'none'
    people.openAt([ld(`src:${k}`, `${s.name} · all leads`, 'All', s.leads), ld(`srcc:${k}`, `${s.name} · became customers`, 'Customers', s.customers)], at)
  }
  const month = (m: Data['months'][number], at: number) =>
    people.openAt([ld(`m:${m.m}`, `came in ${monthName(m.m)} · all`, 'All', m.leads), ld(`mc:${m.m}`, `came in ${monthName(m.m)} · became customers`, 'Customers', m.customers)], at)

  const full = data ? data.months.filter((m) => m.m < data.today.slice(0, 7)) : []
  const last = full.at(-1)
  const points: Point[] = data
    ? [
        {
          tone: 'info',
          text: (
            <>
              <Num v={data.leads} go={() => everyone(0)} /> leads; <Num v={data.customers} go={() => everyone(1)} /> ({pct(data.customers, data.leads)}%) have bought from us,{' '}
              <Num v={data.never} go={() => everyone(2)} /> never did.
            </>
          ),
        },
        ...(last
          ? [
              {
                tone: (pct(last.customers, last.leads) >= pct(data.customers, data.leads) ? 'good' : 'warn') as Point['tone'],
                text: (
                  <>
                    Leads that came in {monthName(last.m)}: <Num v={last.leads} go={() => month(last, 0)} />, of whom <Num v={last.customers} go={() => month(last, 1)} /> ({pct(last.customers, last.leads)}%)
                    have bought so far.
                  </>
                ),
              },
            ]
          : []),
      ]
    : []

  const exportCsv = () => {
    if (!data) return
    const out: unknown[][] = [['Source', 'Leads', 'Customers', 'Conversion %']]
    for (const s of data.sources) out.push([s.name, s.leads, s.customers, pct(s.customers, s.leads)])
    downloadCsv(out, 'leads-to-customers')
  }

  const num = (v: number, go: () => void) =>
    v ? (
      <span className="mg-num" onClick={go}>
        {n(v)}
      </span>
    ) : (
      '0'
    )

  return (
    <>
      <PageHead title="Leads → Customers" subtitle="How many leads ever bought from us, by source and by the month they came in, and who never bought." onExport={exportCsv} actions={<ViewToggle view={view} onChange={setView} />} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : (
        <>
          {view === 'classic' && <Story title={`${n(data.leads)} leads · ${pct(data.customers, data.leads)}% became customers`} points={points} />}

          {view === 'beta' ? (
            (() => {
              const conv = pct(data.customers, data.leads)
              const full = data.months.filter((m) => m.m < data.today.slice(0, 7))
              const lastM = full.at(-1)
              const prevM = full.at(-2)
              const health: Health = conv >= 70 ? 'good' : conv >= 40 ? 'warn' : 'bad'
              return (
                <>
                  <CeoHead
                    eyebrow="Leads → Customers"
                    sentence={
                      <>
                        Of <b>{n(data.leads)}</b> leads, <b>{n(data.customers)}</b> ({conv}%) have bought from us. <b>{n(data.never)}</b> never did.
                      </>
                    }
                    health={health}
                    why={lastM ? `Leads from ${monthName(lastM.m)}: ${n(lastM.leads)}, ${pct(lastM.customers, lastM.leads)}% have bought so far.` : ''}
                  />
                  <CeoTiles
                    tiles={[
                      { label: 'Leads', value: n(data.leads), onClick: () => everyone(0) },
                      { label: 'Became customers', value: `${conv}%`, sub: n(data.customers), onClick: () => everyone(1) },
                      ...(lastM
                        ? [
                            { label: `Leads in ${monthName(lastM.m)}`, value: n(lastM.leads), delta: prevM ? change(lastM.leads, prevM.leads) : null, sub: prevM ? `${n(prevM.leads)} in ${monthName(prevM.m)}` : undefined, onClick: () => month(lastM, 0) },
                            { label: `${monthName(lastM.m)} leads who bought`, value: `${pct(lastM.customers, lastM.leads)}%`, sub: `${n(lastM.customers)} of ${n(lastM.leads)}`, onClick: () => month(lastM, 1) },
                          ]
                        : []),
                      { label: 'Never bought', value: n(data.never), upIsGood: false, sub: 'the next people to sell to', onClick: () => everyone(2) },
                    ]}
                  />
                  <CeoBlock title="What to do now">
                  <CeoActions
                    actions={[
                      { text: <>leads have never bought anything. Start a welcome offer for them.</>, count: data.never, go: () => everyone(2), tone: 'bad', earn: earn(data.never, prices.ss, 10, 'Sampann Sadhana') },
                      ...(lastM ? [{ text: <>leads came in {monthName(lastM.m)} and have not bought yet. Call them while they are warm.</>, count: lastM.leads - lastM.customers, go: () => month(lastM, 0), tone: 'bad' as const, earn: earn(lastM.leads - lastM.customers, prices.ss, 10, 'Sampann Sadhana') }] : []),
                      ...[...data.sources]
                        .sort((a, b) => b.leads - b.customers - (a.leads - a.customers))
                        .slice(0, 3)
                        .map((s) => ({ text: <>leads from {s.name} have not bought yet. Follow up with them.</>, count: s.leads - s.customers, go: () => source(s, 0), earn: earn(s.leads - s.customers, prices.ss, 10, 'Sampann Sadhana') })),
                      ...(() => {
                        const best = data.sources.filter((s) => s.leads >= 100).sort((a, b) => b.customers / b.leads - a.customers / a.leads)[0]
                        return best ? [{ text: <>leads from {best.name} buy the most ({pct(best.customers, best.leads)}%). Spend more on getting leads there.</>, count: best.leads, go: () => source(best, 1), tone: 'good' as const }] : []
                      })(),
                    ]}
                  />
                  </CeoBlock>
                  <CeoBlock title="Leads by the month they came in">
                    <Bars
                      legend={[
                        { name: 'Bought', color: C.e1 },
                        { name: 'Not yet', color: C.muted },
                      ]}
                      bars={data.months.map((m) => ({
                        label: monthName(m.m),
                        tip: `${monthName(m.m)}\n${n(m.leads)} leads\n${n(m.customers)} bought (${pct(m.customers, m.leads)}%)\nClick for the list`,
                        onClick: () => month(m, 0),
                        parts: [
                          { value: m.customers, color: C.e1, name: 'Bought' },
                          { value: m.leads - m.customers, color: C.muted, name: 'Not yet' },
                        ],
                      }))}
                    />
                  </CeoBlock>
                  <CeoNumbers
                    groups={[
                      {
                        title: 'By source',
                        rows: data.sources.map((s) => ({ v: s.leads, label: `${s.name} · ${n(s.customers)} bought (${pct(s.customers, s.leads)}%)`, go: () => source(s, 0) })),
                      },
                      {
                        title: 'By month',
                        rows: [...data.months].reverse().slice(0, 12).map((m) => ({ v: m.leads, label: `${monthName(m.m)} · ${n(m.customers)} bought (${pct(m.customers, m.leads)}%)`, go: () => month(m, 0) })),
                      },
                    ]}
                  />
                </>
              )
            })()
          ) : (
            <>

          <div className="stat-grid">
            <StatCard icon={Users} tone="brand" value={n(data.leads)} label="Leads" hint="not archived" onClick={() => everyone(0)} />
            <StatCard icon={UserCheck} tone="success" value={n(data.customers)} label="Became customers" hint={`${pct(data.customers, data.leads)}%`} onClick={() => everyone(1)} />
            <StatCard className="mg-stat-left" icon={UserX} tone="danger" value={n(data.never)} label="Never bought" hint="the next people to sell to" onClick={() => everyone(2)} />
          </div>

          <div className="mg-grid-2">
            <Panel title="By source" hint="Click a number for the people">
              <div className="table-wrap">
                <table className="table mg-table">
                  <thead>
                    <tr>
                      <th>Source</th>
                      <th className="num">Leads</th>
                      <th className="num">Customers</th>
                      <th className="num">Conversion</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.sources.map((s) => (
                      <tr key={s.id ?? 'none'}>
                        <td>{s.name}</td>
                        <td className="num">{num(s.leads, () => source(s, 0))}</td>
                        <td className="num">{num(s.customers, () => source(s, 1))}</td>
                        <td className="num">{pct(s.customers, s.leads)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>

            <Panel title="Leads by the month they came in" hint="Last 12 months. Green = have bought since, grey = not yet. Click a bar for the people">
              <Bars
                legend={[
                  { name: 'Bought', color: C.e1 },
                  { name: 'Not yet', color: C.muted },
                ]}
                bars={data.months.map((m) => ({
                  label: monthName(m.m),
                  tip: `${monthName(m.m)}\n${n(m.leads)} leads\n${n(m.customers)} bought (${pct(m.customers, m.leads)}%)\nClick for the list`,
                  onClick: () => month(m, 0),
                  parts: [
                    { value: m.customers, color: C.e1, name: 'Bought' },
                    { value: m.leads - m.customers, color: C.muted, name: 'Not yet' },
                  ],
                }))}
              />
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
