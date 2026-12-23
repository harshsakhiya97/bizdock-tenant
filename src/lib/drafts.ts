/**
 * Unsaved form drafts kept in memory while the app is open (not stored anywhere): the Schedule panel keeps what was
 * filled in when switching between Lead, Team (internal) and Webinar, and forgets it once the panel is closed or saved.
 */
const drafts = new Map<string, unknown>()

export function getDraft<T>(key: string | null): T | undefined {
  return key ? (drafts.get(key) as T | undefined) : undefined
}

export function setDraft(key: string | null, value: unknown) {
  if (key) drafts.set(key, value)
}

export function clearDrafts(prefix: string) {
  for (const k of [...drafts.keys()]) if (k.startsWith(prefix)) drafts.delete(k)
}

/** the fresh form, or the draft kept under key with the fresh form's keep fields (e.g. the date and time just picked) */
export function withDraft<T extends object>(key: string | null, fresh: T, keep: (keyof T)[] = []): T {
  const d = getDraft<T>(key)
  if (!d) return fresh
  const out = { ...d }
  for (const k of keep) out[k] = fresh[k]
  return out
}
