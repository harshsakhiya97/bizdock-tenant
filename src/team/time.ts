/** "2 min ago", "3 h ago", "12 d ago", "5 m ago" (months), "1 y 6 m ago" */
export function ago(iso: string | null): string {
  if (!iso) return '—'
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  if (d < 30) return `${d} d ago`
  // months and years, by the calendar
  const a = new Date(iso)
  const b = new Date()
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth())
  if (b.getDate() < a.getDate()) months -= 1
  months = Math.max(1, months)
  const y = Math.floor(months / 12)
  const mo = months % 12
  if (!y) return `${mo} m ago`
  return mo ? `${y} y ${mo} m ago` : `${y} y ago`
}

export const fmtDate = (d: string | null) =>
  d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
