import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTenant } from '@/tenant/useTenant'
import { listCreatorDeals, listCreators, type Creator, type CreatorDeal } from './api'

/** the creators and the deals each one got */
export function useCreators() {
  const tenant = useTenant()
  const [creators, setCreators] = useState<Creator[] | null>(null)
  const [deals, setDeals] = useState<CreatorDeal[]>([])
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => {
    Promise.all([listCreators(tenant.id), listCreatorDeals(tenant.id)]).then(
      ([c, d]) => {
        setDeals(d)
        setCreators(c)
        setError(null)
      },
      (e: Error) => {
        setError(e.message)
        setCreators((x) => x ?? [])
      },
    )
  }, [tenant.id])
  useEffect(load, [load])
  const byCreator = useMemo(() => {
    const m = new Map<string, CreatorDeal[]>()
    for (const d of deals) m.set(d.creator_id, [...(m.get(d.creator_id) ?? []), d])
    return m
  }, [deals])
  /** newest first */
  const dealsOf = useCallback((id: string) => byCreator.get(id) ?? [], [byCreator])
  return { creators, dealsOf, error, load }
}
