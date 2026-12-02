import { BT } from '@/auth/auth-context'
import { useTenant } from '@/tenant/useTenant'
import { useBusiness } from './useBusiness'

/** Dr. Amiett Kumar's course screens (extra_pages 'single-business'): on for Manifest Anything,
 *  off for the Paid Podcast business (Personal Branding), which works as Pride's Paid Podcast. */
export function useOneBiz() {
  const tenant = useTenant()
  const { selected } = useBusiness()
  return !!tenant.extra_pages?.includes('single-business') && selected?.type !== BT.PAID_PODCAST
}
