import type { QrAssignment } from './api'

/** <input type="datetime-local"> value for an ISO time, in this browser's time (India) */
export function toInput(iso: string | null | undefined) {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
export const fromInput = (v: string) => (v ? new Date(v).toISOString() : null)
export const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—'
/** "2h 05m left", "starts in 12m" */
export function timeLeft(a: QrAssignment | undefined, now: number) {
  if (!a) return ''
  const s = Date.parse(a.starts_at)
  const e = a.ends_at ? Date.parse(a.ends_at) : null
  const fmt = (ms: number) => {
    const m = Math.max(0, Math.round(ms / 60000))
    if (m >= 1440) return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`
    if (m >= 60) return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
    return `${m}m`
  }
  if (s > now) return `starts in ${fmt(s - now)}`
  if (e === null) return 'no end'
  return e > now ? `${fmt(e - now)} left` : 'ended'
}
export const STATUS_LABEL = { permanent: 'Permanent', free: 'Free', scheduled: 'Scheduled', active: 'Active' } as const
export const STATUS_BADGE = { permanent: 'badge-info', free: 'badge-success', scheduled: 'badge-warning', active: 'badge-danger' } as const
export const STATUS_DOT = { permanent: '🔵', free: '🟢', scheduled: '🟡', active: '🔴' } as const
