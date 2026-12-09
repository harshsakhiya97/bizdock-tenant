import { useCallback, useEffect, useState } from 'react'
import { HardDrive, Lock, PlugZap } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Flash } from '@/components/Flash'
import { ConfirmModal } from '@/components/ui'
import { db } from '@/lib/supabase'
import { cn } from '@/lib/cn'
import { useTenant } from '@/tenant/useTenant'
import { connectGoogle } from '@/google/api'

type Mine = { id: string; provider: string; label: string | null; status: string; last_error: string | null; email: string | null; connected_at: string }

/**
 * My Profile → My connections: the team member's own (personal) connections, private to them: not the Owner, not
 * System Connections. For now: their own Google Drive (then Email and Google Calendar). Shown when BizDock has turned
 * it on for the workspace and Access Control lets them.
 */
export function MyConnections() {
  const tenant = useTenant()
  const { can } = useAuth()
  const [rows, setRows] = useState<Mine[] | null>(null)
  const [allow, setAllow] = useState<Record<string, { allowed?: boolean }> | null>(null)
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})
  const [wait, setWait] = useState<{ cancel: () => void } | null>(null)
  const [removing, setRemoving] = useState<Mine | null>(null)

  const load = useCallback(() => {
    db()
      .rpc('my_connections', { p_tenant: tenant.id })
      .then(({ data, error }) => (error ? setNotice({ error: error.message }) : setRows((data ?? []) as Mine[])))
  }, [tenant.id])
  useEffect(load, [load])
  useEffect(() => {
    db()
      .from('tenants')
      .select('connections')
      .eq('id', tenant.id)
      .maybeSingle()
      .then(({ data }) => setAllow((data?.connections as typeof allow) ?? {}))
  }, [tenant.id])

  function connect(id?: string) {
    try {
      const c = connectGoogle(tenant.id, 'drive', id, true)
      setWait({ cancel: c.cancel })
      c.done
        .then((r) => setNotice(r.ok ? { ok: r.message } : r.message === 'Cancelled.' ? {} : { error: r.message }))
        .catch((e: Error) => setNotice({ error: e.message }))
        .finally(() => {
          setWait(null)
          load()
        })
    } catch (e) {
      setNotice({ error: (e as Error).message })
    }
  }

  const drives = (rows ?? []).filter((r) => r.provider === 'google_drive')
  const driveOn = !!allow?.my_google_drive?.allowed && can('drive', 'personal')

  return (
    <>
      <h2 style={{ fontSize: 16 }}>My connections</h2>
      <p className="muted small" style={{ marginTop: -4 }}>
        <Lock size={12} style={{ verticalAlign: '-1px' }} /> Your own accounts. Private: only you can see and use them, not the Owner or anyone else.
      </p>
      {notice.error && <div className="alert alert-error">{notice.error}</div>}
      <Flash msg={notice.ok} dep={notice} />

      {allow && !driveOn ? (
        <div className="empty">Nothing to connect yet. Ask your admin if you should be able to connect your own Google Drive.</div>
      ) : (
        <section className="card int-card" style={{ maxWidth: 560 }}>
          <div className="int-top">
            <div className="int-icon" style={{ ['--c' as string]: '#188038' }}>
              <HardDrive size={20} />
            </div>
            <div className="int-title">
              <b>My Google Drive</b>
              <span className={cn('badge', drives.some((d) => d.status === 'connected') ? 'badge-success' : 'badge-muted')}>
                {drives.length ? `${drives.length} connected` : 'Not connected'}
              </span>
            </div>
          </div>
          <p className="int-desc">Your own Google Drive in the Drive page (under “My own”), next to the business Drives.</p>
          {drives.length > 0 && (
            <div className="int-accounts">
              {drives.map((d) => (
                <div key={d.id} className="int-account">
                  <div className="int-account-main">
                    <b>{d.email || d.label || 'Google Drive'}</b>
                    <span className="muted small">{d.status === 'error' ? (d.last_error ?? 'Needs reconnecting') : 'Connected with Google'}</span>
                  </div>
                  <div className="int-account-actions">
                    {d.status === 'error' && (
                      <button type="button" className="btn btn-outline btn-sm" disabled={!!wait} onClick={() => connect(d.id)}>
                        Reconnect
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRemoving(d)}>
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="int-foot">
            <span className="muted small">{wait ? 'Waiting for Google… log in and press Allow.' : 'Google’s login → Allow'}</span>
            <div className="row" style={{ gap: 8 }}>
              {wait && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={wait.cancel}>
                  Cancel
                </button>
              )}
              <button type="button" className="btn btn-sm btn-primary" disabled={!!wait || !driveOn} onClick={() => connect()}>
                <PlugZap size={14} /> {wait ? 'Waiting for Google…' : drives.length ? 'Connect another Drive' : 'Connect my Google Drive'}
              </button>
            </div>
          </div>
        </section>
      )}

      {removing && (
        <ConfirmModal
          open
          title={`Remove ${removing.email || 'this Drive'}?`}
          message="BizDock forgets your Google login for it; nothing in your Google Drive is touched. You can connect it again any time."
          confirmLabel="Remove"
          danger
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            const r = removing
            setRemoving(null)
            const { error } = await db().from('integrations').delete().eq('id', r.id)
            setNotice(error ? { error: error.message } : { ok: 'Removed.' })
            load()
          }}
        />
      )}
    </>
  )
}
