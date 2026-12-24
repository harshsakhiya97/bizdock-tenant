import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, Download, Loader2, Info, Minus, Sparkles, TriangleAlert, Workflow, type LucideIcon } from 'lucide-react'
import { StatCard as UiStatCard } from '@/components/ui'
import { APP_BASE } from '@/lib/base'
import { StatRecords, type StatShow } from '@/components/StatRecords'
import { downloadCsv } from '@/lib/csv'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

/** Management reports (Amiett, CEO view): shared parts: the story card, bar charts, and the people behind a number. */

export const n = (v: number | null | undefined) => Number(v ?? 0).toLocaleString('en-IN')
export const rs = (v: number | null | undefined) => {
  const a = Math.abs(Number(v ?? 0))
  const s = a >= 1e7 ? `₹${(a / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `₹${(a / 1e5).toFixed(2)} L` : `₹${a.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
  return Number(v ?? 0) < 0 ? `−${s}` : s
}
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
export const day = (d: string | null | undefined) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '-')
/** a date (YYYY-MM-DD) plus some days */
export const addDays = (d: string, k: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + k * 86400000).toISOString().slice(0, 10)
export const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
/** change from b to a in %, rounded */
export const change = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : 0)

/** report functions the server keeps ready (public.mgmt_report) */
const CACHED = ['mgmt_batches', 'mgmt_maa', 'mgmt_ic', 'mgmt_renewals', 'mgmt_growth', 'mgmt_product', 'mgmt_group', 'mgmt_x_batches', 'mgmt_x_maa', 'mgmt_x_ic', 'mgmt_x_renewals', 'mgmt_x_growth', 'mgmt_x_product', 'mgmt_x_group', 'mgmt_leads', 'mgmt_mog_after', 'mgmt_ss_academy', 'mgmt_prices', 'mgmt_ss_ic', 'mgmt_mog_ss', 'mgmt_membership']

export function useRpc<T>(fn: string, args: Record<string, unknown>, deps: unknown[]) {
  const tenant = useTenant()
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setData(null)
    setError(null)
    if (!fn) return
    // the reports are kept ready on the server (refreshed in the background): read the ready one
    const arg = Object.values(args)[0]
    const call = CACHED.includes(fn) && arg !== ''
      ? db().rpc('mgmt_report', { p_tenant: tenant.id, p_fn: fn, p_arg: arg == null ? '' : String(arg) })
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

/** The top of every report: the headline and 3–5 plain sentences, so a CEO gets the message on one screen. */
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

/** Simple bar chart (stacked when a bar has several parts). Click a bar for its people when it has onClick. */
/** money: the number on top of a bar is in rupees */
export function Bars({ bars, height = 180, legend, money }: { bars: Bar[]; height?: number; legend?: { name: string; color: string }[]; money?: boolean }) {
  const max = Math.max(1, ...bars.map((b) => b.parts.reduce((s, p) => s + p.value, 0)))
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
              className={['mg-bar', b.onClick && 'is-clickable', i < 2 && 'tip-left', i >= bars.length - 2 && i >= 2 && 'tip-right'].filter(Boolean).join(' ')}
              onClick={b.onClick}
              style={{ opacity: b.dim ? 0.55 : 1 }}
            >
              <div className="mg-tip">{b.tip ?? `${b.label}\n${b.parts.map((p) => `${p.name} ${n(p.value)}`).join('\n')}`}</div>
              <div className="mg-bar-val">{money ? rs(total) : n(total)}</div>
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

/** A horizontal share bar: parts of a whole with their % */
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

export function ShareBar({ parts }: { parts: { name: string; value: number; color: string; onClick?: () => void }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0)
  return (
    <div>
      <div className="mg-share">
        {parts.map((p) =>
          p.value ? <div key={p.name} style={{ width: `${(p.value / Math.max(total, 1)) * 100}%`, background: p.color }} onClick={p.onClick} className={p.onClick ? 'is-clickable' : undefined} title={`${p.name}: ${n(p.value)}`} /> : null,
        )}
      </div>
      <div className="mg-legend" style={{ marginTop: 8 }}>
        {parts.map((p) => (
          <span key={p.name} className={p.onClick ? 'is-clickable' : undefined} onClick={p.onClick}>
            <i style={{ background: p.color }} /> {p.name} <b>{n(p.value)}</b> <span className="muted">({pct(p.value, total)}%)</span>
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
export type Ask = {
  title: string
  kind: string
  a?: string | null
  b?: string | null
  from?: string | null
  to?: string | null
  dateLabel?: string
  /** short name on the switch button (when the popup has other lists to switch to) */
  tab?: string
  /** how many, shown on the switch button */
  count?: number
}

/** "Create workflow" from a report number: the list behind it opens New workflow in a new tab */
export function openWorkflowFor(q: Ask) {
  const list = { kind: q.kind, a: q.a ?? null, b: q.b ?? null, from: q.from ?? null, to: q.to ?? null, title: q.title }
  window.open(`${APP_BASE.replace(/\/$/, '')}/workflows?list=${encodeURIComponent(JSON.stringify(list))}`, '_blank', 'noopener')
}
// set by a card's "Workflow" button: the next list the card asks for opens a workflow instead of the popup
let wfIntent = false
/** run a "see the people" action, but open New workflow for that list instead of the popup */
export function runAsWorkflow(go: () => void) {
  wfIntent = true
  go()
  wfIntent = false
}

/** a report card: the usual stat card, plus a small "Workflow" button when it has people behind it */
export function StatCard(props: Parameters<typeof UiStatCard>[0]) {
  const { onClick } = props
  return (
    <UiStatCard
      {...props}
      corner={
        onClick ? (
          <button
            type="button"
            className="mg-wf-btn"
            title="Create a workflow for these people (opens in a new tab)"
            onClick={(e) => {
              e.stopPropagation()
              wfIntent = true
              onClick()
              wfIntent = false
            }}
          >
            <Workflow size={11} /> Workflow
          </button>
        ) : undefined
      }
    />
  )
}

/** The people behind a number (click a number → this list; click a person → their page). */
export function usePeople() {
  const tenant = useTenant()
  const [show, setShow] = useState<StatShow<Person> | null>(null)
  // the latest list asked for (a quick switch must not show an older list)
  const seq = useRef(0)
  /** open a list; `others` = the other side(s) of the same box, as switch buttons at the top (e.g. "Not taken" | "Taken") */
  const open = (q: Ask, others: Ask[] = []) => show_(others.length ? [q, ...others] : [q], 0)
  const show_ = async (views: Ask[], at: number) => {
    const q = views[at]
    // the card's "Workflow" button: open New workflow for this list instead of the popup
    if (wfIntent) {
      wfIntent = false
      openWorkflowFor(q)
      return
    }
    const mine = ++seq.current
    const head =
      views.length > 1 ? (
        <div className="mg-tabs">
          {views.map((v, i) => (
            <button key={i} type="button" className={i === at ? 'mg-chip is-on' : 'mg-chip'} onClick={() => i !== at && show_(views, i)}>
              {v.tab ?? v.title}
              {v.count != null ? ` (${n(v.count)})` : ''}
            </button>
          ))}
        </div>
      ) : undefined
    const argsOf = (v: Ask) => ({ p_kind: v.kind, p_a: v.a ?? null, p_b: v.b ?? null, p_from: v.from ?? null, p_to: v.to ?? null })
    // when this list was last worked out: ready → "Last synced …"; never → "Syncing…" while it is worked out now
    const { data: syncedAt } = await db().rpc('mgmt_people_synced', { p_tenant: tenant.id, ...argsOf(q) })
    if (mine !== seq.current) return
    const syncNote = (at: string | null, busy: boolean, refreshing = false) => (
      <div className="small muted" style={{ marginTop: views.length > 1 ? 8 : 0 }}>
        {busy ? (
          <>Syncing: getting this list ready for the first time (up to about 20 seconds). After this it opens at once.</>
        ) : at ? (
          <>
            Last synced{' '}
            {new Date(at).toLocaleString('en-IN', {
              ...(new Date(at).toDateString() === new Date().toDateString() ? {} : { day: 'numeric', month: 'short' }),
              hour: 'numeric',
              minute: '2-digit',
            })}{' '}
            {refreshing ? (
              <>
                · <Loader2 size={12} className="spin" style={{ verticalAlign: -2 }} /> syncing the latest now…
              </>
            ) : (
              '· updated in the background after changes'
            )}
          </>
        ) : null}
      </div>
    )
    const headWith = (note: ReactNode) => (
      <>
        {head}
        {note}
      </>
    )
    setShow({ title: q.title, rows: [], cols: [], head: headWith(syncNote(null, !syncedAt)), loading: true })
    // the box's other tabs: get them ready in the background, so switching to them is quick
    if (views.length > 1) {
      const others = views.filter((_, i) => i !== at).map((v) => ({ kind: v.kind, a: v.a ?? null, b: v.b ?? null, from: v.from ?? null, to: v.to ?? null }))
      void db().rpc('mgmt_people_warm', { p_tenant: tenant.id, p_lists: others })
    }
    // the server keeps each list once opened (refreshed after changes), so the next open is quick.
    // All of them: the server sends at most 1,000 rows a call, so read page by page (null: a newer list was asked for)
    const readAll = async (): Promise<Person[] | null> => {
      const out: Person[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db()
          .rpc('mgmt_report_people_fast', { p_tenant: tenant.id, p_kind: q.kind, p_a: q.a ?? null, p_b: q.b ?? null, p_from: q.from ?? null, p_to: q.to ?? null })
          .range(from, from + 999)
        if (mine !== seq.current) return null
        if (error) {
          setShow({ title: `${q.title} · ${error.message}`, rows: [], cols: [], head })
          return null
        }
        out.push(...((data ?? []) as Person[]))
        if (!data || data.length < 1000) break
      }
      return out
    }
    const got = await readAll()
    if (!got) return
    const rows = got
    if (mine !== seq.current) return
    const dateLabel = q.dateLabel ?? 'Date'
    // the amount column only where the list has amounts
    const withAmount = rows.some((r) => Number(r.amount) > 0)
    const fmt = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
    // Export CSV: the people the search and filters leave
    const exportCsv = (list: Person[]) =>
      downloadCsv(
        [['Name', 'Phone', 'Email', dateLabel, ...(withAmount ? ['Amount'] : []), 'Details'], ...list.map((r) => [r.name ?? '', r.phone ?? '', r.email ?? '', r.d ?? '', ...(withAmount ? [r.amount ?? ''] : []), r.info ?? ''])],
        q.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'people',
      )
    setShow({
      title: q.title,
      rows,
      cols: [
        // as in the lists: the name, the phone under it
        {
          label: 'Lead',
          render: (r) => (
            <>
              <b>{r.name || '-'}</b>
              {r.phone && <div className="small muted">{r.phone}</div>}
            </>
          ),
        },
        { label: dateLabel, render: (r) => fmt(r.d) || '-' },
        ...(withAmount ? [{ label: 'Amount', render: (r: Person) => (r.amount != null ? rs(Number(r.amount)) : '-') }] : []),
        // details of several points ("From Sampann Sadhana · joined … · valid till …"): one point a line, all left-aligned
        {
          label: 'Details',
          render: (r) => {
            const t = r.info ?? ''
            const parts = t.split(' · ').map((x) => x.trim()).filter(Boolean)
            if (parts.length < 2) return <span className="small muted">{t}</span>
            return (
              <div className="small muted" style={{ display: 'grid', gap: 2 }}>
                {parts.map((x, i) => (
                  <div key={i}>{x}</div>
                ))}
              </div>
            )
          },
        },
      ],
      head: headWith(syncNote((syncedAt as string | null) ?? new Date().toISOString(), false)),
      search: (r) => [r.name, r.phone, r.email].filter(Boolean).join(' '),
      date: (r) => r.d,
      filters: [
        { key: 'info', label: 'Details', noun: 'details', value: (r) => (r.info ?? '').trim() },
        ...(withAmount ? [{ key: 'paid', label: 'Paid or free', noun: 'kinds', value: (r: Person) => (Number(r.amount) > 0 ? 'Paid' : 'Free (₹0)') }] : []),
      ],
      footFor: (list) => (
        <>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => openWorkflowFor(q)} title="Opens New workflow in a new tab, for the people in this list">
            <Workflow size={14} /> Create workflow
          </button>
          {list.length ? (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => exportCsv(list)}>
              <Download size={14} /> Export CSV ({n(list.length)})
            </button>
          ) : null}
        </>
      ),
    })
    // synced more than 10 minutes ago: shown now, and worked out again with the latest data, then shown again
    if (syncedAt && Date.now() - Date.parse(syncedAt as string) > 10 * 60_000) {
      setShow((x) => (x && mine === seq.current ? { ...x, head: headWith(syncNote(syncedAt as string, false, true)) } : x))
      const { error: re } = await db().rpc('mgmt_people_resync', { p_tenant: tenant.id, ...argsOf(q) })
      if (mine !== seq.current) return
      if (re) {
        setShow((x) => (x ? { ...x, head: headWith(syncNote(syncedAt as string, false)) } : x))
        return
      }
      const fresh = await readAll()
      if (!fresh) return
      setShow((x) => (x ? { ...x, rows: fresh, head: headWith(syncNote(new Date().toISOString(), false)) } : x))
    }
  }
  // a person opens in a new tab (the list stays open here)
  const modal = (
    <StatRecords
      show={show}
      onClose={() => setShow(null)}
      rowKey={(r) => r.lead_id}
      keepOpen
      onRow={(r) => window.open(`${APP_BASE.replace(/\/$/, '')}/leads/${r.lead_id}`, '_blank', 'noopener')}
    />
  )
  /** open one of several lists of the same box (switch buttons at the top, in this order) */
  const openAt = (views: Ask[], at: number) => show_(views, at)
  return { open, openAt, modal }
}

export const C = {
  brand: 'var(--brand)',
  new: '#0891b2',
  repeat: '#b45309',
  e6: '#f59e0b',
  e1: '#16a34a',
  bad: '#dc2626',
  muted: '#a8a29e',
  info: '#2563eb',
  maa: '#7c3aed',
  ic: '#db2777',
}
