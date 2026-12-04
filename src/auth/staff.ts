import type { Membership } from './auth-context'

/** the Owner, Admin / HR or our support team (data fixing pages) */
export const isStaff = (m: Membership | null | undefined) => !!m && (m.is_support || m.role.is_system || m.role.level <= 1 || !!m.role.is_admin)
