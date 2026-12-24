import { useEffect, useState } from 'react'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { CalendarDays, CreditCard, GraduationCap, IndianRupee, PhoneCall, Repeat, Sparkles, Ticket, UserMinus, UserPlus, Users } from 'lucide-react'
import { PageHead } from '@/components/ui'
import { earn, usePrices, CeoActions, CeoBlock, CeoNumbers, CeoHead, CeoTiles, ViewToggle, useReportView, vsWords, type Health } from './ceo'
import { downloadCsv } from '@/lib/csv'
import { addDays, Bars, C, change, day, monthName, n, Num, Panel, pct, rs, ShareBar, StatCard, Story, usePeople, useRpc, type Ask, type Bar, type Point } from './parts'

type Src = 'ic' | 'maa' | 'ss' | 'dmm' | 'other' | 'new'
type Data = {
  today: string
  name: string
  first: string | null
  last: string | null
  buyers: number
  new: number
  old: number
  revenue: number
  paid: number
  free: number
  src: Record<Src, number>
  had_ss: number
  had_dmm: number
  had_maa: number
  had_ic: number
  had_pvb: number
  maa_now: number
  no_maa: number
  last7: number
  days: { d: string; n: number; amount: number }[]
}

// where a buyer came from: the biggest thing they had bought from us before (Inner Circle first, then MAA, ...)
const SOURCES: { key: Src; name: string; tab: string; color: string }[] = [
  { key: 'ss', name: 'Had Sampann Sadhana', tab: 'Sampann Sadhana', color: C.info },
  { key: 'maa', name: 'Had MAA', tab: 'MAA', color: C.maa },
  { key: 'ic', name: 'Had Inner Circle', tab: 'Inner Circle', color: C.ic },
  { key: 'other', name: 'Other courses only', tab: 'Other courses', color: C.repeat },
  { key: 'new', name: 'First purchase from us', tab: 'First purchase', color: C.new },
]

const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime()) / 86400000)
// buyers and money in the first `k` days of a sale
const firstDays = (x: Data, k: number) => x.days.slice(0, k).reduce((s, d) => ({ n: s.n + d.n, amount: s.amount + Number(d.amount) }), { n: 0, amount: 0 })

/** One product's buyers (Amiett, CEO view), e.g. "VISION BOARD 2027": how many bought, new or old, where they came from, sales day by day;
 *  with `prev` (last year's edition) a same-days-of-the-sale comparison. */
/**
 * A product report found by its TagMango id (products.external_ref), not its name: a course renamed on TagMango
 * keeps its report. The current names are read first, then the report runs on them as before.
 */
export function ProductPageByTm({ tm, title, label, prev }: { tm: string; title: string; label?: string; prev?: { tm: string; label: string } }) {
  const tenant = useTenant()
  const [names, setNames] = useState<Record<string, string> | null>(null)
  const prevTm = prev?.tm ?? ''
  useEffect(() => {
    let live = true
    setNames(null)
    db()
      .from('products')
      .select('name, external_ref')
      .eq('tenant_id', tenant.id)
      .in('external_ref', [tm, prevTm].filter(Boolean))
      .then(({ data }) => {
        if (!live) return
        setNames(Object.fromEntries(((data ?? []) as { name: string; external_ref: string }[]).map((r) => [r.external_ref, r.name])))
      })
    return () => {
      live = false
    }
  }, [tenant.id, tm, prevTm])
  if (!names) return null
  return (
    <ProductPage
      name={names[tm] ?? tm}
      title={title}
      label={label}
      prev={prev && names[prev.tm] ? { name: names[prev.tm], label: prev.label } : undefined}
    />
  )
}

export function ProductPage({ name, title, label, prev }: { name: string; title: string; label?: string; prev?: { name: string; label: string } }) {
  const { data, error } = useRpc<Data>('mgmt_product', { p_name: name }, [name])
  const [view, setView] = useReportView()
  const prices = usePrices()
  const old = useRpc<Data>('mgmt_product', { p_name: prev?.name ?? '' }, [prev?.name])
  const xarg = prev ? `${name}|${prev.name}` : name
  const xr = useRpc<{ full_price: number | null; full: number; discount: number; free: number; coupons: number; failed: number; prev_not: number }>('mgmt_x_product', { p_arg: xarg }, [xarg])
  const px = (b: string, t: string) => people.open({ title: `${label ?? title} · ${t}`, kind: 'px', a: xarg, b, dateLabel: 'Date' })
  const people = usePeople()
  const me = label ?? title
  // the same number of sale days in both years: from each one's first sale up to today's day of this sale
  const cmp =
    data?.first && prev && old.data?.first
      ? (() => {
          const k = daysBetween(data.first, data.today) + 1
          return { k, cur: firstDays(data, k), old: firstDays(old.data, k), oldEnd: addDays(old.data.first, k - 1), o: old.data }
        })()
      : null
  const askOf = (pname: string, ptitle: string, b: string, t: string, from?: string): Ask => ({ title: `${ptitle} · ${t}`, kind: 'product', a: pname, b, dateLabel: 'Bought on', from: from ?? null })
  const both = (b: string, t: string, at: number, fromOld?: string, fromCur?: string, nOld?: number, nCur?: number) =>
    prev &&
    people.openAt(
      [
        { ...askOf(prev.name, prev.label, b, t, fromOld), tab: prev.label, count: nOld },
        { ...askOf(name, me, b, t, fromCur), tab: me, count: nCur },
      ],
      at,
    )

  const ask = (b: string, t: string, tab?: string, count?: number): Ask => ({ title: `${title} · ${t}`, kind: 'product', a: name, b, dateLabel: 'Bought on', tab, count })
  const buyers = (at: number) =>
    data && people.openAt([ask('all', 'All buyers', 'All', data.buyers), ask('new', 'New to Manifest Anything', 'New', data.new), ask('old', 'Bought from us before', 'Old', data.old)], at)
  const money = (at: number) => data && people.openAt([ask('paid', 'Paid', 'Paid', data.paid), ask('free', 'Free (₹0)', 'Free', data.free)], at)
  const sources = (at: number) => data && people.openAt(SOURCES.map((s) => ask(`src:${s.key}`, s.name, s.tab, data.src[s.key])), at)
  const maa = (at: number) => data && people.openAt([ask('no_maa', 'Not in MAA now', 'Not in MAA', data.no_maa), ask('maa_now', 'MAA active now', 'MAA active', data.maa_now)], at)
  const had = (b: string, t: string) => people.open(ask(b, t))
  const onDay = (d: string, count: number) => people.open({ ...ask('day', `Bought on ${day(d)}`, undefined, count), from: d })
  // the sales chart: a bar a day for a short sale; a bar a week (up to about a year) or a month for a long one, so the bars stay readable
  const sales = data ? salesBars(data.days, data.today, (from, to, label, count) => people.open({ ...ask('between', `Bought ${label}`, undefined, count), from, to }), onDay) : null

  const top = data ? [...SOURCES].sort((a, b) => data.src[b.key] - data.src[a.key])[0] : null
  const points: Point[] = data
    ? [
        ...(cmp && prev
          ? [
              {
                tone: (cmp.cur.n >= cmp.old.n ? 'good' : 'bad') as Point['tone'],
                text: (
                  <>
                    First {cmp.k} days of the sale: <Num v={cmp.cur.n} go={() => both('by', `Bought in the first ${cmp.k} days`, 1, cmp.oldEnd, data.today, cmp.old.n, cmp.cur.n)} /> buyers in {me} vs{' '}
                    <Num v={cmp.old.n} go={() => both('by', `Bought in the first ${cmp.k} days`, 0, cmp.oldEnd, data.today, cmp.old.n, cmp.cur.n)} /> in {prev.label}
                    {cmp.old.n ? ` (${change(cmp.cur.n, cmp.old.n) >= 0 ? '+' : ''}${change(cmp.cur.n, cmp.old.n)}%)` : ''}; revenue {rs(cmp.cur.amount)} vs {rs(cmp.old.amount)}.
                  </>
                ),
              },
              {
                tone: 'info' as const,
                text: (
                  <>
                    <Num v={data.had_pvb} go={() => had('had_pvb', `Bought ${prev.label} too`)} /> of {prev.label}&apos;s <Num v={cmp.o.buyers} go={() => both('all', 'All buyers', 0, undefined, undefined, cmp.o.buyers, data.buyers)} /> buyers have bought {me} so far.
                  </>
                ),
              },
            ]
          : []),
        {
          tone: 'info',
          text: (
            <>
              <Num v={data.buyers} go={() => buyers(0)} /> people bought {title} so far{data.first ? ` (sale from ${day(data.first)})` : ''}, for <Num v={data.revenue} money go={() => money(0)} />.{' '}
              <Num v={data.last7} go={() => buyers(0)} /> of them in the last 7 days.
            </>
          ),
        },
        {
          tone: pct(data.new, data.buyers) >= 20 ? 'good' : 'warn',
          text: (
            <>
              Only <Num v={data.new} go={() => buyers(1)} /> ({pct(data.new, data.buyers)}%) are new to Manifest Anything; <Num v={data.old} go={() => buyers(2)} /> had bought from us before
              {top && data.src[top.key] ? (
                <>
                  , mostly people who {top.key === 'new' ? 'are new' : top.key === 'other' ? 'bought other courses' : `had ${top.tab}`} (<Num v={data.src[top.key]} go={() => sources(SOURCES.indexOf(top))} />)
                </>
              ) : null}
              .
            </>
          ),
        },
        {
          tone: 'good',
          text: (
            <>
              <Num v={data.no_maa} go={() => maa(0)} /> buyers are not in MAA now, people to offer the Academy to.
            </>
          ),
        },
        ...(data.free
          ? [
              {
                tone: 'warn' as const,
                text: (
                  <>
                    <Num v={data.free} go={() => money(1)} /> got it free (₹0).
                  </>
                ),
              },
            ]
          : []),
      ]
    : []

  const exportCsv = () => {
    if (!data) return
    const out: unknown[][] = [['Date', 'Buyers', 'Amount']]
    for (const d of data.days) out.push([d.d, d.n, d.amount])
    downloadCsv(out, `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-by-day`)
  }

  return (
    <>
      <PageHead title={title} subtitle="Who bought it, new or old, where they came from, and sales day by day." onExport={exportCsv} actions={<ViewToggle view={view} onChange={setView} />} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : !data.buyers ? (
        <div className="card empty">No buyers yet.</div>
      ) : (
        <>
          {view === 'classic' && <Story title={`${title}: ${n(data.buyers)} buyers · ${rs(data.revenue)}`} points={points} />}

          {view === 'beta' ? (
            (() => {
              const d = cmp ? change(cmp.cur.n, cmp.old.n) : 0
              const health: Health = !cmp ? 'warn' : d >= 0 ? 'good' : d >= -20 ? 'warn' : 'bad'
              return (
                <>
                  <CeoHead
                    eyebrow={`${me}${data.first ? ` · sale from ${day(data.first)}` : ''}`}
                    sentence={
                      <>
                        <b>{n(data.buyers)}</b> people bought it for <b>{rs(data.revenue)}</b>
                        {cmp && prev ? (
                          <>
                            ; in the same {cmp.k} days, {prev.label} had <b>{n(cmp.old.n)}</b>
                          </>
                        ) : null}
                        . Only <b>{n(data.new)}</b> are new to Manifest Anything.
                      </>
                    }
                    health={health}
                    why={cmp && prev ? `${vsWords(d, prev.label)} over the same days; money ${rs(cmp.cur.amount)} vs ${rs(cmp.old.amount)}.` : `${n(data.last7)} bought in the last 7 days.`}
                  />
                  <CeoTiles
                    tiles={[
                      { label: 'Buyers', value: n(data.buyers), delta: cmp ? d : null, sub: cmp && prev ? `vs ${n(cmp.old.n)} in ${prev.label}, same days` : undefined, onClick: () => buyers(0) },
                      { label: 'Money', value: rs(data.revenue), delta: cmp ? change(cmp.cur.amount, cmp.old.amount) : null, sub: `${n(data.paid)} paid · ${n(data.free)} free`, onClick: () => money(0) },
                      { label: 'Last 7 days', value: n(data.last7), sub: 'buyers', onClick: () => buyers(0) },
                      { label: 'Failed payments', value: n(xr.data?.failed ?? 0), upIsGood: false, sub: 'tried to pay, did not finish', onClick: () => px('failed', 'Failed payments: tried, did not buy') },
                      { label: 'Not in MAA', value: n(data.no_maa), sub: 'offer the Academy', onClick: () => maa(0) },
                    ]}
                  />
                  <CeoBlock title="What to do now">
                  <CeoActions
                    actions={[
                      ...(prev && xr.data ? [{ text: <>bought {prev.label} but not {me} yet. Call them while the sale is on.</>, count: xr.data.prev_not, go: () => px('prev_not', `Bought ${prev.label}, not ${me} yet`), tone: 'bad' as const, earn: earn(xr.data.prev_not, data.paid ? Math.round(data.revenue / data.paid) : 0, 10) }] : []),
                      ...(xr.data ? [{ text: <>tried to pay and did not finish.</>, count: xr.data.failed, go: () => px('failed', 'Failed payments: tried, did not buy'), tone: 'bad' as const, earn: earn(xr.data.failed, data.paid ? Math.round(data.revenue / data.paid) : 0, 1, 'if they all finish paying') }] : []),
                      { text: <>buyers are not in the Academy. Offer MAA.</>, count: data.no_maa, go: () => maa(0), tone: 'good', earn: earn(data.no_maa, prices.maa, 20, 'MAA') },
                      { text: <>buyers are in MAA now. Offer them Inner Circle.</>, count: data.maa_now, go: () => maa(1), tone: 'good', earn: earn(data.maa_now, prices.ic, 100, 'Inner Circle') },
                      { text: <>are new to us. Welcome them and offer Sampann Sadhana.</>, count: data.new, go: () => buyers(1), tone: 'good', earn: earn(data.new, prices.ss, 10, 'Sampann Sadhana') },
                      { text: <>got it free. Turn them into paying customers.</>, count: data.free, go: () => money(1), earn: earn(data.free, prices.ss, 10, 'Sampann Sadhana') },
                    ]}
                  />
                  </CeoBlock>
                  <CeoBlock title={sales!.title}>
                    <Bars bars={sales!.bars} />
                  </CeoBlock>
                  <CeoNumbers
                    groups={[
                      {
                        title: 'Buyers',
                        rows: [
                          { v: data.buyers, label: 'buyers', go: () => buyers(0) },
                          { v: data.new, label: 'new to us', go: () => buyers(1) },
                          { v: data.old, label: 'bought from us before', go: () => buyers(2) },
                          ...SOURCES.map((s, i) => ({ v: data.src[s.key], label: `came from ${s.tab}`, go: () => sources(i) })),
                          { v: data.maa_now, label: 'in MAA now', go: () => maa(1) },
                          { v: data.no_maa, label: 'not in MAA', go: () => maa(0) },
                        ],
                      },
                      {
                        title: 'Money',
                        rows: [
                          { v: data.revenue, money: true, label: 'money', go: () => money(0) },
                          { v: data.paid, label: 'paying buyers', go: () => money(0) },
                          { v: data.free, label: 'got it free', go: () => money(1) },
                          !!xr.data && { v: xr.data!.full, label: `paid full price${xr.data!.full_price ? ` (${rs(xr.data!.full_price)})` : ''}`, go: () => px('full', 'Paid full price') },
                          !!xr.data && { v: xr.data!.discount, label: 'paid less than full price', go: () => px('discount', 'Paid less than full price') },
                          !!xr.data && { v: xr.data!.coupons, label: 'used a coupon', go: () => px('coupon', 'Used a coupon') },
                          !!xr.data && { v: xr.data!.failed, label: 'tried and did not pay', go: () => px('failed', 'Failed payments') },
                        ],
                      },
                      {
                        title: prev ? `${prev.label} vs ${me}` : 'Compared',
                        rows:
                          cmp && prev
                            ? [
                                { v: cmp.cur.n, label: `buyers in the first ${cmp.k} days, now`, go: () => both('by', `Bought in the first ${cmp.k} days`, 1, cmp.oldEnd, data.today, cmp.old.n, cmp.cur.n) },
                                { v: cmp.old.n, label: `buyers in the first ${cmp.k} days, ${prev.label}`, go: () => both('by', `Bought in the first ${cmp.k} days`, 0, cmp.oldEnd, data.today, cmp.old.n, cmp.cur.n) },
                                { v: cmp.o.buyers, label: `${prev.label} buyers in all`, go: () => both('all', 'All buyers', 0, undefined, undefined, cmp.o.buyers, data.buyers) },
                                { v: data.had_pvb, label: `of them bought ${me} too`, go: () => had('had_pvb', `Bought ${prev.label} too`) },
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
            <StatCard icon={Users} tone="brand" value={n(data.buyers)} label="Buyers" hint={data.first ? `since ${day(data.first)}` : undefined} onClick={() => buyers(0)} />
            <StatCard icon={UserPlus} tone="success" value={n(data.new)} label="New to Manifest Anything" hint={`first purchase from us · ${pct(data.new, data.buyers)}%`} onClick={() => buyers(1)} />
            <StatCard icon={Repeat} tone="warning" value={n(data.old)} label="Bought from us before" hint={`${pct(data.old, data.buyers)}%`} onClick={() => buyers(2)} />
            <StatCard icon={CalendarDays} tone="info" value={n(data.last7)} label="Last 7 days" onClick={() => buyers(0)} />
            <StatCard icon={IndianRupee} tone="teal" value={rs(data.revenue)} label="Revenue" hint={`${n(data.paid)} paid · ${n(data.free)} free`} onClick={() => money(0)} />
            <StatCard icon={GraduationCap} tone="purple" value={n(data.maa_now)} label="MAA active now" onClick={() => maa(1)} />
            <StatCard className="mg-stat-left" icon={UserMinus} tone="danger" value={n(data.no_maa)} label="Not in MAA" hint="offer the Academy" onClick={() => maa(0)} />
            {data.had_pvb > 0 && <StatCard icon={Sparkles} tone="orange" value={n(data.had_pvb)} label={prev ? `Bought ${prev.label} too` : 'Bought Power of Vision Board before'} onClick={() => had('had_pvb', prev ? `Bought ${prev.label} too` : 'Bought Power of Vision Board before')} />}
            {xr.data && prev && (
              <StatCard className="mg-stat-left" icon={PhoneCall} tone="danger" value={n(xr.data.prev_not)} label={`${prev.label} buyers, no ${label ?? title} yet`} hint="call them while the sale is on" onClick={() => px('prev_not', `Bought ${prev.label}, not ${label ?? title} yet`)} />
            )}
            {xr.data && <StatCard icon={CreditCard} tone="warning" value={n(xr.data.failed)} label="Failed payments" hint="tried to buy, did not" onClick={() => px('failed', 'Failed payments: tried, did not buy')} />}
            {xr.data && <StatCard icon={Ticket} tone="info" value={n(xr.data.coupons)} label="Used a coupon" onClick={() => px('coupon', 'Used a coupon')} />}
          </div>

          <div className="mg-grid-2">
            <Panel title="Buyers at a glance" hint="Click a part for the people">
              <div className="mg-row-title" style={{ marginTop: 0 }}>New to us, or bought before?</div>
              <ShareBar
                parts={[
                  { name: 'New to Manifest Anything', value: data.new, color: C.new, onClick: () => buyers(1) },
                  { name: 'Bought from us before', value: data.old, color: C.repeat, onClick: () => buyers(2) },
                ]}
              />
              <div className="mg-row-title">Where they came from (the biggest thing they had before)</div>
              <ShareBar parts={SOURCES.map((s, i) => ({ name: s.name, value: data.src[s.key], color: s.color, onClick: () => sources(i) }))} />
              {xr.data && (
                <>
                  <div className="mg-row-title">What they paid{xr.data.full_price ? ` (full price ${rs(xr.data.full_price)})` : ''}</div>
                  <ShareBar
                    parts={[
                      { name: 'Full price', value: xr.data.full, color: C.e1, onClick: () => px('full', 'Paid full price') },
                      { name: 'Discount', value: xr.data.discount, color: C.e6, onClick: () => px('discount', 'Paid less than full price') },
                      { name: 'Free (₹0)', value: xr.data.free, color: C.muted, onClick: () => px('free', 'Got it free (₹0)') },
                    ]}
                  />
                </>
              )}
              <div className="mg-row-title">MAA today</div>
              <ShareBar
                parts={[
                  { name: 'MAA active', value: data.maa_now, color: C.maa, onClick: () => maa(1) },
                  { name: 'Not in MAA', value: data.no_maa, color: C.muted, onClick: () => maa(0) },
                ]}
              />
            </Panel>

            <Panel title="What they had bought before" hint="A buyer can be in more than one. Click a number for the people">
              <div className="table-wrap">
                <table className="table mg-table">
                  <thead>
                    <tr>
                      <th>Bought before</th>
                      <th className="num">Buyers</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      [
                        ['had_ss', 'Sampann Sadhana', data.had_ss],
                        ['had_maa', 'MAA (Academy)', data.had_maa],
                        ['had_ic', 'Inner Circle', data.had_ic],
                        ['had_pvb', 'Power of Vision Board', data.had_pvb],
                      ] as const
                    ).map(([k, label, v]) => (
                      <tr key={k}>
                        <td>{label}</td>
                        <td className="num">
                          {v ? (
                            <span className="mg-num" onClick={() => had(k, `Bought ${label} before`)}>
                              {n(v)}
                            </span>
                          ) : (
                            '0'
                          )}{' '}
                          <span className="muted small">{pct(v, data.buyers)}%</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>

          {cmp && prev && (
            <div style={{ marginTop: 16 }}>
              <Panel title={`${prev.label} vs ${me}`} hint={`Same number of sale days: ${prev.label} from ${day(cmp.o.first)}, ${me} from ${day(data.first)}. Click a number for the people`}>
                <div className="table-wrap">
                  <table className="table mg-table">
                    <thead>
                      <tr>
                        <th></th>
                        <th className="num">{prev.label}</th>
                        <th className="num">{me}</th>
                        <th className="num">Change</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(
                        [
                          [`Buyers, first ${cmp.k} days`, cmp.old.n, cmp.cur.n, false, () => both('by', `Bought in the first ${cmp.k} days`, 0, cmp.oldEnd, data.today, cmp.old.n, cmp.cur.n), () => both('by', `Bought in the first ${cmp.k} days`, 1, cmp.oldEnd, data.today, cmp.old.n, cmp.cur.n)],
                          [`Revenue, first ${cmp.k} days`, cmp.old.amount, cmp.cur.amount, true, () => both('by', `Bought in the first ${cmp.k} days`, 0, cmp.oldEnd, data.today, cmp.old.n, cmp.cur.n), () => both('by', `Bought in the first ${cmp.k} days`, 1, cmp.oldEnd, data.today, cmp.old.n, cmp.cur.n)],
                          ['Buyers, all so far', cmp.o.buyers, data.buyers, false, () => both('all', 'All buyers', 0, undefined, undefined, cmp.o.buyers, data.buyers), () => both('all', 'All buyers', 1, undefined, undefined, cmp.o.buyers, data.buyers)],
                          ['Revenue, all so far', cmp.o.revenue, data.revenue, true, () => both('paid', 'Paid', 0, undefined, undefined, cmp.o.paid, data.paid), () => both('paid', 'Paid', 1, undefined, undefined, cmp.o.paid, data.paid)],
                          ['New to Manifest Anything', cmp.o.new, data.new, false, () => both('new', 'New to Manifest Anything', 0, undefined, undefined, cmp.o.new, data.new), () => both('new', 'New to Manifest Anything', 1, undefined, undefined, cmp.o.new, data.new)],
                          ['Bought from us before', cmp.o.old, data.old, false, () => both('old', 'Bought from us before', 0, undefined, undefined, cmp.o.old, data.old), () => both('old', 'Bought from us before', 1, undefined, undefined, cmp.o.old, data.old)],
                          ['Free (₹0)', cmp.o.free, data.free, false, () => both('free', 'Free (₹0)', 0, undefined, undefined, cmp.o.free, data.free), () => both('free', 'Free (₹0)', 1, undefined, undefined, cmp.o.free, data.free)],
                        ] as const
                      ).map(([label2, a, b, money, goA, goB]) => {
                        const ch = change(Number(b), Number(a))
                        const show = (v: number, go: () => void) => (v ? <span className="mg-num" onClick={go}>{money ? rs(v) : n(v)}</span> : money ? rs(0) : '0')
                        return (
                          <tr key={label2}>
                            <td>{label2}</td>
                            <td className="num">{show(Number(a), goA)}</td>
                            <td className="num">{show(Number(b), goB)}</td>
                            <td className={`num ${a ? (ch > 0 ? 'text-success' : ch < 0 ? 'text-danger' : '') : ''}`}>{a ? `${ch > 0 ? '+' : ''}${ch}%` : '-'}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="muted small" style={{ marginTop: 8 }}>
                  {prev.label} was a live event in December and sold later as a recording, so &quot;all so far&quot; includes its sales through the year. The first-days rows compare the same stretch of both sales.
                </div>
              </Panel>
            </div>
          )}

          <div style={{ marginTop: 16 }}>
            <Panel title={sales!.title} hint={sales!.hint}>
              <Bars bars={sales!.bars} />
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

/** the sales chart's bars: by day (up to 62 days), by week (up to 60 weeks) or by month; a bar opens the people who bought in it */
function salesBars(
  days: { d: string; n: number; amount: number }[],
  today: string,
  openRange: (from: string, to: string, label: string, count: number) => void,
  openDay: (d: string, count: number) => void,
): { title: string; hint: string; bars: Bar[] } {
  const tip = (label: string, k: number, amt: number) => `${label}\n${n(k)} buyers\n${rs(amt)}${k ? '\nClick for the list' : ''}`
  if (days.length <= 62)
    return {
      title: 'Sales day by day',
      hint: "Click a bar for that day's buyers",
      bars: days.map((x) => ({
        label: day(x.d),
        note: x.d === today ? 'today' : undefined,
        tip: tip(day(x.d), x.n, Number(x.amount)),
        onClick: x.n ? () => openDay(x.d, x.n) : undefined,
        parts: [{ value: x.n, color: C.info, name: 'Buyers' }],
      })),
    }
  const weekly = days.length <= 60 * 7
  const groups: { key: string; from: string; to: string; n: number; amount: number }[] = []
  days.forEach((x, i) => {
    const key = weekly ? String(Math.floor(i / 7)) : x.d.slice(0, 7)
    const g = groups.at(-1)
    if (g && g.key === key) {
      g.to = x.d
      g.n += x.n
      g.amount += Number(x.amount)
    } else groups.push({ key, from: x.d, to: x.d, n: x.n, amount: Number(x.amount) })
  })
  return {
    title: weekly ? 'Sales week by week' : 'Sales month by month',
    hint: weekly ? "A bar is 7 days of the sale. Click a bar for that week's buyers" : "Click a bar for that month's buyers",
    bars: groups.map((g) => {
      const label = weekly ? day(g.from) : monthName(g.from.slice(0, 7))
      const span = weekly ? `${day(g.from)} to ${day(g.to)}` : monthName(g.from.slice(0, 7))
      return {
        label,
        note: g.to === today ? 'now' : undefined,
        tip: tip(span, g.n, g.amount),
        onClick: g.n ? () => openRange(g.from, g.to, weekly ? `${day(g.from)} to ${day(g.to)}` : `in ${span}`, g.n) : undefined,
        parts: [{ value: g.n, color: C.info, name: 'Buyers' }],
      }
    }),
  }
}
