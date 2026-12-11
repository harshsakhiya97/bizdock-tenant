import { useState, type ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, ChevronRight, Minus, Users, Workflow } from 'lucide-react'
import { n, rs, runAsWorkflow } from './parts'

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

/** every number of the classic view, as short plain lines (numbers click through to the people) */
export function CeoFacts({ groups }: { groups: { title: string; lines: ReactNode[] }[] }) {
  return (
    <div className="ceo-facts">
      {groups
        .filter((g) => g.lines.length)
        .map((g) => (
          <div key={g.title} className="ceo-fact-group">
            <div className="ceo-fact-title">{g.title}</div>
            <ul>
              {g.lines.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </div>
        ))}
    </div>
  )
}

export type Action = { text: ReactNode; count: number; go: () => void; tone?: Health }
export type NumRow = { v: number | string; label: ReactNode; go?: () => void; money?: boolean }
/** every number of the classic view: closed by default; opens as tabs, each a list of number + short label (numbers click through to the people) */
export function CeoNumbers({ title = 'All numbers', groups }: { title?: string; groups: { title: string; rows: (NumRow | false | null | undefined)[] }[] }) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState(0)
  const gs = groups.map((g) => ({ title: g.title, rows: g.rows.filter(Boolean) as NumRow[] })).filter((g) => g.rows.length)
  if (!gs.length) return null
  const g = gs[Math.min(tab, gs.length - 1)]
  const count = gs.reduce((t, x) => t + x.rows.length, 0)
  return (
    <section className="ceo-block ceo-nums">
      <button type="button" className="ceo-nums-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <ChevronRight size={18} className={open ? 'is-open' : undefined} />
        <span className="ceo-nums-title">{title}</span>
        <span className="muted small">{open ? 'Hide' : `${count} numbers, click to open`}</span>
      </button>
      {open && (
        <>
          <div className="ceo-nums-tabs">
            {gs.map((x, i) => (
              <button key={x.title} type="button" className={x === g ? 'is-active' : undefined} onClick={() => setTab(i)}>
                {x.title}
              </button>
            ))}
          </div>
          <div className="ceo-nums-list">
            {g.rows.map((r, i) => {
              const t = typeof r.v === 'number' ? (r.money ? rs(r.v) : n(r.v)) : r.v
              const click = r.go && r.v !== 0 ? r.go : undefined
              return (
                <div key={i} className={`ceo-num-row${click ? ' is-clickable' : ''}`} onClick={click} title={click ? 'Click for the people' : undefined}>
                  <b>{t}</b>
                  <span>{r.label}</span>
                </div>
              )
            })}
          </div>
        </>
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
          <div className="ceo-action-text">{a.text}</div>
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
