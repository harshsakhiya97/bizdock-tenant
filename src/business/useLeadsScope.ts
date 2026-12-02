import { useTenant } from '@/tenant/useTenant'
import { useBusiness } from './useBusiness'

/** Dr. Amiett Kumar ('single-business' workspace, two businesses): the lead lists read only the picked business's leads
 *  (Manifest Anything has tens of thousands); with "All businesses", or elsewhere, every lead (null). */
export function useLeadsScope(): string | null {
  const tenant = useTenant()
  const { selected } = useBusiness()
  return tenant.extra_pages?.includes('single-business') && selected ? selected.id : null
}
