import { useMemo } from 'react'
import { PageHead } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { longDay, n, Num, Panel, pk, rs, Story, usePeople, useRpc, type Point } from './parts'
import { CeoActions, CeoBlock, CeoHead, CeoTiles, useReportView, ViewToggle, type Health } from './ceo'

/** Expired & Renewals: every membership together: who is active, whose ends soon, who ended without coming back, who renewed. */

type M = { all: number; active: number; soon: number; expired: number; renewed: number; revenue: number; next_end: string | null }
const MEMBERSHIPS: { key: string; label: string; rule: string; soon: string }[] = [
  { key: 'diamond', label: 'Diamond Membership', rule: '12 months from the last purchase', soon: 'ends in 60 days' },
  { key: 'vip', label: 'Happy Parenting Club VIP (paid)', rule: '12 months from the last purchase', soon: 'ends in 60 days' },
  { key: 'coach', label: 'Coach Certification', rule: '12 months from the last purchase', soon: 'ends in 60 days' },
  { key: 'master', label: 'Master Parenting Coach', rule: '12 months from the last purchase', soon: 'ends in 60 days' },
  { key: 'ashtlaxmi', label: 'AshtLaxmi 28-Days (monthly)', rule: '1 month from the last payment', soon: 'ends in 7 days' },
  { key: 'lifetime', label: 'Lifetime (Master / Practitioner Coach Club)', rule: 'never ends', soon: '' },
]
const SEG = { all: 'everyone', active: 'active', soon: 'ending soon', expired: 'ended, not renewed', renewed: 'renewed' } as const

export function ExpiredPage() {
  const [view, setView] = useReportView()
  const { data, error } = useRpc<Record<string, M>>('pk_expiry', {}, [])
  const people = usePeople()
  const m = (k: string): M => data?.[k] ?? { all: 0, active: 0, soon: 0, expired: 0, renewed: 0, revenue: 0, next_end: null }
  const label = (k: string) => MEMBERSHIPS.find((x) => x.key === k)?.label ?? k
  const open = (k: string, s: keyof typeof SEG) => people.open(pk(`${label(k)}: ${SEG[s]}`, 'member', k, s, s === 'all' ? 'Joined' : 'Last purchase'))
  const shown = MEMBERSHIPS.filter((x) => m(x.key).all)
  const soon = shown.reduce((t, x) => t + m(x.key).soon, 0)
  const ended = shown.reduce((t, x) => t + m(x.key).expired, 0)
  const active = shown.reduce((t, x) => t + m(x.key).active, 0)

  const points = useMemo<Point[]>(() => {
    if (!data) return []
    const out: Point[] = [{ tone: 'info', text: <><b>{n(active)}</b> memberships are active right now.</> }]
    for (const x of shown) {
      const v = m(x.key)
      if (v.soon) out.push({ tone: 'warn', text: <><Num v={v.soon} go={() => open(x.key, 'soon')} /> {x.label} {v.soon === 1 ? 'membership' : 'memberships'} {x.soon}. Remind them now.</> })
      if (v.expired) out.push({ tone: 'bad', text: <><Num v={v.expired} go={() => open(x.key, 'expired')} /> {x.label} ended and did not renew.</> })
      if (v.renewed) out.push({ tone: 'good', text: <><Num v={v.renewed} go={() => open(x.key, 'renewed')} /> renewed {x.label}.</> })
    }
    const next = shown.filter((x) => x.key !== 'ashtlaxmi' && x.key !== 'lifetime' && m(x.key).next_end).sort((a, b) => String(m(a.key).next_end).localeCompare(String(m(b.key).next_end)))[0]
    if (next) out.push({ tone: 'flat', text: <>The first yearly membership to end: {next.label} on {longDay(m(next.key).next_end)}.</> })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  const exportCsv = () =>
    downloadCsv([['Membership', 'Validity', 'Everyone', 'Active', 'Ending soon', 'Ended, not renewed', 'Renewed', 'Revenue', 'Next end'], ...shown.map((x) => [x.label, x.rule, m(x.key).all, m(x.key).active, m(x.key).soon, m(x.key).expired, m(x.key).renewed, m(x.key).revenue, m(x.key).next_end ?? ''])], 'expired-renewals')

  const health: Health = ended > active * 0.2 ? 'bad' : soon || ended ? 'warn' : 'good'

  return (
    <>
      <PageHead title="Expired & Renewals" subtitle="Every membership together: who is active, whose ends soon, who ended and did not come back." onExport={data ? exportCsv : undefined} actions={<ViewToggle view={view} onChange={setView} />} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        !error && <div className="card empty">Loading…</div>
      ) : view === 'beta' ? (
        <>
          <CeoHead
            eyebrow="Expired & Renewals"
            sentence={
              <>
                <b>{n(active)}</b> active memberships. <b>{n(soon)}</b> end soon and <b>{n(ended)}</b> ended without renewing.
              </>
            }
            health={health}
            why="Ending soon: yearly ones in the next 60 days, AshtLaxmi in the next 7 days."
          />
          <CeoTiles
            tiles={shown.map((x) => ({ label: x.label, value: n(m(x.key).active), sub: `active · ${n(m(x.key).expired)} ended · ${n(m(x.key).renewed)} renewed`, onClick: () => open(x.key, 'active') }))}
          />
          <CeoBlock title="What to do now">
            <CeoActions
              actions={shown.flatMap((x) => [
                { text: <>{x.label}: ended and did not renew. Call them back.</>, count: m(x.key).expired, go: () => open(x.key, 'expired'), tone: 'bad' as Health },
                { text: <>{x.label}: {x.soon}. Remind them to renew.</>, count: m(x.key).soon, go: () => open(x.key, 'soon'), tone: 'warn' as Health },
              ])}
            />
          </CeoBlock>
        </>
      ) : (
        <>
          <Story title={`${n(active)} active memberships, ${n(soon)} ending soon, ${n(ended)} ended`} points={points} />
          <Panel title="Every membership" hint="Click a number for the people">
            <div className="table-wrap">
              <table className="table mg-table">
                <thead>
                  <tr>
                    <th>Membership</th>
                    <th>Valid for</th>
                    <th className="num">Everyone</th>
                    <th className="num">Active</th>
                    <th className="num">Ending soon</th>
                    <th className="num">Ended, not renewed</th>
                    <th className="num">Renewed</th>
                    <th className="num">Revenue</th>
                    <th>Next end</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((x) => {
                    const v = m(x.key)
                    return (
                      <tr key={x.key}>
                        <td>
                          <b>{x.label}</b>
                        </td>
                        <td className="small muted">{x.rule}</td>
                        {(['all', 'active', 'soon', 'expired', 'renewed'] as const).map((s) => (
                          <td key={s} className="num" style={s === 'expired' && v.expired ? { color: 'var(--danger)' } : undefined}>
                            <Num v={v[s]} go={() => open(x.key, s)} />
                          </td>
                        ))}
                        <td className="num">{rs(v.revenue)}</td>
                        <td className="small">{v.next_end ? longDay(v.next_end) : '-'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
          <div className="muted small" style={{ marginTop: 10 }}>
            Validity is worked out from the purchase dates (TagMango has no end dates for these): yearly memberships run 12 months from the last purchase, AshtLaxmi 28-Days one month. Renewed: yearly ones bought again 10 months or more after joining; AshtLaxmi paid in two or more months.
          </div>
        </>
      )}
      {people.modal}
    </>
  )
}
