import { db } from '@/lib/supabase'

/** a TagMango action through our tagmango function (its own error words on a refusal) */
export async function tmCall<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().functions.invoke('tagmango', { body })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const b = ctx ? await ctx.json().catch(() => null) : null
    throw new Error(b?.error ?? error.message)
  }
  return data as T
}

export type TmType = 'onetime' | 'recurring' | 'free'
export const TYPE_LABEL: Record<TmType, string> = { onetime: 'One-time', recurring: 'Subscription', free: 'Free service' }
export const PERIODS: { value: string; label: string }[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'halfyearly', label: 'Half-yearly' },
  { value: 'yearly', label: 'Yearly' },
]

/** a service's TagMango details kept on the product (products.tm_meta) */
export type TmMeta = {
  type?: TmType
  recurring_type?: string
  currency?: string
  price?: number
  prices?: { inr?: number; usd?: number; eur?: number }
  strike?: { inr?: number; usd?: number; eur?: number }
  settings?: { includeGST?: boolean; priceIncludesGST?: boolean; otpless?: boolean }
  access?: { validityDays?: number | null; seatLimit?: number | null; startsAt?: string | null; trialDays?: number | null }
  hidden?: boolean
  cover?: string[]
  checkout_link?: string
  short_link?: string
  description_html?: string
  created_at?: string
}

/** a TagMango service (mango) as TagMango sends it */
export type Mango = {
  _id: string
  title: string
  description?: string
  descriptionHtml?: string
  type?: TmType
  recurringType?: string
  currency?: string
  price?: number
  differentialPricing?: { inr?: number; usd?: number; eur?: number }
  pricing?: { strikeThrough?: { inr?: number; usd?: number; eur?: number } }
  settings?: { includeGST?: boolean; priceIncludesGST?: boolean; otpless?: boolean }
  access?: { validityDays?: number | null; seatLimit?: number | null; startsAt?: string | null }
  isHidden?: boolean
  coverContents?: string[]
  checkoutLink?: string
  shortLink?: string
}

export const rs = (v: number | null | undefined, cur = 'INR') =>
  cur === 'INR' ? `₹${Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : `${cur === 'USD' ? '$' : cur === 'EUR' ? '€' : `${cur} `}${Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
