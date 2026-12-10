import { CalendarClock, CalendarX2, UserCheck } from 'lucide-react'
import { PageHead, StatCard } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, Num, Panel, Story, monthName, n, pct, usePeople, useRpc, type Ask, type Point } from './parts'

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

  const num = (value: number, go: () => void, cls = '') =>
    value ? (
      <span className={`mg-num ${cls}`} onClick={go}>
        {n(value)}
      </span>
    ) : (
      <span className="muted">0</span>
    )

  return (
    <>
      <PageHead title="Expired & Renewals" subtitle="Sampann Sadhana 6-month and 1-year, MAA and Inner Circle: who is active, whose membership ends soon, and who ended and didn't come back." onExport={exportCsv} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : (
        <>
          <Story title={`${n(sum('ending30'))} ending in 30 days · ${n(sum('not_back'))} to win back`} points={points} />

          <div className="stat-grid">
            <StatCard icon={UserCheck} tone="success" value={n(sum('active'))} label="Active memberships" hint="all four together" onClick={() => across('active', 'Active now')} />
            <StatCard icon={CalendarClock} tone="warning" value={n(sum('ending30'))} label="End in the next 30 days" onClick={() => across('ending30', 'End in the next 30 days')} />
            <StatCard icon={CalendarClock} tone="warning" value={n(sum('ending90'))} label="End in the next 3 months" onClick={() => across('ending90', 'End in the next 3 months')} />
            <StatCard icon={CalendarClock} tone="orange" value={n(sum('ending180'))} label="End in the next 6 months" onClick={() => across('ending180', 'End in the next 6 months')} />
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
        </>
      )}
      {people.modal}
    </>
  )
}
