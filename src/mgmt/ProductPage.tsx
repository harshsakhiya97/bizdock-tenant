import { CalendarDays, GraduationCap, IndianRupee, Repeat, Sparkles, UserMinus, UserPlus, Users } from 'lucide-react'
import { PageHead, StatCard } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, Num, Panel, ShareBar, Story, day, n, pct, rs, usePeople, useRpc, type Ask, type Point } from './parts'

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
  { key: 'dmm', name: 'Had 21 Days', tab: '21 Days', color: C.e6 },
  { key: 'other', name: 'Other courses only', tab: 'Other courses', color: C.repeat },
  { key: 'new', name: 'First purchase from us', tab: 'First purchase', color: C.new },
]

/** One product's buyers (Amiett, CEO view), e.g. "VISION BOARD 2027": how many bought, new or old, where they came from, sales day by day. */
export function ProductPage({ name, title }: { name: string; title: string }) {
  const { data, error } = useRpc<Data>('mgmt_product', { p_name: name }, [name])
  const people = usePeople()

  const ask = (b: string, t: string, tab?: string, count?: number): Ask => ({ title: `${title} · ${t}`, kind: 'product', a: name, b, dateLabel: 'Bought on', tab, count })
  const buyers = (at: number) =>
    data && people.openAt([ask('all', 'All buyers', 'All', data.buyers), ask('new', 'New to Manifest Anything', 'New', data.new), ask('old', 'Bought from us before', 'Old', data.old)], at)
  const money = (at: number) => data && people.openAt([ask('paid', 'Paid', 'Paid', data.paid), ask('free', 'Free (₹0)', 'Free', data.free)], at)
  const sources = (at: number) => data && people.openAt(SOURCES.map((s) => ask(`src:${s.key}`, s.name, s.tab, data.src[s.key])), at)
  const maa = (at: number) => data && people.openAt([ask('no_maa', 'Not in MAA now', 'Not in MAA', data.no_maa), ask('maa_now', 'MAA active now', 'MAA active', data.maa_now)], at)
  const had = (b: string, t: string) => people.open(ask(b, t))
  const onDay = (d: string, count: number) => people.open({ ...ask('day', `Bought on ${day(d)}`, undefined, count), from: d })

  const top = data ? [...SOURCES].sort((a, b) => data.src[b.key] - data.src[a.key])[0] : null
  const points: Point[] = data
    ? [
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
      <PageHead title={title} subtitle="Who bought it, new or old, where they came from, and sales day by day." onExport={exportCsv} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : !data.buyers ? (
        <div className="card empty">No buyers yet.</div>
      ) : (
        <>
          <Story title={`${title}: ${n(data.buyers)} buyers · ${rs(data.revenue)}`} points={points} />

          <div className="stat-grid">
            <StatCard icon={Users} tone="brand" value={n(data.buyers)} label="Buyers" hint={data.first ? `since ${day(data.first)}` : undefined} onClick={() => buyers(0)} />
            <StatCard icon={UserPlus} tone="success" value={n(data.new)} label="New to Manifest Anything" hint={`first purchase from us · ${pct(data.new, data.buyers)}%`} onClick={() => buyers(1)} />
            <StatCard icon={Repeat} tone="warning" value={n(data.old)} label="Bought from us before" hint={`${pct(data.old, data.buyers)}%`} onClick={() => buyers(2)} />
            <StatCard icon={CalendarDays} tone="info" value={n(data.last7)} label="Last 7 days" onClick={() => buyers(0)} />
            <StatCard icon={IndianRupee} tone="teal" value={rs(data.revenue)} label="Revenue" hint={`${n(data.paid)} paid · ${n(data.free)} free`} onClick={() => money(0)} />
            <StatCard icon={GraduationCap} tone="purple" value={n(data.maa_now)} label="MAA active now" onClick={() => maa(1)} />
            <StatCard className="mg-stat-left" icon={UserMinus} tone="danger" value={n(data.no_maa)} label="Not in MAA" hint="offer the Academy" onClick={() => maa(0)} />
            {data.had_pvb > 0 && <StatCard icon={Sparkles} tone="orange" value={n(data.had_pvb)} label="Bought Power of Vision Board before" onClick={() => had('had_pvb', 'Bought Power of Vision Board before')} />}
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
                        ['had_dmm', '21 Days of Manifestation Mastery', data.had_dmm],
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

          <div style={{ marginTop: 16 }}>
            <Panel title="Sales day by day" hint="Click a bar for that day's buyers">
              <Bars
                bars={data.days.map((d) => ({
                  label: day(d.d),
                  note: d.d === data.today ? 'today' : undefined,
                  tip: `${day(d.d)}\n${n(d.n)} buyers\n${rs(d.amount)}${d.n ? '\nClick for the list' : ''}`,
                  onClick: d.n ? () => onDay(d.d, d.n) : undefined,
                  parts: [{ value: d.n, color: C.info, name: 'Buyers' }],
                }))}
              />
            </Panel>
          </div>
        </>
      )}
      {people.modal}
    </>
  )
}
