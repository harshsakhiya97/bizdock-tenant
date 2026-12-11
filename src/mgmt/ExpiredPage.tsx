import { CalendarClock, CalendarX2, UserCheck, Wallet } from 'lucide-react'
import { PageHead } from '@/components/ui'
import { earn, usePrices, CeoActions, CeoBlock, CeoNumbers, CeoHead, CeoTiles, ViewToggle, useReportView, type Health } from './ceo'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, monthName, n, Num, Panel, pct, rs, StatCard, Story, usePeople, useRpc, type Ask, type Point } from './parts'

type ProgKey = 'ss6' | 'ss1' | 'maa' | 'ic'
type Prog = { prog: ProgKey; total: number; active: number; later: number; ending30: number; ending90: number; ending180: number; ended: number; came_back: number; not_back: number; renewed: number }
type Data = { today: string; programs: Prog[]; months: ({ m: string } & Record<ProgKey, number>)[] }

const PROG: Record<ProgKey, { name: string; color: string }> = {
  ss6: { name: 'Sampann Sadhana 6-month', color: C.e6 },
  ss1: { name: 'Sampann Sadhana 1-year', color: C.e1 },
  maa: { name: 'MAA', color: C.maa },
  ic: { name: 'Inner Circle', color: C.ic },
}
const ORDER: ProgKey[] = ['ss6', 'ss1', 'maa', 'ic']

/** Expired & Renewals (Amiett, CEO view): for Sampann Sadhana 6-month / 1-year, MAA and Inner Circle: who is active, who ends soon, who ended and whether they came back. */
export function ExpiredPage() {
  const { data, error } = useRpc<Data>('mgmt_renewals', {}, [])
  const [view, setView] = useReportView()
  const prices = usePrices()
  const xr = useRpc<{ risk: Record<ProgKey, { r30: number; r90: number }>; trend: { m: string; prog: 'ss' | 'maa' | 'ic'; n: number; ok: number }[] }>('mgmt_x_renewals', {}, [])
  // money we can earn if the memberships ending soon renew (at their last price)
  const risk = (k: ProgKey, b: 'r30' | 'r90') =>
    people.open({ title: `${PROG[k].name} · can earn from renewals: membership ends in the next ${b === 'r30' ? '30 days' : '3 months'}`, kind: 'rv', a: k, b, dateLabel: 'Ends' })
  const riskAll = (b: 'r30' | 'r90') =>
    xr.data &&
    people.openAt(
      ORDER.map((k) => ({ title: `${PROG[k].name} · can earn from renewals: membership ends in the next ${b === 'r30' ? '30 days' : '3 months'}`, kind: 'rv', a: k, b, dateLabel: 'Ends', tab: PROG[k].name })),
      Math.max(ORDER.findIndex((k) => Number(xr.data!.risk[k]?.[b] ?? 0) > 0), 0),
    )
  const riskSum = (b: 'r30' | 'r90') => (xr.data ? ORDER.reduce((s, k) => s + Number(xr.data!.risk[k]?.[b] ?? 0), 0) : 0)
  // renewal rate by month: Sampann Sadhana editions (came back), MAA / Inner Circle (renewed after the first 12 months)
  const TREND = [
    { k: 'ss', name: 'Sampann Sadhana editions' },
    { k: 'maa', name: 'MAA' },
    { k: 'ic', name: 'Inner Circle' },
  ] as const
  const trendMonths = xr.data ? [...new Set(xr.data.trend.map((t) => t.m))].sort().reverse() : []
  const trendCell = (m: string, k: 'ss' | 'maa' | 'ic') => xr.data?.trend.find((t) => t.m === m && t.prog === k)
  const trendOpen = (m: string, k: 'ss' | 'maa' | 'ic', name: string, at: number) => {
    const c = trendCell(m, k)
    people.openAt(
      [
        { title: `${name} · ${monthName(m)} · renewed / came back`, kind: 'rx', a: k, b: 'ok', from: `${m}-01`, dateLabel: 'Month', tab: 'Renewed', count: c?.ok },
        { title: `${name} · ${monthName(m)} · did not renew`, kind: 'rx', a: k, b: 'no', from: `${m}-01`, dateLabel: 'Month', tab: 'Did not', count: c ? c.n - c.ok : undefined },
      ],
      at,
    )
  }
  const people = usePeople()
  const thisM = data?.today.slice(0, 7) ?? ''
  const progs = data?.programs ?? []
  const sum = (k: keyof Omit<Prog, 'prog'>) => progs.reduce((s, p) => s + p[k], 0)
  // Sampann Sadhana editions: someone can come back after an edition ends; MAA / Inner Circle: an ended membership was not renewed
  const canComeBack = (p: ProgKey) => p === 'ss6' || p === 'ss1'

  const ask = (p: ProgKey, b: string, title: string, tab?: string, count?: number): Ask => ({ title: `${PROG[p].name} · ${title}`, kind: 'renew', a: p, b, dateLabel: 'Ends', tab, count })
  const ending = (p: Prog, at: number) =>
    people.openAt([ask(p.prog, 'ending30', 'End in the next 30 days', 'Next 30 days', p.ending30), ask(p.prog, 'ending90', 'End in the next 3 months', 'Next 3 months', p.ending90), ask(p.prog, 'ending180', 'End in the next 6 months', 'Next 6 months', p.ending180)], at)
  const ended = (p: Prog, at: number) =>
    people.openAt(
      canComeBack(p.prog)
        ? [ask(p.prog, 'ended', 'Ended', 'All ended', p.ended), ask(p.prog, 'came_back', 'Ended, came back', 'Came back', p.came_back), ask(p.prog, 'not_back', 'Ended, not back', 'Not back', p.not_back)]
        : [ask(p.prog, 'ended', 'Ended, not renewed', 'Ended', p.ended)],
      at,
    )
  const active = (p: Prog) => people.openAt([ask(p.prog, 'active', 'Active now', 'Active', p.active), ask(p.prog, 'renewed', 'Renewed', 'Renewed', p.renewed)], 0)
  // a card: the same list for each of the four, with switch buttons
  const across = (b: 'active' | 'ending30' | 'ending90' | 'ending180' | 'not_back', title: string) => {
    const views = ORDER.map((k) => progs.find((p) => p.prog === k))
      .filter((p): p is Prog => !!p)
      .map((p) => ask(p.prog, b, title, PROG[p.prog].name, p[b]))
    people.openAt(views, Math.max(views.findIndex((v) => (v.count ?? 0) > 0), 0))
  }
  // a month across the four: switch buttons
  const month = (m: string) => {
    const row = data?.months.find((x) => x.m === m)
    people.openAt(
      ORDER.map((p) => ({ ...ask(p, 'month', `${m > thisM ? 'Ending' : m === thisM ? 'Ending / ended' : 'Ended'} in ${monthName(m)}`, PROG[p].name, row?.[p]), from: `${m}-01` })),
      Math.max(ORDER.findIndex((p) => (row?.[p] ?? 0) > 0), 0),
    )
  }

  const points: Point[] = data
    ? [
        {
          tone: 'warn',
          text: (
            <>
              <Num v={sum('ending30')} go={() => across('ending30', 'End in the next 30 days')} /> memberships end in the next 30 days and <Num v={sum('ending90')} go={() => across('ending90', 'End in the next 3 months')} /> in the next 3 months:{' '}
              {ORDER.map((k) => progs.find((p) => p.prog === k))
                .filter((p): p is Prog => !!p && p.ending90 > 0)
                .map((p, i) => (
                  <span key={p.prog}>
                    {i ? ', ' : ''}
                    {PROG[p.prog].name} <Num v={p.ending90} go={() => ending(p, 1)} />
                  </span>
                ))}
              . Reach them before the date.
            </>
          ),
        },
        {
          tone: 'bad',
          text: (
            <>
              <Num v={sum('not_back')} go={() => across('not_back', "Ended, didn't come back / renew")} /> people&apos;s membership ended and they did not come back / renew:{' '}
              {progs
                .filter((p) => p.not_back)
                .map((p, i) => (
                  <span key={p.prog}>
                    {i ? ', ' : ''}
                    {PROG[p.prog].name} <Num v={p.not_back} go={() => ended(p, canComeBack(p.prog) ? 2 : 0)} />
                  </span>
                ))}
              . They already paid once, so they are the easiest people to win back.
            </>
          ),
        },
        ...progs
          .filter((p) => canComeBack(p.prog) && p.ended)
          .map<Point>((p) => ({
            tone: pct(p.came_back, p.ended) >= 50 ? 'good' : 'warn',
            text: (
              <>
                {PROG[p.prog].name}: of <Num v={p.ended} go={() => ended(p, 0)} /> ended, <Num v={p.came_back} go={() => ended(p, 1)} /> ({pct(p.came_back, p.ended)}%) came back for another batch or edition.
              </>
            ),
          })),
      ]
    : []

  const exportCsv = () => {
    const out: unknown[][] = [['Membership', 'Active now', 'End in 30 days', 'End in 3 months', 'End in 6 months', 'Ended', 'Came back', 'Not back / not renewed', 'Renewed (ever)']]
    for (const p of progs) out.push([PROG[p.prog].name, p.active, p.ending30, p.ending90, p.ending180, p.ended, canComeBack(p.prog) ? p.came_back : '', p.not_back, p.renewed])
    downloadCsv(out, 'expired-and-renewals')
  }

  const num = (value: number, go: () => void, cls = '', money = false) =>
    value ? (
      <span className={`mg-num ${cls}`} onClick={go}>
        {money ? rs(value) : n(value)}
      </span>
    ) : (
      <span className="muted">0</span>
    )

  return (
    <>
      <PageHead title="Expired & Renewals" subtitle="Sampann Sadhana 6-month and 1-year, MAA and Inner Circle: who is active, whose membership ends soon, and who ended and didn't come back." onExport={exportCsv} actions={<ViewToggle view={view} onChange={setView} />} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : (
        <>
          {view === 'classic' && <Story title={`${n(sum('ending30'))} ending in 30 days · ${n(sum('not_back'))} to win back`} points={points} />}

          {view === 'beta' ? (
            (() => {
              const progsIn = ORDER.map((k) => progs.find((p) => p.prog === k)).filter((p): p is Prog => !!p)
              const lastTrend = (k: 'ss' | 'maa' | 'ic') => {
                const rows = (xr.data?.trend ?? []).filter((t) => t.prog === k && t.m < thisM).slice(-3)
                const nAll = rows.reduce((s, t) => s + t.n, 0)
                return nAll ? pct(rows.reduce((s, t) => s + t.ok, 0), nAll) : null
              }
              const maaRate = lastTrend('maa')
              const health: Health = maaRate == null ? 'warn' : maaRate >= 40 ? 'good' : maaRate >= 25 ? 'warn' : 'bad'
              return (
                <>
                  <CeoHead
                    eyebrow="Expired & Renewals · today"
                    sentence={
                      <>
                        <b>{n(sum('ending30'))}</b> memberships end in the next 30 days. If they all renew, that is <b>{rs(riskSum('r30'))}</b>. <b>{n(sum('not_back'))}</b> people already ended and did not come back.
                      </>
                    }
                    health={health}
                    why={maaRate == null ? 'Not enough renewals yet to judge.' : `In the last 3 months ${maaRate}% of MAA members renewed after their first year.`}
                  />
                  <CeoTiles
                    tiles={[
                      { label: 'Active memberships', value: n(sum('active')), sub: 'all four together', onClick: () => across('active', 'Active now') },
                      { label: 'End in 30 days', value: n(sum('ending30')), sub: `${n(sum('ending90'))} in 3 months`, onClick: () => across('ending30', 'End in the next 30 days') },
                      { label: 'Can earn from renewals, 30 days', value: rs(riskSum('r30')), sub: `${rs(riskSum('r90'))} in 3 months`, onClick: () => riskAll('r30') },
                      { label: 'Came back after ending', value: `${pct(sum('came_back'), sum('ended'))}%`, sub: `${n(sum('came_back'))} of ${n(sum('ended'))} who ended` },
                      { label: "Ended, didn't come back", value: n(sum('not_back')), upIsGood: false, sub: 'the easiest people to win back', onClick: () => across('not_back', "Ended, didn't come back / renew") },
                    ]}
                  />
                  <CeoBlock title="What to do now">
                  <CeoActions
                    actions={[
                      ...progsIn.map((p) => ({ text: <>{PROG[p.prog].name}: membership ends in the next 30 days. Ask them to renew.</>, count: p.ending30, go: () => ending(p, 0), tone: 'bad' as const, earn: xr.data && Number(xr.data.risk[p.prog]?.r30 ?? 0) ? { rs: Number(xr.data.risk[p.prog]?.r30 ?? 0), how: 'if they all renew at their last price' } : undefined })),
                      ...progsIn.map((p) => ({ text: <>{PROG[p.prog].name}: ended and did not come back. Win them back.</>, count: p.not_back, go: () => ended(p, canComeBack(p.prog) ? 2 : 0), earn: p.prog === 'maa' || p.prog === 'ic' ? earn(p.not_back, prices[p.prog], 10, 'again') : undefined })),
                    ]}
                  />
                  </CeoBlock>
                  <CeoBlock title="Memberships ending, month by month">
                    <Bars
                      legend={ORDER.map((k) => ({ name: PROG[k].name, color: PROG[k].color }))}
                      bars={data.months.map((m) => ({
                        label: monthName(m.m),
                        note: m.m > thisM ? 'coming' : m.m === thisM ? 'now' : undefined,
                        tip: `${monthName(m.m)}\n${ORDER.map((k) => `${PROG[k].name} ${n(m[k])}`).join('\n')}\nClick for the list`,
                        onClick: () => month(m.m),
                        parts: ORDER.map((k) => ({ value: m[k], color: PROG[k].color, name: PROG[k].name })),
                      }))}
                    />
                  </CeoBlock>
                  <CeoNumbers
                    groups={progsIn.map((p) => ({
                      title: PROG[p.prog].name,
                      rows: [
                        { v: p.active, label: 'active now', go: () => active(p) },
                        { v: p.ending30, label: 'end in 30 days', go: () => ending(p, 0) },
                        { v: p.ending90, label: 'end in 3 months', go: () => ending(p, 1) },
                        { v: p.ending180, label: 'end in 6 months', go: () => ending(p, 2) },
                        !!xr.data && { v: Number(xr.data!.risk[p.prog]?.r30 ?? 0), money: true, label: 'can earn from renewals, 30 days', go: () => risk(p.prog, 'r30') },
                        !!xr.data && { v: Number(xr.data!.risk[p.prog]?.r90 ?? 0), money: true, label: 'can earn from renewals, 3 months', go: () => risk(p.prog, 'r90') },
                        { v: p.ended, label: canComeBack(p.prog) ? 'ended' : 'ended without renewing', go: () => ended(p, 0) },
                        canComeBack(p.prog) && { v: p.came_back, label: `came back (${pct(p.came_back, p.ended)}%)`, go: () => ended(p, 1) },
                        canComeBack(p.prog) && { v: p.not_back, label: 'did not come back', go: () => ended(p, 2) },
                      ],
                    }))}
                  />
                </>
              )
            })()
          ) : (
            <>

          <div className="stat-grid">
            <StatCard icon={UserCheck} tone="success" value={n(sum('active'))} label="Active memberships" hint="all four together" onClick={() => across('active', 'Active now')} />
            <StatCard icon={CalendarClock} tone="warning" value={n(sum('ending30'))} label="End in the next 30 days" onClick={() => across('ending30', 'End in the next 30 days')} />
            <StatCard icon={CalendarClock} tone="warning" value={n(sum('ending90'))} label="End in the next 3 months" onClick={() => across('ending90', 'End in the next 3 months')} />
            <StatCard icon={CalendarClock} tone="orange" value={n(sum('ending180'))} label="End in the next 6 months" onClick={() => across('ending180', 'End in the next 6 months')} />
            {xr.data && <StatCard icon={Wallet} tone="warning" value={rs(riskSum('r30'))} label="Can earn from renewals: next 30 days" hint="if everyone whose membership ends renews at their last price" onClick={() => riskAll('r30')} />}
            {xr.data && <StatCard icon={Wallet} tone="orange" value={rs(riskSum('r90'))} label="Can earn from renewals: next 3 months" hint="if everyone whose membership ends renews at their last price" onClick={() => riskAll('r90')} />}
            <StatCard className="mg-stat-left" icon={CalendarX2} tone="danger" value={n(sum('not_back'))} label="Ended, didn't come back" hint="win them back" onClick={() => across('not_back', "Ended, didn't come back / renew")} />
          </div>

          <div style={{ marginTop: 16 }}>
            <Panel title="By membership" hint="Click a number for the people">
              <div className="table-wrap">
                <table className="table mg-table">
                  <thead>
                    <tr>
                      <th>Membership</th>
                      <th className="num">Active now</th>
                      <th className="num">End in 30 days</th>
                      <th className="num">End in 3 months</th>
                      <th className="num">End in 6 months</th>
                      <th className="num">Ended</th>
                      <th className="num">Came back</th>
                      <th className="num">Didn&apos;t come back / renew</th>
                      <th className="num">Can earn from renewals: 30 days</th>
                      <th className="num">Can earn from renewals: 3 months</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ORDER.map((k) => progs.find((p) => p.prog === k))
                      .filter((p): p is Prog => !!p)
                      .map((p) => (
                        <tr key={p.prog}>
                          <td>
                            <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: PROG[p.prog].color, marginRight: 8 }} />
                            <b>{PROG[p.prog].name}</b>
                          </td>
                          <td className="num">{num(p.active, () => active(p))}</td>
                          <td className="num">{num(p.ending30, () => ending(p, 0))}</td>
                          <td className="num">{num(p.ending90, () => ending(p, 1))}</td>
                          <td className="num">{num(p.ending180, () => ending(p, 2))}</td>
                          <td className="num">{num(p.ended, () => ended(p, 0))}</td>
                          <td className="num">{canComeBack(p.prog) ? <>{num(p.came_back, () => ended(p, 1))} {p.ended ? <span className="muted small">{pct(p.came_back, p.ended)}%</span> : null}</> : <span className="muted small">-</span>}</td>
                          <td className="num">{num(p.not_back, () => ended(p, canComeBack(p.prog) ? 2 : 0), 'text-danger')}</td>
                          <td className="num">{xr.data ? num(Number(xr.data.risk[p.prog]?.r30 ?? 0), () => risk(p.prog, 'r30'), '', true) : '-'}</td>
                          <td className="num">{xr.data ? num(Number(xr.data.risk[p.prog]?.r90 ?? 0), () => risk(p.prog, 'r90'), '', true) : '-'}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              <div className="muted small" style={{ marginTop: 8 }}>
                Sampann Sadhana: "came back" = bought a batch or another edition again. MAA / Inner Circle: renewing extends the membership, so an ended one was not renewed.
              </div>
            </Panel>
          </div>

          <div style={{ marginTop: 16 }}>
            <Panel title="Month by month" hint="Last 6 months: ended · this and the next 6 months: ending. Click a bar for the people">
              <Bars
                legend={ORDER.map((k) => ({ name: PROG[k].name, color: PROG[k].color }))}
                bars={data.months.map((m) => ({
                  label: monthName(m.m),
                  note: m.m > thisM ? 'coming' : m.m === thisM ? 'now' : undefined,
                  tip: `${monthName(m.m)}\n${ORDER.map((k) => `${PROG[k].name} ${n(m[k])}`).join('\n')}\nClick for the list`,
                  onClick: () => month(m.m),
                  parts: ORDER.map((k) => ({ value: m[k], color: PROG[k].color, name: PROG[k].name })),
                }))}
              />
            </Panel>
          </div>

          {trendMonths.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <Panel title="Renewal rate, month by month" hint="Of the memberships that reached their end that month, how many renewed or came back. MAA / Inner Circle: the first 12 months. Click for the people">
                <div className="table-wrap">
                  <table className="table mg-table">
                    <thead>
                      <tr>
                        <th>Month</th>
                        {TREND.map((t) => (
                          <th key={t.k} className="num">
                            {t.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {trendMonths.map((m) => (
                        <tr key={m}>
                          <td>{monthName(m)}</td>
                          {TREND.map((t) => {
                            const c = trendCell(m, t.k)
                            return (
                              <td key={t.k} className="num">
                                {c ? (
                                  <>
                                    <span className="mg-num" onClick={() => trendOpen(m, t.k, t.name, 0)}>
                                      {n(c.ok)}
                                    </span>{' '}
                                    of {n(c.n)}{' '}
                                    <b className={pct(c.ok, c.n) >= 50 ? 'text-success' : 'text-danger'}>{pct(c.ok, c.n)}%</b>
                                  </>
                                ) : (
                                  <span className="muted">-</span>
                                )}
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          )}
            </>
          )}
        </>
      )}
      {people.modal}
    </>
  )
}
