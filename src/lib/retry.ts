/** Errors worth asking again for: the database was busy (statement timeout) or the connection failed for a moment. */
export const isBusyError = (e: { message?: string; code?: string } | null | undefined) =>
  !!e && (e.code === '57014' || /statement timeout|canceling statement|failed to fetch|network|bad gateway|gateway time-?out|503|504/i.test(e.message ?? ''))

/**
 * Every call is already retried by the database connection itself (lib/supabase.ts), so by default this adds no
 * more tries; pass `waits` to retry on top of that.
 * Runs a Supabase call again (after 1.5 s, 3 s, 5 s) when the database is busy, so the page keeps loading instead of
 * showing the error. `onRetry` says it's taking longer; other errors come back at once.
 */
export async function withRetry<T extends { error: { message?: string; code?: string } | null }>(call: () => PromiseLike<T>, onRetry?: (n: number) => void, waits: number[] = []): Promise<T> {
  let res = await call()
  for (let i = 0; i < waits.length && isBusyError(res.error); i++) {
    onRetry?.(i + 1)
    await new Promise((r) => window.setTimeout(r, waits[i]))
    res = await call()
  }
  return res
}
