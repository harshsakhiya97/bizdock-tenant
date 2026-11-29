import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/auth/useAuth'
import { listMembers } from '@/team/api'
import type { MemberRow } from '@/team/types'
import { useTenant } from '@/tenant/useTenant'
import { loadKraSets, loadTeams, type Kra, type KraSet, type TeamLink, type WorkTeam } from './api'

/**
 * Who's who for the KRA pages: members, teams with their leads, KRA sets.
 * - Owner (and Tech Support) see everything.
 * - A team lead sees the members of the teams they lead.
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
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    let live = true
    Promise.all([listMembers(tenant.id), loadTeams(tenant.id), loadKraSets(tenant.id)])
      .then(([m, t, k]) => {
        if (!live) return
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
  const ledBy = useCallback((memberId: string | undefined) => (memberId ? links.filter((l) => l.member_id === memberId && l.is_lead).map((l) => l.team_id) : []), [links])
  const leadOf = useCallback(
    (teamId: string | null) => (teamId ? (links.find((l) => l.team_id === teamId && l.is_lead)?.member_id ?? null) : null),
    [links],
  )
  const homeTeam = useCallback((memberId: string) => teamsOf(memberId)[0] ?? null, [teamsOf])
  const myLed = ledBy(me)
  const isLead = myLed.length > 0
  /** Admin / HR team (by name) gets approval and scorecard approval rights, as the client's document says */
  const hrTeam = teams.find((t) => /admin|hr/i.test(t.name))
  const inHr = !!(me && hrTeam && links.some((l) => l.team_id === hrTeam.id && l.member_id === me))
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

  return { members, teams, links, sets, kras, error, reload, me, isOwner, isLead, myLed, inHr, canApprove, nameOf, teamName, teamsOf, ledBy, leadOf, homeTeam, scope, assignable }
}
