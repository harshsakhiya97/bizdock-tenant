import { useCallback, useEffect, useState } from 'react'
import { CircleAlert, Mail, Pause, Play, PlugZap, RefreshCw, Settings, Trash2 } from 'lucide-react'
import { Act, Acts } from '@/components/Acts'
import { Modal } from '@/components/Modal'
import { ConfirmModal } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useTenant } from '@/tenant/useTenant'
import { ago, listAccounts, removeAccount, setAccountEnabled, setMailTenant, syncMail, type MailAccount } from './api'
import { EmailAccountDrawer } from './EmailAccountDrawer'
import { providerOf } from './mailProviders'

/** System Connections → Email: this workspace's mailboxes (cPanel, Gmail / Google Workspace, Zoho, Yahoo), as in BizDock admin. */
export function EmailCard({ onNotice }: { onNotice: (n: { ok?: string; error?: string }) => void }) {
  const tenant = useTenant()
  setMailTenant(tenant.id)
  const [rows, setRows] = useState<MailAccount[] | null>(null)
  const [editing, setEditing] = useState<{ account: MailAccount | null } | null>(null)
  const [removing, setRemoving] = useState<MailAccount | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [listOpen, setListOpen] = useState(false)

  const load = useCallback(() => {
    listAccounts().then(setRows, (e: Error) => onNotice({ error: e.message }))
  }, [onNotice])
  useEffect(load, [load])

  async function sync(a: MailAccount) {
    setBusy(a.id)
    onNotice({})
    try {
      const r = await syncMail(a.id)
      const x = r.accounts[0]
      onNotice(x?.error ? { error: `${a.email}: ${x.error}` } : { ok: `${a.email}: ${x?.added ? `${x.added} new emails` : 'no new emails'}.` })
    } catch (e) {
      onNotice({ error: (e as Error).message })
    } finally {
      setBusy(null)
      load()
    }
  }

  async function toggle(a: MailAccount) {
    try {
      await setAccountEnabled(a.id, !a.is_enabled)
      load()
    } catch (e) {
      onNotice({ error: (e as Error).message })
    }
  }

  async function remove() {
    if (!removing) return
    setBusy(removing.id)
    try {
      await removeAccount(removing.id)
      onNotice({ ok: `${removing.email} removed from BizDock. The mail on the server is untouched.` })
      setRemoving(null)
      load()
    } catch (e) {
      onNotice({ error: (e as Error).message })
    } finally {
      setBusy(null)
    }
  }

  async function syncAll() {
    setBusy('all')
    onNotice({})
    try {
      const r = await syncMail()
      const added = r.accounts.reduce((t, x) => t + (x.added ?? 0), 0)
      const bad = r.accounts.filter((x) => x.error)
      onNotice(bad.length ? { error: bad.map((x) => `${x.email}: ${x.error}`).join(' · ') } : { ok: added ? `${added} new email${added === 1 ? '' : 's'}.` : 'No new emails.' })
    } catch (e) {
      onNotice({ error: (e as Error).message })
    } finally {
      setBusy(null)
      load()
    }
  }

  const count = rows?.length ?? 0
  const active = (rows ?? []).filter((a) => a.is_enabled).length
  const broken = (rows ?? []).filter((a) => a.is_enabled && a.status === 'error').length
  const lastChecked = (rows ?? []).reduce<string | null>((t, a) => (a.last_synced_at && (!t || a.last_synced_at > t) ? a.last_synced_at : t), null)

  return (
    <>
      <section className="card int-card">
        <div className="int-top">
          <div className="int-icon" style={{ ['--c' as string]: '#2563eb' }}>
            <Mail size={20} />
          </div>
          <div className="int-title">
            <b>Email</b>
            <span className={cn('badge', !count ? 'badge-muted' : broken ? 'badge-danger' : 'badge-success')}>
              {count ? `${count} mailbox${count === 1 ? '' : 'es'} · ` : ''}
              {!count ? 'Not connected' : broken ? 'Needs attention' : 'Connected'}
            </span>
          </div>
        </div>
        <p className="int-desc">Your mailboxes on cPanel, Gmail / Google Workspace, Zoho or Yahoo (support@, info@ …), read and answered from BizDock.</p>
        <div className="int-used">
          <span>Used for</span> Email in the menu: inbox, replies and new emails from these addresses
        </div>

        {count > 0 && (
          <button type="button" className="int-summary" onClick={() => setListOpen(true)}>
            <span>
              <b>
                {count} mailbox{count === 1 ? '' : 'es'}
              </b>{' '}
              · {active} checking for mail
              {broken > 0 && <span className="int-summary-err"> · {broken} not working</span>}
            </span>
            <span className="int-summary-link">View mailboxes</span>
          </button>
        )}

        <div className="int-foot">
          <span className="muted small">{count ? `New mail every 2 minutes · checked ${ago(lastChecked)}` : 'Not set up yet'}</span>
          <div className="row">
            {active > 0 && (
              <button type="button" className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => void syncAll()}>
                {busy === 'all' ? 'Checking…' : 'Check now'}
              </button>
            )}
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setEditing({ account: null })}>
              <PlugZap size={14} /> {count ? 'Add mailbox' : 'Connect'}
            </button>
          </div>
        </div>
      </section>

      {listOpen && rows && rows.length > 0 && (
        <Modal open onClose={() => setListOpen(false)} width={680} title={`Email · ${count} mailbox${count === 1 ? '' : 'es'}`}>
          <div className="int-accounts">
            {rows.map((a) => (
              <div key={a.id} className="int-account">
                <div className="int-account-main">
                  <b title={a.email}>
                    {a.email}
                    {a.display_name ? <span className="muted"> · {a.display_name}</span> : null}
                  </b>
                  <span className="muted small">
                    {!a.is_enabled ? 'Paused' : a.status === 'error' ? 'Not working' : `Checked ${ago(a.last_synced_at)}`} · {providerOf(a.provider).label.replace(/ \(.*\)$/, '')}
                  </span>
                </div>
                <Acts className="int-account-actions">
                  <Act icon={RefreshCw} label="Check for new mail now" spin={busy === a.id} disabled={!!busy || !a.is_enabled} onClick={() => void sync(a)} />
                  <Act icon={a.is_enabled ? Pause : Play} label={a.is_enabled ? 'Pause' : 'Resume'} onClick={() => void toggle(a)} />
                  <Act
                    icon={Settings}
                    label="Settings"
                    onClick={() => {
                      setListOpen(false)
                      setEditing({ account: a })
                    }}
                  />
                  <Act
                    icon={Trash2}
                    label="Remove"
                    tone="danger"
                    onClick={() => {
                      setListOpen(false)
                      setRemoving(a)
                    }}
                  />
                </Acts>
                {a.is_enabled && a.status === 'error' && a.last_error && (
                  <div className="int-err" style={{ flexBasis: '100%' }}>
                    <CircleAlert size={14} /> {a.last_error}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Modal>
      )}

      <EmailAccountDrawer
        open={!!editing}
        account={editing?.account ?? null}
        onClose={() => setEditing(null)}
        onSaved={(msg) => {
          onNotice(/failed/.test(msg) ? { error: msg } : { ok: msg })
          load()
        }}
      />

      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        title="Remove this mailbox?"
        message={`${removing?.email ?? ''} and the mail copied into BizDock will be removed. The mailbox and its mail on the server stay as they are.`}
        confirmLabel="Remove"
        busy={!!busy}
        onConfirm={() => void remove()}
        onCancel={() => setRemoving(null)}
      />
    </>
  )
}
