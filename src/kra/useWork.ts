import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/auth/useAuth'
import { db } from '@/lib/supabase'
import { listMembers } from '@/team/api'
import type { MemberRow } from '@/team/types'
import { useTenant } from '@/tenant/useTenant'
import { loadKraSets, loadTeams, type Kra, type KraSet, type TeamLink, type WorkTeam } from './api'

/** a role: its KRAs (by name), whether it leads its people's teams, whether it is Admin / HR */
export type WorkRole = { id: string; name: string; level: number; is_lead: boolean; is_admin: boolean; parent_role_id: string | null; merged_into?: string | null }

/**
 * Who's who for the KRA pages: members, their roles, teams, KRA sets.
 * - Owner (and Tech Support) and Admin / HR (an admin role) see everything.
 * - A team-lead role leads every team its person is in, and sees those teams' members.
 * - Everyone else sees only themselves.
 */
export function useWork() {
  const tenant = useTenant()
  const { membership, level, can } = useAuth()
  const [members, setMembers] = useState<MemberRow[] | null>(null)
  const [teams, setTeams] = useState<WorkTeam[]>([])
  const [links, setLinks] = useState<TeamLink[]>([])
  const [sets, setSets] = useState<KraSet[]>([])
  const [kras, setKras] = useState<Kra[]>([])
  const [roles, setRoles] = useState<WorkRole[]>([])
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    let live = true
    Promise.all([
      listMembers(tenant.id),
      loadTeams(tenant.id),
      loadKraSets(tenant.id),
      db().from('roles').select('id, name, level, is_lead, is_admin, parent_role_id, merged_into').eq('tenant_id', tenant.id).order('level').order('name'),
    ])
      .then(([m, t, k, r]) => {
        if (!live) return
        setRoles(((r.data ?? []) as WorkRole[]).filter((x) => !x.merged_into).map((x) => ({ ...x, is_lead: !!x.is_lead, is_admin: !!x.is_admin })))
        setMembers(m.filter((x) => x.status === 'active'))
        setTeams(t.teams)
        setLinks(t.links)
        setSets(k.sets)
        setKras(k.kras)
      })
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [tenant.id, tick])

  const me = membership?.id
  const isOwner = level <= 1
  const nameOf = useMemo(() => {
    const m = new Map((members ?? []).map((x) => [x.id, x.name]))
    return (id: string | null | undefined) => (id ? (m.get(id) ?? 'Team member') : '—')
  }, [members])
  const teamName = useMemo(() => new Map(teams.map((t) => [t.id, t.name])), [teams])
  const teamsOf = useCallback((memberId: string) => links.filter((l) => l.member_id === memberId).map((l) => l.team_id), [links])
  const roleOf = useCallback(
    (memberId: string | null | undefined) => {
      const m = (members ?? []).find((x) => x.id === memberId)
      return m ? (roles.find((r) => r.id === m.role_id) ?? null) : null
    },
    [members, roles],
  )
  /** a lead (ticked "Is lead", or an older lead role like PR / Collaboration) leads every team they're in */
  const isLeadPerson = useCallback(
    (memberId: string | null | undefined) => !!memberId && (!!(members ?? []).find((x) => x.id === memberId)?.is_team_lead || !!roleOf(memberId)?.is_lead),
    [members, roleOf],
  )
  const ledBy = useCallback((memberId: string | undefined) => (memberId && isLeadPerson(memberId) ? teamsOf(memberId) : []), [isLeadPerson, teamsOf])
  const leadOf = useCallback((teamId: string | null) => (teamId ? (links.find((l) => l.team_id === teamId && isLeadPerson(l.member_id))?.member_id ?? null) : null), [links, isLeadPerson])
  /** a person's KRAs: the lead's ones for a lead, the rest for everyone else */
  const isTeamLead = useCallback((memberId: string | null | undefined) => !!(members ?? []).find((x) => x.id === memberId)?.is_team_lead, [members])
  const homeTeam = useCallback((memberId: string) => teamsOf(memberId)[0] ?? null, [teamsOf])
  const myLed = ledBy(me)
  const isLead = myLed.length > 0
  /** an admin role (Admin / HR) approves scorecards and requests and sees every team */
  const inHr = !!roleOf(me)?.is_admin
  const canApprove = isOwner || inHr || can('requests', 'approve')

  /** members this user can see */
  const scope = useMemo(() => {
    const all = (members ?? []).filter((m) => !m.is_support)
    if (isOwner || inHr) return all
    const ids = new Set(links.filter((l) => myLed.includes(l.team_id)).map((l) => l.member_id))
    if (me) ids.add(me)
    return all.filter((m) => ids.has(m.id))
  }, [members, isOwner, inHr, links, myLed, me])

  /** people this user can give an add-on task to: their own teams (Owner: anyone) */
  const assignable = useMemo(() => {
    const all = (members ?? []).filter((m) => !m.is_support)
    if (isOwner) return all
    const mine = me ? teamsOf(me) : []
    const ids = new Set(links.filter((l) => mine.includes(l.team_id)).map((l) => l.member_id))
    return all.filter((m) => ids.has(m.id))
  }, [members, isOwner, me, teamsOf, links])

  /** the KRA list's name for a person: their role's name */
  const designationOf = useCallback((memberId: string) => roleOf(memberId)?.name ?? (members ?? []).find((x) => x.id === memberId)?.designation ?? null, [roleOf, members])

  return { members, teams, links, sets, kras, roles, error, reload, me, isOwner, isLead, myLed, isLeadPerson, isTeamLead, inHr, canApprove, nameOf, teamName, teamsOf, ledBy, leadOf, homeTeam, scope, assignable, roleOf, designationOf }
}
