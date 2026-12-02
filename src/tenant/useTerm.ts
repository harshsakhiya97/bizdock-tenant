import { useContext } from 'react'
import { BT } from '@/auth/auth-context'
import { BusinessContext } from '@/business/business-context'
import { TenantContext } from './tenant-context'

/** words about courses and students (Dr. Amiett Kumar): not used in a Paid Podcast business (Personal Branding) */
const COURSE_WORDS = /product|customer|closed leads|booked at least/i

/**
 * A word as this workspace calls it (tenants.labels), e.g. BGR: Product → Course.
 * Keys are exact words ('Product', 'products'…); a word without an entry stays as it is.
 */
export function useTerm() {
  const labels = useContext(TenantContext)?.labels ?? {}
  const podcast = useContext(BusinessContext)?.selected?.type === BT.PAID_PODCAST
  return (word: string) => (podcast && COURSE_WORDS.test(word) ? word : (labels[word] ?? word))
}
