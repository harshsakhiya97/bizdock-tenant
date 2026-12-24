import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/auth/useAuth'
import { db } from '@/lib/supabase'
import { listMembers } from '@/team/api'
import type { MemberRow } from '@/team/types'
import { useTenant } from '@/tenant/useTenant'
import { krasFor, loadKraSets, loadTeams, setFor, type Kra, type KraSet, type TeamLink, type WorkTeam } from './api'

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
  /** a role is its team (work_teams.role_id): its people are the team, its lead leads it and the roles under it */
  const [roleTeams, setRoleTeams] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    let live = true
    Promise.all([
      listMembers(tenant.id),
      loadTeams(tenant.id),
      loadKraSets(tenant.id),
      // a deleted team is only hidden (archived_at)
      db().from('roles').select('id, name, level, is_lead, is_admin, parent_role_id, merged_into').eq('tenant_id', tenant.id).is('archived_at', null).order('level').order('name'),
      // everyone's name / role / lead flag (a team lead without Team access reads only their own member row)
      db().rpc('work_directory', { p_tenant: tenant.id }),
    ])
      .then(([listed, t, k, r, dir]) => {
        if (!live) return
        setRoles(((r.data ?? []) as WorkRole[]).filter((x) => !x.merged_into).map((x) => ({ ...x, is_lead: !!x.is_lead, is_admin: !!x.is_admin })))
        const have = new Set(listed.map((x) => x.id))
        type Dir = { id: string; user_id: string; role_id: string; status: 'active' | 'disabled'; is_support: boolean; is_team_lead: boolean; designation: string | null; department: string | null; created_at: string; name: string; all_businesses: boolean; business_ids: string[]; reports_to: string | null; joined_on: string | null }
        const extra: MemberRow[] = ((dir.data ?? []) as Dir[])
          .filter((d) => !have.has(d.id))
          .map(({ business_ids, ...d }) => ({ ...d, permissions: null, member_businesses: (business_ids ?? []).map((b) => ({ business_id: b, branch_id: null, sub_business_ids: null })), email: '', phone: null, last_login: null }))
        const m = [...listed, ...extra]
        setMembers(m.filter((x) => x.status === 'active'))
        setTeams(t.teams)
        setLinks(t.links)
        setRoleTeams(t.teams.some((x) => x.role_id))
        setSets(k.sets)
        setKras(k.kras)
      })
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [tenant.id, tick])

  // role = team: the teams are the roles' teams. A person can be in several (member in one, lead in another);
  // their main team (role) is always one of them.
  const shownTeams = useMemo(() => (roleTeams ? teams.filter((t) => t.role_id && roles.some((r) => r.id === t.role_id)) : teams), [roleTeams, teams, roles])
  const shownLinks = useMemo(() => {
    if (!roleTeams) return links
    const ids = new Set(shownTeams.map((t) => t.id))
    const out = links.filter((l) => ids.has(l.team_id))
    const teamOfRole = new Map(shownTeams.map((t) => [t.role_id as string, t.id]))
    for (const m of members ?? []) {
      const own = teamOfRole.get(m.role_id)
      if (own && !out.some((l) => l.member_id === m.id && l.team_id === own)) out.unshift({ team_id: own, member_id: m.id, is_lead: !!m.is_team_lead })
    }
    // main team first
    const main = new Map((members ?? []).map((m) => [m.id, teamOfRole.get(m.role_id)]))
    return out.sort((x, y) => Number(main.get(y.member_id) === y.team_id) - Number(main.get(x.member_id) === x.team_id))
  }, [roleTeams, links, shownTeams, members])
  const me = membership?.id
  const isOwner = level <= 1
  const nameOf = useMemo(() => {
    const m = new Map((members ?? []).map((x) => [x.id, x.name]))
    return (id: string | null | undefined) => (id ? (m.get(id) ?? 'Team member') : '—')
  }, [members])
  const teamName = useMemo(() => new Map(shownTeams.map((t) => [t.id, t.name])), [shownTeams])
  const teamsOf = useCallback((memberId: string) => shownLinks.filter((l) => l.member_id === memberId).map((l) => l.team_id), [shownLinks])
  const roleOf = useCallback(
    (memberId: string | null | undefined) => {
      const m = (members ?? []).find((x) => x.id === memberId)
      return m ? (roles.find((r) => r.id === m.role_id) ?? null) : null
    },
    [members, roles],
  )
  /** a lead leads only the teams they're marked lead in (older lead roles, like before: every team they're in) */
  const ledBy = useCallback(
    (memberId: string | undefined) => {
      if (!memberId) return []
      const marked = shownLinks.filter((l) => l.member_id === memberId && l.is_lead).map((l) => l.team_id)
      return marked.length || roleTeams ? marked : roleOf(memberId)?.is_lead ? teamsOf(memberId) : []
    },
    [shownLinks, roleTeams, roleOf, teamsOf],
  )
  const isLeadPerson = useCallback((memberId: string | null | undefined) => !!memberId && ledBy(memberId).length > 0, [ledBy])
  const leadOf = useCallback(
    (teamId: string | null) => (teamId ? (shownLinks.find((l) => l.team_id === teamId && (l.is_lead || (!roleTeams && !!roleOf(l.member_id)?.is_lead)))?.member_id ?? null) : null),
    [shownLinks, roleTeams, roleOf],
  )
  /** leads this team */
  const leadsTeam = useCallback((memberId: string | null | undefined, teamId: string) => shownLinks.some((l) => l.member_id === memberId && l.team_id === teamId && l.is_lead), [shownLinks])
  const isTeamLead = useCallback((memberId: string | null | undefined) => !!(members ?? []).find((x) => x.id === memberId)?.is_team_lead, [members])
  /** a person's KRAs on a day: from every team they're in — the "For lead" ones where they lead, the rest where they're a member */
  const krasOf = useCallback(
    (memberId: string | null | undefined, onDay?: string): Kra[] => {
      if (!memberId) return []
      const m = (members ?? []).find((x) => x.id === memberId)
      if (!m) return []
      const mine = roleTeams ? shownLinks.filter((l) => l.member_id === memberId) : []
      const parts = mine.length
        ? mine.map((l) => ({ name: roles.find((r) => r.id === shownTeams.find((t) => t.id === l.team_id)?.role_id)?.name, lead: l.is_lead }))
        : [{ name: roles.find((r) => r.id === m.role_id)?.name ?? m.designation, lead: !!m.is_team_lead }]
      const seen = new Set<string>()
      return parts.flatMap((p) => krasFor(kras, setFor(sets, p.name, onDay)?.id, p.lead)).filter((k) => !seen.has(k.id) && !!seen.add(k.id))
    },
    [members, roleTeams, shownLinks, roles, shownTeams, kras, sets],
  )
  const homeTeam = useCallback((memberId: string) => teamsOf(memberId)[0] ?? null, [teamsOf])
  const myLed = ledBy(me)
  const isLead = myLed.length > 0
  /** an admin role (Admin / HR) approves scorecards and requests and sees every team */
  const inHr = !!roleOf(me)?.is_admin
  const canApprove = isOwner || inHr || can('requests', 'approve')
  /** may manage people, teams, KRAs and access: Owner, Admin / HR, or anyone given Team / Access edit */
  const canManageTeam = isOwner || inHr || can('team', 'edit') || can('team', 'add') || can('access', 'edit')
  /** 'flat-levels' workspaces: anyone with the access can change every team below the Owner, whatever their own level */
  const flatLevels = !!tenant.extra_pages?.includes('flat-levels')

  /** the teams they lead and every team below them in the chart (a team's role sits under the led team's role) */
  const myLedKey = myLed.join(',')
  const ledAll = useMemo(() => {
    const led = new Set(myLed)
    for (let grew = true; grew; ) {
      grew = false
      for (const t of shownTeams) {
        if (led.has(t.id)) continue
        const parentRole = roles.find((r) => r.id === t.role_id)?.parent_role_id
        if (parentRole && shownTeams.some((p) => led.has(p.id) && p.role_id === parentRole)) {
          led.add(t.id)
          grew = true
        }
      }
    }
    return [...led]
  }, [myLedKey, shownTeams, roles]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Tasks: the Owner sees everyone; anyone else their own and the teams they lead, with the teams below (Admin / HR too) */
  const taskScope = useMemo(() => {
    const all = (members ?? []).filter((m) => !m.is_support)
    if (isOwner) return all
    const led = new Set(ledAll)
    const ids = new Set(shownLinks.filter((l) => led.has(l.team_id)).map((l) => l.member_id))
    if (me) ids.add(me)
    return all.filter((m) => ids.has(m.id))
  }, [members, isOwner, shownLinks, ledAll, me])

  /** members this user can see */
  const scope = useMemo(() => {
    const all = (members ?? []).filter((m) => !m.is_support)
    if (isOwner) return all
    // Admin / HR sees every team, but not the Owner(s): only another Owner sees an Owner
    if (inHr) return all.filter((m) => m.id === me || (roleOf(m.id)?.level ?? 3) > 1)
    const led = new Set(ledAll)
    const ids = new Set(shownLinks.filter((l) => led.has(l.team_id)).map((l) => l.member_id))
    if (me) ids.add(me)
    return all.filter((m) => ids.has(m.id))
  }, [members, isOwner, inHr, shownLinks, ledAll, me, roleOf])

  /** in an Admin / HR team (their main team or any other team they're in) */
  const inAdminTeam = useMemo(() => {
    if (inHr) return true
    const adminTeams = new Set(shownTeams.filter((t) => roles.some((r) => r.id === t.role_id && r.is_admin)).map((t) => t.id))
    return !!me && teamsOf(me).some((t) => adminTeams.has(t))
  }, [inHr, shownTeams, roles, me, teamsOf])
  /** may give a task to anyone: the Owner, our support team and Admin / HR */
  const assignAnyone = isOwner || inAdminTeam
  /** may give a task to any member of any team: the above, and every team lead */
  const assignAllTeams = assignAnyone || isLead || isTeamLead(me)
  /** people this user can give an add-on task to: anyone (Owner, support, Admin / HR, team leads), else themselves and their team mates */
  const assignable = useMemo(() => {
    const all = (members ?? []).filter((m) => !m.is_support)
    if (assignAllTeams) return all
    const mine = me ? teamsOf(me) : []
    const ids = new Set(shownLinks.filter((l) => mine.includes(l.team_id)).map((l) => l.member_id))
    if (me) ids.add(me)
    return all.filter((m) => ids.has(m.id))
  }, [members, assignAllTeams, me, teamsOf, shownLinks])

  /** the KRA list's name for a person: their role's name */
  const designationOf = useCallback((memberId: string) => roleOf(memberId)?.name ?? (members ?? []).find((x) => x.id === memberId)?.designation ?? null, [roleOf, members])

  return {
    members,
    teams: shownTeams,
    links: shownLinks,
    roleTeams,
    sets,
    kras,
    roles,
    error,
    reload,
    me,
    isOwner,
    isLead,
    ledAll,
    taskScope,
    myLed,
    isLeadPerson,
    isTeamLead,
    leadsTeam,
    krasOf,
    canManageTeam,
    flatLevels,
    inHr,
    assignAnyone,
    assignAllTeams,
    canApprove,
    nameOf,
    teamName,
    teamsOf,
    ledBy,
    leadOf,
    homeTeam,
    scope,
    assignable,
    roleOf,
    designationOf,
  }
}
