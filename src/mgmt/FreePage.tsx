import { useMemo } from 'react'
import { PageHead, Paged } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, monthName, n, Num, Panel, pct, pk, rs, Story, usePeople, useRpc, type Point } from './parts'
import { CeoActions, CeoBlock, CeoHead, CeoNumbers, CeoTiles, useReportView, ViewToggle, type Health } from './ceo'

/** Free → Paid: everyone whose first course with us was free (₹0): how many paid for something later, how fast,
 *  which free course brought the payers, and what they paid for first. */

type Data = {
  all: number
  paid: number
  paid30: number
  paid90: number
  never: number
  revenue: number
  median_days: number | null
  months: { m: string; all: number; paid: number; paid30: number; revenue: number }[]
  by_free: { name: string; all: number; paid: number }[]
  first_paid: { name: string; count: number }[]
}
type Seg = 'all' | 'paid' | 'paid30' | 'paid90' | 'never'
const SEG: Record<Seg, string> = { all: 'came in free', paid: 'paid for something later', paid30: 'paid within 30 days', paid90: 'paid within 90 days', never: 'never paid' }

export function FreePage() {
  const [view, setView] = useReportView()
  const { data: d, error } = useRpc<Data>('pk_free', {}, [])
  const people = usePeople()
  const open = (m: string, b: string, title: string) => people.open(pk(`${m === 'all' ? 'Free → Paid' : `Came in free in ${monthName(m)}`}: ${title}`, 'free', m, b, b === 'all' || b === 'never' || b.startsWith('via:') ? 'Came in' : 'First paid'))
  const seg = (m: string, s: Seg) => open(m, s, SEG[s])
  const best = useMemo(() => [...(d?.by_free ?? [])].filter((x) => x.all >= 30).sort((a, b) => b.paid / b.all - a.paid / a.all)[0], [d])

  const points = useMemo<Point[]>(() => {
    if (!d) return []
    const out: Point[] = [
      { tone: 'info', text: <><Num v={d.all} go={() => seg('all', 'all')} /> people came to us first through a free course (₹0).</> },
      { tone: pct(d.paid, d.all) >= 5 ? 'good' : 'warn', text: <><Num v={d.paid} go={() => seg('all', 'paid')} /> ({pct(d.paid, d.all)}%) paid for something later, bringing {rs(d.revenue)}. Half of them took {n(d.median_days ?? 0)} days or less.</> },
      { tone: 'bad', text: <><Num v={d.never} go={() => seg('all', 'never')} /> have never paid: the biggest list to sell to.</> },
    ]
    if (best) out.push({ tone: 'good', text: <>The free course that turns into payers best: <b>{best.name}</b>, {pct(best.paid, best.all)}% of its people paid.</> })
    if (d.first_paid[0]) out.push({ tone: 'info', text: <>Their first paid course is most often <b>{d.first_paid[0].name}</b> ({n(d.first_paid[0].count)} people).</> })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, best])

  const exportCsv = () => d && downloadCsv([['Month came in', 'Came in free', 'Paid later', '%', 'Paid within 30 days', 'Revenue'], ...d.months.map((x) => [x.m, x.all, x.paid, pct(x.paid, x.all), x.paid30, x.revenue])], 'free-to-paid')

  const chart = d ? (
    <Bars
      legend={[
        { name: 'Paid later', color: C.good },
        { name: 'Not yet', color: C.muted },
      ]}
      bars={d.months.slice(-12).map((x) => ({
        label: monthName(x.m),
        parts: [
          { name: 'Paid later', value: x.paid, color: C.good },
          { name: 'Not yet', value: x.all - x.paid, color: C.muted },
        ],
        tip: `${monthName(x.m)}\n${n(x.all)} came in free\n${n(x.paid)} paid later (${pct(x.paid, x.all)}%)\n${rs(x.revenue)}`,
        onClick: () => seg(x.m, 'paid'),
      }))}
    />
  ) : null

  const lists = d && (
    <div className="mg-grid-2">
      <Panel title="Which free course they came in with" hint="And how many of its people paid later">
        <table className="table mg-table">
          <thead>
            <tr>
              <th>Free course</th>
              <th className="num">People</th>
              <th className="num">Paid later</th>
              <th className="num">%</th>
            </tr>
          </thead>
          <tbody>
            {d.by_free.map((x) => (
              <tr key={x.name}>
                <td>{x.name}</td>
                <td className="num">
                  <Num v={x.all} go={() => open('all', `via:${x.name}`, `came in with ${x.name}`)} />
                </td>
                <td className="num">{n(x.paid)}</td>
                <td className="num">{pct(x.paid, x.all)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title="The first course they paid for" hint="Of the people who paid later">
        <table className="table mg-table">
          <tbody>
            {d.first_paid.map((x) => (
              <tr key={x.name}>
                <td>{x.name}</td>
                <td className="num">
                  <Num v={x.count} go={() => open('all', `first:${x.name}`, `first paid for ${x.name}`)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  )

  const health: Health = !d ? 'warn' : pct(d.paid, d.all) >= 5 ? 'good' : pct(d.paid, d.all) >= 1 ? 'warn' : 'bad'

  return (
    <>
      <PageHead title="Free → Paid" subtitle="People whose first course was free: how many paid later, how fast, and what they bought first." onExport={d ? () => void exportCsv() : undefined} actions={<ViewToggle view={view} onChange={setView} />} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!d ? (
        !error && <div className="card empty">Loading…</div>
      ) : view === 'beta' ? (
        <>
          <CeoHead
            eyebrow="Free → Paid"
            sentence={
              <>
                Of <b>{n(d.all)}</b> people who came in free, only <b>{n(d.paid)}</b> ({pct(d.paid, d.all)}%) paid later, but they brought <b>{rs(d.revenue)}</b>.
              </>
            }
            health={health}
            why={`${n(d.never)} have never paid. Half of the payers took ${n(d.median_days ?? 0)} days or less.`}
          />
          <CeoTiles
            tiles={[
              { label: 'Came in free', value: n(d.all), onClick: () => seg('all', 'all') },
              { label: 'Paid later', value: n(d.paid), sub: `${pct(d.paid, d.all)}% · ${rs(d.revenue)}`, onClick: () => seg('all', 'paid') },
              { label: 'Within 30 days', value: n(d.paid30), sub: `${pct(d.paid30, d.paid)}% of payers`, onClick: () => seg('all', 'paid30') },
              { label: 'Never paid', value: n(d.never), upIsGood: false, onClick: () => seg('all', 'never') },
            ]}
          />
          <CeoBlock title="What to do now">
            <CeoActions
              actions={[
                { text: <>came in free and never paid. Offer them the course free people buy first{d.first_paid[0] ? <> ({d.first_paid[0].name})</> : null}.</>, count: d.never, go: () => seg('all', 'never'), tone: 'bad' },
                ...(d.months.length ? [{ text: <>came in free in {monthName(d.months[d.months.length - 1].m)}. Follow up now, while they are new.</>, count: d.months[d.months.length - 1].all - d.months[d.months.length - 1].paid, go: () => seg(d.months[d.months.length - 1].m, 'never'), tone: 'warn' as Health }] : []),
              ]}
            />
          </CeoBlock>
          <CeoBlock title="By the month they came in">{chart}</CeoBlock>
          {lists}
          <div style={{ marginTop: 16 }}>
            <CeoNumbers groups={[{ title: 'Free → Paid', rows: (['all', 'paid', 'paid30', 'paid90', 'never'] as Seg[]).map((s) => ({ v: d[s], label: SEG[s], go: () => seg('all', s) })) }, { title: 'Money', rows: [{ v: d.revenue, money: true, label: 'from people who came in free' }] }]} />
          </div>
        </>
      ) : (
        <>
          <Story title={`${n(d.all)} came in free, ${n(d.paid)} paid later (${pct(d.paid, d.all)}%)`} points={points} />
          <Panel title="By the month they came in" hint="Green: paid later. Click a bar for them.">
            {chart}
          </Panel>
          {lists}
          <div style={{ marginTop: 16 }}>
            <Panel title="Every month" hint="Click a number for the people">
              <Paged rows={[...d.months].reverse()}>
                {(rows) => (
                  <div className="table-wrap">
                    <table className="table mg-table">
                      <thead>
                        <tr>
                          <th>Month came in</th>
                          <th className="num">Came in free</th>
                          <th className="num">Paid later</th>
                          <th className="num">%</th>
                          <th className="num">Within 30 days</th>
                          <th className="num">Never paid</th>
                          <th className="num">Revenue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((x) => (
                          <tr key={x.m}>
                            <td>
                              <b>{monthName(x.m)}</b>
                            </td>
                            <td className="num">
                              <Num v={x.all} go={() => seg(x.m, 'all')} />
                            </td>
                            <td className="num">
                              <Num v={x.paid} go={() => seg(x.m, 'paid')} />
                            </td>
                            <td className="num">{pct(x.paid, x.all)}%</td>
                            <td className="num">
                              <Num v={x.paid30} go={() => seg(x.m, 'paid30')} />
                            </td>
                            <td className="num">
                              <Num v={x.all - x.paid} go={() => seg(x.m, 'never')} />
                            </td>
                            <td className="num">{rs(x.revenue)}</td>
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
