import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Hint } from '@/components/Field'
import { APP_BASE } from '@/lib/base'

/**
 * A Zoom account connected with keys (its own Server-to-Server app): the address to put in that app's Event Subscriptions,
 * so Zoom tells BizDock when a recording is ready (Auto-import recordings). The ?account= part tells BizDock which
 * account's Secret Token signs the calls (saved on the account as webhook_secret).
 */
/**
 * the webhook address of a Zoom account connected with keys: on the client's own site (<site>/api/zoom-webhook.php,
 * passed on to BizDock's zoom-webhook function); on a local copy, BizDock's own address on bizdock.in (same result)
 */
export function zoomWebhookUrl(integrationId: string) {
  const local = /^(localhost|127\.|0\.0\.0\.0)/.test(window.location.hostname)
  const site = `${window.location.origin}${APP_BASE.replace(/\/?$/, '/')}`
  return local ? `https://bizdock.in/api/zoom-webhook.php?account=${integrationId}` : `${site}api/zoom-webhook.php?account=${integrationId}`
}

export function ZoomWebhookBox({ integrationId, hasSecret, isNew = false }: { integrationId: string; hasSecret: boolean; isNew?: boolean }) {
  const [copied, setCopied] = useState(false)
  const url = zoomWebhookUrl(integrationId)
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
        For Auto-import recordings: in this account’s Zoom app (marketplace.zoom.us → Manage → your app) → Features → Event Subscriptions, set the
        Event notification endpoint URL to this address, add the event “All Recordings have completed”, then press Validate and Save.
        {isNew ? ' Paste the Secret Token above and press Connect first, or Validate fails.' : hasSecret ? '' : ' Paste the app’s Secret Token above and press Save first, or Validate fails.'}
      </Hint>
    </div>
  )
}
