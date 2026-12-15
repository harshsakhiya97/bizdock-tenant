import type { Membership } from './auth-context'

/** the Owner, Admin / HR or our support team (data fixing pages) */
/** a page only our support team sees, unless it's ticked for the person or their role in Access Control (Drive, Email):
 *  the Owner isn't given it by default either */
export function supportOrTicked(m: Membership | null | undefined, module: string) {
  if (!m) return false
  if (m.is_support || m.role.is_system) return true
  const p = (m.permissions ?? m.role.permissions) as Record<string, Record<string, boolean> | undefined> | null
  return !!p?.[module]?.view
}

export const isStaff = (m: Membership | null | undefined) => !!m && (m.is_support || m.role.is_system || m.role.level <= 1 || !!m.role.is_admin)
