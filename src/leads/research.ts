import { db } from '@/lib/supabase'

/** one research run of a lead (lead_research) */
export type Research = {
  id: string
  lead_id: string
  status: 'queued' | 'running' | 'done' | 'failed'
  headline: string | null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  result: any
  sources: { title: string; url: string }[] | null
  website: { ok: boolean; url: string; error?: string; title?: string; description?: string; links?: string[]; emails?: string[]; phones?: string[] } | null
  quick_links: { label: string; url: string }[] | null
  search_used: boolean | null
  error: string | null
  created_at: string
  started_at: string | null
  finished_at: string | null
}
/** a run still going after this long has stopped (the server gave up): treat it as failed */
export const RESEARCH_STALE_MS = 4 * 60_000
export const isGoing = (r: Research | null) => !!r && (r.status === 'queued' || r.status === 'running') && Date.now() - new Date(r.created_at).getTime() < RESEARCH_STALE_MS

/** the lead's latest research (done, failed or still going) */
export async function latestResearch(leadId: string): Promise<Research | null> {
  const { data } = await db().from('lead_research').select('*').eq('lead_id', leadId).order('created_at', { ascending: false }).limit(1).maybeSingle()
  return (data as Research | null) ?? null
}
/** the latest finished research (shown while a new one runs) */
export async function latestDoneResearch(leadId: string): Promise<Research | null> {
  const { data } = await db().from('lead_research').select('*').eq('lead_id', leadId).eq('status', 'done').order('created_at', { ascending: false }).limit(1).maybeSingle()
  return (data as Research | null) ?? null
}
/** starts a research in the background (the server answers at once) */
export async function startResearch(leadId: string): Promise<{ id: string } | { error: string }> {
  const { data, error } = await db().functions.invoke('lead-research', { body: { action: 'start', lead_id: leadId } })
  if (error) {
    // the function's own message (e.g. no Gemini key)
    const ctx = (error as { context?: Response }).context
    const body = ctx ? await ctx.json().catch(() => null) : null
    return { error: (body?.error as string) ?? error.message }
  }
  if (data?.error) return { error: String(data.error) }
  return { id: String(data.id) }
}

/**
 * Lead page: research a lead with none yet, in the background, once the page has opened (it doesn't slow the page).
 * Every later run is by hand (Research again).
 */
export async function autoResearch(leadId: string) {
  const last = await latestResearch(leadId)
  if (last) return
  await startResearch(leadId)
}
