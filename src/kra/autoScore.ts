import type { Kra, WorkTask } from './api'

/** a task counts as done once it is marked done (submitted or verified): no rating, no draft, no approval */
export const DONE = new Set(['submitted', 'verified'])
/** tasks given without a KRA are scored together, at this weight */
export const OTHER_WEIGHT = 10

export type ScoreLine = {
  /** KRA id, or 'other' for tasks given without a KRA */
  id: string
  code: string
  name: string
  weight: number
  due: number
  done: number
  /** points earned and the most this line can give, both out of 100 across the lines */
  pts: number
  max: number
  open: WorkTask[]
}
export type AutoScore = {
  /** 0–100, null when no task was due */
  total: number | null
  due: number
  done: number
  lines: ScoreLine[]
}

/**
 * The scorecard, worked out from tasks: every KRA that had tasks due in the stretch counts by its weight, and earns that
 * weight in the share of its tasks that were marked done. Tasks without a KRA count as "Other work". Out of 100.
 * Only tasks due from `from` to `to` (both included) count, so tasks still ahead in the month don't pull the score down.
 */
export function autoScore(tasks: WorkTask[], memberId: string, from: string, to: string, allKras: Kra[], mine: Kra[] = []): AutoScore {
  const due = tasks.filter((t) => t.assigned_to === memberId && t.due_on >= from && t.due_on <= to)
  const byId = new Map(allKras.map((k) => [k.id, k]))
  const groups = new Map<string, WorkTask[]>()
  for (const t of due) {
    const key = t.kra_id && byId.has(t.kra_id) ? t.kra_id : 'other'
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  const order = new Map(mine.map((k, i) => [k.id, i]))
  const raw = [...groups.entries()].map(([id, ts]) => {
    const k = id === 'other' ? null : byId.get(id)!
    const done = ts.filter((t) => DONE.has(t.status)).length
    return {
      id,
      code: k?.code ?? '',
      name: k?.name ?? 'Other work',
      weight: k ? Number(k.weight) || 0 : OTHER_WEIGHT,
      due: ts.length,
      done,
      open: ts.filter((t) => !DONE.has(t.status)).sort((a, b) => a.due_on.localeCompare(b.due_on)),
    }
  })
  const wSum = raw.reduce((s, l) => s + l.weight, 0)
  const lines: ScoreLine[] = raw
    .map((l) => {
      const max = wSum ? (l.weight / wSum) * 100 : 0
      return { ...l, max: Math.round(max * 10) / 10, pts: Math.round(((max * l.done) / l.due) * 10) / 10 }
    })
    .sort((a, b) => (a.id === 'other' ? 1 : b.id === 'other' ? -1 : (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99) || a.code.localeCompare(b.code)))
  const doneAll = raw.reduce((s, l) => s + l.done, 0)
  const total = due.length && wSum ? Math.round(raw.reduce((s, l) => s + (l.weight * l.done) / l.due, 0) / wSum * 100) : null
  return { total, due: due.length, done: doneAll, lines }
}

/** the line that did best and the one that did worst (by share done), for the one-line why */
export function bestWorst(s: AutoScore) {
  const xs = s.lines.filter((l) => l.due)
  const rate = (l: ScoreLine) => l.done / l.due
  const best = [...xs].sort((a, b) => rate(b) - rate(a) || b.due - a.due)[0]
  const worst = [...xs].sort((a, b) => rate(a) - rate(b) || b.due - a.due)[0]
  return { best, worst }
}

export const lineName = (l: ScoreLine) => (l.code ? `${l.code} ${l.name}` : l.name)
