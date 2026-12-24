import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { groupOf } from '@/layout/nav'
import type { Session } from '@supabase/supabase-js'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { AuthContext, type Business, type BusinessType, type Membership, type PermissionAction, type Profile, type SubBusiness, typeCode } from './auth-context'

type MemberRow = {
  id: string
  all_businesses: boolean
  is_support: boolean
  is_team_lead?: boolean
  can_add_purchases?: boolean
  permissions: Membership['permissions']
  roles: Membership['role'] | null
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const tenant = useTenant()
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [membership, setMembership] = useState<Membership | null>(null)
  const [businesses, setBusinesses] = useState<Business[]>([])
  const [businessTypes, setBusinessTypes] = useState<BusinessType[]>([])
  const [loading, setLoading] = useState(true)
  const [accessError, setAccessError] = useState<string | null>(null)

  const clear = useCallback(() => {
    setSession(null)
    setProfile(null)
    setMembership(null)
    setBusinesses([])
    setBusinessTypes([])
  }, [])

  /** Loads profile, membership and businesses. Signs out anyone who isn't a member of this tenant. */
  const loadUser = useCallback(
    async (next: Session | null) => {
      if (!next) return clear()
      const userId = next.user.id

      const ask = () =>
        db()
          .from('tenant_members')
          .select('id, all_businesses, is_support, is_team_lead, can_add_purchases, permissions, roles(name, permissions, is_system, level, is_admin, is_lead, biz_permissions)')
          .eq('tenant_id', tenant.id)
          .eq('user_id', userId)
          .eq('status', 'active')
          .maybeSingle<MemberRow>()
      let { data: member, error: memberError } = await ask()
      // right after logging in the first request can go out before the login is attached: wait and ask again
      // (signing out on that would end the new session)
      for (let i = 0; memberError && i < 3; i++) {
        await new Promise((r) => setTimeout(r, 400 * (i + 1)))
        ;({ data: member, error: memberError } = await ask())
      }
      if (memberError) {
        setAccessError(`Couldn't load your account: ${memberError.message}. Please reload the page.`)
        return
      }

      if (!member || !member.roles) {
        setAccessError(`This account doesn't have access to ${tenant.app_name}.`)
        await db().auth.signOut()
        return clear()
      }

      const [{ data: prof }, { data: bizRows }, { data: allowed }, { data: typeRows }, { data: ledTeams }] = await Promise.all([
        db().from('profiles').select('id, email, full_name, phone').eq('id', userId).maybeSingle<Profile>(),
        db().from('businesses').select('id, name, type').eq('tenant_id', tenant.id).eq('is_active', true).order('sort_order'),
        member.all_businesses
          ? Promise.resolve({ data: null })
          : db().from('member_businesses').select('business_id').eq('member_id', member.id),
        db().from('business_types').select('id, code, name, is_system, is_active, sort_order').eq('tenant_id', tenant.id).order('sort_order').order('name'),
        db().from('work_team_members').select('team_id').eq('member_id', member.id).eq('is_lead', true).is('retired_at', null).limit(1),
      ])

      // one level of businesses (sub-businesses were turned into businesses); members see the ones they're given
      const allowedIds = allowed ? new Set((allowed as { business_id: string }[]).map((r) => r.business_id)) : null
      const list: Business[] = ((bizRows ?? []) as { id: string; name: string; type: SubBusiness['type'] | null }[])
        .filter((b) => !allowedIds || allowedIds.has(b.id))
        .map((b) => ({ ...b, type: typeCode(b.type), subs: [] }))

      setAccessError(null)
      setProfile(prof ?? null)
      setMembership({
        id: member.id,
        all_businesses: member.all_businesses,
        is_support: member.is_support,
        can_add_purchases: !!member.can_add_purchases,
        permissions: member.permissions,
        is_lead: !!member.is_team_lead || !!(member.roles as { is_lead?: boolean | null }).is_lead || (ledTeams ?? []).length > 0,
        role: member.roles,
      })
      setBusinesses(list)
      setBusinessTypes((typeRows ?? []) as BusinessType[])
      setSession(next)
    },
    [tenant.id, tenant.app_name, clear],
  )

  useEffect(() => {
    db()
      .auth.getSession()
      .then(async ({ data }) => {
        await loadUser(data.session)
        setLoading(false)
      })
    const { data: sub } = db().auth.onAuthStateChange((event, next) => {
      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        if (next) setSession(next)
        return
      }
      // run outside the auth callback (Supabase recommendation)
      setTimeout(() => void loadUser(next), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [loadUser])

  // the business picked in the top bar: a team's access can differ per business (roles.biz_permissions)
  const [activeBiz, setActiveBiz] = useState<string | null>(null)
  const setActiveBusiness = useCallback((id: string | null) => setActiveBiz(id), [])
  /** this person's access: their own (set for them), else their team's for the picked business, else their team's */
  const perms = useMemo(() => {
    if (!membership) return null
    const own = membership.permissions
    if (own && !(own as Record<string, unknown>)._merged) return own
    const biz = activeBiz ? membership.role.biz_permissions?.[activeBiz] : undefined
    return own ?? biz ?? membership.role.permissions
  }, [membership, activeBiz])

  const can = useCallback(
    (module: string, action: PermissionAction) => {
      if (!membership) return false
      // Tech Support Team, system roles and the Owner (level 1) can do everything
      if (membership.is_support || membership.role.is_system || membership.role.level <= 1) return true
      const p = perms
      if (action !== 'view' && p?.mode?.view_only) return false
      // workspace flag webinars-all: every team member may view, add and edit webinars
      if (module === 'webinars' && tenant?.extra_pages?.includes('webinars-all')) return true
      return Boolean(p?.[module]?.[action])
    },
    [membership, perms, tenant],
  )
  const pageOn = useCallback(
    (to: string) => {
      if (!membership) return false
      if (membership.is_support || membership.role.is_system || membership.role.level <= 1) return true
      // the page, and its group in the menu (Courses → Services / Courses)
      const pages = perms?.pages as Record<string, boolean> | undefined
      const g = groupOf(to)
      return pages?.[to] !== false && (!g || pages?.[g] !== false)
    },
    [membership, perms],
  )

  const scope = useCallback(
    (area: string) => {
      if (!membership) return 'none' as const
      if (membership.is_support || membership.role.is_system || membership.role.level <= 1) return 'all' as const
      // Dashboards: only the Owner, Tech Support and team leads; members start on My Day
      if (area === 'dashboards' && !membership.is_lead) return 'none' as const
      const p = perms
      return (p?.scope?.[area] as 'all' | 'team' | 'own' | 'none' | undefined) ?? 'none'
    },
    [membership, perms],
  )

  const typeName = useCallback((code: string | null | undefined) => (code ? businessTypes.find((t) => t.code === typeCode(code))?.name ?? code : ''), [businessTypes])

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      membership,
      businesses,
      businessTypes,
      typeName,
      loading,
      accessError,
      refreshProfile: () => loadUser(session),
      can,
      scope,
      pageOn,
      setActiveBusiness,
      level: membership ? (membership.is_support ? 0 : membership.role.level) : Number.MAX_SAFE_INTEGER,
      signOut: async () => {
        await db().auth.signOut()
      },
    }),
    [session, profile, membership, businesses, businessTypes, typeName, loading, accessError, loadUser, can, scope, pageOn, setActiveBusiness],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
