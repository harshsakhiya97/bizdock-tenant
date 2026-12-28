import { useEffect, useState } from 'react'
import { db } from '@/lib/supabase'

/**
 * Approximate WhatsApp cost of one delivered template message to an Indian number, in ₹ before 18% GST, by the
 * workspace's provider and the template's category (Meta charges per delivered message since July 2025).
 * Interakt: its Growth-plan rates (they include Meta's rate); AiSensy: its published rates; any other provider: Meta's
 * own INR rate card (the provider may add its fee on top). Rates as of December 2026.
 */
const RATES: Record<string, { marketing: number; utility: number; authentication: number; label: string }> = {
  interakt: { marketing: 0.958, utility: 0.15, authentication: 0.128, label: 'Interakt rate' },
  aisensy: { marketing: 1.09, utility: 0.145, authentication: 0.145, label: 'AiSensy rate' },
  meta: { marketing: 0.8631, utility: 0.115, authentication: 0.115, label: 'Meta rate' },
}

export const GST = 0.18

/** the per-message rate for a template category (MARKETING / UTILITY / AUTHENTICATION) with this provider */
export function waRate(vendor: string | null, category: string) {
  const r = RATES[vendor ?? ''] ?? RATES.meta
  const c = (category ?? '').toLowerCase()
  const rate = c.startsWith('util') ? r.utility : c.startsWith('auth') ? r.authentication : r.marketing
  const kind = c.startsWith('util') ? 'utility' : c.startsWith('auth') ? 'authentication' : 'marketing'
  return { rate, kind, label: RATES[vendor ?? ''] ? r.label : 'Meta rate' }
}

/** the workspace's WhatsApp provider (interakt, wati…), or null while loading */
export function useWaVendor(tenantId: string) {
  const [vendor, setVendor] = useState<string | null>(null)
  useEffect(() => {
    void db()
      .from('tenants')
      .select('connections')
      .eq('id', tenantId)
      .maybeSingle()
      .then(({ data }) => setVendor((data?.connections as { whatsapp?: { provider?: string } } | null)?.whatsapp?.provider ?? 'meta'))
  }, [tenantId])
  return vendor
}

export const rupees = (v: number) => `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: v < 100 ? 2 : 0 })}`
