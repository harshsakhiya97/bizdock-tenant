import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, RefreshCw } from 'lucide-react'
import { db } from '@/lib/supabase'

type Credits = { credit: number; welcome_credit: number; free_left: number | null; currency: string; auto_charge: boolean }

/** WATI's wallet page (Wallet → Buy Credits); WATI asks you to log in first if needed */
export const WATI_WALLET_URL = 'https://app.wati.io/'

const money = (n: number, cur: string) => {
  try {
    return n.toLocaleString('en-IN', { style: 'currency', currency: cur || 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 })
  } catch {
    return `${cur} ${n.toFixed(2)}`
  }
}

/** System Connections → WhatsApp · WATI: an account's wallet balance, free conversations left, and Add balance (WATI's wallet).
 * compact: one line (View accounts list). */
export function WatiBalance({ tenantId, accountId, compact = false }: { tenantId: string; accountId?: string | null; compact?: boolean }) {
  const [c, setC] = useState<Credits | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setBusy(true)
    setError(null)
    const { data, error: e } = await db().functions.invoke('whatsapp-templates', { body: { action: 'credits', tenant_id: tenantId, account_id: accountId ?? null } })
    let why = (data as { error?: string } | null)?.error
    if (e && !why) why = (await (e as { context?: Response }).context?.json?.().catch(() => null))?.error ?? 'Couldn’t read the WATI balance.'
    if (why) setError(why)
    else setC(data as Credits)
    setBusy(false)
  }, [tenantId, accountId])

  useEffect(() => {
    void load()
  }, [load])

  if (compact)
    return (
      <span className="wa-bal-inline">
        <b className={c && c.credit < 500 ? 'danger-text' : undefined}>{c ? money(c.credit, c.currency) : error ? '—' : '…'}</b>
        {c && c.credit < 500 && <span className="int-funds-badge is-low">Low</span>}
        <button type="button" className="link-btn small" title={error ?? 'Check the balance again'} onClick={() => void load()} disabled={busy}>
          <RefreshCw size={12} className={busy ? 'spin' : undefined} />
        </button>
        <a className="link-btn small" href={WATI_WALLET_URL} target="_blank" rel="noreferrer">
          Add balance <ExternalLink size={12} />
        </a>
      </span>
    )

  return (
    <div className="wa-bal">
      <div className="wa-bal-main">
        <div>
          <span className="muted small">Credit balance</span>
          <b className="wa-bal-amt">{c ? money(c.credit, c.currency) : error ? '—' : '…'}</b>
        </div>
        <a className="btn btn-primary btn-sm" href={WATI_WALLET_URL} target="_blank" rel="noreferrer">
          Add balance <ExternalLink size={13} />
        </a>
      </div>
      {c && (
        <div className="wa-bal-sub small muted">
          {[
            c.free_left != null ? `${c.free_left.toLocaleString('en-IN')} free conversations left this month` : null,
            c.welcome_credit > 0 ? `${money(c.welcome_credit, c.currency)} welcome credit` : null,
            c.auto_charge ? 'Auto recharge on' : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
      )}
      {error && <div className="small danger-text">{error}</div>}
      <button type="button" className="link-btn small wa-bal-refresh" onClick={() => void load()} disabled={busy}>
        <RefreshCw size={12} className={busy ? 'spin' : undefined} /> {busy ? 'Checking…' : 'Refresh'}
      </button>
    </div>
  )
}
