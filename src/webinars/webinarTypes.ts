import { useEffect, useState } from 'react'
import { db } from '@/lib/supabase'

/** Webinar types (Masters → Webinar types). match_tags: imported lead tags that belong to the type. */
export type WebinarType = { id: string; name: string; is_active: boolean; match_tags: string[] }

export async function listWebinarTypes(tenantId: string): Promise<WebinarType[]> {
  const { data, error } = await db().from('webinar_types').select('id, name, is_active, match_tags').eq('tenant_id', tenantId).order('sort_order').order('name')
  if (error) throw error
  return ((data ?? []) as WebinarType[]).map((t) => ({ ...t, match_tags: t.match_tags ?? [] }))
}

export function useWebinarTypes(tenantId: string) {
  const [types, setTypes] = useState<WebinarType[]>([])
  useEffect(() => {
    void listWebinarTypes(tenantId).then(setTypes, () => setTypes([]))
  }, [tenantId])
  return types
}

/**
 * The webinar types of some leads: from the webinars they registered for, else from their imported tags.
 * Returns lead id → type names.
 */
export async function leadWebinarTypes(leads: { id: string; tags: string[] | null }[], types: WebinarType[]): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {}
  if (!leads.length || !types.length) return out
  const byId = new Map(types.map((t) => [t.id, t.name]))
  const add = (lead: string, name: string) => {
    const list = (out[lead] ??= [])
    if (!list.includes(name)) list.push(name)
  }
  const { data } = await db()
    .from('webinar_registrations')
    .select('lead_id, webinars!inner(webinar_type_id)')
    .in('lead_id', leads.map((l) => l.id))
    .is('moved_to_event', null)
    .not('webinars.webinar_type_id', 'is', null)
  for (const r of (data ?? []) as unknown as { lead_id: string; webinars: { webinar_type_id: string | null } | null }[]) {
    const name = r.webinars?.webinar_type_id ? byId.get(r.webinars.webinar_type_id) : undefined
    if (name) add(r.lead_id, name)
  }
  for (const l of leads)
    for (const t of types) if (t.match_tags.some((m) => (l.tags ?? []).includes(m))) add(l.id, t.name)
  return out
}
