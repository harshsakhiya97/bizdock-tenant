import { useMemo, useState } from 'react'
import { Target, Crown, GraduationCap, IndianRupee, Repeat, UserMinus, UserPlus, Users, Sparkles, CreditCard, Ticket, Gift, Wallet, HeartHandshake, Award, Workflow } from 'lucide-react'
import { PageHead } from '@/components/ui'
import { earn, usePrices, CeoActions, CeoBlock, CeoNumbers, CeoHead, CeoTiles, ViewToggle, useReportView, vsWords, type Health } from './ceo'
import { downloadCsv } from '@/lib/csv'
import { addDays, Bars, C, change, day, monthName, n, Num, Panel, pct, rs, runAsWorkflow, ShareBar, StatCard, Story, usePeople, useRpc, type Ask, type Point } from './parts'

type Batch = {
  batch: number
  open: string
  close: string | null
  last_sale: string
  participants: number
  single: number
  e6: number
  e1: number
  new: number
  returning: number
  from_prev: number
  dropped: number
  academy: number
  /** participants who have Inner Circle (subscription or the course) */
  inner: number
  /** Sampann Sadhana: Inner Circle members with free access, counted in participants / returning / inner (added on the page) */
  ic_free?: number
  only_ss: number
  revenue: number
  d1: number
  d2: number
  d3: number
  early: number
  first3: number
  last3: number
  after_close: number
  weeks: number[]
  cum: number[]
  /** registrations by kind: single batch, and 6-month / 1-year editions bought to start at this batch */
  reg: Partial<Record<Via, Reg>>
  from_prev_single: number
  /** old, not in the previous batch: was in an earlier batch of this program */
  other_old_back?: number
  /** old, not in the previous batch: first time in this program, bought another course before */
  other_old_courses?: number
  from_prev_edition: number
  dropped_single: number
  dropped_edition: number
  only_ss_new: number
  /** weeks in the sale window (start → last registration, or today while open) */
  nweeks: number
  /** the batch's new people (first purchase ever): how they joined, week by week (key = week index from 0) and in the last 3 days */
  newreg: Partial<Record<Via, { n: number; last3: number; last7?: number; weeks: Record<string, number> | null }>>
}
type Via = 'batch' | '6m' | '1y'
type Reg = { n: number; d1: number; d2: number; d3: number; early: number; first3: number; last3: number; after_close: number; weeks: number[] }
const VIAS: { via: Via; name: string; color: string }[] = [
  { via: 'batch', name: 'Single batch', color: C.info },
  { via: '6m', name: '6-month edition', color: C.e6 },
  { via: '1y', name: '1-year edition', color: C.e1 },
]
type Data = { today: string; batches: Batch[] }
/** more numbers per batch (mgmt_x_batches) */
type XBatch = { batch: number; failed: number; coupons: number; codes: string | null; paid: number; free: number; b1: number; b2: number; b3: number; new: number; new_ltv: number; stay: number; overlap: number; latest: number | null }
type XData = { loyal5: number; loyal10: number; batches: XBatch[] }

const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime()) / 86400000)

/** the batch programs: Sampann Sadhana ('ss': the "Sampann Sadhana" course group and, before it, 21 Days of Manifestation Mastery, Batches 1 to 19; 'dmm' = 21 Days alone, no page now) and Magic of Gratitude ('mog') */
export type BatchProg = 'ss' | 'dmm' | 'mog'
/** unit = what one batch is called on screen ("Batch 29", "Season 12") */
const PROGS: Record<BatchProg, { name: string; short: string; unit: string; none: string }> = {
  ss: { name: 'Sampann Sadhana', short: 'SS', unit: 'Batch', none: 'No Sampann Sadhana batches yet ("Batch N" courses in the "Sampann Sadhana" group, or "Batch N: 21 Days of Manifestation Mastery").' },
  dmm: { name: '21 Days of Manifestation Mastery', short: '21 Days', unit: 'Batch', none: 'No "Batch N: 21 Days of Manifestation Mastery" courses yet.' },
  mog: { name: 'Magic of Gratitude', short: 'MoG', unit: 'Season', none: 'No "Magic of Gratitude (Season N)" courses yet.' },
}

export function SampannPage() {
  return <BatchProgramPage prog="ss" />
}
export function MogPage() {
  return <BatchProgramPage prog="mog" />
}

/** A batch program (Amiett, CEO view): every batch one under another, who is new / came back / left, when people register, and where the open batch is heading. */
function BatchProgramPage({ prog }: { prog: BatchProg }) {
  const P = PROGS[prog]
  const U = P.unit
  const { data, error } = useRpc<Data>('mgmt_batches', { p_prog: prog }, [prog])
  const xr = useRpc<XData>('mgmt_x_batches', { p_prog: prog }, [prog])
  const [view, setView] = useReportView()
  const prices = usePrices()
  // Magic of Gratitude only: people who were in Sampann Sadhana before their first MoG, and whether they came to an SS batch since
  const ms = useRpc<MogSs>(prog === 'mog' ? 'mgmt_mog_ss' : '', {}, [prog])
  // Magic of Gratitude only: what MoG people bought after their first MoG, and the money
  const ma = useRpc<MogAfter>(prog === 'mog' ? 'mgmt_mog_after' : '', {}, [prog])
  const maOpen = (b: string, who: 'all' | 'new', t: string, count?: number) =>
    people.open({ title: `Magic of Gratitude · ${who === 'new' ? 'MoG was their first purchase · ' : ''}${t}`, kind: 'mga', a: who, b, dateLabel: 'Last bought', count })
  // Sampann Sadhana only: Inner Circle members who had Inner Circle when the batch started (Inner Circle gives the batches free on TagMango)
  const sic = useRpc<{ batch: number; ic: number; free: number; paid: number; linked: boolean | null; free_maa: number }[]>(prog === 'ss' ? 'mgmt_ss_ic' : '', {}, [prog])
  // Sampann Sadhana only: today's active Academy (MAA) members, and how many of them registered in each batch
  const sma = useRpc<{ maa: number; never_ss: number; batches: { batch: number; took: number }[] }>(prog === 'ss' ? 'mgmt_ss_academy' : '', {}, [prog])
  const maaAsks = (batch: number, took: number, not: number): Ask[] => [
    { title: `${U} ${batch} · active Academy members who did not take it`, kind: 'push', b: `b${batch}_maa_not`, dateLabel: 'Date', tab: 'Not taken', count: not },
    { title: `${U} ${batch} · active Academy members who took it`, kind: 'push', b: `b${batch}_maa_in`, dateLabel: 'Date', tab: 'Taken', count: took },
  ]
  /** the box: active Academy members who have not taken this batch (big), and how many have (small) */
  const maaCard = (batch: number) => {
    if (!sma.data) return null
    const took = sma.data.batches.find((x) => x.batch === batch)?.took ?? 0
    const not = Math.max(sma.data.maa - took, 0)
    return (
      <StatCard
        className="mg-stat-left"
        icon={GraduationCap}
        tone="warning"
        value={n(not)}
        label={`Academy students not in ${U} ${batch}`}
        hint={`${n(took)} of ${n(sma.data.maa)} active Academy (MAA) members took ${U} ${batch} (${pct(took, sma.data.maa)}%)`}
        onClick={() => people.openAt(maaAsks(batch, took, not), 0)}
      />
    )
  }
  const icAsks = (batch: number, free: number, paid: number): Ask[] => [
    { title: `${U} ${batch} · Inner Circle members, came free`, kind: 'ssic', a: String(batch), b: 'free', dateLabel: 'IC joined', tab: 'Came free (IC)', count: free },
    { title: `${U} ${batch} · Inner Circle members, also bought / on a plan`, kind: 'ssic', a: String(batch), b: 'paid', dateLabel: 'IC joined', tab: 'Also bought', count: paid },
    { title: `${U} ${batch} · Inner Circle members`, kind: 'ssic', a: String(batch), b: 'all', dateLabel: 'IC joined', tab: 'All IC', count: free + paid },
  ]
  const mssAsks = (m: string): Ask[] => {
    const row = m === 'all' ? null : ms.data?.months.find((x) => x.m === m)
    const t = (what: string) => `${m === 'all' ? '' : `MoG in ${monthName(m)} · `}${what}`
    return [
      { title: t('Were in Sampann Sadhana, no SS batch since'), kind: 'mss', a: m, b: 'stopped', dateLabel: 'First MoG', tab: 'Stopped', count: row ? row.stopped : ms.data?.stopped },
      { title: t('Were in Sampann Sadhana, still coming'), kind: 'mss', a: m, b: 'continued', dateLabel: 'First MoG', tab: 'Still coming', count: row ? row.continued : (ms.data?.were ?? 0) - (ms.data?.stopped ?? 0) },
      { title: t('Were in Sampann Sadhana before MoG'), kind: 'mss', a: m, b: 'all', dateLabel: 'First MoG', tab: 'All', count: row ? row.were : ms.data?.were },
    ]
  }
  const people = usePeople()
  const [pick, setPick] = useState<number | null>(null)

  // Sampann Sadhana: Inner Circle members with free access count as participants (they are old customers and have Inner Circle)
  const all = useMemo(() => {
    const list = data?.batches ?? []
    if (prog !== 'ss' || !sic.data) return list
    return list.map((b) => {
      const ic = sic.data!.find((x) => x.batch === b.batch)
      if (!ic || !ic.free) return b
      return { ...b, ic_free: ic.free, participants: b.participants + ic.free, returning: b.returning + ic.free, inner: (b.inner ?? 0) + ic.free, academy: b.academy + (ic.free_maa ?? 0) }
    })
  }, [data, sic.data, prog])
  const closed = all.filter((b) => b.close)
  const openB = all.find((b) => !b.close) ?? null
  const sel = all.find((b) => b.batch === pick) ?? closed.at(-1) ?? all.at(-1) ?? null
  const prev = sel ? all.find((b) => b.batch === sel.batch - 1) ?? null : null
  const xOf = (b: Batch | null) => (b ? xr.data?.batches.find((x) => x.batch === b.batch) ?? null : null)
  const xs = xOf(sel)
  // the other big program this one overlaps with most
  const otherName = prog === 'ss' ? 'Magic of Gratitude' : 'Sampann Sadhana'
  // the 3 closed batches before the one picked: their usual timing
  const before = sel ? closed.filter((b) => b.batch < sel.batch).slice(-3) : []
  // new people: total, by week, in the last 3 days; usual = average share of the 3 batches before
  const newWeek = (b: Batch, w: number, via?: Via) => VIAS.filter((v) => !via || v.via === via).reduce((s, v) => s + (b.newreg?.[v.via]?.weeks?.[String(w)] ?? 0), 0)
  const newLast3 = (b: Batch) => VIAS.reduce((s, v) => s + (b.newreg?.[v.via]?.last3 ?? 0), 0)
  const newTotal = (b: Batch) => VIAS.reduce((s, v) => s + (b.newreg?.[v.via]?.n ?? 0), 0)
  const newLast7 = (b: Batch) => VIAS.reduce((s, v) => s + (b.newreg?.[v.via]?.last7 ?? 0), 0)
  const usualLast3 = before.length ? Math.round(before.reduce((s, b) => s + pct(newLast3(b), newTotal(b)), 0) / before.length) : 0
  const usualLastWeek = before.length ? Math.round(before.reduce((s, b) => s + pct(newLast7(b), newTotal(b)), 0) / before.length) : 0

  // the open batch. Expected (where people come from): the last batch keeps the share of its people that went on to the next
  // batch on average over the last 6 batches, plus the average number of new people of those 6; target: what it takes to beat it.
  const forecast = useMemo(() => {
    const last = closed.at(-1)
    if (!openB || !data || !last?.close) return null
    const beforeLast = all.find((b) => b.batch === last.batch - 1)
    const d = Math.max(daysBetween(openB.open, data.today), 0)
    const daysSoFar = d + 1
    const saleDays = daysBetween(last.open, last.close) + 1
    const end = addDays(openB.open, saleDays - 1)
    const daysLeft = Math.max(daysBetween(data.today, end), 0)
    const soFar = openB.single
    const perDay = soFar / daysSoFar
    const sameDayLast = last.cum[Math.min(d, 34)] ?? 0
    const editions = openB.participants - openB.single
    // expected = people continuing from the last batch + new people
    const six = closed.slice(-6)
    const rates = six.map((b) => ({ b, p: all.find((x) => x.batch === b.batch - 1) })).filter((x) => x.p?.participants)
    const stayRate = rates.length ? rates.reduce((t, x) => t + x.b.from_prev / x.p!.participants, 0) / rates.length : 0
    const expStay = Math.round(last.participants * stayRate)
    const expNew = six.length ? Math.round(six.reduce((t, b) => t + b.new, 0) / six.length) : 0
    const total = expStay + expNew
    // target: beat the last batch
    const target = last.participants + 1
    const need = Math.max(target - openB.participants, 0)
    const needPerDay = daysLeft ? Math.ceil(need / daysLeft) : need
    return { d, daysSoFar, saleDays, end, daysLeft, perDay, soFar, sameDayLast, editions, stayRate, expStay, expNew, total, target, need, needPerDay, last, beforeLast, six }
  }, [openB, closed, all, data])

  const ask = (b: Batch, kind: string, title: string, tab?: string, count?: number) => ({ title: `${U} ${b.batch} · ${title}`, kind: prog, a: String(b.batch), b: kind, dateLabel: 'Registered', tab, count })
  const open = (b: Batch, kind: string, title: string, from?: string) => people.open({ ...ask(b, kind, title), from: from ?? null })
  /** a box with two (or more) sides: switch buttons at the top of its list */
  // the people behind the money & follow-up numbers (mgmt_report_people kind 'bx')
  const bx = (b: Batch, what: string, title: string) => people.open({ title: `${U} ${b.batch} · ${title}`, kind: 'bx', a: `${prog}:${b.batch}`, b: what, dateLabel: 'Date' })
  const loyal = (at: number) =>
    xr.data &&
    people.openAt(
      [
        { title: `${P.name} · 5 or more ${U.toLowerCase()}s`, kind: 'bx', a: prog, b: 'loyal5', tab: '5+', count: xr.data.loyal5 },
        { title: `${P.name} · 10 or more ${U.toLowerCase()}s`, kind: 'bx', a: prog, b: 'loyal10', tab: '10+', count: xr.data.loyal10 },
      ],
      at,
    )
  const openSides = (b: Batch, sides: [kind: string, title: string, tab: string, count: number][]) =>
    people.open(ask(b, ...sides[0]), sides.slice(1).map((x) => ask(b, ...x)))

  const points: Point[] = []
  if (sel && prev) {
    const ch = change(sel.participants, prev.participants)
    points.push({
      tone: ch > 2 ? 'good' : ch < -2 ? 'bad' : 'flat',
      text: (
        <>
          <b>{U} {sel.batch}</b> has <Num v={sel.participants} go={() => open(sel, 'all', 'Participants')} /> participants, <b>{ch > 0 ? `${ch}% more` : ch < 0 ? `${-ch}% fewer` : 'the same as'}</b> {ch ? 'than' : ''} {U} {prev.batch} (<Num v={prev.participants} go={() => open(prev, 'all', 'Participants')} />).
        </>
      ),
    })
    points.push({
      tone: pct(sel.new, sel.participants) >= 20 ? 'good' : 'warn',
      text: (
        <>
          Only <Num v={sel.new} go={() => open(sel, 'new', 'New to Manifest Anything')} /> ({pct(sel.new, sel.participants)}%) are new to Manifest Anything; <Num v={sel.returning} go={() => open(sel, 'returning', 'Bought from us before')} /> had bought before, so the batch runs mostly on returning people.
        </>
      ),
    })
    points.push({
      tone: sel.dropped > sel.new ? 'bad' : 'warn',
      text: (
        <>
          <Num v={sel.dropped} go={() => open(sel, 'dropped', `In ${U} ${prev.batch}, not in ${U} ${sel.batch}`)} /> people from {U} {prev.batch} did not continue to {U} {sel.batch}
          {sel.dropped > sel.new ? <>. More people left than came in new. These are the people to nurture.</> : '.'}
        </>
      ),
    })
    const nt = newTotal(sel)
    if (nt && sel.close)
      points.push({
        tone: 'info',
        text: (
          <>
            New people come late: of the <Num v={nt} go={() => open(sel, 'new', 'New to Manifest Anything')} /> new people, <b>{pct(newLast7(sel), nt)}%</b> registered in the last 7 days of the sale (usually {usualLastWeek}%) and <Num v={newLast3(sel)} go={() => people.open({ title: `${U} ${sel.batch} · new people in the last 3 days`, kind: prog, a: String(sel.batch), b: 'new_between', from: addDays(sel.close!, -2), to: sel.close, dateLabel: 'Registered' })} /> ({pct(newLast3(sel), nt)}%) in the last 3 days (usually {usualLast3}%).
          </>
        ),
      })
  }
  if (openB && forecast) {
    points.push({
      tone: forecast.perDay >= forecast.needPerDay ? 'good' : 'warn',
      text: (
        <>
          <b>{U} {openB.batch}</b> (sale open {forecast.daysSoFar} days, ends ≈ {day(forecast.end)}): <Num v={openB.participants} go={() => open(openB, 'all', 'Participants so far')} /> in so far. Expected ≈ <b>{n(forecast.total)}</b>. To beat {U} {forecast.last.batch} (<Num v={forecast.last.participants} go={() => open(forecast.last, 'all', 'Participants')} />) it needs <b>≈ {n(forecast.needPerDay)} registrations a day</b> for the next {forecast.daysLeft} days. It is getting ≈ {Math.round(forecast.perDay * 10) / 10} a day now.
        </>
      ),
    })
  }

  const exportCsv = () => {
    const out: unknown[][] = [[U, 'Sale start', 'Sale end', 'Participants', 'Change %', 'New', 'Old', 'Prev batch carried forward', 'Carried forward % of prev batch', 'Came back (earlier batch)', 'From other courses', 'Prev batch not carried forward', 'Have Academy', 'No Academy', 'Revenue (single)']]
    for (const b of all) {
      const p = all.find((x) => x.batch === b.batch - 1)
      out.push([b.batch, b.open, b.close ?? '', b.participants, p && b.close ? change(b.participants, p.participants) : '', b.new, b.returning, p ? b.from_prev : '', p ? pct(b.from_prev, p.participants) : '', b.other_old_back ?? 0, b.other_old_courses ?? 0, p && b.close ? b.dropped : '', b.academy, b.participants - b.academy, b.revenue])
    }
    downloadCsv(out, `${P.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-batches`)
  }

  return (
    <>
      <PageHead title={P.name} subtitle="Every batch one under another: who joined, who is new, who came back, who left, and when people register." onExport={exportCsv} actions={<ViewToggle view={view} onChange={setView} />} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : !sel ? (
        <div className="card empty">{P.none}</div>
      ) : (
        <>
          {view === 'classic' && <Story title={<>{P.name}: {U} {sel.batch}{sel.close ? '' : ' (sale open)'}</>} points={points} />}

          <div className="mg-tabs" style={{ marginBottom: 12 }}>
            {all.map((b) => (
              <button key={b.batch} type="button" className={b.batch === sel.batch ? 'mg-chip is-on' : 'mg-chip'} onClick={() => setPick(b.batch)}>
                {U} {b.batch}
                {b.close ? '' : ' · open'}
              </button>
            ))}
          </div>

          {view === 'beta' ? (
            (() => {
              const ch = prev ? change(sel.participants, prev.participants) : 0
              const left = sel.dropped
              const health: Health = !sel.close && forecast ? (forecast.perDay >= forecast.needPerDay ? 'good' : forecast.total >= forecast.last.participants ? 'warn' : 'bad') : ch >= 0 ? 'good' : ch >= -10 ? 'warn' : 'bad'
              const why = !sel.close && forecast
                ? `Sale open ${forecast.daysSoFar} days: ${n(sel.participants)} in, about ${n(forecast.total)} expected; ${n(forecast.needPerDay)} a day needed to beat ${U} ${forecast.last.batch}.`
                : prev
                  ? `${vsWords(ch, `${U} ${prev.batch}`)}; ${n(left)} of ${U} ${prev.batch}'s people did not continue.`
                  : 'The first batch.'
              const recent = all.slice(-12)
              return (
                <>
                  <CeoHead
                    eyebrow={`${P.name} · ${U} ${sel.batch}${sel.close ? '' : ' (sale open)'}`}
                    sentence={
                      <>
                        <b>{n(sel.participants)}</b> people{prev ? <> , {vsWords(ch, `${U} ${prev.batch}`)}</> : null}. Only <b>{pct(sel.new, sel.participants)}%</b> are new to Manifest Anything;{' '}
                        {prev ? (
                          <>
                            <b>{n(left)}</b> from {U} {prev.batch} did not continue.
                          </>
                        ) : null}
                      </>
                    }
                    health={health}
                    why={why}
                  />
                  <CeoTiles
                    tiles={[
                      { label: 'People in this batch', value: n(sel.participants), delta: prev ? change(sel.participants, prev.participants) : null, sub: `${n(sel.single)} bought it · ${n(sel.e6 + sel.e1)} on a plan${sel.ic_free ? ` · ${n(sel.ic_free)} Inner Circle` : ''}`, onClick: () => open(sel, 'all', 'Participants') },
                      { label: 'New to Manifest Anything', value: n(sel.new), delta: prev ? change(sel.new, prev.new) : null, sub: `${pct(sel.new, sel.participants)}% of the batch`, onClick: () => open(sel, 'new', 'New to Manifest Anything') },
                      { label: `Came on from ${U} ${prev?.batch ?? ''}`, value: n(sel.from_prev), delta: prev && prev.from_prev ? change(sel.from_prev, prev.from_prev) : null, sub: prev ? `${pct(sel.from_prev, prev.participants)}% of ${U} ${prev.batch} stayed` : undefined, onClick: () => open(sel, 'from_prev', `Came on from ${U} ${prev?.batch}`) },
                      { label: `Left after ${U} ${prev?.batch ?? ''}`, value: n(left), delta: prev && prev.dropped ? change(left, prev.dropped) : null, upIsGood: false, sub: prev ? `${pct(left, prev.participants)}% of ${U} ${prev.batch}` : undefined, onClick: () => open(sel, 'dropped', `Left after ${U} ${prev?.batch}`) },
                      { label: 'Money', value: rs(sel.revenue), delta: prev ? change(sel.revenue, prev.revenue) : null, sub: xs?.paid ? `≈ ${rs(Math.round(sel.revenue / xs.paid))} per paying person` : 'single-batch purchases', onClick: () => open(sel, 'single', 'Bought this batch') },
                    ]}
                  />
                  <CeoBlock title="What to do now">
                  <CeoActions
                    actions={[
                      { text: <>tried to pay for {U} {sel.batch} and did not finish. Call them today.</>, count: xs?.failed ?? 0, go: () => bx(sel, 'failed', 'Failed payments: tried, did not buy'), tone: 'bad', earn: earn(xs?.failed ?? 0, prices[prog === 'mog' ? 'mog' : 'ss'], 1, 'if they all finish paying') },
                      { text: <>were in {U} {prev?.batch} but are not in {U} {sel.batch}{sel.close ? '' : ' yet'}. Invite them back.</>, count: prev ? left : 0, go: () => open(sel, 'dropped', `In ${U} ${prev?.batch}, not in ${U} ${sel.batch}`), earn: earn(prev ? left : 0, prices[prog === 'mog' ? 'mog' : 'ss'], 10, 'again') },
                      { text: <>in this batch have never taken the Academy (MAA). Offer it.</>, count: sel.participants - sel.academy, go: () => open(sel, 'no_academy', 'Never took MAA'), tone: 'good', earn: earn(sel.participants - sel.academy, prices.maa, 20, 'MAA') },
                      { text: <>in this batch don&apos;t have Inner Circle. Invite the most active ones.</>, count: sel.participants - (sel.inner ?? 0), go: () => open(sel, 'no_inner', 'No Inner Circle'), tone: 'good', earn: earn(sel.participants - (sel.inner ?? 0), prices.ic, 100, 'Inner Circle') },
                      { text: <>have only ever bought {P.name}. Show them Dark Meditation or Vision Board.</>, count: sel.only_ss, go: () => open(sel, 'only_ss', `Only ever bought ${P.name}`), tone: 'good', earn: earn(sel.only_ss, prices.dm, 10, 'Dark Meditation') },
                      ...(prog === 'mog' && ms.data ? [{ text: <>were in Sampann Sadhana before Magic of Gratitude and have not come to any Sampann Sadhana batch since. Bring them back.</>, count: ms.data.stopped, go: () => people.openAt(mssAsks('all'), 0), tone: 'bad' as const, earn: earn(ms.data.stopped, prices.ss, 10, 'Sampann Sadhana again') }] : []),
                      { text: <>are new to Manifest Anything. Welcome them so they stay for the next batch.</>, count: sel.new, go: () => open(sel, 'new', 'New to Manifest Anything'), tone: 'good' },
                    ]}
                  />
                  </CeoBlock>
                  <CeoBlock title={`The last ${recent.length} ${U.toLowerCase()}es: size and new people`}>
                    <Bars
                      legend={[
                        { name: 'New to us', color: C.new },
                        { name: 'Bought before', color: C.repeat },
                      ]}
                      bars={recent.map((b) => ({
                        label: `${U[0]}${b.batch}`,
                        note: b.close ? undefined : 'open',
                        dim: b.batch !== sel.batch,
                        tip: `${U} ${b.batch}\n${n(b.participants)} people\nNew ${n(b.new)}\n${rs(b.revenue)}\nClick to see this ${U.toLowerCase()}`,
                        onClick: () => setPick(b.batch),
                        parts: [
                          { value: b.new, color: C.new, name: 'New to us' },
                          { value: b.returning, color: C.repeat, name: 'Bought before' },
                        ],
                      }))}
                    />
                  </CeoBlock>
                  {prog === 'mog' && ma.data && (
                    <CeoBlock title="What Magic of Gratitude people bought after it">
                      <MogAfterBody d={ma.data} open={maOpen} />
                    </CeoBlock>
                  )}
                  {prog === 'mog' && ms.data && (
                    <CeoBlock title="Were in Sampann Sadhana, then stopped after Magic of Gratitude">
                      <MogSsBody d={ms.data} open={(m, at) => people.openAt(mssAsks(m), at)} />
                    </CeoBlock>
                  )}
                  {prog === 'ss' && sma.data && (
                    <CeoBlock title={`Academy students and ${U} ${sel.batch}`}>
                      <div className="stat-grid">{maaCard(sel.batch)}</div>
                    </CeoBlock>
                  )}
                  <CeoNumbers
                    groups={[
                      {
                        title: 'Who came',
                        rows: [
                          { v: sel.participants, label: 'people in this batch', go: () => open(sel, 'all', 'Participants') },
                          { v: sel.single, label: 'bought this batch', go: () => open(sel, 'single', 'Bought this batch') },
                          { v: sel.e6 + sel.e1, label: 'came on their 6-month / 1-year plan', go: () => open(sel, 'editions', 'On a 6-month / 1-year plan') },
                          { v: sel.new, label: 'new to Manifest Anything', go: () => open(sel, 'new', 'New to Manifest Anything') },
                          { v: sel.returning, label: 'had bought from us before', go: () => open(sel, 'returning', 'Bought from us before') },
                          !!prev && { v: sel.from_prev, label: `came on from ${U} ${prev.batch}`, go: () => open(sel, 'from_prev', `Continued from ${U} ${prev.batch}`) },
                          { v: sel.other_old_back ?? 0, label: `came back from an earlier ${U.toLowerCase()}`, go: () => open(sel, 'other_old_back', 'Came back from an earlier batch') },
                          { v: sel.other_old_courses ?? 0, label: 'first time here, after another course', go: () => open(sel, 'other_old_courses', 'First time here, bought another course before') },
                          { v: sel.only_ss, label: 'never bought anything else from us', go: () => open(sel, 'only_ss', `Only ever bought ${P.name}`) },
                          ...(() => {
                            const ic = prog === 'ss' ? sic.data?.find((x) => x.batch === sel.batch) : undefined
                            return ic ? [{ v: ic.free, label: 'Inner Circle members with free access (not in the count)', go: () => people.openAt(icAsks(sel.batch, ic.free, ic.paid), 0) }] : []
                          })(),
                        ],
                      },
                      {
                        title: 'Who left',
                        rows: prev
                          ? [
                              { v: left, label: `of ${U} ${prev.batch} are not here`, go: () => open(sel, 'dropped', `Left after ${U} ${prev.batch}`) },
                              { v: prev.participants, label: `were in ${U} ${prev.batch}`, go: () => open(prev, 'all', 'Participants') },
                              { v: sel.dropped_single, label: 'bought only that batch', go: () => open(sel, 'dropped_single', `Bought ${U} ${prev.batch} only`) },
                              { v: sel.dropped_edition, label: 'their plan ended', go: () => open(sel, 'dropped_edition', 'Plan ended') },
                            ]
                          : [],
                      },
                      {
                        title: 'Other courses',
                        rows: [
                          { v: sel.academy, label: 'have the Academy (MAA)', go: () => open(sel, 'academy', 'Have the Academy (MAA)') },
                          { v: sel.participants - sel.academy, label: 'never took MAA', go: () => open(sel, 'no_academy', 'Never took MAA') },
                          { v: sel.inner ?? 0, label: 'have Inner Circle', go: () => open(sel, 'inner', 'Have Inner Circle') },
                          { v: sel.participants - (sel.inner ?? 0), label: 'no Inner Circle', go: () => open(sel, 'no_inner', 'No Inner Circle') },
                          !!xs && { v: xs.overlap, label: `also in ${otherName}`, go: () => bx(sel, 'overlap', `Also in ${otherName}`) },
                        ],
                      },
                      {
                        title: 'Money',
                        rows: [
                          { v: sel.revenue, money: true, label: 'from this batch', go: () => open(sel, 'single', 'Bought this batch') },
                          !!xs?.paid && { v: Math.round(sel.revenue / xs.paid), money: true, label: 'per paying person', bar: false },
                          !!xs && { v: xs.free, label: 'got it free', go: () => bx(sel, 'free', 'Got it free (₹0)') },
                          !!xs && { v: xs.coupons, label: 'used a coupon', go: () => bx(sel, 'coupon', 'Used a coupon') },
                          !!xs && { v: xs.failed, label: 'tried to pay and did not', go: () => bx(sel, 'failed', 'Failed payments') },
                          !!xs && { v: xs.new_ltv, money: true, label: 'spent so far by its new people (all courses)', go: () => bx(sel, 'new_ltv', 'New people: spent so far') },
                        ],
                      },
                      {
                        title: 'Loyalty',
                        rows: xr.data
                          ? [
                              { v: xr.data.loyal5, label: `done 5 or more ${U.toLowerCase()}s`, go: () => loyal(0) },
                              { v: xr.data.loyal10, label: `done 10 or more ${U.toLowerCase()}s`, go: () => loyal(1) },
                              !!(xs && xs.latest != null && xs.latest !== sel.batch) && { v: xs!.stay, label: `new people still with us in ${U} ${xs!.latest}`, go: () => bx(sel, 'stay', `New people still here in ${U} ${xs!.latest}`) },
                            ]
                          : [],
                      },
                      {
                        title: 'The open batch',
                        rows:
                          openB && forecast
                            ? [
                                { v: openB.participants, label: `in ${U} ${openB.batch} after ${forecast.daysSoFar} days`, go: () => open(openB, 'all', 'Participants so far') },
                                { v: forecast.sameDayLast, label: `${U} ${forecast.last.batch} had by the same day`, go: () => open(forecast.last, 'single_by', `Bought by day ${forecast.daysSoFar}`, addDays(forecast.last.open, forecast.d)) },
                                { v: forecast.total, label: `expected by ${day(forecast.end)}` },
                                { v: `${n(forecast.needPerDay)} a day`, label: `needed to beat ${U} ${forecast.last.batch}` },
                                { v: `${Math.round(forecast.perDay * 10) / 10} a day`, label: 'what it is getting now' },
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
            {(() => {
              // Participants = bought the batch + on a 6-month / 1-year edition + Inner Circle members with free access
              const ic = prog === 'ss' ? sic.data?.find((x) => x.batch === sel.batch) : undefined
              const icFree = sel.ic_free ?? 0
              return (
                <StatCard
                  icon={Users}
                  tone="brand"
                  value={n(sel.participants)}
                  label="Participants"
                  hint={`${n(sel.single)} batch · ${n(sel.e6 + sel.e1)} editions${ic ? ` · ${n(icFree)} Inner Circle` : ''}`}
                  onClick={() =>
                    ic
                      ? people.openAt([ask(sel, 'all', 'Participants: batch + editions', 'Batch + editions', sel.participants - icFree), ...icAsks(sel.batch, ic.free, ic.paid).slice(0, 1)], 0)
                      : open(sel, 'all', 'Participants')
                  }
                />
              )
            })()}
            <StatCard icon={UserPlus} tone="success" value={n(sel.new)} label="New to Manifest Anything" hint={`first purchase ever, in this batch · ${pct(sel.new, sel.participants)}%`} onClick={() =>
                openSides(sel, [
                  ['new', 'New to Manifest Anything (first purchase ever)', 'New', sel.new],
                  ['returning', 'Old: bought from us before', 'Old', sel.returning],
                ])
              }
            />
            <StatCard icon={Repeat} tone="info" value={n(sel.from_prev)} label={`Continued from ${U} ${sel.batch - 1}`} hint={`${n(sel.from_prev_single)} bought ${U} ${sel.batch} again · ${n(sel.from_prev_edition)} on an edition`} onClick={() =>
                openSides(sel, [
                  ['from_prev', `Continued from ${U} ${sel.batch - 1}`, 'All continued', sel.from_prev],
                  ['from_prev_single', `Continued from ${U} ${sel.batch - 1}: bought ${U} ${sel.batch} again`, 'Bought again', sel.from_prev_single],
                  ['from_prev_edition', `Continued from ${U} ${sel.batch - 1}: on their edition`, 'On their edition', sel.from_prev_edition],
                ])
              }
            />
            <StatCard
              icon={Repeat}
              tone="teal"
              value={n(sel.other_old_back ?? 0)}
              label={`Came back (earlier ${P.short} batch)`}
              hint={`not in ${U} ${sel.batch - 1}, but in an earlier ${P.name} batch`}
              onClick={() =>
                openSides(sel, [
                  ['other_old_back', `Came back from an earlier ${P.name} batch (not in ${U} ${sel.batch - 1})`, 'Came back', sel.other_old_back ?? 0],
                  ['other_old_courses', `From other courses: first time in ${P.name}`, 'From other courses', sel.other_old_courses ?? 0],
                ])
              }
            />
            <StatCard
              icon={GraduationCap}
              tone="info"
              value={n(sel.other_old_courses ?? 0)}
              label="From other courses"
              hint={`first time in ${P.name}; bought another course from us before`}
              onClick={() =>
                openSides(sel, [
                  ['other_old_courses', `From other courses: first time in ${P.name}`, 'From other courses', sel.other_old_courses ?? 0],
                  ['other_old_back', `Came back from an earlier ${P.name} batch (not in ${U} ${sel.batch - 1})`, 'Came back', sel.other_old_back ?? 0],
                ])
              }
            />
            <StatCard className="mg-stat-left" icon={UserMinus} tone="danger" value={n(sel.dropped)} label={sel.close ? `Left after ${U} ${sel.batch - 1}` : `From ${U} ${sel.batch - 1}, not in yet`} hint={`${n(sel.dropped_single)} bought ${U} ${sel.batch - 1}, not ${sel.batch} · ${n(sel.dropped_edition)} edition ended`} onClick={() =>
                openSides(sel, [
                  ['dropped', `In ${U} ${sel.batch - 1}, not in ${U} ${sel.batch}`, 'All who left', sel.dropped],
                  ['dropped_single', `Bought ${U} ${sel.batch - 1}, not ${U} ${sel.batch}`, `Bought ${U} ${sel.batch - 1} only`, sel.dropped_single],
                  ['dropped_edition', `Edition ended with ${U} ${sel.batch - 1}`, 'Edition ended', sel.dropped_edition],
                ])
              }
            />
            <StatCard
              icon={GraduationCap}
              tone="purple"
              value={n(sel.participants - sel.academy)}
              label="Not taken Academy (MAA) yet"
              hint={`${n(sel.academy)} have taken Manifest Anything Academy`}
              onClick={() =>
                openSides(sel, [
                  ['no_academy', 'Not taken Manifest Anything Academy (MAA) yet', 'Not taken', sel.participants - sel.academy],
                  ['academy', 'Have taken Manifest Anything Academy (MAA)', 'Taken', sel.academy],
                ])
              }
            />
            <StatCard
              icon={Crown}
              tone="warning"
              value={n(sel.participants - (sel.inner ?? 0))}
              label="Not taken Inner Circle yet"
              hint={`${n(sel.inner ?? 0)} have taken Inner Circle`}
              onClick={() =>
                openSides(sel, [
                  ['no_inner', 'Not taken Inner Circle yet', 'Not taken', sel.participants - (sel.inner ?? 0)],
                  ['inner', 'Have taken Inner Circle', 'Taken', sel.inner ?? 0],
                ])
              }
            />
            <StatCard icon={Sparkles} tone="orange" value={n(sel.only_ss)} label={`Only ever bought ${P.name}`} hint={`no other course, ever · ${n(sel.only_ss_new)} new + ${n(sel.only_ss - sel.only_ss_new)} from earlier batches`} onClick={() =>
                openSides(sel, [
                  ['only_ss', `Only ever bought ${P.name}`, 'All', sel.only_ss],
                  ['only_ss_new', `Only ever bought ${P.name}: new in this batch`, 'New', sel.only_ss_new],
                  ['only_ss_old', `Only ever bought ${P.name}: from earlier batches`, 'From earlier batches', sel.only_ss - sel.only_ss_new],
                ])
              }
            />
            <StatCard icon={IndianRupee} tone="teal" value={rs(sel.revenue)} label="Revenue" hint="single-batch purchases" onClick={() => open(sel, 'single', 'Revenue: bought this batch')} />
            {(() => {
              const ic = prog === 'ss' ? sic.data?.find((x) => x.batch === sel.batch) : undefined
              return ic ? (
                <StatCard icon={Crown} tone="purple" value={n(ic.free)} label="Inner Circle members (free access)" hint={`had Inner Circle when ${U} ${sel.batch} started; counted in the ${n(sel.participants)} participants${ic.paid ? ` · ${n(ic.paid)} other IC members bought it too` : ''}${ic.linked === false ? ' · Inner Circle is not linked to this batch on TagMango' : ''}`} onClick={() => people.openAt(icAsks(sel.batch, ic.free, ic.paid), 0)} />
              ) : null
            })()}
            {prog === 'ss' && maaCard(sel.batch)}
            {prog === 'mog' && ms.data && (
              <StatCard icon={UserMinus} tone="danger" value={n(ms.data.stopped)} label="Stopped Sampann Sadhana after MoG" hint={`of ${n(ms.data.were)} who were in Sampann Sadhana before their first MoG (${pct(ms.data.stopped, ms.data.were)}%) · all seasons`} onClick={() => people.openAt(mssAsks('all'), 0)} />
            )}
          </div>

          {xs && (
            <div style={{ marginTop: 16 }}>
              <Panel title={`${U} ${sel.batch}: money & follow-up`} hint="Click a number for the people">
                <div className="stat-grid">
                  <StatCard icon={CreditCard} tone="danger" className="mg-stat-left" value={n(xs.failed)} label="Failed payments" hint="tried to buy, did not: call them" onClick={() => bx(sel, 'failed', 'Failed payments: tried, did not buy')} />
                  <StatCard icon={Ticket} tone="warning" value={n(xs.coupons)} label="Used a coupon" hint={xs.codes ? `top codes: ${xs.codes}` : 'mostly one-time 100% off codes'} onClick={() => bx(sel, 'coupon', 'Used a coupon')} />
                  <StatCard icon={Gift} tone="info" value={n(xs.free)} label="Got it free (₹0)" onClick={() => bx(sel, 'free', 'Got it free (₹0)')} />
                  <StatCard icon={Wallet} tone="teal" value={xs.paid ? rs(Math.round(sel.revenue / xs.paid)) : rs(0)} label="Average paid" hint={`per paying single buyer · ${n(xs.paid)} paid`} onClick={() => open(sel, 'single', 'Bought this batch')} />
                  <StatCard icon={IndianRupee} tone="success" value={rs(xs.new_ltv)} label="New people's spend so far" hint={xs.new ? `${n(xs.new)} new · ≈ ${rs(Math.round(xs.new_ltv / xs.new))} each, all courses` : undefined} onClick={() => bx(sel, 'new_ltv', 'New people: spent with us so far')} />
                  {xs.latest != null && xs.latest !== sel.batch && (
                    <StatCard icon={HeartHandshake} tone="purple" value={n(xs.stay)} label={`New people still here in ${U} ${xs.latest}`} hint={`${pct(xs.stay, xs.new)}% of ${n(xs.new)} new`} onClick={() => bx(sel, 'stay', `New people still here in ${U} ${xs.latest}`)} />
                  )}
                  <StatCard icon={Users} tone="info" value={n(xs.overlap)} label={`Also in ${otherName}`} hint={`${pct(xs.overlap, sel.participants)}% of participants`} onClick={() => bx(sel, 'overlap', `Also in ${otherName}`)} />
                  {xr.data && (
                    <StatCard icon={Award} tone="orange" value={n(xr.data.loyal5)} label={`Loyal: 5+ ${P.name} ${U.toLowerCase()}s`} hint={`${n(xr.data.loyal10)} did 10+ · all ${U.toLowerCase()}s`} onClick={() => loyal(0)} />
                  )}
                </div>
                {prog === 'mog' && (
                  <>
                    <div className="mg-row-title">Pay What You Want: what single buyers paid</div>
                    <ShareBar
                      parts={[
                        { name: 'Free (₹0)', value: xs.free, color: C.muted, onClick: () => bx(sel, 'free', 'Paid ₹0') },
                        { name: '₹1 to ₹99', value: xs.b1, color: C.e6, onClick: () => bx(sel, 'b1', 'Paid ₹1 to ₹99') },
                        { name: '₹100 to ₹499', value: xs.b2, color: C.info, onClick: () => bx(sel, 'b2', 'Paid ₹100 to ₹499') },
                        { name: '₹500 and more', value: xs.b3, color: C.e1, onClick: () => bx(sel, 'b3', 'Paid ₹500 and more') },
                      ]}
                    />
                  </>
                )}
              </Panel>
            </div>
          )}

          <div className="mg-grid-2">
            <Panel title={`${U} ${sel.batch} at a glance`} hint="Who the participants are. Click a part for the people">
              <div className="mg-row-title">New to us, or bought before?</div>
              <ShareBar
                parts={[
                  { name: 'New to Manifest Anything', value: sel.new, color: C.new, onClick: () => open(sel, 'new', 'New to Manifest Anything') },
                  { name: 'Bought from us before', value: sel.returning, color: C.repeat, onClick: () => open(sel, 'returning', 'Bought from us before') },
                ]}
              />
              <div className="mg-row-title">How they joined this batch</div>
              <ShareBar
                parts={[
                  { name: 'Bought this batch', value: sel.single, color: C.info, onClick: () => open(sel, 'single', 'Bought this batch') },
                  { name: '6-month edition', value: sel.e6, color: C.e6, onClick: () => open(sel, 'e6', '6-month edition') },
                  { name: '1-year edition', value: sel.e1, color: C.e1, onClick: () => open(sel, 'e1', '1-year edition') },
                  ...(sel.ic_free ? [{ name: 'Inner Circle (free)', value: sel.ic_free, color: C.ic, onClick: () => people.openAt(icAsks(sel.batch, sel.ic_free!, 0).slice(0, 1), 0) }] : []),
                ]}
              />
              <div className="mg-row-title">Have they taken the Academy (MAA)?</div>
              <ShareBar
                parts={[
                  { name: 'Took Academy', value: sel.academy, color: C.maa, onClick: () => open(sel, 'academy', 'Also took Manifest Anything Academy (MAA)') },
                  { name: 'Never took Academy', value: sel.participants - sel.academy, color: C.muted, onClick: () => open(sel, 'no_academy', 'Never took Manifest Anything Academy (MAA)') },
                ]}
              />
              {prev && (
                <>
                  <div className="mg-row-title">What {U} {prev.batch}&apos;s {n(prev.participants)} people did</div>
                  <ShareBar
                    parts={[
                      { name: `Bought ${U} ${sel.batch} again`, value: sel.from_prev_single, color: C.info, onClick: () => open(sel, 'from_prev_single', `From ${U} ${prev.batch}: bought ${U} ${sel.batch} again`) },
                      { name: 'Continued on their edition', value: sel.from_prev_edition, color: C.e6, onClick: () => open(sel, 'from_prev_edition', `From ${U} ${prev.batch}: continued on their edition`) },
                      { name: sel.close ? 'Did not buy again' : 'Not bought yet', value: sel.dropped_single, color: C.bad, onClick: () => open(sel, 'dropped_single', `Bought ${U} ${prev.batch}, not ${U} ${sel.batch}`) },
                      { name: 'Edition ended', value: sel.dropped_edition, color: C.muted, onClick: () => open(sel, 'dropped_edition', `Edition ended with ${U} ${prev.batch}`) },
                    ]}
                  />
                </>
              )}
            </Panel>

            <Panel
              title="When new people register"
              hint={`Only the ${n(newTotal(sel))} people buying from us for the first time · sale ${day(sel.open)} – ${sel.close ? day(sel.close) : 'open'} (start = service made on TagMango, end = last registration)`}
            >
              <div className="mg-row-title" style={{ marginTop: 0 }}>Week by week</div>
              <Bars
                height={120}
                legend={VIAS.filter((v) => sel.newreg?.[v.via]?.n).map((v) => ({ name: `${v.name} ${n(sel.newreg?.[v.via]?.n ?? 0)}`, color: v.color }))}
                bars={Array.from({ length: Math.max(sel.nweeks, 1) }, (_, w) => {
                  // the week's days: from the sale start, 7 days each; the last week ends at the last registration (or today)
                  const from = addDays(sel.open, w * 7)
                  const endAll = sel.close ?? data.today
                  const to = addDays(from, 6) < endAll ? addDays(from, 6) : endAll
                  const parts = VIAS.map((v) => ({ value: newWeek(sel, w, v.via), color: v.color, name: v.name }))
                  return {
                    label: `Week ${w + 1}`,
                    note: `${pct(newWeek(sel, w), newTotal(sel))}%`,
                    tip: `Week ${w + 1}: ${day(from)} – ${day(to)}\n${n(newWeek(sel, w))} new people${parts.filter((x) => x.value).length > 1 ? `\n${parts.filter((x) => x.value).map((x) => `${x.name} ${n(x.value)}`).join('\n')}` : ''}\nClick for the list`,
                    onClick: () => people.open({ title: `${U} ${sel.batch} · new people, week ${w + 1} (${day(from)} – ${day(to)})`, kind: prog, a: String(sel.batch), b: 'new_between', from, to, dateLabel: 'Registered' }),
                    parts,
                  }
                })}
              />
              <div className="mg-row-title">Last 3 days before the last registration</div>
              {sel.close ? (
                <div
                  className="mg-big is-clickable"
                  title="Click for the list"
                  onClick={() =>
                    people.open({ title: `${U} ${sel.batch} · new people in the last 3 days (${day(addDays(sel.close!, -2))} – ${day(sel.close)})`, kind: prog, a: String(sel.batch), b: 'new_between', from: addDays(sel.close!, -2), to: sel.close, dateLabel: 'Registered' })
                  }
                >
                  <b className="mg-num">{n(newLast3(sel))}</b> new people <span className="muted">({pct(newLast3(sel), newTotal(sel))}% · usual {usualLast3}%)</span>
                  <div className="muted small">
                    {day(addDays(sel.close, -2))} – {day(sel.close)}
                  </div>
                </div>
              ) : (
                <div className="muted small">The sale is still open.</div>
              )}
            </Panel>
          </div>

          {openB && forecast && (
            <div style={{ marginTop: 16 }}>
              <Panel
                title={`${U} ${openB.batch}: where it is heading`}
                hint={`Sale open ${forecast.daysSoFar} days (since ${day(openB.open)}) · expected end ≈ ${day(forecast.end)} (${U} ${forecast.last.batch}'s sale ran ${forecast.saleDays} days) · ${forecast.daysLeft} days left`}
              >
                <div className="stat-grid">
                  <StatCard icon={Users} tone="brand" value={n(forecast.soFar)} label={`Bought ${U} ${openB.batch} so far`} hint={`single-batch registrations in ${forecast.daysSoFar} days · ≈ ${Math.round(forecast.perDay * 10) / 10} a day`} onClick={() => open(openB, 'single', 'Bought this batch so far')} />
                  <StatCard
                    icon={Repeat}
                    tone="info"
                    value={n(forecast.sameDayLast)}
                    label={`${U} ${forecast.last.batch} at the same point`}
                    onClick={() => open(forecast.last, 'single_by', `Bought by day ${forecast.daysSoFar} of the sale`, addDays(forecast.last.open, forecast.d))}
                    hint={`in its first ${forecast.daysSoFar} days · ${forecast.soFar >= forecast.sameDayLast ? `${n(forecast.soFar - forecast.sameDayLast)} ahead now` : `${n(forecast.sameDayLast - forecast.soFar)} behind now`}`}
                  />
                  <StatCard icon={Crown} tone="purple" value={n(forecast.editions)} label="Already in through their plan" hint={`6-month / 1-year edition holders: ${U} ${openB.batch} is included, no new purchase`} onClick={() => open(openB, 'editions', 'Already in through their 6-month / 1-year plan')} />
                  <StatCard
                    icon={Sparkles}
                    tone="success"
                    value={`≈ ${n(forecast.total)}`}
                    label={`Expected by ${day(forecast.end)}`}
                    hint={`≈ ${n(forecast.expStay)} from ${U} ${forecast.last.batch} + ≈ ${n(forecast.expNew)} new (last ${forecast.six.length} batches' average)`}
                  />
                  <StatCard
                    icon={Target}
                    tone={forecast.perDay >= forecast.needPerDay ? 'teal' : 'danger'}
                    value={`${n(forecast.needPerDay)} / day`}
                    label={`To beat ${U} ${forecast.last.batch}`}
                    hint={`${n(forecast.need)} more by ${day(forecast.end)} (${forecast.daysLeft} days) · now ≈ ${Math.round(forecast.perDay * 10) / 10} / day`}
                  />
                </div>
                <div className="muted small" style={{ marginTop: 12, lineHeight: 1.6 }}>
                  <div>
                    <b>Where the expected number comes from:</b> over the last {forecast.six.length} batches ({U} {forecast.six[0]?.batch}–{forecast.last.batch}), on average <b>{Math.round(forecast.stayRate * 100)}%</b> of a batch&apos;s people went on to the next batch, and each batch brought about <b>{n(forecast.expNew)}</b> new people. {Math.round(forecast.stayRate * 100)}% of {U} {forecast.last.batch}&apos;s {n(forecast.last.participants)} ≈ <b>{n(forecast.expStay)}</b>, plus ≈ {n(forecast.expNew)} new = <b>≈ {n(forecast.total)}</b>. So far: {n(openB.from_prev)} have come from {U} {forecast.last.batch} and {n(openB.new)} are new.
                  </div>
                  <div style={{ marginTop: 4 }}>
                    <b>Target:</b> to beat {U} {forecast.last.batch} (<Num v={forecast.last.participants} go={() => open(forecast.last, 'all', 'Participants')} />), {U} {openB.batch} needs {n(forecast.target)}: <Num v={openB.participants} go={() => open(openB, 'all', 'Participants so far')} /> are in, so {n(forecast.need)} more in the {forecast.daysLeft} days left = <b>{n(forecast.needPerDay)} registrations a day</b>.
                  </div>
                </div>
              </Panel>
            </div>
          )}

          <div style={{ marginTop: 16 }}>
            <Panel title={`${U} by ${U.toLowerCase()}`} hint={`Click a bar or a row to open that ${U.toLowerCase()}`}>
              <Bars
                legend={[
                  { name: 'Single batch', color: C.info },
                  { name: '6-month edition', color: C.e6 },
                  { name: '1-year edition', color: C.e1 },
                  ...(prog === 'ss' ? [{ name: 'Inner Circle (free)', color: C.ic }] : []),
                ]}
                bars={all.map((b) => ({
                  label: `${U[0]}${b.batch}`,
                  dim: !b.close,
                  onClick: () => setPick(b.batch),
                  parts: [
                    { value: b.single, color: C.info, name: 'Single batch' },
                    { value: b.e6, color: C.e6, name: '6-month edition' },
                    { value: b.e1, color: C.e1, name: '1-year edition' },
                    { value: b.ic_free ?? 0, color: C.ic, name: 'Inner Circle (free)' },
                  ],
                }))}
              />
              <div className="table-wrap" style={{ marginTop: 16 }}>
                <table className="table table-compact mg-table">
                  <thead>
                    <tr>
                      <th>{U}</th>
                      <th>Sale</th>
                      <th className="num">Participants</th>
                      <th className="num">Change</th>
                      <th className="num" title="First purchase ever is this batch: never bought anything from us before">New</th>
                      <th className="num" title="Had bought from us before this batch (an earlier batch or any other course)">Old</th>
                      {prog === 'ss' && <th className="num" title="Inner Circle members with free access (counted in Participants and Old)">Inner Circle</th>}
                      <th className="num" title="Old people who were in the previous batch too (and the % of the previous batch)">Prev batch carried forward</th>
                      <th className="num" title={`Old, not in the previous batch, but in an earlier ${P.name} batch`}>Came back (earlier {P.short} batch)</th>
                      <th className="num" title={`Old, first time in ${P.name}: bought another course from us before`}>From other courses</th>
                      <th className="num" title="People of the previous batch who are not in this batch">Prev batch not carried forward</th>
                      <th className="num" title="Have Manifest Anything Academy (MAA)">Have Academy</th>
                      <th className="num" title="Never took Manifest Anything Academy">No Academy</th>
                      <th className="num">Revenue</th>
                      <th className="num">Avg paid</th>
                      <th className="num">Failed payments</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...all].reverse().map((b) => {
                      const p = all.find((x) => x.batch === b.batch - 1)
                      const ch = p ? change(b.participants, p.participants) : 0
                      // a number in the table → its people (with the other side of the same column pair as switch buttons)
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
                      const newOld = (at: number) =>
                        people.openAt([ask(b, 'new', 'New to Manifest Anything (first purchase ever)', 'New', b.new), ask(b, 'returning', 'Old: bought from us before', 'Old', b.returning)], at)
                      // Old = previous batch carried forward + other old
                      const oldParts = (at: number) =>
                        people.openAt(
                          [
                            ask(b, 'returning', 'Old: bought from us before', 'All old', b.returning),
                            ...(p ? [ask(b, 'from_prev', `Old: carried forward from ${U} ${b.batch - 1}`, `From ${U} ${b.batch - 1}`, b.from_prev)] : []),
                            ask(b, 'other_old_back', `Old: came back from an earlier ${P.name} batch`, 'Came back', b.other_old_back ?? 0),
                            ask(b, 'other_old_courses', `Old: from other courses (first time in ${P.name})`, 'From other courses', b.other_old_courses ?? 0),
                          ],
                          at,
                        )
                      const carried = (at: number) =>
                        people.openAt(
                          [
                            ask(b, 'from_prev', `Carried forward from ${U} ${b.batch - 1}`, 'Carried forward', b.from_prev),
                            ask(b, 'dropped', `In ${U} ${b.batch - 1}, not in ${U} ${b.batch}`, 'Not carried forward', b.dropped),
                          ],
                          at,
                        )
                      const academy = (at: number) =>
                        people.openAt(
                          [ask(b, 'academy', 'Have Manifest Anything Academy (MAA)', 'Have Academy', b.academy), ask(b, 'no_academy', 'No Manifest Anything Academy (MAA)', 'No Academy', b.participants - b.academy)],
                          at,
                        )
                      return (
                        <tr key={b.batch} className={b.batch === sel.batch ? 'is-clickable is-active' : 'is-clickable'} onClick={() => setPick(b.batch)}>
                          <td>
                            <b>{U} {b.batch}</b>
                            {!b.close && <span className="badge badge-warning" style={{ marginLeft: 6 }}>open</span>}
                          </td>
                          <td className="nowrap small">
                            {day(b.open)} – {b.close ? day(b.close) : 'now'}
                          </td>
                          <td className="num">
                            <b>{num(b.participants, () => open(b, 'all', 'Participants'))}</b>
                          </td>
                          <td className={`num ${ch > 0 ? 'text-success' : ch < 0 ? 'text-danger' : ''}`}>{p && b.close ? `${ch > 0 ? '+' : ''}${ch}%` : '-'}</td>
                          <td className="num">
                            {num(b.new, () => newOld(0))} <span className="muted small">{pct(b.new, b.participants)}%</span>
                          </td>
                          <td className="num">
                            {num(b.returning, () => newOld(1))} <span className="muted small">{pct(b.returning, b.participants)}%</span>
                          </td>
                          {prog === 'ss' && <td className="num">{b.ic_free ? num(b.ic_free, () => people.openAt(icAsks(b.batch, b.ic_free!, 0).slice(0, 1), 0)) : '0'}</td>}
                          <td className="num">
                            {p ? (
                              <>
                                {num(b.from_prev, () => oldParts(1))} <span className="muted small">{pct(b.from_prev, p.participants)}%</span>
                              </>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="num">
                            {num(b.other_old_back ?? 0, () => oldParts(p ? 2 : 1))} <span className="muted small">{pct(b.other_old_back ?? 0, b.participants)}%</span>
                          </td>
                          <td className="num">
                            {num(b.other_old_courses ?? 0, () => oldParts(p ? 3 : 2))} <span className="muted small">{pct(b.other_old_courses ?? 0, b.participants)}%</span>
                          </td>
                          <td className="num">
                            {p && b.close ? (
                              <>
                                {num(b.dropped, () => carried(1))} <span className="muted small">{pct(b.dropped, p.participants)}%</span>
                              </>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="num">
                            {num(b.academy, () => academy(0))} <span className="muted small">{pct(b.academy, b.participants)}%</span>
                          </td>
                          <td className="num">{num(b.participants - b.academy, () => academy(1))}</td>
                          <td className="num">{b.revenue ? <span className="mg-num" onClick={() => open(b, 'single', 'Revenue: bought this batch')}>{rs(b.revenue)}</span> : rs(0)}</td>
                          <td className="num">{xOf(b)?.paid ? rs(Math.round(b.revenue / xOf(b)!.paid)) : '-'}</td>
                          <td className="num">{xOf(b)?.failed ? num(xOf(b)!.failed, () => bx(b, 'failed', 'Failed payments: tried, did not buy')) : '0'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
          {prog === 'mog' && ma.data && (
            <div style={{ marginTop: 16 }}>
              <Panel title="What Magic of Gratitude people bought after it" hint="Purchases after their first Magic of Gratitude. Click a number for the people">
                <MogAfterBody d={ma.data} open={maOpen} />
              </Panel>
            </div>
          )}
          {prog === 'mog' && ms.data && (
            <Panel title="Were in Sampann Sadhana, then stopped after Magic of Gratitude" hint="By the month of their first Magic of Gratitude. Click a bar or a number for the people">
              <MogSsBody d={ms.data} open={(m, at) => people.openAt(mssAsks(m), at)} />
            </Panel>
          )}
            </>
          )}
        </>
      )}
      {people.modal}
    </>
  )
}

type MogAfterCat = { cat: string; people: number; people_new: number; revenue: number; revenue_new: number }
type MogAfter = { people: number; new: number; mog_revenue: number; any: number; any_new: number; after_revenue: number; after_revenue_new: number; cats: MogAfterCat[] }
const MOG_CATS: Record<string, string> = { ss: 'Sampann Sadhana', maa: 'Academy', ic: 'Inner Circle', method: 'Manifest Anything Method', adv: 'Advanced courses', other: 'Other courses' }
/** Magic of Gratitude: what its people bought after their first MoG, all of them and those for whom MoG was the first purchase from us */
function MogAfterBody({ d, open }: { d: MogAfter; open: (b: string, who: 'all' | 'new', t: string, count?: number) => void }) {
  const none = d.people - d.any
  const noneNew = d.new - d.any_new
  return (
    <>
      <div className="mss-head">
        <div>
          Magic of Gratitude brought <b>{rs(d.mog_revenue)}</b> from <b>{n(d.people)}</b> people. <b>{n(d.new)}</b> ({pct(d.new, d.people)}%) came to us first through it.
          <br />
          After their first MoG, <b className="mg-num" onClick={() => open('any', 'all', 'Bought something after MoG', d.any)}>{n(d.any)}</b> ({pct(d.any, d.people)}%) bought more: <b>{rs(d.after_revenue)}</b>. Of the people who came first through MoG,{' '}
          <b className="mg-num" onClick={() => open('any', 'new', 'Bought something after MoG', d.any_new)}>{n(d.any_new)}</b> ({pct(d.any_new, d.new)}%) bought more: <b>{rs(d.after_revenue_new)}</b>.
          <br />
          <b className="mg-num text-danger" onClick={() => open('none', 'all', 'Nothing bought after MoG', none)}>{n(none)}</b> bought nothing after it ({n(noneNew)} of them came first through MoG).
        </div>
        <button type="button" className="btn btn-sm" onClick={() => runAsWorkflow(() => open('none', 'all', 'Nothing bought after MoG', none))} title="Opens New workflow in a new tab, for the people who bought nothing after MoG">
          <Workflow size={13} /> Workflow for them
        </button>
      </div>
      <div className="table-wrap" style={{ marginTop: 10 }}>
        <table className="table mg-table">
          <thead>
            <tr>
              <th>Bought after MoG</th>
              <th className="num">People</th>
              <th className="num">Revenue</th>
              <th className="num">MoG was their first purchase</th>
              <th className="num">Their revenue</th>
            </tr>
          </thead>
          <tbody>
            {d.cats.map((c) => (
              <tr key={c.cat}>
                <td>{MOG_CATS[c.cat] ?? c.cat}</td>
                <td className="num">
                  <b className="mg-num" onClick={() => open(c.cat, 'all', MOG_CATS[c.cat] ?? c.cat, c.people)}>{n(c.people)}</b> <span className="muted small">{pct(c.people, d.people)}%</span>
                </td>
                <td className="num">{rs(c.revenue)}</td>
                <td className="num">
                  <span className="mg-num" onClick={() => open(c.cat, 'new', MOG_CATS[c.cat] ?? c.cat, c.people_new)}>{n(c.people_new)}</span> <span className="muted small">{pct(c.people_new, d.new)}%</span>
                </td>
                <td className="num">{rs(c.revenue_new)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="muted small" style={{ marginTop: 8 }}>
        A person can be in more than one row. Revenue = what they paid for these courses after their first Magic of Gratitude.
      </div>
    </>
  )
}

type MogSs = { were: number; stopped: number; months: { m: string; were: number; continued: number; stopped: number }[] }
/** Magic of Gratitude: people who were in Sampann Sadhana before it, month by month: still coming to SS batches, or stopped */
function MogSsBody({ d, open }: { d: MogSs; open: (m: string, at: number) => void }) {
  return (
    <>
      <div className="mss-head">
        <div>
          <b className="mg-num" onClick={() => open('all', 2)}>{n(d.were)}</b> people were in Sampann Sadhana before their first Magic of Gratitude.{' '}
          <b className="mg-num text-danger" onClick={() => open('all', 0)}>{n(d.stopped)}</b> ({pct(d.stopped, d.were)}%) have not come to any Sampann Sadhana batch since.
        </div>
        <button type="button" className="btn btn-sm" onClick={() => runAsWorkflow(() => open('all', 0))} title="Opens New workflow in a new tab, for the people who stopped">
          <Workflow size={13} /> Workflow to bring them back
        </button>
      </div>
      <Bars
        legend={[
          { name: 'Still coming to SS', color: C.e1 },
          { name: 'Stopped SS', color: C.bad },
        ]}
        bars={d.months.map((m) => ({
          label: monthName(m.m),
          tip: `First MoG in ${monthName(m.m)}\n${n(m.were)} were in Sampann Sadhana before\n${n(m.continued)} still coming\n${n(m.stopped)} stopped (${pct(m.stopped, m.were)}%)\nClick for the people`,
          onClick: () => open(m.m, 0),
          parts: [
            { value: m.continued, color: C.e1, name: 'Still coming to SS' },
            { value: m.stopped, color: C.bad, name: 'Stopped SS' },
          ],
        }))}
      />
      <div className="muted small" style={{ marginTop: 8 }}>
        Stopped = no Sampann Sadhana batch that started after their first Magic of Gratitude (6-month / 1-year plan members count as coming). Recent months have had only 1 or 2 batches since, so their numbers will still go down.
      </div>
    </>
  )
}
