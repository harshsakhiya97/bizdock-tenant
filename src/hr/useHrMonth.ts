import { useCallback, useEffect, useMemo, useState } from 'react'
import { getSettings, isoDay, listAttendance, listDaysOff, listPeople, type AttRow, type AttSettings, type DayOff, type Person } from '@/attendance/api'
import { getHrSettings, listHrStaff, listLeaves, listSalaries, type HrSettings, type HrStaff, type Leave, type Salary } from './api'
import { monthDays, monthStats, shiftYm, type MonthStats } from './calc'

export type HrMonth = {
  people: Person[]
  att: AttSettings
  hr: HrSettings
  staff: HrStaff[]
  salaries: Salary[]
  prevSalaries: Salary[]
  stats: Map<string, MonthStats>
}

/** everything the Monthly summary and Salary pages need for one month */
export function useHrMonth(tenantId: string, ym: string, withSalaries: boolean) {
  const [data, setData] = useState<HrMonth | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [raw, setRaw] = useState<{ rows: AttRow[]; offs: DayOff[]; leaves: Leave[] } | null>(null)

  const load = useCallback(() => {
    const d = monthDays(ym)
    const from = d[0]
    const to = d[d.length - 1]
    setError(null)
    Promise.all([
      listPeople(tenantId),
      getSettings(tenantId),
      getHrSettings(tenantId),
      listAttendance(tenantId, from, to),
      listDaysOff(tenantId, from, to),
      listLeaves(tenantId, from, to),
      withSalaries ? listHrStaff(tenantId) : Promise.resolve([] as HrStaff[]),
      withSalaries ? listSalaries(tenantId, [`${ym}-01`, `${shiftYm(ym, -1)}-01`]) : Promise.resolve([] as Salary[]),
    ])
      .then(([people, att, hr, rows, offs, leaves, staff, sal]) => {
        const today = isoDay(new Date())
        const stats = new Map(people.map((p) => [p.id, monthStats(ym, today, p, rows, offs, leaves, att)]))
        setRaw({ rows, offs, leaves })
        setData({
          people,
          att,
          hr,
          staff,
          salaries: sal.filter((s) => s.month.slice(0, 7) === ym),
          prevSalaries: sal.filter((s) => s.month.slice(0, 7) !== ym),
          stats,
        })
      })
      .catch((e: Error) => setError(e.message))
  }, [tenantId, ym, withSalaries])
  useEffect(load, [load])

  return useMemo(() => ({ data, raw, error, reload: load }), [data, raw, error, load])
}
