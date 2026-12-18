import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Hint } from '@/components/Field'
import { at, waAccountHook, waHookUrl } from './waLogs'

/** WhatsApp account settings: the account's own webhook address, to add in WATI / Interakt (delivered / read times and replies) */
export function WaWebhookBox({ accountId, vendor = 'wati' }: { accountId: string; vendor?: string }) {
  const name = vendor === 'interakt' ? 'Interakt' : vendor === 'hellorix' ? 'HelloRix' : 'WATI'
  const [hook, setHook] = useState<{ key: string; last_event_at: string | null } | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    void waAccountHook(accountId).then(setHook, () => setHook(null))
  }, [accountId])
  if (!hook) return null
  const url = waHookUrl(hook.key)
  return (
    <div className="stack" style={{ gap: 6 }}>
      <span className="field-label">Webhook URL</span>
      <div className="hook-url">
        <code>{url}</code>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => {
            void navigator.clipboard.writeText(url)
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1500)
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <Hint>
        {vendor === 'interakt'
          ? 'For delivered / read times and replies: in Interakt → Settings → Developer Setting → Webhook, paste this URL, save, and tick message statuses (sent, delivered, read, failed) and incoming messages. '
          : vendor === 'hellorix'
            ? 'For delivered / read times and replies: in HelloRix → Settings → Webhooks, add this URL and tick the WhatsApp events (sent, delivered, read, failed, replied, button clicked). '
          : 'For delivered / read times and replies in WhatsApp logs: in WATI → Webhooks, add this URL once and tick the message events (message received, template message sent, delivered, read, failed). '}
        This URL is only for this WhatsApp account. {hook.last_event_at ? `Last event from ${name}: ${at(hook.last_event_at)}.` : `Nothing received from ${name} yet.`}
      </Hint>
    </div>
  )
}
