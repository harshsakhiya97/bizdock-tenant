import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const RETRY_WAITS = [1500, 3000, 5000]

/**
 * Every database call, everywhere in the app: when the database is busy it's asked again (after 1.5 s, 3 s, 5 s)
 * before the page shows an error, so the page just keeps loading.
 * - "canceling statement due to statement timeout" (code 57014): the database cancelled it, so nothing was saved —
 *   asked again for any kind of call
 * - gateway errors (502 / 503 / 504) or no connection: asked again only for reads (GET), since a save may have
 *   gone through
 */
async function retryingFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  const read = method === 'GET' || method === 'HEAD'
  for (let i = 0; ; i++) {
    const last = i >= RETRY_WAITS.length
    let res: Response
    try {
      res = await fetch(input, init)
    } catch (e) {
      if (!read || last || (init?.signal && init.signal.aborted)) throw e
      await wait(RETRY_WAITS[i])
      continue
    }
    if (last || res.ok) return res
    if ([502, 503, 504].includes(res.status) && read) {
      await wait(RETRY_WAITS[i])
      continue
    }
    // a statement timeout (500, or 408 on newer servers): its code / message is in the body
    if (res.status >= 400) {
      const text = await res
        .clone()
        .text()
        .catch(() => '')
      // tried once more only: retrying a busy database again and again keeps it busy
      if (i === 0 && /57014|statement timeout|canceling statement/i.test(text)) {
        await wait(RETRY_WAITS[i])
        continue
      }
    }
    return res
  }
}

/**
 * The shared BizDock database. It holds the tenant registry, and — for now —
 * every tenant's data too.
 */
export const registry: SupabaseClient = createClient(url, key, { global: { fetch: retryingFetch } })

let active: SupabaseClient = registry

/** The database for the current tenant. Use this for all auth and data calls. */
export function db(): SupabaseClient {
  return active
}

/**
 * Called once the tenant is known. If the registry points this tenant to its own
 * Supabase project, switch to it; otherwise keep using the shared database.
 */
export function selectTenantDatabase(tenantUrl: string | null, tenantKey: string | null) {
  if (tenantUrl && tenantKey && tenantUrl !== url) {
    active = createClient(tenantUrl, tenantKey, { global: { fetch: retryingFetch } })
  }
}
