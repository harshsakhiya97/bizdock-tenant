import { useMemo } from 'react'
import { ArrowRight } from 'lucide-react'
import { PageHead } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { n, Num, Panel, pct, pk, rs, ShareBar, Story, usePeople, useRpc, C, type Point } from './parts'
import { CeoActions, CeoBlock, CeoHead, CeoTiles, useReportView, ViewToggle, type Health } from './ceo'

/** Upgrades: the course ladder (Bootcamp → Coach → Master → Lifetime, Happy Parenting VIP → Diamond → Master):
 *  of the people on one step, how many went on to the next, and who hasn't yet (the upsell list). */

type Pair = { from: number; yes: number; no: number; revenue: number; avg_days?: number | null; median_days?: number | null }
type Data = { pairs: Record<string, Pair>; steps: Record<string, { people: number; revenue: number }> }

const STEP: Record<string, string> = {
  bootcamp: '3 Days Bootcamp (paid)',
  coach: 'Coach Certification (Parenting / Practitioner)',
  master: 'Master Parenting Coach',
  mcc_life: 'Lifetime: Master Coach Club',
  pcc_life: 'Lifetime: Practitioner Coach Club',
  vip: 'Happy Parenting Club VIP (paid)',
  diamond: 'Diamond Membership',
}
const PATHS: { title: string; pairs: string[] }[] = [
  { title: 'Coach path', pairs: ['bootcamp>coach', 'coach>master', 'master>mcc_life', 'coach>pcc_life'] },
  { title: 'Parenting path', pairs: ['vip>diamond', 'diamond>master'] },
]
const name = (pair: string) => pair.split('>').map((s) => STEP[s] ?? s)

export function UpgradesPage() {
  const [view, setView] = useReportView()
  const { data, error } = useRpc<Data>('pk_upgrades', {}, [])
  const people = usePeople()
  const p = (k: string): Pair => data?.pairs[k] ?? { from: 0, yes: 0, no: 0, revenue: 0 }
  const open = (k: string, seg: 'from' | 'yes' | 'no') => {
    const [a, b] = name(k)
    const title = seg === 'from' ? a : seg === 'yes' ? `${a}, then ${b}` : `${a}, not yet ${b}`
    people.open(pk(title, 'upgrade', k, seg, seg === 'yes' ? `Took ${b.split(':')[0]}` : 'Joined'))
  }
  const all = PATHS.flatMap((x) => x.pairs)
  const best = [...all].filter((k) => p(k).from).sort((a, b) => pct(p(b).yes, p(b).from) - pct(p(a).yes, p(a).from))

  const points = useMemo<Point[]>(() => {
    if (!data) return []
    return all
      .filter((k) => p(k).from)
      .map((k) => {
        const [a, b] = name(k)
        const x = p(k)
        const r = pct(x.yes, x.from)
        return {
          tone: r >= 20 ? 'good' : r >= 5 ? 'warn' : 'bad',
          text: (
            <>
              Of <Num v={x.from} go={() => open(k, 'from')} /> on {a}, <Num v={x.yes} go={() => open(k, 'yes')} /> ({r}%) went on to {b}; <Num v={x.no} go={() => open(k, 'no')} /> not yet.
              {x.median_days != null ? <> Half of them took {n(x.median_days)} days or less.</> : null}
            </>
          ),
        } as Point
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  const exportCsv = () =>
    downloadCsv(
      [['From', 'To', 'People on the step', 'Went on', '%', 'Not yet', 'Money from the next step', 'Days (middle)', 'Days (average)'], ...all.map((k) => [...name(k), p(k).from, p(k).yes, pct(p(k).yes, p(k).from), p(k).no, p(k).revenue, p(k).median_days ?? '', p(k).avg_days ?? ''])],
      'upgrades',
    )

  const top = best[0]
  const low = best[best.length - 1]
  const health: Health = !top ? 'warn' : pct(p(low).yes, p(low).from) >= 10 ? 'good' : pct(p(low).yes, p(low).from) >= 3 ? 'warn' : 'bad'

  return (
    <>
      <PageHead title="Upgrades" subtitle="The course ladder: how many went on to the next step, how many days it took, and who hasn't yet." onExport={data ? exportCsv : undefined} actions={<ViewToggle view={view} onChange={setView} />} />
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        !error && <div className="card empty">Loading…</div>
      ) : view === 'beta' ? (
        <>
          {top && (
            <CeoHead
              eyebrow="Upgrades"
              sentence={
                <>
                  The best step is <b>{name(top)[0]}</b> to <b>{name(top)[1]}</b> ({pct(p(top).yes, p(top).from)}%). The weakest is <b>{name(low)[0]}</b> to <b>{name(low)[1]}</b>: only {pct(p(low).yes, p(low).from)}%.
                </>
              }
              health={health}
              why={`${n(all.reduce((s, k) => s + p(k).no, 0))} people are one step away from the next course.`}
            />
          )}
          <CeoTiles
            tiles={all
              .filter((k) => p(k).from)
              .map((k) => ({ label: `${name(k)[0].split(' (')[0]} → ${name(k)[1].split(' (')[0]}`, value: `${pct(p(k).yes, p(k).from)}%`, sub: `${n(p(k).yes)} of ${n(p(k).from)}${p(k).median_days != null ? ` · ~${n(p(k).median_days)} days` : ''}`, onClick: () => open(k, 'yes') }))}
          />
          <CeoBlock title="What to do now">
            <CeoActions
              actions={all
                .filter((k) => p(k).no)
                .map((k) => ({ text: <>are on {name(k)[0]} but haven&apos;t taken {name(k)[1]}. Offer it.</>, count: p(k).no, go: () => open(k, 'no'), tone: (pct(p(k).yes, p(k).from) < 5 ? 'bad' : 'warn') as Health }))}
            />
          </CeoBlock>
        </>
      ) : (
        <>
          <Story title="Who went on to the next course" points={points} />
          {PATHS.map((path) => (
            <div key={path.title} style={{ marginTop: 16 }}>
              <Panel title={path.title} hint="Click a number for the people. Not yet = the upsell list.">
                <div style={{ display: 'grid', gap: 18 }}>
                  {path.pairs.map((k) => {
                    const [a, b] = name(k)
                    const x = p(k)
                    return (
                      <div key={k}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                          <b>{a}</b>
                          <span className="muted">
                            (<Num v={x.from} go={() => open(k, 'from')} />)
                          </span>
                          <ArrowRight size={15} className="muted" />
                          <b>{b}</b>
                          <span className="muted small" style={{ marginLeft: 'auto' }}>
                            {pct(x.yes, x.from)}% went on · {rs(x.revenue)} from them
                            {x.median_days != null ? ` · usually ${n(x.median_days)} days (average ${n(x.avg_days ?? 0)})` : ''}
                          </span>
                        </div>
                        <ShareBar
                          parts={[
                            { name: 'Went on', value: x.yes, color: C.good, onClick: x.yes ? () => open(k, 'yes') : undefined },
                            { name: 'Not yet', value: x.no, color: C.amber, onClick: x.no ? () => open(k, 'no') : undefined },
                          ]}
                        />
                      </div>
                    )
                  })}
                </div>
              </Panel>
            </div>
          ))}
          <div className="muted small" style={{ marginTop: 10 }}>
            Bootcamp and VIP count when paid; Coach, Master, Diamond and Lifetime count with any entry (also ₹0, e.g. paid outside TagMango). &quot;(Old Members)&quot; entries are not counted.
          </div>
        </>
      )}
      {people.modal}
    </>
  )
}
