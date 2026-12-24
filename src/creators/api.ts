import { db } from '@/lib/supabase'
import { fetchAll } from '@/lib/fetchAll'

/** a creator OnO works with */
export type Creator = {
  id: string
  name: string
  /** Instagram: a full link, or just the handle */
  page_url: string | null
  category: string | null
  followers: number
  avg_views: number
  engagement: number
  rating: number | null
  phone: string | null
  email: string | null
  men_pct: number | null
  age_group: string | null
  age_pct: number | null
  top_cities: string | null
  monthly_reach: number | null
  insights_on: string | null
  /** views of the last 8 reels, oldest first */
  last_reels: number[]
  notes: string | null
  is_active: boolean
  updated_at: string
}
/** one deal of one creator; share = the deal's value split equally between its creators */
export type CreatorDeal = { creator_id: string; booking_id: string; brand_name: string; campaign: string | null; won_on: string; share: number }

const fail = (e: { message: string } | null) => {
  if (e) throw new Error(e.message)
}

export const listCreators = (tenantId: string) =>
  fetchAll<Creator>(() => db().from('creators').select('*').eq('tenant_id', tenantId).order('followers', { ascending: false }).order('id') as never)

export async function saveCreator(tenantId: string, memberId: string | undefined, id: string | null, values: Omit<Creator, 'id' | 'updated_at'>) {
  const { error } = id
    ? await db().from('creators').update(values).eq('id', id)
    : await db().from('creators').insert({ ...values, tenant_id: tenantId, created_by: memberId ?? null })
  fail(error)
}

export async function deleteCreator(id: string) {
  const { error } = await db().from('creators').delete().eq('id', id)
  if (error?.code === '23503') throw new Error('This creator is on a deal, so they can’t be deleted. Turn off “Working with OnO” instead.')
  fail(error)
}

export async function listCreatorDeals(tenantId: string): Promise<CreatorDeal[]> {
  const { data, error } = await db().rpc('creator_deal_rows', { p_tenant: tenantId })
  fail(error)
  return ((data ?? []) as CreatorDeal[]).map((d) => ({ ...d, share: Number(d.share) })).sort((a, b) => b.won_on.localeCompare(a.won_on))
}

/** tells the sales team which creators have no deal this month; returns how many people were told */
export async function notifySales(tenantId: string): Promise<number> {
  const { data, error } = await db().rpc('creators_notify_sales', { p_tenant: tenantId })
  fail(error)
  return Number(data ?? 0)
}
