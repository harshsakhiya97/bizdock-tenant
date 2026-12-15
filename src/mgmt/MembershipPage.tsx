import { useMemo } from 'react'
import { ArrowRightLeft, BadgeIndianRupee, Crown, Gift, History, Repeat, TrendingUp, Users, Wallet } from 'lucide-react'
import { PageHead, StatCard } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, longDay, monthName, n, Num, Panel, pct, pk, rs, Story, usePeople, useRpc, type Point } from './parts'
import { CeoActions, CeoBlock, CeoHead, CeoNumbers, CeoTiles, useReportView, ViewToggle, type Health } from './ceo'

/** A membership (Happy Parenting Club VIP, Diamond): its members, paid or free, where they came from and where they went. */

type Seg = 'all' | 'paid' | 'free' | 'multi' | 'before' | 'after' | 'diamond' | 'upgraded' | 'free_paid'
type Data = {
  counts: Partial<Record<Seg, number>>
  revenue: number
  payments: number
  first: string
  months: { m: string; paid: number; free: number; revenue: number }[]
  before: { name: string; count: number }[]
  after: { name: string; count: number; revenue: number }[]
}

export function MembershipPage({ mkey, title, subtitle }: { mkey: 'vip' | 'diamond'; title: string; subtitle: string }) {
  const [view, setView] = useReportView()
  const { data: d, error } = useRpc<Data>('pk_membership', { p_key: mkey }, [mkey])
  const people = usePeople()
  const c = (s: Seg) => Number(d?.counts[s] ?? 0)
  const SEG: Record<Seg, string> = {
    all: 'all members',
    paid: 'paid',
    free: 'got it free (₹0)',
    multi: mkey === 'diamond' ? 'paid more than once (EMIs / renewals)' : 'paid more than once',
    before: 'paid for another course before',
    after: 'paid for another course after',
    diamond: 'took Diamond later',
    upgraded: 'went on to Master or Lifetime',
    free_paid: 'got it free, then paid for something',
  }
  const open = (s: Seg) => people.open(pk(`${title}: ${SEG[s]}`, 'mem', mkey, s, 'Joined'))

  const points = useMemo<Point[]>(() => {
    if (!d) return []
    const out: Point[] = [
      { tone: 'info', text: <><Num v={c('all')} go={() => open('all')} /> members: <Num v={c('paid')} go={() => open('paid')} /> paid ({pct(c('paid'), c('all'))}%) and <Num v={c('free')} go={() => open('free')} /> got it free. It brought {rs(d.revenue)} from {n(d.payments)} payments.</> },
    ]
    if (c('free')) out.push({ tone: c('free_paid') ? 'good' : 'warn', text: <>Of the free members, <Num v={c('free_paid')} go={() => open('free_paid')} /> ({pct(c('free_paid'), c('free'))}%) paid for something later.</> })
    if (mkey === 'vip') out.push({ tone: c('diamond') ? 'good' : 'bad', text: <><Num v={c('diamond')} go={() => open('diamond')} /> VIP members took Diamond later ({pct(c('diamond'), c('all'))}%).</> })
    if (mkey === 'diamond') out.push({ tone: 'info', text: <><Num v={c('multi')} go={() => open('multi')} /> paid in more than one payment (EMIs or renewals); <Num v={c('before')} go={() => open('before')} /> ({pct(c('before'), c('all'))}%) had paid for another course before{d.before[0] ? <>, most often {d.before[0].name.replace(/ Manifestation Challenge/, '')}</> : null}.</> })
    out.push({ tone: c('upgraded') ? 'good' : 'warn', text: <><Num v={c('upgraded')} go={() => open('upgraded')} /> went on to Master or Lifetime.</> })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d])

  const exportCsv = () => d && downloadCsv([['Month', 'Paid members', 'Free members', 'Revenue'], ...d.months.map((x) => [x.m, x.paid, x.free, x.revenue])], `${mkey}-membership`)

  const chart = d ? (
    <Bars
      legend={[
        { name: 'Paid', color: mkey === 'diamond' ? C.violet : C.new },
        { name: 'Free', color: C.muted },
      ]}
      bars={d.months.slice(-12).map((x) => ({
        label: monthName(x.m),
        parts: [
          { name: 'Paid', value: x.paid, color: mkey === 'diamond' ? C.violet : C.new },
          { name: 'Free', value: x.free, color: C.muted },
        ],
        tip: `${monthName(x.m)}: new members\nPaid ${n(x.paid)} · Free ${n(x.free)}\n${rs(x.revenue)}`,
      }))}
    />
  ) : null

  const lists = d && (
    <div className="mg-grid-2">
      <Panel title="What members paid for before" hint="Before they joined">
        {!d.before.length ? (
          <div className="muted small">Nothing before.</div>
        ) : (
          <table className="table mg-table">
            <tbody>
              {d.before.map((x) => (
                <tr key={x.name}>
                  <td>{x.name}</td>
                  <td className="num">{n(x.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <Panel title="What members paid for after" hint="After they joined">
        {!d.after.length ? (
          <div className="muted small">Nothing after yet.</div>
        ) : (
          <table className="table mg-table">
            <tbody>
              {d.after.map((x) => (
                <tr key={x.name}>
                  <td>{x.name}</td>
                  <td className="num">{n(x.count)}</td>
                  <td className="num">{rs(x.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  )

  const health: Health = !d ? 'warn' : pct(mkey === 'vip' ? c('diamond') : c('upgraded'), c('all')) >= 10 ? 'good' : pct(mkey === 'vip' ? c('diamond') : c('upgraded'), c('all')) >= 2 ? 'warn' : 'bad'

  return (
    <>
      <PageHead title={title} subtitle={subtitle} onExport={d ? () => void exportCsv() : undefined} actions={<ViewToggle view={view} onChange={setView} />} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!d ? (
        !error && <div className="card empty">Loading…</div>
      ) : view === 'beta' ? (
        <>
          <CeoHead
            eyebrow={title}
            sentence={
              <>
                <b>{n(c('all'))}</b> members, <b>{n(c('paid'))}</b> paid ({rs(d.revenue)}).{' '}
                {mkey === 'vip' ? (
                  <>
                    Only <b>{n(c('diamond'))}</b> took Diamond.
                  </>
                ) : (
                  <>
                    <b>{n(c('upgraded'))}</b> went on to Master or Lifetime.
                  </>
                )}
              </>
            }
            health={health}
            why={`Members since ${longDay(d.first)}; ${n(c('free'))} got it free.`}
          />
          <CeoTiles
            tiles={[
              { label: 'Members', value: n(c('all')), sub: `${n(c('paid'))} paid · ${n(c('free'))} free`, onClick: () => open('all') },
              { label: 'Money', value: rs(d.revenue), sub: `${n(d.payments)} payments`, onClick: () => open('paid') },
              ...(mkey === 'vip'
                ? [{ label: 'Took Diamond later', value: n(c('diamond')), sub: `${pct(c('diamond'), c('all'))}% of members`, onClick: () => open('diamond') }]
                : [{ label: 'Paid more than once', value: n(c('multi')), sub: 'EMIs / renewals', onClick: () => open('multi') }]),
              { label: 'Went on to Master / Lifetime', value: n(c('upgraded')), onClick: () => open('upgraded') },
            ]}
          />
          <CeoBlock title="What to do now">
            <CeoActions
              actions={[
                { text: <>got {title} free and never paid for anything. Offer them a paid course.</>, count: Math.max(c('free') - c('free_paid'), 0), go: () => open('free'), tone: 'bad' },
                ...(mkey === 'vip'
                  ? [{ text: <>paid for VIP. Offer them Diamond.</>, count: c('paid'), go: () => open('paid'), tone: 'warn' as Health }]
                  : [{ text: <>are Diamond members not yet on Master or Lifetime. Offer the next step.</>, count: Math.max(c('all') - c('upgraded'), 0), go: () => open('all'), tone: 'warn' as Health }]),
                { text: <>already went on to Master or Lifetime. Look after them.</>, count: c('upgraded'), go: () => open('upgraded'), tone: 'good' },
              ]}
            />
          </CeoBlock>
          <CeoBlock title="New members, month by month">{chart}</CeoBlock>
          {lists}
          <div style={{ marginTop: 16 }}>
            <CeoNumbers groups={[{ title: 'Members', rows: (Object.keys(SEG) as Seg[]).filter((s) => mkey === 'vip' || s !== 'diamond').map((s) => ({ v: c(s), label: SEG[s], go: () => open(s) })) }, { title: 'Money', rows: [{ v: d.revenue, money: true, label: `${n(d.payments)} payments` }] }]} />
          </div>
        </>
      ) : (
        <>
          <Story title={`${title}: ${n(c('all'))} members, ${rs(d.revenue)}`} points={points} />
          <div className="stat-grid">
            <StatCard icon={Users} tone="ink" value={n(c('all'))} label="Members" hint={`since ${longDay(d.first)}`} onClick={() => open('all')} />
            <StatCard icon={BadgeIndianRupee} tone="success" value={n(c('paid'))} label="Paid" hint={`${rs(d.revenue)} · ${n(d.payments)} payments`} onClick={c('paid') ? () => open('paid') : undefined} />
            <StatCard icon={Gift} tone="warning" value={n(c('free'))} label="Got it free (₹0)" hint={`${n(c('free_paid'))} paid for something later`} onClick={c('free') ? () => open('free') : undefined} />
            <StatCard icon={Repeat} tone="info" value={n(c('multi'))} label={mkey === 'diamond' ? 'Paid more than once (EMIs)' : 'Paid more than once'} onClick={c('multi') ? () => open('multi') : undefined} />
            <StatCard icon={History} tone="purple" value={n(c('before'))} label="Paid for another course before" onClick={c('before') ? () => open('before') : undefined} />
            <StatCard icon={ArrowRightLeft} tone="teal" value={n(c('after'))} label="Paid for another course after" onClick={c('after') ? () => open('after') : undefined} />
            {mkey === 'vip' && <StatCard icon={Crown} tone="brand" value={n(c('diamond'))} label="Took Diamond later" hint={`${pct(c('diamond'), c('all'))}% of members`} onClick={c('diamond') ? () => open('diamond') : undefined} />}
            <StatCard icon={TrendingUp} tone="orange" value={n(c('upgraded'))} label="Went on to Master / Lifetime" onClick={c('upgraded') ? () => open('upgraded') : undefined} />
            <StatCard icon={Wallet} tone="success" value={rs(c('paid') ? d.revenue / c('paid') : 0)} label="Average per paid member" />
          </div>
          <div style={{ marginTop: 16 }}>
            <Panel title="New members, month by month" hint="The month they first joined">
              {chart}
            </Panel>
          </div>
          {lists}
        </>
      )}
      {people.modal}
    </>
  )
}
