import { useMemo } from 'react'
import { PageHead, Paged } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, change, monthName, n, Num, Panel, pct, pk, rs, Story, usePeople, useRpc, type Point } from './parts'
import { CeoActions, CeoBlock, CeoHead, CeoNumbers, CeoTiles, useReportView, ViewToggle, type Health } from './ceo'

/** Leads → Students: by the month we first saw a lead (added, or their first purchase if earlier):
 *  how many became paying students, how many in 30 days, how many only took free courses, how many nothing yet. */

type Month = { m: string; leads: number; paid: number; paid30: number; free: number; none: number; revenue: number }
type Seg = 'leads' | 'paid' | 'paid30' | 'free' | 'none'
const SEG: Record<Seg, string> = { leads: 'leads', paid: 'became paying customers', paid30: 'paid within 30 days', free: 'only free courses (₹0)', none: 'nothing yet' }

export function LeadsPage() {
  const [view, setView] = useReportView()
  const { data, error } = useRpc<Month[]>('pk_leads', {}, [])
  const people = usePeople()
  const months = useMemo(() => data ?? [], [data])
  const open = (m: string, s: Seg) => people.open(pk(`${m === 'all' ? 'All leads' : `Leads of ${monthName(m)}`}: ${SEG[s]}`, 'leads', m, s, s === 'paid' || s === 'paid30' ? 'First paid' : 'First seen'))
  const tot = months.reduce((t, x) => ({ leads: t.leads + x.leads, paid: t.paid + x.paid, paid30: t.paid30 + x.paid30, free: t.free + x.free, none: t.none + x.none, revenue: t.revenue + Number(x.revenue) }), { leads: 0, paid: 0, paid30: 0, free: 0, none: 0, revenue: 0 })
  // the last full month (this month's leads have had no time yet)
  const full = months.length > 1 ? months[months.length - 2] : months[0]
  const before = months.length > 2 ? months[months.length - 3] : null

  const points = useMemo<Point[]>(() => {
    if (!months.length) return []
    return [
      { tone: 'info', text: <><Num v={tot.leads} go={() => open('all', 'leads')} /> leads so far; <Num v={tot.paid} go={() => open('all', 'paid')} /> ({pct(tot.paid, tot.leads)}%) became paying students, bringing {rs(tot.revenue)}.</> },
      { tone: 'warn', text: <><Num v={tot.free} go={() => open('all', 'free')} /> only took free courses (₹0): the biggest list to sell to.</> },
      { tone: 'flat', text: <><Num v={tot.none} go={() => open('all', 'none')} /> have no course at all yet.</> },
      ...(full ? [{ tone: (before && pct(full.paid30, full.leads) < pct(before.paid30, before.leads) ? 'bad' : 'good') as Point['tone'], text: <>Of {monthName(full.m)}&apos;s {n(full.leads)} leads, <Num v={full.paid30} go={() => open(full.m, 'paid30')} /> ({pct(full.paid30, full.leads)}%) paid within 30 days{before ? <> ({pct(before.paid30, before.leads)}% in {monthName(before.m)})</> : null}.</> }] : []),
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  const exportCsv = () => downloadCsv([['Month first seen', 'Leads', 'Became paying', '%', 'Paid within 30 days', 'Only free courses', 'Nothing yet', 'Revenue'], ...months.map((x) => [x.m, x.leads, x.paid, pct(x.paid, x.leads), x.paid30, x.free, x.none, x.revenue])], 'leads-to-students')

  const chart = (
    <Bars
      legend={[
        { name: 'Paying customers', color: C.good },
        { name: 'Only free', color: C.amber },
        { name: 'Nothing yet', color: C.muted },
      ]}
      bars={months.slice(-12).map((x) => ({
        label: monthName(x.m),
        parts: [
          { name: 'Paying customers', value: x.paid, color: C.good },
          { name: 'Only free', value: x.free, color: C.amber },
          { name: 'Nothing yet', value: x.none, color: C.muted },
        ],
        onClick: () => open(x.m, 'leads'),
      }))}
    />
  )
  const r = full ? pct(full.paid30, full.leads) : 0
  const rb = before ? pct(before.paid30, before.leads) : r
  const health: Health = r >= rb ? 'good' : r >= rb * 0.7 ? 'warn' : 'bad'

  return (
    <>
      <PageHead title="Leads → Customers" subtitle="How many leads became paying customers, how fast, and who only took free courses." onExport={months.length ? exportCsv : undefined} actions={<ViewToggle view={view} onChange={setView} />} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        !error && <div className="card empty">Loading…</div>
      ) : !months.length ? (
        <div className="card empty">No leads yet.</div>
      ) : view === 'beta' ? (
        <>
          <CeoHead
            eyebrow="Leads → Customers"
            sentence={
              <>
                <b>{pct(tot.paid, tot.leads)}%</b> of {n(tot.leads)} leads became paying students. <b>{n(tot.free)}</b> took only free courses.
              </>
            }
            health={health}
            why={full ? `${monthName(full.m)}: ${r}% paid within 30 days${before ? `, ${rb}% the month before` : ''}.` : ''}
          />
          <CeoTiles
            tiles={[
              { label: 'Leads', value: n(tot.leads), onClick: () => open('all', 'leads') },
              { label: 'Paying customers', value: n(tot.paid), sub: `${pct(tot.paid, tot.leads)}% of leads`, onClick: () => open('all', 'paid') },
              ...(full ? [{ label: `Paid in 30 days, ${monthName(full.m)}`, value: `${r}%`, delta: before ? change(r, rb) : null, sub: `${n(full.paid30)} of ${n(full.leads)}`, onClick: () => open(full.m, 'paid30') }] : []),
              { label: 'Only free courses', value: n(tot.free), upIsGood: false, onClick: () => open('all', 'free') },
              { label: 'Money from them', value: rs(tot.revenue) },
            ]}
          />
          <CeoBlock title="What to do now">
            <CeoActions
              actions={[
                { text: <>took only free courses. Offer them a paid one.</>, count: tot.free, go: () => open('all', 'free'), tone: 'warn' },
                ...(full ? [{ text: <>leads of {monthName(full.m)} took only a free course. Call them while they are warm.</>, count: full.free, go: () => open(full.m, 'free'), tone: 'bad' as Health }] : []),
                { text: <>leads have no course at all. Invite them to the free webinar.</>, count: tot.none, go: () => open('all', 'none'), tone: 'warn' },
              ]}
            />
          </CeoBlock>
          <CeoBlock title="Leads by month: what became of them">{chart}</CeoBlock>
          <CeoNumbers
            groups={[
              { title: 'All leads', rows: (['leads', 'paid', 'paid30', 'free', 'none'] as Seg[]).map((s) => ({ v: tot[s], label: SEG[s], go: () => open('all', s) })) },
              ...(full ? [{ title: monthName(full.m), rows: (['leads', 'paid', 'paid30', 'free', 'none'] as Seg[]).map((s) => ({ v: full[s], label: SEG[s], go: () => open(full.m, s) })) }] : []),
            ]}
          />
        </>
      ) : (
        <>
          <Story title={`${n(tot.leads)} leads, ${n(tot.paid)} paying customers (${pct(tot.paid, tot.leads)}%)`} points={points} />
          <Panel title="Leads by month: what became of them" hint="By the month we first saw them. Click a bar for the leads.">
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
                          <th>Month first seen</th>
                          <th className="num">Leads</th>
                          <th className="num">Became paying</th>
                          <th className="num">%</th>
                          <th className="num">Paid within 30 days</th>
                          <th className="num">Only free courses</th>
                          <th className="num">Nothing yet</th>
                          <th className="num">Revenue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((x) => (
                          <tr key={x.m}>
                            <td>
                              <b>{monthName(x.m)}</b>
                            </td>
                            {(['leads', 'paid'] as Seg[]).map((s) => (
                              <td key={s} className="num">
                                <Num v={x[s]} go={() => open(x.m, s)} />
                              </td>
                            ))}
                            <td className="num">{pct(x.paid, x.leads)}%</td>
                            {(['paid30', 'free', 'none'] as Seg[]).map((s) => (
                              <td key={s} className="num">
                                <Num v={x[s]} go={() => open(x.m, s)} />
                              </td>
                            ))}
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
          <div className="muted small" style={{ marginTop: 10 }}>
            A lead is counted in the month we first saw them: the day they were added, or their first purchase if that was earlier (many leads came in with the TagMango import).
          </div>
        </>
      )}
      {people.modal}
    </>
  )
}
