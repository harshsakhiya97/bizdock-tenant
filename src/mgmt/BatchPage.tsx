import { useEffect, useMemo, useState } from 'react'
import { ArrowRightLeft, BadgeIndianRupee, Gift, LogOut, RotateCcw, Sparkles, TrendingUp, UserPlus, Users, UserCheck } from 'lucide-react'
import { PageHead, StatCard } from '@/components/ui'
import { SearchSelect } from '@/components/SearchSelect'
import { downloadCsv } from '@/lib/csv'
import { Bars, C, change, day, longDay, n, Num, Panel, pct, pk, rs, Story, usePeople, useRpc, type Point } from './parts'
import { CeoActions, CeoBlock, CeoHead, CeoNumbers, CeoTiles, useReportView, ViewToggle, vsWords, type Health } from './ceo'

/** A program sold in batches (Coach Bootcamp, AshtLaxmi Challenge): one batch at a time against the batch before,
 *  and every batch in a table. Batches appear by themselves (from the course names / months). */

type Batch = {
  key: string
  label: string
  start: string
  end: string
  revenue: number
  payments: number
  all?: number
  paid?: number
  free?: number
  new?: number
  continued?: number
  back?: number
  other?: number
  left?: number
  only?: number
  upgraded?: number
}
type Seg = 'all' | 'paid' | 'free' | 'new' | 'continued' | 'back' | 'other' | 'left' | 'only' | 'upgraded'

export function BatchPage({ prog, title, subtitle, what }: { prog: string; title: string; subtitle: string; /** the program in a sentence, e.g. "the Bootcamp" */ what: string }) {
  const [view, setView] = useReportView()
  const { data, error } = useRpc<Batch[]>('pk_batches', { p_prog: prog }, [prog])
  const people = usePeople()
  const batches = useMemo(() => data ?? [], [data])
  const [key, setKey] = useState<string | null>(null)
  // the newest batch to start with
  useEffect(() => {
    if (batches.length && !batches.some((b) => b.key === key)) setKey(batches[batches.length - 1].key)
  }, [batches, key])
  const at = batches.findIndex((b) => b.key === key)
  const b = at >= 0 ? batches[at] : null
  const prev = at > 0 ? batches[at - 1] : null
  const v = (x: Batch | null, s: Seg) => Number(x?.[s] ?? 0)

  const SEG: Record<Seg, string> = {
    all: 'Everyone in the batch',
    paid: 'Paid',
    free: 'Got it free (₹0)',
    new: 'New: their first payment ever',
    continued: 'Continued from the batch before',
    back: 'Came back: an older batch, skipped the one before',
    other: 'From other courses: first time here, paid for something else before',
    left: 'Left after the batch before',
    only: 'Only ever paid for this program',
    upgraded: 'Went on to Coach / Master / Diamond / Lifetime',
  }
  const open = (x: Batch, s: Seg) => people.open(pk(`${x.label}: ${SEG[s]}`, 'batch', `${prog}|${x.key}`, s, s === 'left' ? 'Joined the batch before' : 'Joined'))

  const points = useMemo<Point[]>(() => {
    if (!b) return []
    const out: Point[] = []
    const d = prev ? change(v(b, 'all'), v(prev, 'all')) : 0
    out.push({
      tone: !prev ? 'info' : d >= 0 ? 'good' : 'bad',
      text: (
        <>
          <Num v={v(b, 'all')} go={() => open(b, 'all')} /> people in {b.label} ({n(v(b, 'paid'))} paid, {n(v(b, 'free'))} free){prev ? <>, {vsWords(d, `${prev.label} (${n(v(prev, 'all'))})`)}</> : null}.
        </>
      ),
    })
    out.push({ tone: 'info', text: <><Num v={v(b, 'new')} go={() => open(b, 'new')} /> of them paid us for the first time ever ({pct(v(b, 'new'), v(b, 'all'))}%).</> })
    if (prev)
      out.push({
        tone: v(b, 'left') > v(b, 'continued') ? 'warn' : 'good',
        text: (
          <>
            <Num v={v(b, 'continued')} go={() => open(b, 'continued')} /> continued from {prev.label} ({pct(v(b, 'continued'), v(prev, 'all'))}% of it); <Num v={v(b, 'left')} go={() => open(b, 'left')} /> from {prev.label} did not join this one.
          </>
        ),
      })
    if (v(b, 'upgraded')) out.push({ tone: 'good', text: <><Num v={v(b, 'upgraded')} go={() => open(b, 'upgraded')} /> went on to Coach, Master, Diamond or Lifetime.</> })
    out.push({ tone: 'flat', text: <>{rs(b.revenue)} came in from {n(b.payments)} payments ({longDay(b.start)} to {longDay(b.end)}).</> })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b, prev])

  const exportCsv = () =>
    downloadCsv(
      [
        ['Batch', 'From', 'To', 'People', 'Paid', 'Free', 'New', 'Continued', 'Came back', 'From other courses', 'Left after the batch before', 'Only this program', 'Went on to Coach / Diamond / Lifetime', 'Revenue'],
        ...batches.map((x) => [x.label, x.start, x.end, v(x, 'all'), v(x, 'paid'), v(x, 'free'), v(x, 'new'), v(x, 'continued'), v(x, 'back'), v(x, 'other'), v(x, 'left'), v(x, 'only'), v(x, 'upgraded'), x.revenue]),
      ],
      `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-batches`,
    )

  const chart = (
    <Bars
      legend={[
        { name: 'New', color: C.new },
        { name: 'Paid before', color: C.repeat },
        { name: 'Free', color: C.muted },
      ]}
      bars={batches.slice(-12).map((x) => ({
        label: x.label.replace('28-Days ', ''),
        parts: [
          { name: 'New', value: v(x, 'new'), color: C.new },
          { name: 'Paid before', value: Math.max(v(x, 'paid') - v(x, 'new'), 0), color: C.repeat },
          { name: 'Free', value: v(x, 'free'), color: C.muted },
        ],
        dim: x.key !== key,
        onClick: () => setKey(x.key),
        tip: `${x.label}\n${n(v(x, 'all'))} people · ${n(v(x, 'new'))} new · ${n(v(x, 'free'))} free\n${rs(x.revenue)}\nClick to see this batch`,
      }))}
    />
  )

  const health: Health = !b || !prev ? 'warn' : v(b, 'all') >= v(prev, 'all') ? 'good' : v(b, 'all') >= v(prev, 'all') * 0.8 ? 'warn' : 'bad'

  return (
    <>
      <PageHead
        title={title}
        subtitle={subtitle}
        onExport={batches.length ? exportCsv : undefined}
        actions={
          <>
            <div style={{ minWidth: 200 }}>
              <SearchSelect value={key} onChange={(x) => x && setKey(x)} options={[...batches].reverse().map((x) => ({ value: x.key, label: `${x.label} · ${n(v(x, 'all'))} people` }))} placeholder="Pick a batch" />
            </div>
            <ViewToggle view={view} onChange={setView} />
          </>
        }
      />
      {batches.length > 0 && (
        // the batches as chips (like the months on Revenue): oldest to newest, the one shown is lit
        <div className="mg-tabs" style={{ marginBottom: 14 }}>
          {batches.map((x, i) => (
            <button key={x.key} type="button" className={x.key === key ? 'mg-chip is-on' : 'mg-chip'} onClick={() => setKey(x.key)} title={`${x.label}: ${n(v(x, 'all'))} people, ${rs(x.revenue)}`}>
              {x.label}
              {i === batches.length - 1 ? ' · latest' : ''}
            </button>
          ))}
        </div>
      )}
      {error && <div className="alert alert-error small">{error}</div>}
      {!data ? (
        !error && <div className="card empty">Loading…</div>
      ) : !b ? (
        <div className="card empty">No batches yet.</div>
      ) : view === 'beta' ? (
        <>
          <CeoHead
            eyebrow={`${title} · ${b.label}`}
            sentence={
              <>
                <b>{n(v(b, 'all'))}</b> people{prev ? <>, {vsWords(change(v(b, 'all'), v(prev, 'all')), prev.label)}</> : null}. Only <b>{pct(v(b, 'new'), v(b, 'all'))}%</b> are new
                {prev ? (
                  <>
                    ; <b>{n(v(b, 'left'))}</b> from {prev.label} did not continue
                  </>
                ) : null}
                .
              </>
            }
            health={health}
            why={prev ? `${prev.label} had ${n(v(prev, 'all'))} people and ${rs(prev.revenue)}.` : 'The first batch: nothing to compare with yet.'}
          />
          <CeoTiles
            tiles={[
              { label: 'People', value: n(v(b, 'all')), delta: prev ? change(v(b, 'all'), v(prev, 'all')) : null, sub: `${n(v(b, 'paid'))} paid · ${n(v(b, 'free'))} free`, onClick: () => open(b, 'all') },
              { label: 'New', value: n(v(b, 'new')), delta: prev ? change(v(b, 'new'), v(prev, 'new')) : null, sub: 'first payment ever', onClick: () => open(b, 'new') },
              { label: 'Continued from last', value: n(v(b, 'continued')), sub: prev ? `${pct(v(b, 'continued'), v(prev, 'all'))}% of ${prev.label}` : undefined, onClick: () => open(b, 'continued') },
              { label: 'Left after last', value: n(v(b, 'left')), upIsGood: false, delta: prev && at > 1 ? change(v(b, 'left'), v(prev, 'left')) : null, sub: prev ? `were in ${prev.label}` : undefined, onClick: () => open(b, 'left') },
              { label: 'Money', value: rs(b.revenue), delta: prev ? change(b.revenue, prev.revenue) : null, sub: `${n(b.payments)} payments`, onClick: () => open(b, 'paid') },
            ]}
          />
          <CeoBlock title="What to do now">
            <CeoActions
              actions={[
                { text: <>were in {prev?.label ?? 'the batch before'} but not in this one. Invite them back.</>, count: v(b, 'left'), go: () => open(b, 'left'), tone: 'bad' },
                { text: <>got {b.label} free (₹0). Offer them the paid next step.</>, count: v(b, 'free'), go: () => open(b, 'free'), tone: 'warn' },
                { text: <>have only ever paid for {what}. Offer them another course.</>, count: v(b, 'only'), go: () => open(b, 'only'), tone: 'warn' },
                { text: <>paid for the first time in this batch. Welcome them and offer the next course.</>, count: v(b, 'new'), go: () => open(b, 'new'), tone: 'good' },
                { text: <>already went on to Coach, Master, Diamond or Lifetime. Look after them.</>, count: v(b, 'upgraded'), go: () => open(b, 'upgraded'), tone: 'good' },
              ]}
            />
          </CeoBlock>
          <CeoBlock title="Last 12 batches: size and new people">{chart}</CeoBlock>
          <CeoNumbers
            groups={[
              {
                title: b.label,
                rows: (['all', 'paid', 'free', 'new', 'continued', 'back', 'other', 'left', 'only', 'upgraded'] as Seg[]).map((s) => ({ v: v(b, s), label: SEG[s], go: () => open(b, s), bar: s === 'left' ? (false as const) : undefined })),
              },
              { title: 'Money', rows: [{ v: Number(b.revenue), money: true, label: `${n(b.payments)} payments` }, ...(prev ? [{ v: Number(prev.revenue), money: true, label: prev.label }] : [])] },
            ]}
          />
        </>
      ) : (
        <>
          <Story title={`${b.label}: ${n(v(b, 'all'))} people, ${rs(b.revenue)}`} points={points} />
          <div className="stat-grid">
            <StatCard icon={Users} tone="ink" value={n(v(b, 'all'))} label="Participants" hint={`${n(v(b, 'paid'))} paid · ${n(v(b, 'free'))} free`} onClick={() => open(b, 'all')} />
            <StatCard icon={UserPlus} tone="teal" value={n(v(b, 'new'))} label="New to us" hint="first payment ever is this batch" onClick={v(b, 'new') ? () => open(b, 'new') : undefined} />
            <StatCard icon={UserCheck} tone="success" value={n(v(b, 'continued'))} label="Continued from last batch" hint={prev ? `${pct(v(b, 'continued'), v(prev, 'all'))}% of ${prev.label}` : 'first batch'} onClick={v(b, 'continued') ? () => open(b, 'continued') : undefined} />
            <StatCard icon={RotateCcw} tone="info" value={n(v(b, 'back'))} label="Came back" hint="an older batch, skipped the last one" onClick={v(b, 'back') ? () => open(b, 'back') : undefined} />
            <StatCard icon={ArrowRightLeft} tone="purple" value={n(v(b, 'other'))} label="From other courses" hint="first time here, paid elsewhere before" onClick={v(b, 'other') ? () => open(b, 'other') : undefined} />
            <StatCard icon={LogOut} tone="danger" value={n(v(b, 'left'))} label="Left after last batch" hint={prev ? `in ${prev.label}, not in this one` : 'first batch'} onClick={v(b, 'left') ? () => open(b, 'left') : undefined} />
            <StatCard icon={Gift} tone="warning" value={n(v(b, 'free'))} label="Got it free (₹0)" hint="offer them the paid next step" onClick={v(b, 'free') ? () => open(b, 'free') : undefined} />
            <StatCard icon={Sparkles} tone="orange" value={n(v(b, 'only'))} label="Only ever paid for this" hint="cross-sell list" onClick={v(b, 'only') ? () => open(b, 'only') : undefined} />
            <StatCard icon={TrendingUp} tone="brand" value={n(v(b, 'upgraded'))} label="Went on to Coach / Diamond / Lifetime" hint="on or after joining" onClick={v(b, 'upgraded') ? () => open(b, 'upgraded') : undefined} />
            <StatCard icon={BadgeIndianRupee} tone="success" value={rs(b.revenue)} label="Revenue" hint={`${n(b.payments)} payments · avg ${rs(b.payments ? b.revenue / b.payments : 0)}`} onClick={v(b, 'paid') ? () => open(b, 'paid') : undefined} />
          </div>

          <div style={{ marginTop: 16 }}>
            <Panel title="Batch by batch" hint="Click a bar to see that batch">
              {chart}
            </Panel>
          </div>

          <div style={{ marginTop: 16 }}>
            <Panel title="Every batch" hint="Click a number for the people">
              <div className="table-wrap">
                <table className="table mg-table">
                  <thead>
                    <tr>
                      <th>Batch</th>
                      <th>Dates</th>
                      <th className="num">People</th>
                      <th className="num">Change</th>
                      <th className="num">Paid</th>
                      <th className="num">Free</th>
                      <th className="num">New</th>
                      <th className="num">Continued</th>
                      <th className="num">Came back</th>
                      <th className="num">Left after the batch before</th>
                      <th className="num">Went on to Coach / Diamond / Lifetime</th>
                      <th className="num">Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...batches].reverse().map((x) => {
                      const i = batches.indexOf(x)
                      const p = i > 0 ? batches[i - 1] : null
                      const ch = p ? change(v(x, 'all'), v(p, 'all')) : null
                      const cell = (s: Seg) => (
                        <td className="num">
                          <Num v={v(x, s)} go={() => open(x, s)} />
                        </td>
                      )
                      return (
                        <tr key={x.key} style={x.key === key ? { background: 'var(--surface-muted)' } : undefined}>
                          <td>
                            <b className="mg-num" onClick={() => setKey(x.key)}>
                              {x.label}
                            </b>
                          </td>
                          <td className="small muted">
                            {day(x.start)} to {day(x.end)}
                          </td>
                          {cell('all')}
                          <td className="num" style={{ color: ch == null ? undefined : ch >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                            {ch == null ? '-' : `${ch > 0 ? '+' : ''}${ch}%`}
                          </td>
                          {cell('paid')}
                          {cell('free')}
                          {cell('new')}
                          {cell('continued')}
                          {cell('back')}
                          {cell('left')}
                          {cell('upgraded')}
                          <td className="num">{rs(x.revenue)}</td>
                        </tr>
                      )
                    })}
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
