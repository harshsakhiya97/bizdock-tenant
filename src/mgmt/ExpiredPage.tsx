import { PageHead } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, Panel, Story, monthName, n, pct, usePeople, useRpc, type Point } from './parts'

type Prog = { prog: 'ss' | 'academy' | 'inner'; ended: number; came_back: number; not_back: number; ending30: number; active: number }
type Data = { today: string; programs: Prog[]; months: { m: string; ss: number; academy: number; inner: number }[] }

const NAME = { ss: 'Sampann Sadhana editions', academy: 'MAA', inner: 'Inner Circle' }
const COLOR = { ss: C.e6, academy: C.e1, inner: C.brand }

/** Expired & renewals (Amiett, CEO view): whose access ended, who came back, who didn't (retarget), who ends soon. */
export function ExpiredPage() {
  const { data, error } = useRpc<Data>('mgmt_expiry', {}, [])
  const people = usePeople()
  const thisM = data?.today.slice(0, 7)

  const ask = (p: Prog['prog'], what: 'ended' | 'came_back' | 'not_back' | 'ending30' | 'active' | 'month', title: string, month?: string) => {
    const t = (x: string) => `${NAME[p]} · ${x}`
    if (what === 'month') {
      if (p === 'ss') return people.open({ title: t(title), kind: 'expiry', a: 'ss', b: month, dateLabel: 'Ends' })
      return people.open({ title: t(title), kind: p, a: 'ending', b: month ?? null, dateLabel: 'Valid till' })
    }
    // a membership's people, several ways: switch buttons at the top of the list
    const row = (data?.programs ?? []).find((x) => x.prog === p)
    const v = (k: typeof what, x: string, tab: string, count?: number) =>
      p === 'ss'
        ? { title: t(x), kind: 'expiry', a: 'ss', b: k, dateLabel: 'Ends', tab, count }
        : { title: t(x), kind: p, a: { ended: 'expired', not_back: 'expired', came_back: 'renewed', ending30: 'expiring30', active: 'active', month: 'ending' }[k], dateLabel: 'Valid till', tab, count }
    const views =
      p === 'ss'
        ? [v('active', 'Active now', 'Active', row?.active), v('ended', 'Ended', 'Ended', row?.ended), v('came_back', 'Came back', 'Came back', row?.came_back), v('not_back', 'Not back', 'Not back', row?.not_back), v('ending30', 'Ending in 30 days', 'Ending in 30 days', row?.ending30)]
        : [v('active', 'Active now', 'Active', row?.active), v('not_back', 'Ended, not renewed', 'Ended', row?.not_back), v('ending30', 'Ending in 30 days', 'Ending in 30 days', row?.ending30)]
    const keys = p === 'ss' ? ['active', 'ended', 'came_back', 'not_back', 'ending30'] : ['active', what === 'ended' ? 'ended' : 'not_back', 'ending30']
    const at = p === 'ss' ? keys.indexOf(what) : what === 'active' ? 0 : what === 'ending30' ? 2 : 1
    people.openAt(views, Math.max(at, 0))
    void title
  }

  const progs = data?.programs ?? []
  const notBack = progs.reduce((s, p) => s + p.not_back, 0)
  const soon = progs.reduce((s, p) => s + p.ending30, 0)
  const points: Point[] = data
    ? [
        {
          tone: notBack ? 'bad' : 'good',
          text: (
            <>
              <b>{n(notBack)}</b> people's access has ended and they have not come back: {progs.map((p) => `${NAME[p.prog]} ${n(p.not_back)}`).join(' · ')}.
            </>
          ),
        },
        ...progs
          .filter((p) => p.prog === 'ss' && p.ended)
          .map<Point>((p) => ({
            tone: pct(p.came_back, p.ended) >= 50 ? 'good' : 'warn',
            text: (
              <>
                Of <b>{n(p.ended)}</b> Sampann Sadhana editions that ended, <b>{n(p.came_back)}</b> ({pct(p.came_back, p.ended)}%) came back for another batch or edition.
              </>
            ),
          })),
        {
          tone: soon ? 'warn' : 'flat',
          text: (
            <>
              <b>{n(soon)}</b> more end in the next 30 days — reach them before their access stops.
            </>
          ),
        },
        { tone: 'info', text: <>These people already paid us once. A renewal message or call to them costs far less than finding a new student.</> },
      ]
    : []

  const exportCsv = () => {
    const out: unknown[][] = [['Membership', 'Active', 'Ended', 'Came back', 'Not back (retarget)', 'Ending in 30 days']]
    for (const p of progs) out.push([NAME[p.prog], p.active, p.ended, p.came_back, p.not_back, p.ending30])
    downloadCsv(out, 'expired-and-renewals')
  }

  return (
    <>
      <PageHead title="Expired & Renewals" subtitle="Sampann Sadhana editions, MAA and Inner Circle: whose access ended, who came back, who to retarget, and who ends soon." onExport={exportCsv} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : (
        <>
          <Story title={`${n(notBack)} people to win back · ${n(soon)} ending in 30 days`} points={points} />
          <section className="panel">
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Membership</th>
                    <th className="num">Active now</th>
                    <th className="num">Ended</th>
                    <th className="num">Came back</th>
                    <th className="num">Not back — retarget</th>
                    <th className="num">Ending in 30 days</th>
                  </tr>
                </thead>
                <tbody>
                  {progs.map((p) => (
                    <tr key={p.prog}>
                      <td>
                        <b>{NAME[p.prog]}</b>
                      </td>
                      <td className="num">
                        <span className="mg-num" onClick={() => ask(p.prog, 'active', 'Active now')}>{n(p.active)}</span>
                      </td>
                      <td className="num">
                        <span className="mg-num" onClick={() => ask(p.prog, 'ended', 'Ended')}>{n(p.ended)}</span>
                      </td>
                      <td className="num">
                        {p.prog === 'ss' ? (
                          <span className="mg-num" onClick={() => ask(p.prog, 'came_back', 'Came back')}>{n(p.came_back)}</span>
                        ) : (
                          <span className="muted small">renewals count as active</span>
                        )}
                      </td>
                      <td className="num">
                        <span className="mg-num text-danger" onClick={() => ask(p.prog, 'not_back', 'Not back')}>{n(p.not_back)}</span>
                      </td>
                      <td className="num">
                        <span className="mg-num" onClick={() => ask(p.prog, 'ending30', 'Ending in 30 days')}>{n(p.ending30)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <div style={{ marginTop: 16 }}>
            <Panel title="Endings month by month" hint="Past months: ended · coming months: due to end. Click a number in the table for the people.">
              <Bars
                legend={(['ss', 'academy', 'inner'] as const).map((p) => ({ name: NAME[p], color: COLOR[p] }))}
                bars={data.months.map((m) => ({
                  label: monthName(m.m),
                  note: thisM && m.m > thisM ? 'coming' : undefined,
                  parts: (['ss', 'academy', 'inner'] as const).map((p) => ({ value: m[p], color: COLOR[p], name: NAME[p] })),
                }))}
              />
              <div className="table-wrap" style={{ marginTop: 14 }}>
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th>Month</th>
                      {(['ss', 'academy', 'inner'] as const).map((p) => (
                        <th key={p} className="num">
                          {NAME[p]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...data.months].reverse().map((m) => (
                      <tr key={m.m}>
                        <td>
                          {monthName(m.m)}
                          {thisM && m.m > thisM && <span className="badge badge-warning" style={{ marginLeft: 6 }}>coming</span>}
                        </td>
                        {(['ss', 'academy', 'inner'] as const).map((p) => (
                          <td key={p} className="num">
                            {m[p] ? <span className="mg-num" onClick={() => ask(p, 'month', `Ending in ${monthName(m.m)}`, m.m)}>{n(m[p])}</span> : '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </>
      )}
      {people.modal}
    </>
  )
}
