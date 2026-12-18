import { Fragment, useMemo } from 'react'
import { useAuth } from '@/auth/useAuth'
import { SearchSelect } from '@/components/SearchSelect'
import { menuFor, navSections, type NavItem } from '@/layout/nav'
import { useTenant } from '@/tenant/useTenant'
import { MODE_ROW, MODULE_SECTIONS, getAction, getScope, setAction, setScope, type ActionRow, type ModuleDef, type Permissions } from './catalog'

/**
 * Access as the side menu shows it: one row per menu page (same groups, names and order), with View · Add · Edit · Delete
 * ticks where the page has them, and its other actions (Export, Assign…) under it.
 * View on a page whose records are by person (Leads, Dashboard, WhatsApp…): ticked keeps what they see (All / Team / Own),
 * newly ticked = Team (theirs + people who report to them).
 */

type View =
  | { kind: 'action'; module: string; action: string }
  | { kind: 'scope'; area: string }
  | { kind: 'page'; to: string }
  | { kind: 'always' }
  | { kind: 'with'; label: string }
type Row = {
  key: string
  label: string
  hint?: string
  sub?: boolean
  group?: boolean
  view?: View
  add?: ActionRow
  edit?: ActionRow
  del?: ActionRow
  extras: ActionRow[]
  scopes: { area: string; label: string; hint: string }[]
}

const ALL_MODS = MODULE_SECTIONS.flatMap((s) => s.modules)
/** menu pages whose actions are listed under another module in the access list */
const MODULE_OF_PATH: Record<string, string> = {
  '/follow-ups': 'follow_ups',
  '/team-members': 'access',
  '/booking-list': 'bookings',
  '/meetings': 'calendar',
  '/payments/logs': 'payments',
  '/affiliate-links': 'affiliates',
  '/course-catalog': 'courses',
}
/** menu pages with no access setting of their own: their actions are on unless turned off (pages: { '/tasks#add': false }) */
const PAGE_ACTS: Record<string, ActionRow[]> = {
  '/tasks': [
    { module: 'pages', action: '/tasks#add', label: 'Give tasks', hint: 'Add-on task' },
    { module: 'pages', action: '/tasks#edit', label: 'Edit tasks', hint: 'Tasks they gave (Owner / Admin: any)' },
    { module: 'pages', action: '/tasks#delete', label: 'Delete tasks', hint: 'Tasks they gave (Owner / Admin: any)' },
  ],
}
const viewKey = (v: View) => (v.kind === 'action' ? `a:${v.module}.${v.action}` : v.kind === 'scope' ? `s:${v.area}` : v.kind === 'page' ? `p:${v.to}` : v.kind)

function viewOf(i: NavItem): View {
  if (i.to === '/my-day') return { kind: 'always' }
  if (i.module) return { kind: 'action', module: i.module, action: i.action ?? 'view' }
  if (i.area) return { kind: 'scope', area: i.area }
  return { kind: 'page', to: i.to }
}
function modOf(i: NavItem, v: View): ModuleDef | undefined {
  const byPath = MODULE_OF_PATH[i.to]
  if (byPath) return ALL_MODS.find((m) => m.key === byPath)
  return ALL_MODS.find(
    (m) =>
      (v.kind === 'action' && m.open.kind === 'action' && m.open.module === v.module && m.open.action === v.action) ||
      (v.kind === 'scope' && m.open.kind === 'scope' && m.open.area === v.area),
  )
}

/** the rows for a business's menu */
export function useAccessRows(type: string | null) {
  const tenant = useTenant()
  return useMemo(() => {
    const allItems = navSections.flatMap((s) => s.items.flatMap((i) => [i, ...(i.children ?? [])]))
    const hidden = [...(tenant.hidden_pages ?? []), ...allItems.filter((i) => i.optIn && !(tenant.extra_pages ?? []).includes(i.to)).map((i) => i.to)]
    // Owner-only pages (HR & Payroll) and staff-only ones aren't given by access
    const off = (i: NavItem) => i.staffOnly || i.ownerOnly || hidden.some((p) => i.to === p || i.to.startsWith(`${p}/`))
    const seen = new Map<string, string>()
    const usedActions = new Set<string>()
    // a module's actions sit under one row only (Podcasts, not again under Podcast invoices)
    const usedMods = new Set<string>()
    const out: { title: string; rows: Row[] }[] = []
    const make = (i: NavItem, sub = false): Row => {
      let view = viewOf(i)
      const k = viewKey(view)
      const found = seen.has(k) ? undefined : modOf(i, view)
      const mod = found && !usedMods.has(found.key) ? found : undefined
      if (mod) usedMods.add(mod.key)
      if (seen.has(k) && view.kind !== 'always') view = { kind: 'with', label: seen.get(k)! }
      else seen.set(k, i.label)
      if (view.kind === 'action') usedActions.add(`${view.module}.${view.action}`)
      const row: Row = { key: i.to, label: i.label, sub, view, extras: [], scopes: [] }
      for (const a of [...(mod?.actions ?? []), ...(PAGE_ACTS[i.to] ?? [])]) {
        if (a.action === 'add' && !row.add) row.add = a
        else if (a.action === 'edit' && !row.edit) row.edit = a
        else if (a.action === 'delete' && !row.del) row.del = a
        else row.extras.push(a)
      }
      row.scopes = mod?.extraScopes ?? []
      if (mod?.open.kind === 'action' && mod.open.hint) row.hint = mod.open.hint
      if (mod?.open.kind === 'scope') row.hint = mod.open.hint
      return row
    }
    for (const s of menuFor((tenant.extra_pages ?? []).includes('happy-menu') ? 'happy' : tenant.sidebar_style, type)) {
      const rows: Row[] = []
      for (const i of s.items) {
        if (i.children) {
          if (off(i)) continue
          const kids = i.children.filter((c) => !off(c))
          if (!kids.length) continue
          const keys = new Set(kids.map((c) => viewKey(viewOf(c))))
          // the same access for every page in the group (Reports), or pages with none of their own (Courses): one row
          if (keys.size === 1 || kids.every((c) => viewOf(c).kind === 'page')) {
            // every page in the group opens with the same access (Reports): one row
            const r = make({ ...kids[0], to: i.to, label: i.label })
            r.hint = kids.map((c) => c.label).join(' · ')
            rows.push(r)
          } else {
            rows.push({ key: i.to, label: i.label, group: true, extras: [], scopes: [] })
            for (const c of kids) rows.push(make(c, true))
          }
        } else if (!off(i)) rows.push(make(i))
      }
      if (rows.length) out.push({ title: s.title, rows })
    }
    // an action that is its own menu row (WhatsApp → Campaign) isn't repeated under another row
    for (const sec of out) for (const r of sec.rows) r.extras = r.extras.filter((a) => !usedActions.has(`${a.module}.${a.action}`))
    const ai = ALL_MODS.find((m) => m.key === 'ai_insights')
    if (ai && ai.open.kind === 'action')
      out.push({ title: 'On every page', rows: [{ key: 'ai', label: ai.label, hint: ai.open.hint, view: { kind: 'action', module: ai.open.module, action: ai.open.action }, extras: [], scopes: [] }] })
    return out
  }, [tenant.hidden_pages, tenant.extra_pages, tenant.sidebar_style, type])
}

const pagesOf = (p: Permissions) => (p.pages ?? {}) as Record<string, boolean>
/** an action tick: a page's own action (pages map) is on unless turned off */
const actOn = (p: Permissions, a: ActionRow) => (a.module === 'pages' ? pagesOf(p)[a.action] !== false : getAction(p, a.module, a.action))
const actSet = (p: Permissions, a: ActionRow, on: boolean): Permissions => (a.module === 'pages' ? { ...p, pages: { ...pagesOf(p), [a.action]: on } } : setAction(p, a.module, a.action, on))
function viewOn(p: Permissions, v: View) {
  if (v.kind === 'action') return getAction(p, v.module, v.action)
  if (v.kind === 'scope') return getScope(p, v.area) !== 'none'
  if (v.kind === 'page') return pagesOf(p)[v.to] !== false
  return true
}
function setView(p: Permissions, v: View, on: boolean): Permissions {
  if (v.kind === 'action') return setAction(p, v.module, v.action, on)
  if (v.kind === 'scope') return setScope(p, v.area, on ? (getScope(p, v.area) !== 'none' ? getScope(p, v.area) : 'team') : 'none')
  if (v.kind === 'page') return { ...p, pages: { ...pagesOf(p), [v.to]: on } }
  return p
}
const SCOPE_WORD: Record<string, string> = { all: 'All', team: 'Team', own: 'Own' }

export function AccessGrid({ perms, editable, onChange, type }: { perms: Permissions; editable: boolean; onChange: (p: Permissions) => void; type: string | null }) {
  const sections = useAccessRows(type)
  /** a page whose View is off keeps none of its Add / Edit / Delete or extra rights */
  const clean = (p: Permissions): Permissions => {
    let out = p
    for (const sec of sections)
      for (const r of sec.rows) {
        if (r.group || !r.view || viewOn(out, r.view)) continue
        for (const a of [r.add, r.edit, r.del, ...r.extras]) if (a && actOn(out, a)) out = actSet(out, a, false)
        for (const x of r.scopes) if (getScope(out, x.area) !== 'none') out = setScope(out, x.area, 'none')
      }
    return out
  }
  const change = (p: Permissions) => onChange(clean(p))
  // a greyed-out tick always shows unticked
  const tick = (checked: boolean, label: string, set: (on: boolean) => void, disabled = false) => (
    <input type="checkbox" className="am-check" aria-label={label} checked={checked && !disabled} disabled={!editable || disabled} onChange={(e) => set(e.target.checked)} />
  )
  const actCell = (a: ActionRow | undefined, rowOn: boolean) =>
    a ? (
      <span title={a.hint ? `${a.label}: ${a.hint}` : a.label}>{tick(actOn(perms, a), a.label, (on) => change(actSet(perms, a, on)), !rowOn)}</span>
    ) : (
      <span className="muted">—</span>
    )
  return (
    <div className="table-wrap">
      <table className="table access-matrix access-grid">
        <thead>
          <tr>
            <th style={{ minWidth: 220 }}>Page</th>
            <th className="am-col">View</th>
            <th className="am-col">Add</th>
            <th className="am-col">Edit</th>
            <th className="am-col">Delete</th>
          </tr>
        </thead>
        <tbody>
          {sections.map((sec) => (
            <Fragment key={sec.title}>
              <tr className="am-section">
                <td colSpan={5}>{sec.title}</td>
              </tr>
              {sec.rows.map((r) => {
                if (r.group)
                  return (
                    <tr key={r.key} className="am-module">
                      <td colSpan={5}>
                        <b>{r.label}</b>
                      </td>
                    </tr>
                  )
                const v = r.view!
                const on = viewOn(perms, v)
                const sc = v.kind === 'scope' ? getScope(perms, v.area) : null
                return (
                  <Fragment key={r.key}>
                    <tr className={r.sub ? 'am-sub' : 'am-module'}>
                      <td>
                        <b>{r.label}</b>
                        {r.hint && <small>{r.hint}</small>}
                      </td>
                      <td className="am-col">
                        {v.kind === 'always' ? (
                          <span className="muted small">Everyone</span>
                        ) : v.kind === 'with' ? (
                          <span className="muted small">With {v.label}</span>
                        ) : (
                          <span className="row" style={{ gap: 6, justifyContent: 'center', flexWrap: 'nowrap' }}>
                            {tick(on, `View ${r.label}`, (x) => change(setView(perms, v, x)))}
                            {sc && sc !== 'none' && (
                              <span className="muted small" title="Whose records they see">
                                {SCOPE_WORD[sc]}
                              </span>
                            )}
                          </span>
                        )}
                      </td>
                      <td className="am-col">{actCell(r.add, on)}</td>
                      <td className="am-col">{actCell(r.edit, on)}</td>
                      <td className="am-col">{actCell(r.del, on)}</td>
                    </tr>
                    {r.extras.map((a) => (
                      <tr key={`${r.key}-${a.module}.${a.action}`} className="am-sub">
                        <td>
                          <b>{a.label}</b>
                          {a.hint && <small>{a.hint}</small>}
                        </td>
                        <td className="am-col">{tick(actOn(perms, a), a.label, (x) => change(actSet(perms, a, x)), !on)}</td>
                        <td colSpan={3} />
                      </tr>
                    ))}
                    {r.scopes.map((x) => (
                      <tr key={`${r.key}-${x.area}`} className="am-sub">
                        <td>
                          <b>{x.label}</b>
                          <small>{x.hint}</small>
                        </td>
                        <td className="am-col">
                          {tick(getScope(perms, x.area) !== 'none', x.label, (y) => change(setScope(perms, x.area, y ? (getScope(perms, x.area) !== 'none' ? getScope(perms, x.area) : 'team') : 'none')), !on)}
                        </td>
                        <td colSpan={3} />
                      </tr>
                    ))}
                  </Fragment>
                )
              })}
            </Fragment>
          ))}
          <tr className="am-section">
            <td colSpan={5}>Mode</td>
          </tr>
          <tr className="am-module">
            <td>
              <b>{MODE_ROW.label}</b>
              <small>{MODE_ROW.hint}</small>
            </td>
            <td className="am-col">{tick(getAction(perms, MODE_ROW.module, MODE_ROW.action), MODE_ROW.label, (x) => change(setAction(perms, MODE_ROW.module, MODE_ROW.action, x)))}</td>
            <td colSpan={3} />
          </tr>
        </tbody>
      </table>
    </div>
  )
}

// ---------- access per business ----------
const RANK: Record<string, number> = { none: 0, own: 1, team: 2, all: 3 }
/** the union of two access sets (as the database merges a person's teams): a tick in either, the wider visibility */
export function mergePerms(a: Permissions, b: Permissions): Permissions {
  const out: Record<string, Record<string, unknown>> = JSON.parse(JSON.stringify(a ?? {}))
  for (const [k, v] of Object.entries(b ?? {})) {
    if (k === 'mode' || !v || typeof v !== 'object') continue
    out[k] = out[k] && typeof out[k] === 'object' ? out[k] : {}
    for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) {
      if (k === 'scope') {
        if ((RANK[String(v2)] ?? 0) > (RANK[String(out[k][k2])] ?? 0)) out[k][k2] = v2
      } else if (v2 === true) out[k][k2] = true
      else if (!(k2 in out[k])) out[k][k2] = v2
    }
  }
  delete out.mode
  if (a?.mode?.view_only && b?.mode?.view_only) out.mode = { view_only: true }
  return out as Permissions
}

/** a role's access for one business (its own set, else the role's) */
export const permsForBiz = (base: Permissions, biz: Record<string, Permissions> | null | undefined, id: string | null) => (id && biz?.[id]) || base

/** what to save: each business's own set, and the role's access = all businesses together (what the database checks) */
export function bizSave(base: Permissions, biz: Record<string, Permissions> | null | undefined, edits: Record<string, Permissions>, ids: string[]) {
  const next = { ...(biz ?? {}), ...edits }
  // one business: its set is the role's access
  if (ids.length <= 1) return { permissions: next[ids[0] ?? ''] ?? base, biz_permissions: biz ?? null }
  const sets = ids.map((id) => next[id] ?? base)
  return { permissions: sets.slice(1).reduce((acc, p) => mergePerms(acc, p), sets[0]), biz_permissions: next }
}

/** the business picker above the grid (only when the workspace has more than one) */
export function BizPicker({ value, onChange }: { value: string | null; onChange: (id: string) => void }) {
  const { businesses } = useAuth()
  if (businesses.length <= 1) return null
  return (
    <div style={{ marginBottom: 10 }}>
      <label className="field-label" htmlFor="acc-biz">
        Business
      </label>
      <SearchSelect id="acc-biz" value={value} onChange={(v) => v && onChange(v)} options={businesses.map((b) => ({ value: b.id, label: b.name }))} />
      <p className="muted small" style={{ margin: '6px 0 0' }}>
        This team’s access in the business picked here. When they work in a business, the menu and buttons follow its ticks.
      </p>
    </div>
  )
}
