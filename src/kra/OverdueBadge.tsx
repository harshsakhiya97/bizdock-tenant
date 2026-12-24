import { fetchAll } from '@/lib/fetchAll'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { today } from './api'
import { useWork } from './useWork'

/**
 * Red count next to Tasks in the menu: overdue tasks this person should chase.
 * Owner and Admin / HR: everyone's · team lead: their teams' · everyone else: their own.
 */
export function OverdueBadge() {
  const tenant = useTenant()
  const w = useWork()
  const { pathname } = useLocation()
  const [rows, setRows] = useState<string[] | null>(null)
  useEffect(() => {
    let off = false
    void fetchAll(() =>
      db()
        .from('work_tasks')
        .select('id, assigned_to')
        .eq('tenant_id', tenant.id)
        .in('status', ['open', 'in_progress', 'sent_back'])
        .lt('due_on', today())
        .order('id') as never,
    ).then(
      (data) => !off && setRows((data as { assigned_to: string }[]).map((r) => r.assigned_to)),
      () => !off && setRows([]),
    )
    return () => {
      off = true
    }
    // refresh when moving between pages (e.g. after marking tasks done)
  }, [tenant.id, pathname])
  if (!rows || !w.members) return null
  const ids = new Set(w.scope.map((m) => m.id))
  const n = rows.filter((id) => ids.has(id)).length
  if (!n) return null
  return (
    <span className="count-pill is-alert" title={`${n} overdue ${n === 1 ? 'task' : 'tasks'}`}>
      {n > 99 ? '99+' : n}
    </span>
  )
}
