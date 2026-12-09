import { CalendarClock, CalendarX2, IndianRupee, Repeat, UserCheck, Users, Wallet } from 'lucide-react'
import { PageHead, StatCard } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, Panel, Story, change, monthName, n, pct, rs, usePeople, useRpc, type Point } from './parts'

type Month = { m: string; joined: number; purchases: number; revenue: number; ending: number; active: number }
type Data = {
  today: string
  total: number
  active: number
  expired: number
  expiring30: number
  expiring60: number
  renewed: number
  revenue: number
  due_count: number
  due_amount: number
  overdue_count: number
  months: Month[]
}

const NAMES = {
  academy: { title: 'MAA (Manifest Anything Academy)', short: 'MAA', subtitle: '12-month membership: who is active, who joined each month, who is ending and who renewed.' },
  inner: { title: 'Inner Circle', short: 'Inner Circle', subtitle: 'Yearly membership: who is active, who joined, who is ending, renewals and part payments due.' },
}

/** MAA or Inner Circle (Amiett, CEO view): members, renewals and endings month by month. */
export function MembershipPage({ program }: { program: 'academy' | 'inner' }) {
  const { data, error } = useRpc<Data>('mgmt_membership', { p_program: program }, [program])
  const people = usePeople()
  const t = NAMES[program]
  const ask = (a: string, title: string, b?: string, tab?: string, count?: number) => ({ title: `${t.short} · ${title}`, kind: program, a, b, dateLabel: 'Valid till', tab, count })
  const open = (a: string, title: string, b?: string) => people.open(ask(a, title, b))
  // the same members, three ways: switch buttons at the top of the list
  const members = (at: number) =>
    data &&
    people.openAt(
      [ask('active', 'Active members', undefined, 'Active', data.active), ask('expired', 'Ended, not renewed', undefined, 'Ended', data.expired), ask('all', 'Ever joined', undefined, 'All', data.total)],
      at,
    )
  const ending = (at: number) =>
    data && people.openAt([ask('expiring30', 'Ending in 30 days', undefined, 'In 30 days', data.expiring30), ask('expiring60', 'Ending in 60 days', undefined, 'In 60 days', data.expiring60)], at)

  const thisM = data?.today.slice(0, 7)
  const past = (data?.months ?? []).filter((m) => thisM && m.m <= thisM)
  const cur = past.at(-1)
  const last = past.at(-2)
  const prev6 = past.slice(-7, -1)
  const avg6 = prev6.length ? Math.round(prev6.reduce((s, m) => s + m.joined, 0) / prev6.length) : 0
  const next3 = (data?.months ?? []).filter((m) => thisM && m.m > thisM).slice(0, 3)

  const points: Point[] = []
  if (data) {
    points.push({
      tone: 'info',
      text: (
        <>
          <b>{n(data.active)}</b> active members today out of <b>{n(data.total)}</b> who ever joined ({pct(data.active, data.total)}%).
        </>
      ),
    })
    points.push({
      tone: data.expired ? 'bad' : 'good',
      text: (
        <>
          <b>{n(data.expired)}</b> memberships have ended and were not renewed — they already trust us and are the easiest people to bring back.
        </>
      ),
    })
    if (data.expiring60)
      points.push({
        tone: 'warn',
        text: (
          <>
            <b>{n(data.expiring30)}</b> end in the next 30 days and <b>{n(data.expiring60)}</b> in 60 days — talk to them before the date, not after.
          </>
        ),
      })
    if (cur && last) {
      const ch = change(last.joined, avg6)
      points.push({
        tone: ch >= 0 ? 'good' : 'bad',
        text: (
          <>
            {monthName(last.m)}: <b>{n(last.joined)}</b> new members ({ch >= 0 ? `${ch}% above` : `${-ch}% below`} the 6-month average of {n(avg6)}); this month so far: <b>{n(cur.joined)}</b>.
          </>
        ),
      })
    }
    points.push({
      tone: 'info',
      text: (
        <>
          <b>{n(data.renewed)}</b> members renewed at least once · lifetime revenue <b>{rs(data.revenue)}</b>
          {data.due_count ? (
            <>
              {' '}
              · <b>{rs(data.due_amount)}</b> due from {n(data.due_count)} people{data.overdue_count ? `, ${n(data.overdue_count)} overdue` : ''}
            </>
          ) : null}
          .
        </>
      ),
    })
  }

  const exportCsv = () => {
    const out: unknown[][] = [['Month', 'New members', 'Purchases', 'Revenue', 'Memberships ending', 'Active at month end']]
    for (const m of data?.months ?? []) out.push([m.m, m.joined, m.purchases, m.revenue, m.ending, m.active])
    downloadCsv(out, `${program}-by-month`)
  }

  return (
    <>
      <PageHead title={t.title} subtitle={t.subtitle} onExport={exportCsv} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : (
        <>
          <Story title={`${t.short} today: ${n(data.active)} active, ${n(data.expired)} to win back`} points={points} />
          <div className="stat-grid">
            <StatCard icon={UserCheck} tone="success" value={n(data.active)} label="Active members" onClick={() => members(0)} />
            <StatCard icon={Users} tone="brand" value={n(data.total)} label="Ever joined" onClick={() => members(2)} />
            <StatCard icon={CalendarX2} tone="danger" value={n(data.expired)} label="Ended, not renewed" hint="retarget" onClick={() => members(1)} />
            <StatCard icon={CalendarClock} tone="warning" value={n(data.expiring30)} label="Ending in 30 days" hint={`${n(data.expiring60)} in 60 days`} onClick={() => ending(0)} />
            <StatCard icon={Repeat} tone="info" value={n(data.renewed)} label="Renewed" hint="2 or more terms" onClick={() => open('renewed', 'Renewed')} />
            <StatCard icon={IndianRupee} tone="teal" value={rs(data.revenue)} label="Revenue" hint="all time" />
            {program === 'inner' && <StatCard icon={Wallet} tone="orange" value={rs(data.due_amount)} label="Part payments due" hint={`${n(data.due_count)} people · ${n(data.overdue_count)} overdue`} onClick={() => open('due', 'Part payments due')} />}
          </div>

          <div className="mg-grid-2">
            <Panel title="New members each month" hint="Click a month for the people">
              <Bars
                height={150}
                bars={past.map((m) => ({ label: monthName(m.m), dim: m.m === thisM, onClick: () => open('joined', `Joined in ${monthName(m.m)}`, m.m), parts: [{ value: m.joined, color: C.new, name: 'New members' }] }))}
              />
            </Panel>
            <Panel title="Memberships ending each month" hint={`Past months: ended · next months: due to end${next3.length ? ` (${next3.map((m) => `${monthName(m.m)} ${n(m.ending)}`).join(', ')})` : ''}`}>
              <Bars
                height={150}
                bars={(data.months ?? []).slice(-12).map((m) => ({
                  label: monthName(m.m),
                  onClick: () => open('ending', `Ending in ${monthName(m.m)}`, m.m),
                  parts: [{ value: m.ending, color: thisM && m.m > thisM ? C.e6 : C.bad, name: thisM && m.m > thisM ? 'Due to end' : 'Ended' }],
                }))}
              />
            </Panel>
          </div>
          <div style={{ marginTop: 16 }}>
            <Panel title="Active members at each month end">
              <Bars height={150} bars={past.map((m) => ({ label: monthName(m.m), dim: m.m === thisM, parts: [{ value: m.active, color: C.brand, name: 'Active' }] }))} />
            </Panel>
          </div>
        </>
      )}
      {people.modal}
    </>
  )
}
