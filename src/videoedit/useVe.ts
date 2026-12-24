import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTenant } from '@/tenant/useTenant'
import { addDays, loadVe, monthOf, todayIso, type VeData, type VePerson } from './api'

/** Everything the Video Editing pages need (the database decides what this person may see). */
export function useVe() {
  const tenant = useTenant()
  const [data, setData] = useState<VeData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((t) => t + 1), [])
  useEffect(() => {
    let live = true
    const t = todayIso()
    // the last 13 months (this month vs last month, and back), plus every open video
    const since = monthOf(addDays(monthOf(t).from, -380)).from
    // holidays up to the end of the year too (the yearly target)
    const offTo = [addDays(monthOf(t).to, 45), `${t.slice(0, 4)}-12-31`].sort()[1]
    loadVe(tenant.id, since, since, offTo)
      .then((d) => live && (setData(d), setError(null)))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [tenant.id, tick])
  const people = useMemo(() => data?.me.people ?? [], [data])
  const nameOf = useCallback((id: string | null | undefined) => (id ? (people.find((p) => p.id === id)?.name ?? 'Team member') : '—'), [people])
  const typeName = useCallback((id: string | null | undefined) => data?.types.find((t) => t.id === id)?.name ?? '—', [data])
  /** the editors whose points are tracked (a lead sees all of them, an editor only themselves) */
  const editors: VePerson[] = useMemo(() => {
    const active = people.filter((p) => p.editor)
    if (data?.me.lead) return active
    return active.filter((p) => p.id === data?.me.me)
  }, [people, data])
  return { data, error, reload, people, nameOf, typeName, editors, isLead: !!data?.me.lead, me: data?.me.me ?? null }
}
