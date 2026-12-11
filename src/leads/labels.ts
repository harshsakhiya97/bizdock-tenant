import { useSyncExternalStore } from 'react'
import type { BuiltinTemperature, Temperature } from './types'

/** the lead's category: New, Hot, Warm, Cold, Not interested, Closed (Won → Closed, Lost → Not interested, automatically) */
export const TEMPERATURES: { value: BuiltinTemperature; label: string; tone: string }[] = [
  { value: 'new', label: 'New', tone: 'badge-brand' },
  { value: 'hot', label: 'Hot', tone: 'badge-danger' },
  { value: 'warm', label: 'Warm', tone: 'badge-warning' },
  { value: 'cold', label: 'Cold', tone: 'badge-info' },
  { value: 'not_interested', label: 'Not interested', tone: 'badge-muted' },
  { value: 'closed', label: 'Closed', tone: 'badge-success' },
]

/** a category the workspace added to a funnel (table lead_categories) */
export type AddedCategory = { id: string; funnel_id: string; key: Temperature; label: string; tone: string; after_key: Temperature; is_active: boolean }
type Cat = { value: Temperature; label: string; tone: string }
let added: AddedCategory[] = []
let version = 0
const listeners = new Set<() => void>()
/** set by LeadCategoriesLoader (app start) and by the master after a change */
export function setAddedCategories(list: AddedCategory[]) {
  added = list
  version++
  listeners.forEach((f) => f())
}
export const addedCategories = () => added
/** re-render when the added categories change */
export function useCategoriesVersion() {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => version,
  )
}
/** built-ins in order, each followed by the added ones placed after it */
function merge(list: AddedCategory[]): Cat[] {
  const out: Cat[] = []
  for (const b of TEMPERATURES) {
    out.push(b)
    for (const a of list) if (a.after_key === b.value && !out.some((x) => x.value === a.key)) out.push({ value: a.key, label: a.label, tone: a.tone })
  }
  return out
}
/** the categories to pick from for a lead of this funnel (hidden ones left out, except the lead's own) */
export const categoriesFor = (funnelId: string | null | undefined, current?: Temperature | null): Cat[] =>
  merge(added.filter((a) => a.funnel_id === funnelId && (a.is_active || a.key === current)))
/** every category of the workspace (for filters) */
export const allCategories = (): Cat[] => merge(added.filter((a) => a.is_active))

export const tempOf = (t: Temperature | null): Cat | undefined => {
  const b = TEMPERATURES.find((x) => x.value === t)
  if (b || !t) return b
  const a = added.find((x) => x.key === t)
  return a ? { value: a.key, label: a.label, tone: a.tone } : { value: t, label: t.replace(/^c_/, '').replace(/_/g, ' '), tone: 'badge-muted' }
}
const TONE_COLOR: Record<string, string> = { 'badge-brand': '#6366f1', 'badge-danger': '#dc2626', 'badge-warning': '#f59e0b', 'badge-info': '#0ea5e9', 'badge-muted': '#94a3b8', 'badge-success': '#16a34a' }
/** a category's colour for charts */
export const toneColor = (tone: string | undefined) => TONE_COLOR[tone ?? ''] ?? '#94a3b8'
const BUILTIN = new Set(TEMPERATURES.map((t) => t.value as string))
export const isBuiltinCategory = (t: string | null | undefined) => !!t && BUILTIN.has(t)
/** picked when a call / follow-up is logged */
export const CALL_CATEGORIES = TEMPERATURES.filter((t) => t.value !== 'new')
export const callCategoriesFor = (funnelId: string | null | undefined, current?: Temperature | null) => categoriesFor(funnelId, current).filter((t) => t.value !== 'new')
/** follow-ups (log a call / complete a follow-up): every category, New too */
export const followUpCategoriesFor = (funnelId: string | null | undefined, current?: Temperature | null) => categoriesFor(funnelId, current)
/** these end the follow-ups: no next call needed (any pending one is cancelled) */
export const ENDS_FOLLOW_UPS: Temperature[] = ['not_interested', 'closed']

export const fullName = (l: { first_name: string; last_name: string | null }) =>
  [l.first_name, l.last_name].filter(Boolean).join(' ')

export const money = (n: number | null) =>
  n == null ? '—' : `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`

/** "Today, 11:00 AM", "Tomorrow, …", "15 Oct, 11:00 AM" + whether it is overdue / today */
/** a follow-up picked by date only is kept at 11:59 pm India time: due all that day, overdue from the next day */
export const DAY_ONLY_TIME = '23:59'
export const isDayOnly = (iso: string | null | undefined) =>
  !!iso && new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }) === DAY_ONLY_TIME
/** a follow-up's due: "28 Nov" for a date-only one, else "28 Nov, 11:00 am" */
export const dueText = (iso: string | null | undefined) =>
  !iso
    ? '—'
    : isDayOnly(iso)
      ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
      : new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
/** today + n days as yyyy-mm-dd (this computer's date) */
export function dayFromToday(n = 0) {
  const d = new Date()
  d.setDate(d.getDate() + n)
  const pad = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function followUp(iso: string | null): { text: string; state: 'none' | 'overdue' | 'today' | 'later' } {
  if (!iso) return { text: '—', state: 'none' }
  const d = new Date(iso)
  const now = new Date()
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startTomorrow = new Date(startToday.getTime() + 864e5)
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
  const day =
    d >= startToday && d < startTomorrow
      ? 'Today'
      : d >= startTomorrow && d < new Date(startTomorrow.getTime() + 864e5)
        ? 'Tomorrow'
        : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  const state = d < now ? 'overdue' : d < startTomorrow ? 'today' : 'later'
  return { text: isDayOnly(iso) ? day : `${day}, ${time}`, state }
}

/** ISO -> value for <input type="datetime-local"> */
export function toLocalInput(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** a lead's source; from a Google Sheet: “Google Sheet · <sheet name>” */
export const leadSource = (source: string | undefined, sheet: string | undefined) => (sheet ? `Google Sheet · ${sheet}` : source)
