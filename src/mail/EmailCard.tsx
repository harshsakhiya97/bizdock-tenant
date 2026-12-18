import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ChevronRight, CircleAlert, Mail, Pause, Play, PlugZap, RefreshCw, Server, Settings, Unplug } from 'lucide-react'
import { Act, Acts } from '@/components/Acts'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Hint, Label, TextArea, TextInput } from '@/components/Field'
import { Modal } from '@/components/Modal'
import { ConfirmModal } from '@/components/ui'
import { connectGoogle } from '@/google/api'
import { cn } from '@/lib/cn'
import { useTenant } from '@/tenant/useTenant'
import { ago, listAccounts, removeAccount, saveSettings, setAccountEnabled, setMailTenant, syncMail, type MailAccount } from './api'
import { EmailAccountDrawer } from './EmailAccountDrawer'
import { providerOf } from './mailProviders'

/** Google's "G" and Microsoft's four squares, for the sign-in choices */
function GoogleMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}
function MicrosoftMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 21 21" aria-hidden>
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  )
}

/** System Connections → Email: Connect opens a choice of Sign in with Gmail, Sign in with Microsoft (coming) or Custom
 *  (any mailbox by IMAP / SMTP, in the right-side panel). The connected mailboxes are read and answered in Email. */
export function EmailCard({ onNotice }: { onNotice: (n: { ok?: string; error?: string }) => void }) {
  const tenant = useTenant()
  setMailTenant(tenant.id)
  const [rows, setRows] = useState<MailAccount[] | null>(null)
  const [choose, setChoose] = useState(false)
  const [waiting, setWaiting] = useState<(() => void) | null>(null)
  const [editing, setEditing] = useState<{ account: MailAccount | null } | null>(null)
  const [gmailSettings, setGmailSettings] = useState<MailAccount | null>(null)
  const [removing, setRemoving] = useState<MailAccount | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [listOpen, setListOpen] = useState(false)

  const load = useCallback(() => {
    listAccounts().then(setRows, (e: Error) => onNotice({ error: e.message }))
  }, [onNotice])
  useEffect(load, [load])

  /** Sign in with Gmail (or Reconnect a Gmail mailbox): Google's popup, then the first mail comes in */
  function gmail(integrationId?: string) {
    setChoose(false)
    onNotice({})
    try {
      const c = connectGoogle(tenant.id, 'gmail', integrationId)
      setWaiting(() => c.cancel)
      c.done
        .then(async (r) => {
          onNotice(r.ok ? { ok: r.message || 'Gmail connected.' } : r.message === 'Cancelled.' ? {} : { error: r.message })
          if (r.ok) {
            load()
            // the first look at the mailbox (the 2-minute check would bring it in too)
            const list = await listAccounts().catch(() => [])
            const fresh = list.filter((a) => a.kind === 'gmail' && !a.last_synced_at)
            for (const a of fresh) await syncMail(a.id).catch(() => undefined)
            load()
          }
        })
        .catch((e: Error) => onNotice({ error: e.message }))
        .finally(() => setWaiting(null))
    } catch (e) {
      onNotice({ error: (e as Error).message })
    }
  }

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
      onNotice({ ok: `${removing.email} disconnected. Its mail in BizDock is kept; the mailbox itself is untouched.` })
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
      onNotice(bad.length ? { error: bad.map((x) => x.error).join(' · ') } : { ok: added ? `${added} new email${added === 1 ? '' : 's'}.` : 'No new emails.' })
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
        <p className="int-desc">Connect your Gmail with one click, or any other mailbox (support@, info@ …), and read and answer it from BizDock.</p>
        <div className="int-used">
          <span>Used for</span> Email in the menu: inbox, replies, new emails, read / unread, archive, stars and labels; conversations with a lead show on that lead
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
          <span className={waiting ? 'muted small int-wait' : 'muted small'}>{waiting ? <><span className="int-spin" aria-hidden /> Waiting for Google… log in and press Allow in the Google window</> : count ? `New mail every 2 minutes · checked ${ago(lastChecked)}` : 'Not set up yet'}</span>
          <div className="row">
            {waiting ? (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => waiting()}>
                Cancel
              </button>
            ) : (
              <>
                {active > 0 && (
                  <button type="button" className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => void syncAll()}>
                    {busy === 'all' ? 'Checking…' : 'Check now'}
                  </button>
                )}
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setChoose(true)}>
                  <PlugZap size={14} /> {count ? 'Add mailbox' : 'Connect'}
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Connect: how to connect the mailbox */}
      <Modal open={choose} onClose={() => setChoose(false)} width={460} title="Connect a mailbox">
        <div className="mail-choices">
          <button type="button" className="mail-choice" onClick={() => gmail()}>
            <span className="mail-choice-icon">
              <GoogleMark />
            </span>
            <span className="mail-choice-text">
              <b>Sign in with Gmail</b>
              <span className="muted small">Gmail or Google Workspace: sign in with Google and press Allow. No passwords to type.</span>
            </span>
            <ChevronRight size={18} className="muted" />
          </button>
          <button type="button" className="mail-choice" disabled aria-disabled>
            <span className="mail-choice-icon">
              <MicrosoftMark />
            </span>
            <span className="mail-choice-text">
              <b>
                Sign in with Microsoft <span className="badge badge-warning">In progress</span>
              </b>
              <span className="muted small">Outlook, Hotmail and Microsoft 365. Coming soon.</span>
            </span>
          </button>
          <button
            type="button"
            className="mail-choice"
            onClick={() => {
              setChoose(false)
              setEditing({ account: null })
            }}
          >
            <span className="mail-choice-icon">
              <Server size={20} />
            </span>
            <span className="mail-choice-text">
              <b>Custom</b>
              <span className="muted small">Any other mailbox (cPanel, Zoho, Yahoo …) with its incoming (IMAP) and outgoing (SMTP) server.</span>
            </span>
            <ChevronRight size={18} className="muted" />
          </button>
        </div>
      </Modal>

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
                    {!a.is_enabled ? 'Paused' : a.status === 'error' ? 'Not working' : a.demo ? 'Sample mailbox' : `Checked ${ago(a.last_synced_at)}`} ·{' '}
                    {a.kind === 'gmail' ? 'Gmail (signed in with Google)' : providerOf(a.provider).label.replace(/ \(.*\)$/, '')}
                  </span>
                </div>
                <Acts className="int-account-actions">
                  <Act icon={RefreshCw} label="Check for new mail now" spin={busy === a.id} disabled={!!busy || !a.is_enabled || a.demo} onClick={() => void sync(a)} />
                  <Act icon={a.is_enabled ? Pause : Play} label={a.is_enabled ? 'Pause' : 'Resume'} onClick={() => void toggle(a)} />
                  {a.kind === 'gmail' && a.status === 'error' && (
                    <Act
                      icon={PlugZap}
                      label="Reconnect"
                      onClick={() => {
                        setListOpen(false)
                        gmail(a.id)
                      }}
                    />
                  )}
                  <Act
                    icon={Settings}
                    label="Settings"
                    onClick={() => {
                      setListOpen(false)
                      if (a.kind === 'gmail') setGmailSettings(a)
                      else setEditing({ account: a })
                    }}
                  />
                  <Act
                    icon={Unplug}
                    label="Disconnect"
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

      <GmailSettingsDrawer
        account={gmailSettings}
        onClose={() => setGmailSettings(null)}
        onSaved={(msg) => {
          onNotice({ ok: msg })
          load()
        }}
      />

      <ConfirmModal
        open={!!removing}
        icon={Unplug}
        danger
        title="Disconnect this mailbox?"
        message={`BizDock stops reading and sending from ${removing?.email ?? ''}. The mail already in BizDock is kept, and the mailbox itself is untouched.`}
        confirmLabel="Disconnect"
        busy={!!busy}
        onConfirm={() => void remove()}
        onCancel={() => setRemoving(null)}
      />
    </>
  )
}

/** a Gmail mailbox's settings (right-side panel): the name emails are sent with, and the signature */
function GmailSettingsDrawer({ account, onClose, onSaved }: { account: MailAccount | null; onClose: () => void; onSaved: (msg: string) => void }) {
  const [name, setName] = useState('')
  const [sig, setSig] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setName(account?.display_name ?? '')
    setSig(account?.signature ?? '')
    setError(null)
  }, [account])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!account) return
    setBusy(true)
    setError(null)
    try {
      await saveSettings(account.id, name, sig)
      onSaved(`${account.email} saved.`)
      onClose()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Drawer
      open={!!account}
      onClose={onClose}
      title={account ? `Email · ${account.email}` : 'Email'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="gmail-settings" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <form id="gmail-settings" className="form-grid" onSubmit={(e) => void submit(e)}>
        <div className="full">
          <Label>Mailbox</Label>
          <TextInput value={account?.email ?? ''} disabled />
          <Hint>Signed in with Google. To use another Gmail, disconnect this one and connect again.</Hint>
        </div>
        <div className="full">
          <Label>Name on sent emails</Label>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Pride Studio Support" />
        </div>
        <div className="full">
          <Label>Signature</Label>
          <TextArea rows={4} value={sig} onChange={(e) => setSig(e.target.value)} placeholder="Added under every email sent from BizDock" />
        </div>
        {error && <div className="alert alert-error full">{error}</div>}
      </form>
    </Drawer>
  )
}
