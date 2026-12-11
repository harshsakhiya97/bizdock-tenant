import { useEffect, useState, type ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, ChevronRight, IndianRupee, Minus, Users, Workflow } from 'lucide-react'
import { n, rs, runAsWorkflow, useRpc } from './parts'

/** Reports: Classic (all the boxes) or New (beta), the CEO view a founder gets in 30 seconds. Kept per browser. */
export type View = 'classic' | 'beta'
const KEY = 'mgmt-report-view'
export function useReportView(): [View, (v: View) => void] {
  const [view, setView] = useState<View>(() => {
    try {
      return window.localStorage.getItem(KEY) === 'beta' ? 'beta' : 'classic'
    } catch {
      return 'classic'
    }
  })
  const set = (v: View) => {
    setView(v)
    try {
      window.localStorage.setItem(KEY, v)
    } catch {
      // storage off: the choice holds for this visit only
    }
  }
  return [view, set]
}

/** the switch next to Export CSV */
export function ViewToggle({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div className="ceo-toggle" role="group" aria-label="Report view">
      <button type="button" className={view === 'classic' ? 'is-on' : undefined} onClick={() => onChange('classic')}>
        Classic
      </button>
      <button type="button" className={view === 'beta' ? 'is-on' : undefined} onClick={() => onChange('beta')}>
        New <span className="ceo-beta">beta</span>
      </button>
    </div>
  )
}

export type Health = 'good' | 'warn' | 'bad'
const HEALTH_TEXT: Record<Health, string> = { good: 'Going well', warn: 'Needs attention', bad: 'Needs action now' }

/** the answer in one line, with a traffic light */
export function CeoHead({ eyebrow, sentence, health, why }: { eyebrow: ReactNode; sentence: ReactNode; health: Health; why: ReactNode }) {
  return (
    <section className={`ceo-head ceo-${health}`}>
      <div className="ceo-eyebrow">{eyebrow}</div>
      <div className="ceo-sentence">{sentence}</div>
      <div className="ceo-health">
        <i /> <b>{HEALTH_TEXT[health]}</b> <span>{why}</span>
      </div>
    </section>
  )
}

export type Tile = {
  label: string
  value: ReactNode
  /** one short line under the number */
  sub?: ReactNode
  /** change vs before, in % (shown with an arrow) */
  delta?: number | null
  /** is up good (default) or down good (e.g. people who left) */
  upIsGood?: boolean
  onClick?: () => void
}
/** 3 or 4 big numbers */
export function CeoTiles({ tiles }: { tiles: Tile[] }) {
  return (
    <div className="ceo-tiles">
      {tiles.map((t) => {
        const d = t.delta ?? null
        const good = d == null || d === 0 ? null : (d > 0) === (t.upIsGood ?? true)
        return (
          <div key={t.label} className={t.onClick ? 'ceo-tile is-clickable' : 'ceo-tile'} onClick={t.onClick} role={t.onClick ? 'button' : undefined}>
            <div className="ceo-tile-label">{t.label}</div>
            <div className="ceo-tile-value">{t.value}</div>
            {d != null && (
              <div className={`ceo-delta ${good == null ? '' : good ? 'is-good' : 'is-bad'}`}>
                {d > 0 ? <ArrowUpRight size={14} /> : d < 0 ? <ArrowDownRight size={14} /> : <Minus size={14} />}
                {d > 0 ? '+' : ''}
                {d}%
              </div>
            )}
            {t.sub && <div className="ceo-tile-sub">{t.sub}</div>}
          </div>
        )
      })}
    </div>
  )
}

/** a block with a plain title */
export function CeoBlock({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="ceo-block">
      <h3>{title}</h3>
      {children}
    </section>
  )
}

/** the typical price of the main courses (median, last 12 months), for the "can earn" chips */
export type Prices = Partial<Record<'ss' | 'mog' | 'maa' | 'ic' | 'dm' | 'as' | 'vb', number>>
export function usePrices(): Prices {
  return useRpc<Prices>('mgmt_prices', {}, []).data ?? {}
}
export type Earn = { rs: number; how: string }
/** money a to-do can bring: all of them (oneIn 1, e.g. a failed payment or money due) or 1 in N buying at the typical price */
export function earn(count: number, price: number | undefined | null, oneIn = 1, what = ''): Earn | undefined {
  if (!price || !count) return undefined
  const v = Math.round((count / oneIn) * price)
  if (!v) return undefined
  return { rs: v, how: oneIn === 1 ? (what || `if all ${n(count)} pay`) : `if 1 in ${oneIn} buy${what ? ` ${what}` : ''} at ${rs(price)}` }
}

export type Action = { text: ReactNode; count: number; go: () => void; tone?: Health; earn?: Earn }
export type NumRow = { v: number | string; label: ReactNode; go?: () => void; money?: boolean; bar?: false }
const WALL = ['#0891b2', '#7c3aed', '#16a34a', '#db2777', '#f59e0b', '#2563eb']
/** counts up from 0 when shown */
function CountUp({ v, money }: { v: number; money?: boolean }) {
  const [x, setX] = useState(0)
  useEffect(() => {
    let raf = 0
    const t0 = performance.now()
    const tick = (t: number) => {
      const k = Math.min((t - t0) / 900, 1)
      setX(v * (1 - Math.pow(1 - k, 3)))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [v])
  return <>{money ? rs(Math.round(x)) : n(Math.round(x))}</>
}
const show = (r: NumRow) => (typeof r.v === 'number' ? <CountUp v={r.v} money={r.money} /> : r.v)

/** every number of the classic view: closed by default (a teaser of the big numbers); opens as a wall of cards:
 *  each card a big number that counts up, and the rest as bars measured against it (numbers click through to the people) */
export function CeoNumbers({ title = 'All numbers', groups }: { title?: string; groups: { title: string; rows: (NumRow | false | null | undefined)[] }[] }) {
  const [open, setOpen] = useState(false)
  const gs = groups.map((g) => ({ title: g.title, rows: g.rows.filter(Boolean) as NumRow[] })).filter((g) => g.rows.length)
  if (!gs.length) return null
  const count = gs.reduce((t, x) => t + x.rows.length, 0)
  return (
    <section className={`ceo-block ceo-nums${open ? ' is-open' : ''}`}>
      <button type="button" className="ceo-nums-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <ChevronRight size={18} className={open ? 'is-open' : undefined} />
        <span className="ceo-nums-title">{title}</span>
        {!open && (
          <span className="ceo-nums-teaser">
            {gs.slice(0, 4).map((g, i) => (
              <span key={g.title} style={{ ['--c' as string]: WALL[i % WALL.length] }}>
                <b>{typeof g.rows[0].v === 'number' ? (g.rows[0].money ? rs(g.rows[0].v) : n(g.rows[0].v)) : g.rows[0].v}</b> {g.title}
              </span>
            ))}
          </span>
        )}
        <span className="ceo-nums-more">{open ? 'Hide' : `See all ${count}`}</span>
      </button>
      {open && (
        <div className="ceo-wall">
          {gs.map((g, gi) => {
            const [hero, ...rest] = g.rows
            const c = WALL[gi % WALL.length]
            const base = typeof hero.v === 'number' ? hero.v : 0
            return (
              <div key={g.title} className="ceo-wall-card" style={{ ['--c' as string]: c, animationDelay: `${gi * 70}ms` }}>
                <div className="ceo-wall-title">{g.title}</div>
                <div className={`ceo-wall-hero${hero.go && hero.v !== 0 ? ' is-clickable' : ''}`} onClick={hero.v !== 0 ? hero.go : undefined}>
                  <b>{show(hero)}</b>
                  <span>{hero.label}</span>
                </div>
                <div className="ceo-wall-rows">
                  {rest.map((r, i) => {
                    const click = r.go && r.v !== 0 ? r.go : undefined
                    const bar = r.bar !== false && typeof r.v === 'number' && base > 0 && !!r.money === !!hero.money && r.v <= base ? (r.v / base) * 100 : null
                    return (
                      <div key={i} className={`ceo-wall-row${click ? ' is-clickable' : ''}`} onClick={click} title={click ? 'Click for the people' : undefined}>
                        <div className="ceo-wall-line">
                          <span>{r.label}</span>
                          <b>{show(r)}</b>
                        </div>
                        {bar != null && (
                          <div className="ceo-wall-bar">
                            <i style={{ width: `${Math.max(bar, 1.5)}%` }} />
                            <em>{Math.round(bar)}%</em>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

/** what to do now: who, how many, see them, or start a workflow for them */
export function CeoActions({ actions }: { actions: Action[] }) {
  const shown = actions.filter((a) => a.count > 0)
  if (!shown.length) return <div className="muted small">Nothing urgent right now.</div>
  return (
    <div className="ceo-actions">
      {shown.map((a, i) => (
        <div key={i} className={`ceo-action ceo-${a.tone ?? 'warn'}`}>
          <div className="ceo-action-count">{n(a.count)}</div>
          <div className="ceo-action-text">
            {a.text}
            {a.earn && (
              <span className="ceo-earn" title={`Can earn about ${rs(a.earn.rs)}, ${a.earn.how}`}>
                <IndianRupee size={12} /> Can earn {rs(a.earn.rs)} <small>{a.earn.how}</small>
              </span>
            )}
          </div>
          <div className="ceo-action-btns">
            <button type="button" className="btn btn-outline btn-sm" onClick={a.go}>
              <Users size={13} /> See them
            </button>
            <button type="button" className="btn btn-sm" onClick={() => runAsWorkflow(a.go)} title="Opens New workflow in a new tab, for these people">
              <Workflow size={13} /> Workflow
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

/** "x% more than last time" in words */
export const vsWords = (d: number, what: string) => (d > 0 ? `${d}% more than ${what}` : d < 0 ? `${-d}% fewer than ${what}` : `the same as ${what}`)
