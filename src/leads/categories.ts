import { db } from '@/lib/supabase'
import { setAddedCategories, type AddedCategory } from './labels'

/** load the categories this workspace added to its funnels (Masters → Follow-up outcomes → Lead categories) */
export async function loadAddedCategories(tenantId: string) {
  const { data } = await db()
    .from('lead_categories')
    .select('id, funnel_id, key, label, tone, after_key, is_active')
    .eq('tenant_id', tenantId)
    .order('created_at')
  // before the table exists (or on an error) only the built-in categories show
  setAddedCategories((data ?? []) as AddedCategory[])
}
