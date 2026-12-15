import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { ArrowDownRight, ArrowUpRight, Download, Info, Minus, Sparkles, TriangleAlert, type LucideIcon } from 'lucide-react'
import { StatRecords, type StatShow } from '@/components/StatRecords'
import { isoDay, presetRange, type Range } from '@/components/DateRange'
import { downloadCsv } from '@/lib/csv'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

/** Reports (management / CEO view): shared parts: the story card, bar charts, and the people behind a number. */

export const n = (v: number | null | undefined) => Number(v ?? 0).toLocaleString('en-IN')
export const rs = (v: number | null | undefined) => {
  const a = Math.abs(Number(v ?? 0))
  const s = a >= 1e7 ? `₹${(a / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `₹${(a / 1e5).toFixed(2)} L` : `₹${a.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
  return Number(v ?? 0) < 0 ? `−${s}` : s
}
/** short money for chart labels: ₹1.07 L, ₹71.6K, ₹999 */
export const rsShort = (v: number | null | undefined) => {
  const a = Math.abs(Number(v ?? 0))
  const t = a >= 1e7 ? `₹${(a / 1e7).toFixed(1)}Cr` : a >= 1e5 ? `₹${(a / 1e5).toFixed(a >= 1e6 ? 1 : 2)}L` : a >= 1e3 ? `₹${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1)}K` : `₹${Math.round(a)}`
  return Number(v ?? 0) < 0 ? `−${t}` : t
}
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
export const day = (d: string | null | undefined) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '-')
export const longDay = (d: string | null | undefined) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '-')
export const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
/** change from b to a in %, rounded */
export const change = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : 0)

/** reports the server keeps ready (public.pk_report: stored, refreshed within a minute of a change and every 15 minutes) */
const CACHED = ['rev_report', 'rev_first_day', 'pk_batches', 'pk_products', 'pk_course', 'pk_upgrades', 'pk_expiry', 'pk_growth', 'pk_leads', 'pk_free', 'pk_membership', 'pk_value']

/** a report function on the server (p_tenant is added); a kept-ready one is read from the store */
export function useRpc<T>(fn: string, args: Record<string, unknown>, deps: unknown[]) {
  const tenant = useTenant()
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setData(null)
    setError(null)
    if (!fn) return
    const call = CACHED.includes(fn)
      ? db().rpc('pk_report', { p_tenant: tenant.id, p_fn: fn, p_arg: Object.values(args).map((v) => (v == null ? '' : String(v))).join('|') })
      : db().rpc(fn, { p_tenant: tenant.id, ...args })
    call
      .then(({ data: d, error: e }) => {
        if (!live) return
        if (e) setError(e.message)
        else setData(d as T)
      })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant.id, fn, ...deps])
  return { data, error }
}

/** one line of the story: what the numbers say, in a sentence */
export type Point = { tone: 'good' | 'bad' | 'flat' | 'info' | 'warn'; text: ReactNode }
const POINT: Record<Point['tone'], [LucideIcon, string]> = {
  good: [ArrowUpRight, 'var(--success)'],
  bad: [ArrowDownRight, 'var(--danger)'],
  flat: [Minus, 'var(--text-muted)'],
  info: [Info, 'var(--info)'],
  warn: [TriangleAlert, 'var(--warning)'],
}

/** The top of every report: the headline and a few plain sentences, so a CEO gets the message on one screen. */
export function Story({ title, points }: { title: ReactNode; points: Point[] }) {
  return (
    <section className="glance-card ai-card mg-story">
      <span className="glance-title">
        <Sparkles size={15} /> AI Insights
      </span>
      <div className="mg-story-title">{title}</div>
      <ul className="mg-story-list">
        {points.map((p, i) => {
          const [Icon, color] = POINT[p.tone]
          return (
            <li key={i}>
              <Icon size={16} style={{ color, flex: 'none', marginTop: 2 }} />
              <span>{p.text}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export type Bar = { label: string; parts: { value: number; color: string; name: string }[]; note?: string; onClick?: () => void; dim?: boolean; /** hover text (else the parts) */ tip?: string }

/** Simple bar chart (stacked when a bar has several parts). Click a bar for its people when it has onClick.
 *  money: the number on top of a bar is in rupees */
export function Bars({ bars, height = 180, legend, money }: { bars: Bar[]; height?: number; legend?: { name: string; color: string }[]; money?: boolean }) {
  const max = Math.max(1, ...bars.map((b) => b.parts.reduce((s, p) => s + p.value, 0)))
  // many bars (e.g. a full month of days): the number on top only on hover (no room)
  const many = bars.length > 20
  return (
    <div>
      {legend && (
        <div className="mg-legend">
          {legend.map((l) => (
            <span key={l.name}>
              <i style={{ background: l.color }} /> {l.name}
            </span>
          ))}
        </div>
      )}
      <div className="mg-bars" style={{ height: height + 86 }}>
        {bars.map((b, i) => {
          const total = b.parts.reduce((s, p) => s + p.value, 0)
          return (
            <div
              key={`${i}-${b.label}`}
              // the tooltip opens inwards at the two ends, so it never sticks out of the chart
              className={['mg-bar', b.onClick && total ? 'is-clickable' : '', i < 2 && 'tip-left', i >= bars.length - 2 && i >= 2 && 'tip-right'].filter(Boolean).join(' ')}
              onClick={total ? b.onClick : undefined}
              style={{ opacity: b.dim ? 0.55 : 1 }}
            >
              <div className="mg-tip">{b.tip ?? `${b.label}\n${b.parts.map((p) => `${p.name} ${money ? rs(p.value) : n(p.value)}`).join('\n')}`}</div>
              <div className="mg-bar-val">{many ? '' : money ? rsShort(total) : n(total)}</div>
              <div className="mg-bar-col" style={{ height: (total / max) * height }}>
                {b.parts.map((p) => (
                  <div key={p.name} style={{ height: total ? `${(p.value / total) * 100}%` : 0, background: p.color }} />
                ))}
              </div>
              <div className="mg-bar-label">{b.label}</div>
              {b.note && <div className="mg-bar-note">{b.note}</div>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** a number in a sentence: click it for its people */
export function Num({ v, go, money }: { v: number; go?: () => void; money?: boolean }) {
  const t = money ? rs(v) : n(v)
  return go && v ? (
    <b className="mg-num" onClick={go}>
      {t}
    </b>
  ) : (
    <b>{t}</b>
  )
}

/** A horizontal share bar: parts of a whole with their % */
export function ShareBar({ parts, money }: { parts: { name: string; value: number; color: string; onClick?: () => void }[]; money?: boolean }) {
  const total = parts.reduce((s, p) => s + p.value, 0)
  return (
    <div>
      <div className="mg-share">
        {parts.map((p) =>
          p.value ? <div key={p.name} style={{ width: `${(p.value / Math.max(total, 1)) * 100}%`, background: p.color }} onClick={p.onClick} className={p.onClick ? 'is-clickable' : undefined} title={`${p.name}: ${money ? rs(p.value) : n(p.value)}`} /> : null,
        )}
      </div>
      <div className="mg-legend" style={{ marginTop: 8 }}>
        {parts.map((p) => (
          <span key={p.name} className={p.onClick ? 'is-clickable' : undefined} onClick={p.onClick}>
            <i style={{ background: p.color }} /> {p.name} <b>{money ? rs(p.value) : n(p.value)}</b> <span className="muted">({pct(p.value, total)}%)</span>
          </span>
        ))}
      </div>
    </div>
  )
}

export function Panel({ title, hint, actions, children }: { title: ReactNode; hint?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h3>{title}</h3>
          {hint && <div className="muted small">{hint}</div>}
        </div>
        {actions}
      </div>
      <div className="panel-body">{children}</div>
    </section>
  )
}

type Person = { lead_id: string; name: string; phone: string | null; email: string | null; d: string | null; amount: number | null; info: string | null }
/** a list behind a number: the server function that gives the people, and its arguments (p_tenant is added) */
export type Ask = { title: string; fn: string; args: Record<string, unknown>; dateLabel?: string }

/** The people behind a number (click a number → this list; click a person → their page). */
export function usePeople() {
  const tenant = useTenant()
  const navigate = useNavigate()
  const [show, setShow] = useState<StatShow<Person> | null>(null)
  // the latest list asked for (a quick switch must not show an older list)
  const seq = useRef(0)
  const open = async (q: Ask) => {
    const mine = ++seq.current
    setShow({ title: q.title, rows: [], cols: [], loading: true })
    // all of them: the server sends at most 1,000 rows a call, so read page by page
    const rows: Person[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db()
        .rpc(q.fn, { p_tenant: tenant.id, ...q.args })
        .range(from, from + 999)
      if (mine !== seq.current) return
      if (error) {
        setShow({ title: `${q.title} · ${error.message}`, rows: [], cols: [] })
        return
      }
      rows.push(...((data ?? []) as Person[]))
      if (!data || data.length < 1000) break
    }
    if (mine !== seq.current) return
    const dateLabel = q.dateLabel ?? 'Date'
    const withAmount = rows.some((r) => Number(r.amount) > 0)
    const exportCsv = () =>
      downloadCsv(
        [['Name', 'Phone', 'Email', dateLabel, ...(withAmount ? ['Amount'] : []), 'Details'], ...rows.map((r) => [r.name ?? '', r.phone ?? '', r.email ?? '', r.d ?? '', ...(withAmount ? [r.amount ?? ''] : []), r.info ?? ''])],
        q.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'people',
      )
    setShow({
      title: q.title,
      rows,
      cols: [
        { label: 'Name', render: (r) => <b>{r.name || '-'}</b> },
        { label: 'Phone', render: (r) => r.phone ?? '-' },
        { label: 'Email', render: (r) => <span className="small">{r.email ?? '-'}</span> },
        { label: dateLabel, render: (r) => (r.d ? longDay(r.d) : '-') },
        ...(withAmount ? [{ label: 'Amount', render: (r: Person) => (r.amount != null ? rs(Number(r.amount)) : '-') }] : []),
        { label: 'Details', render: (r) => <span className="small muted">{r.info ?? ''}</span> },
      ],
      foot: rows.length ? (
        <button type="button" className="btn btn-outline btn-sm" onClick={exportCsv}>
          <Download size={14} /> Export CSV ({n(rows.length)})
        </button>
      ) : undefined,
    })
  }
  const modal = <StatRecords show={show} onClose={() => setShow(null)} rowKey={(r) => `${r.lead_id}|${r.d}|${r.amount}|${r.info}`} onRow={(r) => navigate(`/leads/${r.lead_id}`)} />
  return { open, modal }
}

export const C = {
  brand: 'var(--brand)',
  new: '#0891b2',
  repeat: '#b45309',
  good: '#16a34a',
  bad: '#dc2626',
  muted: '#a8a29e',
  info: '#2563eb',
  violet: '#7c3aed',
  pink: '#db2777',
  amber: '#f59e0b',
}
/** one colour per item of a breakup (top 6, then grey) */
export const PALETTE = ['#0891b2', '#7c3aed', '#16a34a', '#db2777', '#f59e0b', '#2563eb']

/** the people of a course report (pk_people): kind + a + b */
export const pk = (title: string, kind: string, a: string, b: string, dateLabel = 'Date'): Ask => ({ title, fn: 'pk_people_fast', args: { p_kind: kind, p_a: a, p_b: b }, dateLabel })

/** Month picker: one chip a month, from the first month with data to this month (this month = 1st to today).
 *  Picking a month sets the date filter; a date range that is exactly a month lights its chip. */
export function MonthChips({ first, value, onChange }: { first: string | null | undefined; value: Range; onChange: (r: Range) => void }) {
  if (!first) return null
  const now = new Date()
  const months: string[] = []
  for (let d = new Date(Number(first.slice(0, 4)), Number(first.slice(5, 7)) - 1, 1); d <= now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push(isoDay(d).slice(0, 7))
  const cur = isoDay(now).slice(0, 7)
  const pick = (m: string): Range => {
    if (m === cur) return presetRange('thisMonth')
    const end = isoDay(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0))
    const last = presetRange('lastMonth')
    return last.from === `${m}-01` ? last : { key: 'custom', from: `${m}-01`, to: end }
  }
  return (
    <div className="mg-tabs" style={{ marginBottom: 14 }}>
      {months.map((m) => {
        const r = pick(m)
        const on = value.from === r.from && value.to === r.to
        return (
          <button key={m} type="button" className={on ? 'mg-chip is-on' : 'mg-chip'} onClick={() => onChange(r)}>
            {monthName(m)}
            {m === cur ? ' · now' : ''}
          </button>
        )
      })}
    </div>
  )
}
