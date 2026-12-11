import { CalendarClock, CalendarX2, GraduationCap, Hourglass, IndianRupee, Repeat, UserCheck, Users, Wallet } from 'lucide-react'
import { PageHead } from '@/components/ui'
import { earn, usePrices, CeoActions, CeoBlock, CeoNumbers, CeoHead, CeoTiles, ViewToggle, useReportView, type Health } from './ceo'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, monthName, n, Num, Panel, pct, rs, ShareBar, StatCard, Story, usePeople, useRpc, type Ask, type Point } from './parts'

type Month = { m: string; joined: number; active: number; ended: number; renewed: number; billed: number; paid: number; ending: number }
type Data = {
  today: string
  total: number
  active: number
  ended: number
  renewed: number
  expiring30: number
  expiring90: number
  expiring180: number
  term_over: number
  term_over_renewed: number
  billed: number
  paid: number
  pending: number
  full: number
  part: number
  none: number
  /** nothing billed (₹0 Inner Circle course, no subscription) */
  zero?: number
  /** members whose Inner Circle term starts after today */
  starts_later?: number
  maa: number
  ss: number
  dmm: number
  other: number
  new: number
  upsell: number
  months: Month[]
}

const SOURCES = [
  { key: 'maa', name: 'Had MAA', color: C.maa },
  { key: 'ss', name: 'From Sampann Sadhana', color: C.info },
  { key: 'other', name: 'From other courses', color: C.muted },
  { key: 'new', name: 'Inner Circle was their first purchase', color: C.new },
] as const

/** Inner Circle (Amiett, CEO view): members, renewals and endings, money billed / paid / pending, where they came from, who to offer it to. */
export function IcPage() {
  const { data, error } = useRpc<Data>('mgmt_ic', {}, [])
  const [view, setView] = useReportView()
  const prices = usePrices()
  const xr = useRpc<{ a1: number; a1_rs: number; a2: number; a2_rs: number; a3: number; a3_rs: number; a4: number; a4_rs: number }>('mgmt_x_ic', {}, [])
  const AGES = [
    { k: 'a1', name: 'Joined in the last 30 days' },
    { k: 'a2', name: 'Joined 1 to 3 months ago' },
    { k: 'a3', name: 'Joined 3 to 6 months ago' },
    { k: 'a4', name: 'Joined over 6 months ago' },
  ] as const
  const people = usePeople()
  const ask = (b: string, title: string, tab?: string, count?: number, month = 'all'): Ask => ({
    title: `Inner Circle · ${month === 'all' ? '' : `${monthName(month)} · `}${title}`,
    kind: 'ic',
    a: month,
    b,
    dateLabel: 'Joined',
    tab,
    count,
  })

  const members = (at: number) =>
    data &&
    people.openAt(
      [
        ask('all', 'All members', 'All', data.total),
        ask('active', 'Active', 'Active', data.active),
        ask('renewed', 'Renewed', 'Renewed', data.renewed),
        ask('ended', 'Ended, not renewed', 'Ended', data.ended),
        ask('starts_later', 'Starts later', 'Starts later', data.starts_later ?? 0),
      ],
      at,
    )
  const money = (at: number) =>
    data &&
    people.openAt(
      [
        ask('pending', 'Payment pending', 'Pending', data.part + data.none),
        ask('full', 'Fully paid', 'Fully paid', data.full),
        ask('part', 'Partly paid', 'Partly paid', data.part),
        ask('none', 'No payment recorded', 'Nothing recorded', data.none),
        ask('zero', 'No charge (₹0)', 'No charge (₹0)', data.zero ?? 0),
      ],
      at,
    )
  const sources = (at: number) => data && people.openAt(SOURCES.map((s) => ask(s.key, s.name, s.name.replace('Inner Circle was their first purchase', 'First purchase'), data[s.key])), at)
  const ending = (at: number) =>
    data &&
    people.openAt(
      [ask('expiring30', 'End in the next 30 days', 'Next 30 days', data.expiring30), ask('expiring90', 'End in the next 3 months', 'Next 3 months', data.expiring90), ask('expiring180', 'End in the next 6 months', 'Next 6 months', data.expiring180)],
      at,
    )
  const renewal = (at: number) =>
    data && people.openAt([ask('term_over_renewed', 'Renewed after 12 months', 'Renewed', data.term_over_renewed), ask('term_over_not', 'Did not renew after 12 months', 'Not renewed', data.term_over - data.term_over_renewed)], at)

  const thisM = data?.today.slice(0, 7) ?? ''
  const shown = (data?.months ?? []).filter((m) => m.joined || m.ending)

  const points: Point[] = data
    ? [
        {
          tone: 'info',
          text: (
            <>
              <Num v={data.active} go={() => members(1)} /> active Inner Circle members today, out of <Num v={data.total} go={() => members(0)} /> who ever joined.
            </>
          ),
        },
        {
          tone: pct(data.term_over_renewed, data.term_over) >= 50 ? 'good' : 'warn',
          text: (
            <>
              Of the <Num v={data.term_over} go={() => renewal(0)} /> members whose first year is over, <Num v={data.term_over_renewed} go={() => renewal(0)} /> ({pct(data.term_over_renewed, data.term_over)}%) renewed. <Num v={data.expiring90} go={() => ending(1)} /> more end in the next 3 months.
            </>
          ),
        },
        {
          tone: data.pending ? 'bad' : 'good',
          text: (
            <>
              Billed <Num v={data.billed} money go={() => members(0)} />, paid <Num v={data.paid} money go={() => money(1)} />, and <Num v={data.pending} money go={() => money(0)} /> is still pending from <Num v={data.part + data.none} go={() => money(0)} /> members.
            </>
          ),
        },
        {
          tone: 'info',
          text: (
            <>
              For <Num v={data.new} go={() => sources(SOURCES.findIndex((x) => x.key === 'new'))} /> members ({pct(data.new, data.total)}%) Inner Circle was their first purchase; <Num v={data.maa} go={() => sources(SOURCES.findIndex((x) => x.key === 'maa'))} /> had MAA before, <Num v={data.ss} go={() => sources(SOURCES.findIndex((x) => x.key === 'ss'))} /> from Sampann Sadhana.
            </>
          ),
        },
        {
          tone: 'good',
          text: (
            <>
              <Num v={data.upsell} go={() => people.open({ ...ask('upsell', 'Active MAA members without Inner Circle'), dateLabel: 'MAA joined' })} /> active MAA members don&apos;t have Inner Circle, the closest people to offer it to.
            </>
          ),
        },
      ]
    : []

  const exportCsv = () => {
    const out: unknown[][] = [['Month', 'Joined', 'Billed', 'Paid', 'Pending', 'Active now', 'Renewed', 'Ended', 'Memberships ending this month']]
    for (const m of data?.months ?? []) out.push([m.m, m.joined, m.billed, m.paid, Math.max(m.billed - m.paid, 0), m.active, m.renewed, m.ended, m.ending])
    downloadCsv(out, 'inner-circle-by-month')
  }

  return (
    <>
      <PageHead title="Inner Circle" subtitle="Yearly membership: who is in, renewals and endings, money billed / paid / pending, where members came from and who to offer it to." onExport={exportCsv} actions={<ViewToggle view={view} onChange={setView} />} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : (
        <>
          {view === 'classic' && <Story title={`Inner Circle today: ${n(data.active)} active · ${rs(data.pending)} pending`} points={points} />}

          {view === 'beta' ? (
            (() => {
              const coll = pct(data.paid, data.billed)
              const pendShare = pct(data.pending, data.billed)
              const health: Health = pendShare > 25 ? 'bad' : pendShare > 10 ? 'warn' : 'good'
              const upsell = () => people.open({ ...ask('upsell', 'Active MAA members without Inner Circle'), dateLabel: 'MAA joined' })
              return (
                <>
                  <CeoHead
                    eyebrow="Inner Circle · today"
                    sentence={
                      <>
                        <b>{n(data.active)}</b> active members. <b>{rs(data.pending)}</b> is still to be collected from <b>{n(data.part + data.none)}</b> members, and <b>{n(data.expiring30)}</b> memberships end in the next 30 days.
                      </>
                    }
                    health={health}
                    why={`${coll}% of the money billed has come in; ${pct(data.term_over_renewed, data.term_over)}% renewed after their first year.`}
                  />
                  <CeoTiles
                    tiles={[
                      { label: 'Active members', value: n(data.active), sub: `of ${n(data.total)} who ever joined`, onClick: () => members(1) },
                      { label: 'Money collected', value: `${coll}%`, sub: `${rs(data.paid)} of ${rs(data.billed)} billed`, onClick: () => money(1) },
                      { label: 'Still to collect', value: rs(data.pending), sub: `from ${n(data.part + data.none)} members`, onClick: () => money(0) },
                      { label: 'Renew after the first year', value: `${pct(data.term_over_renewed, data.term_over)}%`, sub: `${n(data.term_over_renewed)} of ${n(data.term_over)}`, onClick: () => renewal(0) },
                      { label: 'End in 30 days', value: n(data.expiring30), sub: `${n(data.expiring90)} in 3 months`, onClick: () => ending(0) },
                    ]}
                  />
                  <CeoBlock title="What to do now">
                  <CeoActions
                    actions={[
                      { text: <>members still have money to pay. Follow up on payment.</>, count: data.part + data.none, go: () => money(0), tone: 'bad', earn: data.pending ? { rs: data.pending, how: 'when they all pay what is due' } : undefined },
                      { text: <>memberships end in the next 30 days. Ask them to renew.</>, count: data.expiring30, go: () => ending(0), earn: earn(data.expiring30, prices.ic, 1, `if they all renew at ${rs(prices.ic ?? 0)}`) },
                      { text: <>ended and did not renew. Win them back.</>, count: data.ended, go: () => members(3), earn: earn(data.ended, prices.ic, 10, 'again') },
                      { text: <>active MAA members don&apos;t have Inner Circle. Offer it.</>, count: data.upsell, go: upsell, tone: 'good', earn: earn(data.upsell, prices.ic, 100) },
                      { text: <>have paid but their membership starts later. Welcome them so they are ready on day one.</>, count: data.starts_later ?? 0, go: () => members(4), tone: 'good' },
                      { text: <>are in their second year or more. Your most loyal members: ask them for a referral.</>, count: data.renewed, go: () => members(2), tone: 'good' },
                    ]}
                  />
                  </CeoBlock>
                  <CeoBlock title="Members by the month they joined">
                    <Bars
                      legend={[
                        { name: 'Still active', color: C.new },
                        { name: 'Ended', color: C.bad },
                        { name: 'Starts later', color: C.e6 },
                      ]}
                      bars={shown.slice(-12).map((m) => ({
                        label: monthName(m.m),
                        tip: `${monthName(m.m)}\n${n(m.joined)} joined${m.joined - m.active - m.ended > 0 ? `\n${n(m.joined - m.active - m.ended)} start later` : ''}\nBilled ${rs(m.billed)}\nPaid ${rs(m.paid)}\nClick for the people`,
                        onClick: m.joined ? () => people.openAt([ask('all', 'Joined', 'Joined', m.joined, m.m), ask('active', 'Active now', 'Active', m.active, m.m), ask('ended', 'Ended', 'Ended', m.ended, m.m), ask('starts_later', 'Starts later', 'Starts later', Math.max(m.joined - m.active - m.ended, 0), m.m)], 0) : undefined,
                        parts: [
                          { value: m.active, color: C.new, name: 'Still active' },
                          { value: m.ended, color: C.bad, name: 'Ended' },
                          { value: Math.max(m.joined - m.active - m.ended, 0), color: C.e6, name: 'Starts later' },
                        ],
                      }))}
                    />
                  </CeoBlock>
                  <CeoNumbers
                    groups={[
                      {
                        title: 'Members',
                        rows: [
                          { v: data.total, label: 'ever joined', go: () => members(0) },
                          { v: data.active, label: 'active today', go: () => members(1) },
                          { v: data.renewed, label: 'in their second year or more', go: () => members(2) },
                          { v: data.ended, label: 'ended without renewing', go: () => members(3) },
                          { v: data.starts_later ?? 0, label: 'paid, membership starts later', go: () => members(4) },
                          ...SOURCES.map((s, i) => ({ v: data[s.key], label: s.name.toLowerCase(), go: () => sources(i) })),
                        ],
                      },
                      {
                        title: 'Money',
                        rows: [
                          { v: data.billed, money: true, label: 'billed', go: () => members(0) },
                          { v: data.paid, money: true, label: 'paid', go: () => money(1) },
                          { v: data.pending, money: true, label: 'still to collect', go: () => money(0) },
                          { v: data.full, label: 'paid in full', go: () => money(1) },
                          { v: data.part, label: 'paid part', go: () => money(2) },
                          { v: data.none, label: 'paid nothing yet', go: () => money(3) },
                          { v: data.zero ?? 0, label: 'had no charge', go: () => money(4) },
                        ],
                      },
                      {
                        title: 'Money to collect, by age',
                        rows: xr.data ? AGES.map((a) => ({ v: Number(xr.data![`${a.k}_rs`]), money: true, label: a.name.toLowerCase(), go: () => people.open({ title: `Inner Circle · pending · ${a.name.toLowerCase()}`, kind: 'icx', b: a.k, dateLabel: 'Joined' }) })) : [],
                      },
                      {
                        title: 'Renewals',
                        rows: [
                          { v: data.term_over, label: 'first year is over', go: () => renewal(0) },
                          { v: data.term_over_renewed, label: 'of them renewed', go: () => renewal(0) },
                          { v: data.term_over - data.term_over_renewed, label: 'of them did not renew', go: () => renewal(1) },
                          { v: data.expiring30, label: 'end in 30 days', go: () => ending(0) },
                          { v: data.expiring90, label: 'end in 3 months', go: () => ending(1) },
                          { v: data.expiring180, label: 'end in 6 months', go: () => ending(2) },
                          { v: data.upsell, label: "active MAA members without Inner Circle", go: upsell },
                        ],
                      },
                    ]}
                  />
                </>
              )
            })()
          ) : (
            <>

          <div className="stat-grid">
            <StatCard icon={Users} tone="brand" value={n(data.total)} label="Members (ever)" onClick={() => members(0)} />
            <StatCard icon={UserCheck} tone="success" value={n(data.active)} label="Active today" onClick={() => members(1)} />
            <StatCard icon={Repeat} tone="info" value={n(data.renewed)} label="Renewed (in their 2nd year +)" hint={`took Inner Circle again after their first year · part of the ${n(data.active)} active`} onClick={() => members(2)} />
            <StatCard className="mg-stat-left" icon={CalendarX2} tone="danger" value={n(data.ended)} label="Ended, not renewed" hint="win them back" onClick={() => members(3)} />
            <StatCard icon={CalendarClock} tone="info" value={n(data.starts_later ?? 0)} label="Starts later" hint="membership starts after today" onClick={() => members(4)} />
            <StatCard icon={IndianRupee} tone="teal" value={rs(data.billed)} label="Billed" hint="all memberships" onClick={() => members(0)} />
            <StatCard icon={Wallet} tone="success" value={rs(data.paid)} label="Paid" hint={`${n(data.full)} fully paid`} onClick={() => money(1)} />
            <StatCard className="mg-stat-left" icon={Wallet} tone="danger" value={rs(data.pending)} label="Payment pending" hint={`${n(data.part)} partly paid · ${n(data.none)} nothing recorded`} onClick={() => money(0)} />
          </div>

          <div className="mg-grid-2">
            <Panel title="Members at a glance" hint="Click a part for the people">
              <div className="mg-row-title" style={{ marginTop: 0 }}>Where they came from</div>
              <ShareBar parts={SOURCES.map((s, i) => ({ name: s.name, value: data[s.key], color: s.color, onClick: () => sources(i) }))} />
              <div className="mg-row-title">Payments</div>
              <ShareBar
                parts={[
                  { name: 'Fully paid', value: data.full, color: C.new, onClick: () => money(1) },
                  { name: 'Partly paid', value: data.part, color: C.e6, onClick: () => money(2) },
                  { name: 'Nothing recorded', value: data.none, color: C.bad, onClick: () => money(3) },
                  { name: 'No charge (₹0)', value: data.zero ?? 0, color: C.muted, onClick: () => money(4) },
                ]}
              />
              <div className="mg-row-title">Today</div>
              <ShareBar
                parts={[
                  { name: 'Active', value: data.active, color: C.new, onClick: () => members(1) },
                  { name: 'Ended, not renewed', value: data.ended, color: C.bad, onClick: () => members(3) },
                  { name: 'Starts later', value: data.starts_later ?? 0, color: C.e6, onClick: () => members(4) },
                ]}
              />
            </Panel>

            <Panel title="Renewals & who to offer it to" hint="Members whose first year is over, who ends next, and MAA members without Inner Circle">
              <div className="stat-grid">
                <StatCard icon={Repeat} tone="info" value={`${pct(data.term_over_renewed, data.term_over)}%`} label="Renewed after 12 months" hint={`${n(data.term_over_renewed)} of ${n(data.term_over)}`} onClick={() => renewal(0)} />
                <StatCard className="mg-stat-left" icon={CalendarX2} tone="danger" value={n(data.term_over - data.term_over_renewed)} label="Did not renew" hint="win them back" onClick={() => renewal(1)} />
                <StatCard icon={CalendarClock} tone="warning" value={n(data.expiring30)} label="End in the next 30 days" onClick={() => ending(0)} />
                <StatCard icon={CalendarClock} tone="warning" value={n(data.expiring90)} label="End in the next 3 months" onClick={() => ending(1)} />
                <StatCard icon={CalendarClock} tone="orange" value={n(data.expiring180)} label="End in the next 6 months" onClick={() => ending(2)} />
                <StatCard icon={GraduationCap} tone="purple" value={n(data.upsell)} label="MAA members without Inner Circle" hint="active MAA · offer Inner Circle" onClick={() => people.open({ ...ask('upsell', 'Active MAA members without Inner Circle'), dateLabel: 'MAA joined' })} />
              </div>
            </Panel>
          </div>

          {xr.data && (
            <div style={{ marginTop: 16 }}>
              <Panel title="Pending money: how old is it?" hint="No due dates are recorded, so this goes by when the member joined. The older it is, the less likely it comes in. Click for the people">
                <div className="stat-grid">
                  {AGES.map((a) => (
                    <StatCard
                      key={a.k}
                      className={a.k === 'a4' ? 'mg-stat-left' : undefined}
                      icon={Hourglass}
                      tone={a.k === 'a4' ? 'danger' : a.k === 'a3' ? 'orange' : 'warning'}
                      value={rs(xr.data![`${a.k}_rs`])}
                      label={a.name}
                      hint={`${n(xr.data![a.k])} members`}
                      onClick={() => people.open({ title: `Inner Circle · pending · ${a.name.toLowerCase()}`, kind: 'icx', b: a.k, dateLabel: 'Joined' })}
                    />
                  ))}
                </div>
              </Panel>
            </div>
          )}

          <div style={{ marginTop: 16 }}>
            <Panel title="Month by month" hint="By the month members joined; months with no one joining or ending are left out. Click a number for its people">
              <Bars
                bars={shown.map((m) => ({
                  label: monthName(m.m),
                  dim: m.m > thisM,
                  tip: `${monthName(m.m)}\n${n(m.joined)} joined\nBilled ${rs(m.billed)}\nPaid ${rs(m.paid)}${m.ending ? `\n${n(m.ending)} end this month` : ''}`,
                  onClick: m.joined ? () => people.openAt([ask('all', 'Joined', 'Joined', m.joined, m.m), ask('active', 'Active now', 'Active', m.active, m.m), ask('ended', 'Ended', 'Ended', m.ended, m.m), ask('starts_later', 'Starts later', 'Starts later', Math.max(m.joined - m.active - m.ended, 0), m.m)], 0) : undefined,
                  parts: [
                    { value: m.active, color: C.new, name: 'Still active' },
                    { value: m.ended, color: C.bad, name: 'Ended' },
                    { value: Math.max(m.joined - m.active - m.ended, 0), color: C.e6, name: 'Starts later' },
                  ],
                }))}
                legend={[
                  { name: 'Joined, still active', color: C.new },
                  { name: 'Joined, ended', color: C.bad },
                  { name: 'Joined, starts later', color: C.e6 },
                ]}
              />
              <div className="table-wrap" style={{ marginTop: 16 }}>
                <table className="table table-compact mg-table">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th className="num">Joined</th>
                      <th className="num">Billed</th>
                      <th className="num">Paid</th>
                      <th className="num">Pending</th>
                      <th className="num">Collected</th>
                      <th className="num">Active now</th>
                      <th className="num">Renewed</th>
                      <th className="num">Ended</th>
                      <th className="num">Ending this month</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...shown].reverse().map((m) => {
                      const num = (value: number, go: () => void, cls = '') =>
                        value ? (
                          <span className={`mg-num ${cls}`} onClick={go}>
                            {n(value)}
                          </span>
                        ) : (
                          '0'
                        )
                      const views = (at: number) =>
                        people.openAt(
                          [ask('all', 'Joined', 'Joined', m.joined, m.m), ask('active', 'Active now', 'Active', m.active, m.m), ask('renewed', 'Renewed', 'Renewed', m.renewed, m.m), ask('ended', 'Ended', 'Ended', m.ended, m.m)],
                          at,
                        )
                      return (
                        <tr key={m.m}>
                          <td>
                            <b>{monthName(m.m)}</b>
                            {m.m === thisM && <span className="badge badge-warning" style={{ marginLeft: 6 }}>now</span>}
                          </td>
                          <td className="num">
                            <b>{num(m.joined, () => views(0))}</b>
                          </td>
                          <td className="num">{m.billed ? <span className="mg-num" onClick={() => views(0)}>{rs(m.billed)}</span> : rs(0)}</td>
                          <td className="num">{m.paid ? <span className="mg-num" onClick={() => views(0)}>{rs(m.paid)}</span> : rs(0)}</td>
                          <td className={`num ${m.billed > m.paid ? 'text-danger' : ''}`}>
                            {m.billed > m.paid ? (
                              <span className="mg-num" onClick={() => people.open(ask('pending', 'Payment pending', undefined, undefined, m.m))}>
                                {rs(m.billed - m.paid)}
                              </span>
                            ) : (
                              rs(0)
                            )}
                          </td>
                          <td className={`num ${m.billed && m.paid < m.billed ? 'text-danger' : ''}`}>{m.billed ? `${pct(m.paid, m.billed)}%` : '-'}</td>
                          <td className="num">{num(m.active, () => views(1))}</td>
                          <td className="num">{num(m.renewed, () => views(2))}</td>
                          <td className="num">{num(m.ended, () => views(3), 'text-danger')}</td>
                          <td className="num">{m.ending ? <span className="mg-num" onClick={() => people.open({ ...ask('ending', `Ending in ${monthName(m.m)}`), from: `${m.m}-01` })}>{n(m.ending)}</span> : '-'}</td>
                        </tr>
                      )
                    })}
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
