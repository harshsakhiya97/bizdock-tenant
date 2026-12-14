import { useMemo, useState } from 'react'
import { CalendarClock, CalendarX2, Crown, GraduationCap, IndianRupee, Repeat, Sparkles, Target, UserCheck, UserPlus, Users, Wallet } from 'lucide-react'
import { PageHead } from '@/components/ui'
import { earn, usePrices, CeoActions, CeoBlock, CeoNumbers, CeoHead, CeoTiles, ViewToggle, useReportView, vsWords, type Health } from './ceo'
import { downloadCsv } from '@/lib/csv'
import { addDays, Bars, C, change, monthName, n, Num, Panel, pct, rs, ShareBar, StatCard, Story, usePeople, useRpc, type Ask, type Point } from './parts'

type Month = {
  m: string
  joined: number
  ss: number
  dmm: number
  other: number
  new: number
  free: number
  /** of them, have Inner Circle (subscription or course) */
  inner?: number
  first_revenue: number
  active: number
  renewed: number
  ended: number
  t30: number
  t90: number
  t365: number
  t365p: number
  purchases: number
  revenue: number
  /** new members on each day of the month */
  days: number[]
}
type Data = {
  today: string
  total: number
  active: number
  ended: number
  renewed: number
  expiring30: number
  expiring90: number
  expiring180?: number
  term_over: number
  term_over_renewed: number
  ending_next: { m: string; n: number }[]
  months: Month[]
  ss_batches: { batch: number; members: number; within30: number; participants: number | null }[]
}

const SOURCES = [
  { key: 'ss', name: 'From Sampann Sadhana', tab: 'Sampann Sadhana', color: C.info },
  { key: 'other', name: 'From other courses', tab: 'Other courses', color: C.repeat },
  { key: 'new', name: 'MAA was their first purchase', tab: 'First purchase', color: C.new },
] as const
const daysIn = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate()

/** MAA (Amiett, CEO view): month by month like the Sampann Sadhana batches: who joined, where from, paid or free, renewed or ended. */
export function MaaPage() {
  const { data, error } = useRpc<Data>('mgmt_maa', {}, [])
  const [view, setView] = useReportView()
  const prices = usePrices()
  const icx = useRpc<{ upsell: number }>('mgmt_ic', {}, [])
  // Sampann Sadhana batches: of each batch's participants, who has taken MAA and who hasn't (same numbers as its batch table)
  const xr = useRpc<{ due30: number; due30_rs: number; due90: number; due90_rs: number; months: { m: string; new_n: number; new_rs: number; ren_n: number; ren_rs: number }[] }>('mgmt_x_maa', {}, [])
  // Academy purchases of a month: new members / renewals
  const newRen = (m: { m: string; new_n: number; ren_n: number }, at: number) =>
    people.openAt(
      [
        { title: `MAA · ${monthName(m.m)} · new members`, kind: 'mx', b: 'new', from: `${m.m}-01`, dateLabel: 'Bought on', tab: 'New', count: m.new_n },
        { title: `MAA · ${monthName(m.m)} · renewals`, kind: 'mx', b: 'renew', from: `${m.m}-01`, dateLabel: 'Bought on', tab: 'Renewals', count: m.ren_n },
      ],
      at,
    )
  const ssb0 = useRpc<{ batches: { batch: number; close: string | null; participants: number; academy: number }[] }>('mgmt_batches', { p_prog: 'ss' }, [])
  // Inner Circle members with free access count as Sampann Sadhana participants (same as the Sampann Sadhana report)
  const ssic = useRpc<{ batch: number; free: number; free_maa: number }[]>('mgmt_ss_ic', {}, [])
  // active members who have never registered in any Sampann Sadhana batch
  const ssma = useRpc<{ maa: number; never_ss: number }>('mgmt_ss_academy', {}, [])
  const neverSsCard = () =>
    ssma.data ? (
      <StatCard
        className="mg-stat-left"
        icon={Sparkles}
        tone="warning"
        value={n(ssma.data.never_ss)}
        label="Never joined a Sampann Sadhana batch"
        hint={`of ${n(ssma.data.maa)} active Academy members (${pct(ssma.data.never_ss, ssma.data.maa)}%)`}
        onClick={() => people.open({ title: 'Active Academy members who never joined a Sampann Sadhana batch', kind: 'push', b: 'maa_never_ss', dateLabel: 'Date' })}
      />
    ) : null
  const ssb = {
    data: ssb0.data
      ? {
          batches: ssb0.data.batches.map((b) => {
            const ic = ssic.data?.find((x) => x.batch === b.batch)
            return ic ? { ...b, participants: b.participants + ic.free, academy: b.academy + (ic.free_maa ?? 0) } : b
          }),
        }
      : null,
  }
  const people = usePeople()
  const [pick, setPick] = useState<string | null>(null)

  const months = useMemo(() => data?.months ?? [], [data])
  const thisM = data?.today.slice(0, 7) ?? ''
  const full = months.filter((m) => m.m < thisM)
  const sel = months.find((m) => m.m === pick) ?? full.at(-1) ?? months.at(-1) ?? null
  const prev = sel ? months[months.indexOf(sel) - 1] ?? null : null
  const cur = months.find((m) => m.m === thisM) ?? null
  const lastFull = full.at(-1) ?? null

  const ask = (month: string, b: string, title: string, tab?: string, count?: number): Ask => ({
    title: `MAA · ${month === 'all' ? 'all members' : monthName(month)} · ${title}`,
    kind: 'maa',
    a: month,
    b,
    dateLabel: 'Joined',
    tab,
    count,
  })
  const sources = (m: Month, at: number) =>
    people.openAt([ask(m.m, 'all', 'Joined', 'All', m.joined), ...SOURCES.map((s) => ask(m.m, s.key, s.name, s.tab, m[s.key]))], at)
  const status = (m: Month, at: number) =>
    people.openAt([ask(m.m, 'active', 'Active now', 'Active', m.active), ask(m.m, 'renewed', 'Renewed', 'Renewed', m.renewed), ask(m.m, 'ended', 'Ended, not renewed', 'Ended', m.ended)], at)
  const paidFree = (m: Month, at: number) => people.openAt([ask(m.m, 'paid', 'Paid', 'Paid', m.joined - m.free), ask(m.m, 'free', 'Free (₹0)', 'Free', m.free)], at)
  // memberships ending soon: 30 days / 3 months / 6 months, as switch buttons
  const ending = (at: number) =>
    data &&
    people.openAt(
      [
        { ...ask('all', 'expiring30', 'End in the next 30 days', 'Next 30 days', data.expiring30), dateLabel: 'Joined' },
        { ...ask('all', 'expiring90', 'End in the next 3 months', 'Next 3 months', data.expiring90), dateLabel: 'Joined' },
        { ...ask('all', 'expiring180', 'End in the next 6 months', 'Next 6 months', data.expiring180 ?? 0), dateLabel: 'Joined' },
      ],
      at,
    )
  // all members: active today / ever joined
  const everyone = (at: number) =>
    data && people.openAt([ask('all', 'active', 'Active members today', 'Active', data.active), ask('all', 'all', 'Ever joined', 'All ever joined', data.total)], at)
  const inner = (m: Month, at: number) =>
    people.openAt([ask(m.m, 'no_inner', 'Not taken Inner Circle yet', 'Not taken', m.joined - (m.inner ?? 0)), ask(m.m, 'inner', 'Have taken Inner Circle', 'Taken', m.inner ?? 0)], at)

  // this month: so far vs the last month by the same day, and what it takes to beat the last month
  const target = useMemo(() => {
    if (!cur || !lastFull || !data) return null
    const day = Number(data.today.slice(8, 10))
    const soFar = cur.days.slice(0, day).reduce((s, x) => s + x, 0)
    const sameDayLast = lastFull.days.slice(0, day).reduce((s, x) => s + x, 0)
    const left = daysIn(cur.m) - day
    const need = Math.max(lastFull.joined + 1 - soFar, 0)
    const perDay = soFar / Math.max(day, 1)
    return { day, soFar, sameDayLast, left, need, needPerDay: left ? Math.ceil(need / left) : need, perDay }
  }, [cur, lastFull, data])

  const points: Point[] = []
  // first 12 months over: renewed / not renewed
  const termOver = (at: number) =>
    data &&
    people.openAt(
      [ask('all', 'term_over_renewed', 'First 12 months over, renewed', 'Renewed', data.term_over_renewed), ask('all', 'term_over_not', 'First 12 months over, not renewed', 'Not renewed', data.term_over - data.term_over_renewed)],
      at,
    )
  // last full month, joined by the same day as today
  const sameDayList = () =>
    lastFull && target && people.open({ ...ask(lastFull.m, 'joined_by', `Joined by day ${target.day}`), from: addDays(`${lastFull.m}-01`, target.day - 1) })
  if (data && sel) {
    if (prev) {
      const ch = change(sel.joined, prev.joined)
      points.push({
        tone: ch > 2 ? 'good' : ch < -2 ? 'bad' : 'flat',
        text: (
          <>
            {monthName(sel.m)}: <Num v={sel.joined} go={() => sources(sel, 0)} /> new MAA members, {ch > 0 ? `${ch}% more` : ch < 0 ? `${-ch}% fewer` : 'the same as'} {ch ? 'than' : ''} {monthName(prev.m)} (<Num v={prev.joined} go={() => sources(prev, 0)} />).
          </>
        ),
      })
    }
    points.push({
      tone: 'info',
      text: (
        <>
          <b>{pct(sel.ss, sel.joined)}%</b> came from Sampann Sadhana, {pct(sel.other, sel.joined)}% from other courses; for only <Num v={sel.new} go={() => sources(sel, 1 + SOURCES.findIndex((x) => x.key === 'new'))} /> was MAA their first purchase.
        </>
      ),
    })
    if (sel.free)
      points.push({
        tone: 'warn',
        text: (
          <>
            <Num v={sel.free} go={() => paidFree(sel, 1)} /> of them ({pct(sel.free, sel.joined)}%) got MAA free (₹0). <Num v={sel.first_revenue} money go={() => paidFree(sel, 0)} /> came from the <Num v={sel.joined - sel.free} go={() => paidFree(sel, 0)} /> who paid.
          </>
        ),
      })
    points.push({
      tone: pct(data.term_over_renewed, data.term_over) >= 40 ? 'good' : 'bad',
      text: (
        <>
          Renewals: of the <Num v={data.term_over} go={() => termOver(0)} /> members whose first 12 months are over, only <Num v={data.term_over_renewed} go={() => termOver(0)} /> ({pct(data.term_over_renewed, data.term_over)}%) renewed. <Num v={data.expiring90} go={() => ending(1)} /> more end in the next 90 days.
        </>
      ),
    })
    if (target && cur)
      points.push({
        tone: target.perDay >= target.needPerDay ? 'good' : 'warn',
        text: (
          <>
            {monthName(cur.m)} so far: <Num v={target.soFar} go={() => sources(cur, 0)} /> new members (vs <Num v={target.sameDayLast} go={sameDayList} /> by the same day of {monthName(lastFull!.m)}). To beat {monthName(lastFull!.m)} (<Num v={lastFull!.joined} go={() => sources(lastFull!, 0)} />) it needs <b>≈ {n(target.needPerDay)} a day</b> for the {target.left} days left.
          </>
        ),
      })
  }

  const exportCsv = () => {
    const out: unknown[][] = [['Month', 'Joined', 'From Sampann Sadhana', 'From other courses', 'MAA first purchase', 'Free (₹0)', 'Joining revenue', 'Active now', 'Renewed', 'Ended', 'Academy revenue in month']]
    for (const m of months) out.push([m.m, m.joined, m.ss, m.other, m.new, m.free, m.first_revenue, m.active, m.renewed, m.ended, m.revenue])
    downloadCsv(out, 'maa-by-month')
  }

  return (
    <>
      <PageHead title="Academy (Manifest Anything Academy)" subtitle="Month by month: who joined the Academy, where they came from, paid or free, and who renewed or left." onExport={exportCsv} actions={<ViewToggle view={view} onChange={setView} />} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : !sel ? (
        <div className="card empty">No Academy members yet (courses in the "Academy" group).</div>
      ) : (
        <>
          {view === 'classic' && <Story title={<>MAA: {monthName(sel.m)}{sel.m === thisM ? ' (so far)' : ''}</>} points={points} />}

          <div className="mg-tabs" style={{ marginBottom: 12 }}>
            {months.map((m) => (
              <button key={m.m} type="button" className={m.m === sel.m ? 'mg-chip is-on' : 'mg-chip'} onClick={() => setPick(m.m)}>
                {monthName(m.m)}
                {m.m === thisM ? ' · now' : ''}
              </button>
            ))}
          </div>

          {view === 'beta' ? (
            (() => {
              const ch = prev ? change(sel.joined, prev.joined) : 0
              const rate = pct(data.term_over_renewed, data.term_over)
              const health: Health = rate >= 40 ? 'good' : rate >= 25 ? 'warn' : 'bad'
              const xm = xr.data?.months.find((m) => m.m === sel.m)
              const ask0 = (b: string, title: string) => people.open(ask('all', b, title))
              return (
                <>
                  <CeoHead
                    eyebrow={`MAA · ${monthName(sel.m)}${sel.m === thisM ? ' (so far)' : ''}`}
                    sentence={
                      <>
                        <b>{n(sel.joined)}</b> people joined the Academy{prev ? <>, {vsWords(ch, monthName(prev.m))}</> : null}. <b>{n(data.active)}</b> members are active today, and only <b>{rate}%</b> renew after their first year.
                      </>
                    }
                    health={health}
                    why={`${n(data.term_over - data.term_over_renewed)} members did not renew; ${n(data.expiring30)} memberships end in the next 30 days.`}
                  />
                  <CeoTiles
                    tiles={[
                      { label: `Joined in ${monthName(sel.m)}`, value: n(sel.joined), delta: prev ? ch : null, sub: `${n(sel.joined - sel.free)} paid · ${n(sel.free)} free`, onClick: () => sources(sel, 0) },
                      { label: 'Active members today', value: n(data.active), sub: `of ${n(data.total)} who ever joined`, onClick: () => everyone(0) },
                      { label: 'Renew after the first year', value: `${rate}%`, sub: `${n(data.term_over_renewed)} of ${n(data.term_over)}`, onClick: () => termOver(0) },
                      { label: 'Ended, not renewed', value: n(data.ended), upIsGood: false, sub: 'all time · win them back', onClick: () => ask0('ended', 'Ended, not renewed') },
                      { label: 'Can earn from renewals, 30 days', value: rs(xr.data?.due30_rs ?? 0), sub: `${n(xr.data?.due30 ?? data.expiring30)} memberships end`, onClick: () => ending(0) },
                    ]}
                  />
                  <CeoBlock title="What to do now">
                  <CeoActions
                    actions={[
                      { text: <>memberships end in the next 30 days. Ask them to renew before the date.</>, count: data.expiring30, go: () => ending(0), tone: 'bad', earn: xr.data?.due30_rs ? { rs: Number(xr.data.due30_rs), how: 'if they all renew at their last price' } : undefined },
                      { text: <>end in 1 to 3 months. Start the renewal talk early.</>, count: Math.max(data.expiring90 - data.expiring30, 0), go: () => ending(1), earn: xr.data ? { rs: Math.max(Number(xr.data.due90_rs) - Number(xr.data.due30_rs), 0), how: 'if they all renew at their last price' } : undefined },
                      { text: <>members finished their first year and did not renew. Win them back.</>, count: data.term_over - data.term_over_renewed, go: () => termOver(1), earn: earn(data.term_over - data.term_over_renewed, prices.maa, 10, 'again') },
                      { text: <>active MAA members don&apos;t have Inner Circle. Offer it.</>, count: icx.data?.upsell ?? 0, go: () => people.open({ title: 'MAA · Active, no Inner Circle', kind: 'ic', a: 'all', b: 'upsell', dateLabel: 'MAA joined' }), tone: 'good', earn: earn(icx.data?.upsell ?? 0, prices.ic, 100, 'Inner Circle') },
                      { text: <>joined in {monthName(sel.m)}. Welcome them and offer Inner Circle.</>, count: sel.joined, go: () => sources(sel, 0), tone: 'good', earn: earn(sel.joined, prices.ic, 100, 'Inner Circle') },
                      { text: <>membership ended and not renewed (all time). Bring them back.</>, count: data.ended, go: () => ask0('ended', 'Ended, not renewed'), earn: earn(data.ended, prices.maa, 20, 'again') },
                    ]}
                  />
                  </CeoBlock>
                  <CeoBlock title="New members, month by month">
                    <Bars
                      legend={SOURCES.map((s) => ({ name: s.name, color: s.color }))}
                      bars={months.slice(-12).map((m) => ({
                        label: monthName(m.m),
                        dim: m.m !== sel.m,
                        tip: `${monthName(m.m)}\n${n(m.joined)} joined\n${SOURCES.map((s) => `${s.tab} ${n(m[s.key])}`).join('\n')}\nClick to see this month`,
                        onClick: () => setPick(m.m),
                        parts: SOURCES.map((s) => ({ value: m[s.key], color: s.color, name: s.name })),
                      }))}
                    />
                  </CeoBlock>
                  {ssma.data && (
                    <CeoBlock title="Academy members and Sampann Sadhana">
                      <div className="stat-grid">{neverSsCard()}</div>
                    </CeoBlock>
                  )}
                  <CeoNumbers
                    groups={[
                      {
                        title: `Joined in ${monthName(sel.m)}`,
                        rows: [
                          { v: sel.joined, label: 'joined', go: () => sources(sel, 0) },
                          { v: sel.joined - sel.free, label: 'paid', go: () => paidFree(sel, 0) },
                          { v: sel.free, label: 'got it free', go: () => paidFree(sel, 1) },
                          ...SOURCES.map((s, i) => ({ v: sel[s.key], label: `from ${s.tab}`, go: () => sources(sel, i + 1) })),
                          { v: sel.first_revenue, money: true, label: 'joining money', go: () => paidFree(sel, 0) },
                          { v: sel.inner ?? 0, label: 'already have Inner Circle', go: () => inner(sel, 1) },
                          { v: sel.joined - (sel.inner ?? 0), label: 'no Inner Circle yet', go: () => inner(sel, 0) },
                          !!xm && { v: Number(xm.new_rs), money: true, label: 'Academy money from new members', go: () => newRen(xm, 0) },
                          !!xm && { v: Number(xm.ren_rs), money: true, label: 'Academy money from renewals', go: () => newRen(xm, 1) },
                        ],
                      },
                      {
                        title: 'Members',
                        rows: [
                          { v: data.active, label: 'active today', go: () => everyone(0) },
                          { v: data.total, label: 'ever joined', go: () => everyone(1) },
                          { v: data.term_over, label: 'first year is over', go: () => termOver(0) },
                          { v: data.term_over_renewed, label: 'of them renewed', go: () => termOver(0) },
                          { v: data.term_over - data.term_over_renewed, label: 'of them did not renew', go: () => termOver(1) },
                        ],
                      },
                      {
                        title: 'Ending soon',
                        rows: [
                          { v: data.expiring30, label: 'end in 30 days', go: () => ending(0) },
                          { v: data.expiring90, label: 'end in 3 months', go: () => ending(1) },
                          { v: data.expiring180 ?? 0, label: 'end in 6 months', go: () => ending(2) },
                          !!xr.data && { v: xr.data!.due30_rs, money: true, label: 'if all renew at their last price, 30 days', go: () => ending(0) },
                          !!xr.data && { v: xr.data!.due90_rs, money: true, label: 'if all renew at their last price, 3 months', go: () => ending(1) },
                        ],
                      },
                      {
                        title: 'This month so far',
                        rows:
                          target && cur && lastFull
                            ? [
                                { v: target.soFar, label: 'joined so far', go: () => sources(cur, 0) },
                                { v: target.sameDayLast, label: `${monthName(lastFull.m)} had by the same day`, go: sameDayList },
                                { v: lastFull.joined, label: `joined in all of ${monthName(lastFull.m)}`, go: () => sources(lastFull, 0) },
                                { v: `${n(target.needPerDay)} a day`, label: `needed for ${target.left} days to beat ${monthName(lastFull.m)}` },
                              ]
                            : [],
                      },
                    ]}
                  />
                </>
              )
            })()
          ) : (
            <>

          <div className="stat-grid">
            <StatCard icon={Users} tone="brand" value={n(sel.joined)} label="Joined MAA" hint={`${n(sel.joined - sel.free)} paid · ${n(sel.free)} free`} onClick={() => sources(sel, 0)} />
            <StatCard icon={Sparkles} tone="info" value={n(sel.ss)} label="From Sampann Sadhana" hint={`${pct(sel.ss, sel.joined)}% · bought a batch before`} onClick={() => sources(sel, 1)} />
            <StatCard icon={GraduationCap} tone="purple" value={n(sel.other)} label="From other courses" hint={`${pct(sel.other, sel.joined)}%`} onClick={() => sources(sel, 3)} />
            <StatCard icon={UserPlus} tone="success" value={n(sel.new)} label="MAA was their first purchase" hint={`${pct(sel.new, sel.joined)}% · new to us`} onClick={() => sources(sel, 4)} />
            <StatCard icon={Crown} tone="orange" value={n(sel.free)} label="Got MAA free (₹0)" hint={`${n(sel.joined - sel.free)} paid`} onClick={() => paidFree(sel, 1)} />
            <StatCard icon={Crown} tone="warning" value={n(sel.joined - (sel.inner ?? 0))} label="Not taken Inner Circle yet" hint={`${n(sel.inner ?? 0)} have taken Inner Circle`} onClick={() => inner(sel, 0)} />
            <StatCard icon={IndianRupee} tone="teal" value={rs(sel.first_revenue)} onClick={() => paidFree(sel, 0)} label="Joining revenue" hint={`their first Academy purchase · ${rs(sel.revenue)} Academy sales this month`} />
            <StatCard icon={UserCheck} tone="success" value={n(sel.active)} label="Still active" hint={`of the ${n(sel.joined)} who joined`} onClick={() => status(sel, 0)} />
            <StatCard icon={Repeat} tone="info" value={n(sel.renewed)} label="Renewed" hint="2 or more terms" onClick={() => status(sel, 1)} />
            <StatCard className="mg-stat-left" icon={CalendarX2} tone="danger" value={n(sel.ended)} label="Ended, not renewed" hint="retarget" onClick={() => status(sel, 2)} />
          </div>

          <div className="mg-grid-2">
            <Panel title={`${monthName(sel.m)} at a glance`} hint="Click a part for the people">
              <div className="mg-row-title" style={{ marginTop: 0 }}>Where they came from</div>
              <ShareBar parts={SOURCES.map((s, i) => ({ name: s.tab, value: sel[s.key], color: s.color, onClick: () => sources(sel, i + 1) }))} />
              <div className="mg-row-title">Paid or free</div>
              <ShareBar
                parts={[
                  { name: 'Paid', value: sel.joined - sel.free, color: C.new, onClick: () => paidFree(sel, 0) },
                  { name: 'Free (₹0)', value: sel.free, color: C.muted, onClick: () => paidFree(sel, 1) },
                ]}
              />
              <div className="mg-row-title">Today</div>
              <ShareBar
                parts={[
                  { name: 'Active', value: sel.active, color: C.new, onClick: () => status(sel, 0) },
                  { name: 'Ended, not renewed', value: sel.ended, color: C.bad, onClick: () => status(sel, 2) },
                ]}
              />
            </Panel>

            {ssma.data && (
              <Panel title="Sampann Sadhana" hint="Active Academy members who have never registered in a Sampann Sadhana batch">
                <div className="stat-grid">{neverSsCard()}</div>
              </Panel>
            )}

            <Panel title="Renewals" hint="Members whose first 12 months are over, and who ends next">
              <div className="stat-grid">
                <StatCard icon={Repeat} tone="info" value={`${pct(data.term_over_renewed, data.term_over)}%`} label="Renewed after 12 months" hint={`${n(data.term_over_renewed)} of ${n(data.term_over)}`} onClick={() => people.openAt([ask('all', 'term_over_renewed', 'Renewed after their first 12 months', 'Renewed', data.term_over_renewed), ask('all', 'term_over_not', 'Did not renew after 12 months', 'Not renewed', data.term_over - data.term_over_renewed)], 0)} />
                <StatCard className="mg-stat-left" icon={CalendarX2} tone="danger" value={n(data.term_over - data.term_over_renewed)} label="Did not renew" hint="win them back" onClick={() => people.openAt([ask('all', 'term_over_renewed', 'Renewed after their first 12 months', 'Renewed', data.term_over_renewed), ask('all', 'term_over_not', 'Did not renew after 12 months', 'Not renewed', data.term_over - data.term_over_renewed)], 1)} />
                <StatCard icon={CalendarClock} tone="warning" value={n(data.expiring30)} label="End in the next 30 days" onClick={() => ending(0)} />
                <StatCard icon={CalendarClock} tone="warning" value={n(data.expiring90)} label="End in the next 3 months" onClick={() => ending(1)} />
                <StatCard icon={CalendarClock} tone="orange" value={n(data.expiring180 ?? 0)} label="End in the next 6 months" onClick={() => ending(2)} />
                <StatCard icon={UserCheck} tone="success" value={n(data.active)} label="Active members today" hint={`of ${n(data.total)} ever joined`} onClick={() => everyone(0)} />
                {xr.data && (
                  <>
                    <StatCard icon={Wallet} tone="teal" value={rs(xr.data.due30_rs)} label="Can earn from renewals: next 30 days" hint={`${n(xr.data.due30)} memberships end · if all renew at their last price`} onClick={() => ending(0)} />
                    <StatCard icon={Wallet} tone="teal" value={rs(xr.data.due90_rs)} label="Can earn from renewals: next 3 months" hint={`${n(xr.data.due90)} memberships end · if all renew at their last price`} onClick={() => ending(1)} />
                  </>
                )}
              </div>
            </Panel>
          </div>

          {xr.data && xr.data.months.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <Panel title="MAA revenue: new members vs renewals" hint="Month by month. Hover a bar for the money, click it for the people">
                <Bars
                  money
                  legend={[
                    { name: 'New members', color: C.new },
                    { name: 'Renewals', color: C.maa },
                  ]}
                  bars={xr.data.months.slice(-18).map((m) => ({
                    label: monthName(m.m),
                    tip: `${monthName(m.m)}\nNew ${rs(m.new_rs)} (${n(m.new_n)})\nRenewals ${rs(m.ren_rs)} (${n(m.ren_n)})\nClick for the list`,
                    onClick: () => newRen(m, 0),
                    parts: [
                      { value: Number(m.new_rs), color: C.new, name: 'New members' },
                      { value: Number(m.ren_rs), color: C.maa, name: 'Renewals' },
                    ],
                  }))}
                />
              </Panel>
            </div>
          )}

          {target && cur && lastFull && (
            <div style={{ marginTop: 16 }}>
              <Panel title={`${monthName(cur.m)}: where it is heading`} hint={`Day ${target.day} of ${daysIn(cur.m)} · ${target.left} days left`}>
                <div className="stat-grid">
                  <StatCard icon={Users} tone="brand" value={n(target.soFar)} label={`Joined in ${monthName(cur.m)} so far`} hint={`≈ ${Math.round(target.perDay * 10) / 10} a day`} onClick={() => sources(cur, 0)} />
                  <StatCard icon={Repeat} tone="info" value={n(target.sameDayLast)} onClick={sameDayList} label={`${monthName(lastFull.m)} by the same day`} hint={target.soFar >= target.sameDayLast ? `${n(target.soFar - target.sameDayLast)} ahead now` : `${n(target.sameDayLast - target.soFar)} behind now`} />
                  <StatCard icon={GraduationCap} tone="purple" value={n(lastFull.joined)} onClick={() => sources(lastFull, 0)} label={`${monthName(lastFull.m)} total`} />
                  <StatCard icon={Target} tone={target.perDay >= target.needPerDay ? 'teal' : 'danger'} value={`${n(target.needPerDay)} / day`} label={`To beat ${monthName(lastFull.m)}`} hint={`${n(target.need)} more in ${target.left} days · now ≈ ${Math.round(target.perDay * 10) / 10} / day`} />
                </div>
              </Panel>
            </div>
          )}

          <div style={{ marginTop: 16 }}>
            <Panel title="Sampann Sadhana batches: took MAA or not" hint="Of each batch's participants (Inner Circle members with free access included), how many have taken MAA and how many haven't. Click a number for the people">
              {!ssb.data ? (
                <div className="empty">Loading…</div>
              ) : (
                <div className="table-wrap">
                  <table className="table table-compact mg-table">
                    <thead>
                      <tr>
                        <th>Batch</th>
                        <th className="num">Participants</th>
                        <th className="num">Took MAA</th>
                        <th className="num">Not taken MAA</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...ssb.data.batches].reverse().map((b) => {
                        const views = (at: number) =>
                          people.openAt(
                            [
                              { title: `Sampann Sadhana Batch ${b.batch} · Took MAA`, kind: 'ss', a: String(b.batch), b: 'academy', dateLabel: 'Registered', tab: 'Took MAA', count: b.academy },
                              { title: `Sampann Sadhana Batch ${b.batch} · Not taken MAA`, kind: 'ss', a: String(b.batch), b: 'no_academy', dateLabel: 'Registered', tab: 'Not taken MAA', count: b.participants - b.academy },
                            ],
                            at,
                          )
                        return (
                          <tr key={b.batch}>
                            <td>
                              <b>Batch {b.batch}</b>
                              {!b.close && <span className="badge badge-warning" style={{ marginLeft: 6 }}>open</span>}
                            </td>
                            <td className="num">
                              <span className="mg-num" onClick={() => people.open({ title: `Sampann Sadhana Batch ${b.batch} · Participants`, kind: 'ss', a: String(b.batch), b: 'all', dateLabel: 'Registered' })}>{n(b.participants)}</span>
                            </td>
                            <td className="num">
                              <span className="mg-num" onClick={() => views(0)}>{n(b.academy)}</span> <span className="muted small">{pct(b.academy, b.participants)}%</span>
                            </td>
                            <td className="num">
                              <span className="mg-num text-danger" onClick={() => views(1)}>{n(b.participants - b.academy)}</span>{' '}
                              <span className="muted small">{pct(b.participants - b.academy, b.participants)}%</span>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>

          <div style={{ marginTop: 16 }}>
            <Panel title="Month by month" hint="Click a bar or a row to open that month; click a number for its people">
              <Bars
                legend={SOURCES.map((s) => ({ name: s.tab, color: s.color }))}
                bars={months.map((m) => ({
                  label: monthName(m.m),
                  dim: m.m === thisM,
                  onClick: () => setPick(m.m),
                  tip: `${monthName(m.m)}\n${n(m.joined)} joined\n${SOURCES.map((s) => `${s.tab} ${n(m[s.key])}`).join('\n')}`,
                  parts: SOURCES.map((s) => ({ value: m[s.key], color: s.color, name: s.tab })),
                }))}
              />
              <div className="table-wrap" style={{ marginTop: 16 }}>
                <table className="table table-compact mg-table">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th className="num">Joined</th>
                      <th className="num">From Sampann Sadhana</th>
                      <th className="num">From other courses</th>
                      <th className="num">First purchase</th>
                      <th className="num">Free (₹0)</th>
                      <th className="num">Joining revenue</th>
                      <th className="num">Active now</th>
                      <th className="num">Renewed</th>
                      <th className="num">Ended</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...months].reverse().map((m) => {
                      const num = (value: number, go: () => void, cls = '') => (
                        <span
                          className={`mg-num ${cls}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            go()
                          }}
                        >
                          {n(value)}
                        </span>
                      )
                      return (
                        <tr key={m.m} className={m.m === sel.m ? 'is-clickable is-active' : 'is-clickable'} onClick={() => setPick(m.m)}>
                          <td>
                            <b>{monthName(m.m)}</b>
                            {m.m === thisM && <span className="badge badge-warning" style={{ marginLeft: 6 }}>now</span>}
                          </td>
                          <td className="num">
                            <b>{num(m.joined, () => sources(m, 0))}</b>
                          </td>
                          {SOURCES.map((s, i) => (
                            <td key={s.key} className="num">
                              {num(m[s.key], () => sources(m, i + 1))} <span className="muted small">{pct(m[s.key], m.joined)}%</span>
                            </td>
                          ))}
                          <td className="num">{num(m.free, () => paidFree(m, 1))}</td>
                          <td className="num">
                            {m.first_revenue ? (
                              <span className="mg-num" onClick={(e) => { e.stopPropagation(); paidFree(m, 0) }}>{rs(m.first_revenue)}</span>
                            ) : (
                              rs(0)
                            )}
                          </td>
                          <td className="num">{num(m.active, () => status(m, 0))}</td>
                          <td className="num">{num(m.renewed, () => status(m, 1))}</td>
                          <td className="num">{num(m.ended, () => status(m, 2), 'text-danger')}</td>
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
