import { useState } from 'react'
import { GraduationCap, PhoneCall, PhoneOff, Users } from 'lucide-react'
import { DateRangePicker, presetRange, type Range } from '@/components/DateRange'
import { PageHead, StatCard } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { Panel, Story, n, pct, rs, usePeople, useRpc, type Point } from './parts'

type Row = { key: string; buyers: number; upgraded: number; called: number; open: number; open_not_called: number; revenue: number }
type Data = { buyers: number; upgraded: number; called: number; open_not_called: number; courses: Row[] }

/** Upgrade to Academy (Amiett, CEO view): people who bought another paid course while not in the Academy — did they upgrade, were they called? */
export function UpgradePage() {
  const [range, setRange] = useState<Range>(() => presetRange('last30'))
  const { data, error } = useRpc<Data>('mgmt_upgrade', { p_from: range.from || null, p_to: range.to || null }, [range.from, range.to])
  const people = usePeople()
  // a course's buyers (or all): all / upgraded / not upgraded / called / not upgraded & not called, with switch buttons at the top
  const open = (key: string | null, b: string, _title?: string) => {
    const r = key ? data?.courses.find((x) => x.key === key) : null
    const c = r
      ? { all: r.buyers, upgraded: r.upgraded, open: r.open, called: r.called, open_not_called: r.open_not_called }
      : { all: data?.buyers, upgraded: data?.upgraded, open: data ? data.buyers - data.upgraded : undefined, called: data?.called, open_not_called: data?.open_not_called }
    const v = (k: keyof typeof c, title: string, tab: string) => ({ title: `${key ?? 'All courses'} · ${title}`, kind: 'upgrade', a: key, b: k, from: range.from || null, to: range.to || null, dateLabel: 'Bought on', tab, count: c[k] })
    const views = [v('all', 'Bought a course', 'All buyers'), v('upgraded', 'Upgraded to Academy', 'Upgraded'), v('open', 'Not upgraded', 'Not upgraded'), v('called', 'Called after buying', 'Called'), v('open_not_called', 'Not upgraded, not called', 'Not upgraded, not called')]
    people.openAt(views, Math.max(['all', 'upgraded', 'open', 'called', 'open_not_called'].indexOf(b), 0))
  }

  const points: Point[] = data
    ? [
        {
          tone: 'info',
          text: (
            <>
              <b>{n(data.buyers)}</b> people bought a paid course in these dates without being in the Academy — each one is an Academy upgrade chance.
            </>
          ),
        },
        {
          tone: pct(data.upgraded, data.buyers) >= 5 ? 'good' : 'bad',
          text: (
            <>
              Only <b>{n(data.upgraded)}</b> ({pct(data.upgraded, data.buyers)}%) have taken the Academy since.
            </>
          ),
        },
        {
          tone: data.open_not_called ? 'bad' : 'good',
          text: (
            <>
              <b>{n(data.open_not_called)}</b> have not upgraded and have <b>no call or follow-up</b> recorded in the CRM since buying{data.called ? <> ({n(data.called)} were called)</> : null}. Give these to the calling team or the AI caller first.
            </>
          ),
        },
        ...(data.courses[0]
          ? [{ tone: 'info' as const, text: <>Most chances come from <b>{data.courses[0].key}</b> ({n(data.courses[0].open)} not upgraded).</> }]
          : []),
      ]
    : []

  const exportCsv = () => {
    const out: unknown[][] = [['Course', 'Buyers (not in Academy)', 'Upgraded to Academy', 'Called', 'Not upgraded', 'Not upgraded & not called', 'Revenue']]
    for (const r of data?.courses ?? []) out.push([r.key, r.buyers, r.upgraded, r.called, r.open, r.open_not_called, r.revenue])
    downloadCsv(out, 'upgrade-to-academy')
  }

  return (
    <>
      <PageHead
        title="Upgrade to Academy"
        subtitle="People who bought another paid course in these dates while not in the Academy: did they upgrade, and were they called?"
        actions={<DateRangePicker value={range} onChange={setRange} allDates />}
        onExport={exportCsv}
      />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        <div className="card empty">Loading…</div>
      ) : (
        <>
          <Story title={`${n(data.buyers - data.upgraded)} people ready for an Academy upgrade`} points={points} />
          <div className="stat-grid">
            <StatCard icon={Users} tone="brand" value={n(data.buyers)} label="Bought a course" hint="not in the Academy then" onClick={() => open(null, 'all', 'Bought a course')} />
            <StatCard icon={GraduationCap} tone="success" value={n(data.upgraded)} label="Upgraded to Academy" hint={`${pct(data.upgraded, data.buyers)}%`} onClick={() => open(null, 'upgraded', 'Upgraded to Academy')} />
            <StatCard icon={PhoneCall} tone="info" value={n(data.called)} label="Called after buying" hint="follow-up done or AI call" onClick={() => open(null, 'called', 'Called after buying')} />
            <StatCard icon={PhoneOff} tone="danger" value={n(data.open_not_called)} label="Not upgraded, not called" hint="call these first" onClick={() => open(null, 'open_not_called', 'Not upgraded, not called')} />
          </div>
          <div style={{ marginTop: 16 }}>
            <Panel title="By course" hint="Click a number for the people">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Course</th>
                      <th className="num">Buyers</th>
                      <th className="num">Upgraded</th>
                      <th className="num">Called</th>
                      <th className="num">Not upgraded, not called</th>
                      <th className="num">Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.courses.map((r) => (
                      <tr key={r.key}>
                        <td>
                          <b>{r.key}</b>
                        </td>
                        <td className="num">
                          <span className="mg-num" onClick={() => open(r.key, 'all', 'Buyers')}>{n(r.buyers)}</span>
                        </td>
                        <td className="num">
                          {r.upgraded ? <span className="mg-num" onClick={() => open(r.key, 'upgraded', 'Upgraded')}>{n(r.upgraded)}</span> : 0} <span className="muted small">{pct(r.upgraded, r.buyers)}%</span>
                        </td>
                        <td className="num">{r.called ? <span className="mg-num" onClick={() => open(r.key, 'called', 'Called')}>{n(r.called)}</span> : 0}</td>
                        <td className="num">
                          {r.open_not_called ? <span className="mg-num text-danger" onClick={() => open(r.key, 'open_not_called', 'Not upgraded, not called')}>{n(r.open_not_called)}</span> : 0}
                        </td>
                        <td className="num">{rs(r.revenue)}</td>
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
