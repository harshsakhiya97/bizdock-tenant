import { useContext } from 'react'
import { BT } from '@/auth/auth-context'
import { BusinessContext } from '@/business/business-context'
import { TenantContext } from './tenant-context'

/** words about courses and students: not used in a Paid Podcast or Studio Rental business (they keep Customers / Products) */
const COURSE_WORDS = /product|customer|closed leads|booked at least/i

/**
 * A word as this workspace calls it (tenants.labels), e.g. BGR: Product → Course.
 * Keys are exact words ('Product', 'products'…); a word without an entry stays as it is.
 */
export function useTerm() {
  const labels = useContext(TenantContext)?.labels ?? {}
  const t = useContext(BusinessContext)?.selected?.type
  const podcast = t === BT.PAID_PODCAST || t === BT.STUDIO_RENTAL
  return (word: string) => (podcast && COURSE_WORDS.test(word) ? word : (labels[word] ?? word))
}
