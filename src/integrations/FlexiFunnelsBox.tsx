import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Check, Copy } from 'lucide-react'
import { Hint } from '@/components/Field'
import { addWebhook, getWebhook, webhookUrl } from '@/funnels/api'
import type { FunnelWebhook } from '@/funnels/types'

/** FlexiFunnels: the two funnel webhooks it posts to (opt-ins → leads, purchases → payments on the lead) */
export const FLEXI_HOOKS = [
  { key: 'optin_hook_id', name: 'FlexiFunnels · Opt-ins', action: 'create_lead', match_by: 'phone', label: 'Opt-ins (lead forms)', where: 'FlexiFunnels → your page → the form element → Webhook settings' },
  { key: 'purchase_hook_id', name: 'FlexiFunnels · Purchases', action: 'purchase', match_by: 'both', label: 'Purchases (products)', where: 'FlexiFunnels → Products → the product → Set Rules → Webhook URL' },
] as const

/**
 * Makes the funnel's FlexiFunnels webhooks that don't exist yet (on that funnel), and returns their ids for the connection.
 * A webhook made for another funnel stays as it is; a new one is made on the new funnel.
 */
export async function ensureFlexiHooks(tenantId: string, funnelId: string, config: Record<string, string>) {
  const out: Record<string, string> = {}
  for (const h of FLEXI_HOOKS) {
    const old = config[h.key] ? await getWebhook(config[h.key]).catch(() => null) : null
    out[h.key] = old && old.funnel_id === funnelId ? old.id : await addWebhook(tenantId, funnelId, { name: h.name, action: h.action, match_by: h.match_by })
  }
  return out
}

/** the connection's two webhook URLs, to copy into FlexiFunnels */
export function FlexiFunnelsBox({ config }: { config: Record<string, string> }) {
  const [hooks, setHooks] = useState<(FunnelWebhook | null)[] | null>(null)
  const [copied, setCopied] = useState('')
  useEffect(() => {
    void Promise.all(FLEXI_HOOKS.map((h) => (config[h.key] ? getWebhook(config[h.key]).catch(() => null) : Promise.resolve(null)))).then(setHooks)
  }, [config])
  if (!hooks) return null
  return (
    <div className="stack" style={{ gap: 14 }}>
      {FLEXI_HOOKS.map((h, i) => {
        const hook = hooks[i]
        if (!hook) return null
        const url = webhookUrl(hook.webhook_key)
        return (
          <div key={h.key} className="stack" style={{ gap: 6 }}>
            <span className="field-label">{h.label}: webhook URL</span>
            <div className="hook-url">
              <code>{url}</code>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  void navigator.clipboard.writeText(url)
                  setCopied(h.key)
                  window.setTimeout(() => setCopied(''), 1500)
                }}
              >
                {copied === h.key ? <Check size={14} /> : <Copy size={14} />} {copied === h.key ? 'Copied' : 'Copy'}
              </button>
            </div>
            <Hint>
              Paste it in {h.where}. {hook.sample_at ? `Last sample received ${new Date(hook.sample_at).toLocaleString('en-IN')}.` : 'Nothing received yet.'}{' '}
              <Link to={`/funnels/${hook.funnel_id}?tab=webhooks`}>Map its fields</Link> once the first one comes in (Test mode keeps it as a sample).
            </Hint>
          </div>
        )
      })}
    </div>
  )
}
