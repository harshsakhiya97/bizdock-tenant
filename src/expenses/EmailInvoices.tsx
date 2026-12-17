import { useEffect, useState } from 'react'
import { Eye, Mail, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Checkbox, Hint, Label, TextArea, TextInput } from '@/components/Field'
import { MultiSelect } from '@/components/MultiSelect'
import { Empty } from '@/components/ui'
import { money } from '@/leads/labels'
import { db } from '@/lib/supabase'
import { EmailAccountDrawer } from '@/mail/EmailAccountDrawer'
import { setMailTenant, syncMail } from '@/mail/api'
import { useTenant } from '@/tenant/useTenant'
import { fmtDay, openInvoice, possibleDuplicate, type Expense } from './api'

/** Expense Tracker → Email invoices: settings of which mails are purchase invoices (one row per workspace) */
export type MailSettings = {
  tenant_id: string
  enabled: boolean
  use_keywords: boolean
  keywords: string[]
  senders: string[]
  /** Gmail labels (by name): a mail with one is always an invoice */
  labels: string[]
  from_date: string | null
}
export type MailBox = { id: string; email: string; provider: string; is_enabled: boolean; status: string; last_error: string | null; last_synced_at: string | null; mails: number }

const DEFAULT_WORDS = ['invoice', 'tax invoice', 'receipt', 'bill', 'payment receipt']

export async function loadMailSettings(tenantId: string) {
  const { data, error } = await db().from('expense_mail_settings').select('tenant_id, enabled, use_keywords, keywords, senders, labels, from_date').eq('tenant_id', tenantId).maybeSingle()
  if (error) throw new Error(error.message)
  return (data ?? null) as MailSettings | null
}
async function loadMailBoxes(tenantId: string) {
  const { data, error } = await db().rpc('expense_mail_accounts', { p_tenant: tenantId })
  if (error) throw new Error(error.message)
  return (data ?? []) as MailBox[]
}
async function loadGmailLabels(tenantId: string) {
  const { data, error } = await db().rpc('expense_mail_labels', { p_tenant: tenantId })
  if (error) throw new Error(error.message)
  return ((data ?? []) as { name: string }[]).map((r) => r.name)
}
async function scanMail(tenantId: string) {
  const { data, error } = await db().rpc('expense_mail_scan', { p_tenant: tenantId })
  if (error) throw new Error(error.message)
  return Number(data ?? 0)
}
const lines = (s: string) => [...new Set(s.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean))]

/** the drafts that came from mail: each needs its business, GST and the rest, then Save makes it a normal expense */
export function EmailInvoicesSection({
  rows,
  all,
  settings,
  canEdit,
  onReview,
  onRemove,
  onSetup,
  onError,
}: {
  rows: Expense[]
  /** every expense (for the "already entered?" check) */
  all: Expense[]
  settings: MailSettings | null
  canEdit: boolean
  onReview: (e: Expense) => void
  onRemove: (e: Expense) => void
  onSetup: () => void
  onError: (msg: string) => void
}) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h3>Email invoices · {rows.length}</h3>
        {canEdit && (
          <Button size="sm" variant="outline" onClick={onSetup}>
            <Mail size={14} /> {settings ? 'Email settings' : 'Connect email'}
          </Button>
        )}
      </div>
      {!settings ? (
        <Empty icon={Mail}>Connect a mailbox and every purchase invoice that comes by mail shows up here, ready to set up.</Empty>
      ) : !rows.length ? (
        <Empty icon={Mail}>{settings.enabled ? 'No new invoices from mail. New ones show up here by themselves.' : 'Email invoices are switched off (Email settings).'}</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Received</th>
                <th>Vendor</th>
                <th>Subject</th>
                <th>Invoice no.</th>
                <th className="right">Amount</th>
                <th>File</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id}>
                  <td className="small nowrap">{fmtDay(d.spent_on)}</td>
                  <td className="small">{d.vendor || '—'}</td>
                  <td className="small" style={{ maxWidth: 320 }}>
                    {d.note || '—'}
                    {d.mail_thread_id && d.mail_message_id && (
                      <>
                        {' '}
                        <Link className="link-btn small" to={`/email/${d.mail_thread_id}`}>
                          Open mail
                        </Link>
                      </>
                    )}
                  </td>
                  <td className="small nowrap">
                    {d.invoice_no || <span className="muted">—</span>}
                    {(() => {
                      const m = possibleDuplicate(all, d)
                      return m ? (
                        <div className="small" style={{ color: 'var(--warning, #b45309)' }} title={`${m.row.vendor ?? m.row.category} · ${money(m.row.amount)} on ${fmtDay(m.row.spent_on)}`}>
                          {m.sure ? 'Already entered' : 'Maybe already entered'}
                        </div>
                      ) : null
                    })()}
                  </td>
                  <td className="right nowrap">{d.amount ? money(d.amount) : <span className="muted">—</span>}</td>
                  <td className="small">
                    {d.invoice_path ? (
                      <button type="button" className="link-btn" onClick={() => void openInvoice(d.invoice_path!, d.invoice_bucket).catch((x: Error) => onError(x.message))}>
                        <Eye size={13} style={{ verticalAlign: -2 }} /> {d.invoice_file_name || 'Invoice'}
                      </button>
                    ) : (
                      <span className="muted">No file (see the mail)</span>
                    )}
                  </td>
                  <td className="right nowrap">
                    {canEdit && (
                      <>
                        <Button size="sm" onClick={() => onReview(d)}>
                          Set up
                        </Button>
                        <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" title="Delete" aria-label="Delete" onClick={() => onRemove(d)}>
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!!rows.length && <Hint>These count nowhere until set up: pick the business split (or Outside this business), GST and category, then Save moves it to the expenses.</Hint>}
    </section>
  )
}

/** Connect email: the workspace's mailboxes and which of their mails are purchase invoices */
export function MailSetupDrawer({ onClose, onChanged }: { onClose: () => void; onChanged: (msg?: string) => void }) {
  const tenant = useTenant()
  const { can, membership } = useAuth()
  const canConnect = can('settings', 'edit')
  const [boxes, setBoxes] = useState<MailBox[] | null>(null)
  const [enabled, setEnabled] = useState(true)
  const [useWords, setUseWords] = useState(true)
  const [words, setWords] = useState(DEFAULT_WORDS.join(', '))
  const [senders, setSenders] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [labels, setLabels] = useState<string[]>([])
  const [labelText, setLabelText] = useState('')
  const [gmailLabels, setGmailLabels] = useState<string[]>([])
  const [saved, setSaved] = useState(false)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  const loadBoxes = () => {
    loadMailBoxes(tenant.id)
      .then(setBoxes)
      .catch((e: Error) => setError(e.message))
  }
  useEffect(() => {
    setMailTenant(tenant.id)
    loadBoxes()
    loadGmailLabels(tenant.id)
      .then(setGmailLabels)
      .catch(() => setGmailLabels([]))
    loadMailSettings(tenant.id)
      .then((s) => {
        if (!s) return
        setLabels(s.labels ?? [])
        setLabelText((s.labels ?? []).join(', '))
        setSaved(true)
        setEnabled(s.enabled)
        setUseWords(s.use_keywords)
        setWords(s.keywords.join(', '))
        setSenders(s.senders.join('\n'))
        setFromDate(s.from_date ?? '')
      })
      .catch((e: Error) => setError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant.id])

  const save = async (andFetch: boolean) => {
    setError(null)
    setNote(null)
    if (useWords && !lines(words).length) return setError('Add at least one invoice word (or switch the words off and use the vendor list).')
    const pickedLabels = gmailLabels.length ? labels : lines(labelText)
    if (!useWords && !lines(senders).length && !pickedLabels.length) return setError('Add a vendor email or a Gmail label, or switch the invoice words on.')
    setBusy(andFetch ? 'fetch' : 'save')
    try {
      const { error: e } = await db()
        .from('expense_mail_settings')
        .upsert({
          tenant_id: tenant.id,
          enabled,
          use_keywords: useWords,
          keywords: lines(words),
          senders: lines(senders).map((s) => s.toLowerCase()),
          labels: pickedLabels,
          from_date: fromDate || null,
          updated_by: membership?.id ?? null,
          updated_at: new Date().toISOString(),
        })
      if (e) throw new Error(e.message)
      setSaved(true)
      if (!andFetch) {
        onChanged('Email settings saved.')
        return
      }
      // new mail first (needs Email access), then look through every mail already here
      let syncNote = ''
      if (can('email', 'view') || canConnect) {
        try {
          await syncMail()
        } catch (x) {
          syncNote = ` (couldn’t check for new mail: ${(x as Error).message})`
        }
      }
      const n = await scanMail(tenant.id)
      loadBoxes()
      setNote(`${n ? `${n} new invoice${n === 1 ? '' : 's'} added to Email invoices.` : 'No new invoices found in the mail.'}${syncNote}`)
      onChanged()
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <Drawer
        open
        width={640}
        onClose={onClose}
        title={saved ? 'Email invoices · settings' : 'Connect email'}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            <Button variant="outline" onClick={() => void save(false)} disabled={!!busy}>
              {busy === 'save' ? 'Saving…' : 'Save'}
            </Button>
            <Button onClick={() => void save(true)} disabled={!!busy || !boxes?.length}>
              <RefreshCw size={14} /> {busy === 'fetch' ? 'Fetching…' : 'Save & fetch now'}
            </Button>
          </>
        }
      >
        {error && <div className="alert alert-error">{error}</div>}
        {note && <div className="alert alert-success">{note}</div>}

        <h4 className="exp-h4">1. Mailbox</h4>
        {!boxes ? (
          <p className="muted small">Loading…</p>
        ) : !boxes.length ? (
          <p className="muted small">No mailbox connected yet.</p>
        ) : (
          <div className="table-wrap" style={{ marginBottom: 8 }}>
            <table className="table">
              <tbody>
                {boxes.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <b>{b.email}</b>
                      <div className="muted small">
                        {b.provider} · {b.mails} mails in BizDock
                        {b.last_synced_at ? ` · checked ${fmtDay(b.last_synced_at.slice(0, 10))}` : ''}
                      </div>
                    </td>
                    <td className="right small">
                      {!b.is_enabled ? <span className="muted">Off</span> : b.status === 'error' ? <span className="danger-text" title={b.last_error ?? ''}>Error</span> : <span className="success-text">Connected</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {canConnect ? (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            <Plus size={14} /> {boxes?.length ? 'Add another mailbox' : 'Connect Gmail / mailbox'}
          </Button>
        ) : (
          <Hint>Only people with System Connections access can connect a mailbox.</Hint>
        )}
        <Hint>
          Two ways: a Gmail connected with Sign in with Gmail (System Connections → Email, once BizDock turns it on) shows here by itself and its labels can be
          used below; or connect here with an App password (Google Account → Security → App passwords). Mail is checked every 2 minutes.
        </Hint>

        <h4 className="exp-h4" style={{ marginTop: 18 }}>
          2. Which mails are invoices
        </h4>
        <Checkbox id="mail-on" checked={enabled} onChange={setEnabled} label="Bring invoices from mail" description="Off: nothing new is added (what is already here stays)." />
        <div style={{ height: 10 }} />
        <Checkbox
          id="mail-words"
          checked={useWords}
          onChange={setUseWords}
          label="A PDF / JPG / PNG attached and an invoice word"
          description="In the subject, the mail text or the file name. Mail with no file is skipped (unless it is from the vendor list)."
        />
        {useWords && (
          <div style={{ marginTop: 8 }}>
            <Label htmlFor="mail-kw">Invoice words (comma separated)</Label>
            <TextInput id="mail-kw" value={words} onChange={(e) => setWords(e.target.value)} placeholder="invoice, receipt, bill" />
          </div>
        )}
        <div style={{ marginTop: 12 }}>
          <Label htmlFor="mail-from">Vendor list (one per line): their mail is always an invoice, with or without a file</Label>
          <TextArea id="mail-from" rows={4} value={senders} onChange={(e) => setSenders(e.target.value)} placeholder={'billing@zoom.us\n@wati.io\ninvoices@razorpay.com'} />
          <Hint>A full address, or @domain for every address of that company.</Hint>
        </div>
        <div style={{ marginTop: 12 }}>
          <Label htmlFor="mail-labels">Gmail labels: a mail with one of them is always an invoice</Label>
          {gmailLabels.length ? (
            <MultiSelect value={labels} onChange={setLabels} options={[...new Set([...gmailLabels, ...labels])].map((l) => ({ value: l, label: l }))} placeholder="No label picked" />
          ) : (
            <TextInput id="mail-labels" value={labelText} onChange={(e) => setLabelText(e.target.value)} placeholder="e.g. Invoices" />
          )}
          <Hint>
            For a Gmail connected with Sign in with Gmail (System Connections → Email). Make a Gmail filter that puts your bills under a label (e.g. “Invoices”); put the same label
            on old invoices in Gmail and they come in too.
          </Hint>
        </div>
        <div style={{ marginTop: 12, maxWidth: 240 }}>
          <Label htmlFor="mail-date">Only mail received from (optional)</Label>
          <TextInput id="mail-date" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </div>
        <Hint>The same mail is never added twice, even if the mailbox is connected in two ways.</Hint>
      </Drawer>

      <EmailAccountDrawer
        open={adding}
        account={null}
        onClose={() => setAdding(false)}
        onSaved={(msg) => {
          setNote(msg)
          loadBoxes()
        }}
      />
    </>
  )
}
