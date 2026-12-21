import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ExternalLink, Film, RefreshCw, Video } from 'lucide-react'
import { Drawer } from '@/components/Drawer'
import { Button } from '@/components/Button'
import { Hint, Label, TextInput } from '@/components/Field'
import { ConfirmModal, Empty, PageHead, SearchInput } from '@/components/ui'
import { Flash } from '@/components/Flash'
import { cn } from '@/lib/cn'
import { db } from '@/lib/supabase'
import { useAuth } from '@/auth/useAuth'
import { useTenant } from '@/tenant/useTenant'
import { pickWaAccount, useWaAccounts, WaAccountSelect, WA_VENDOR_LABEL } from '@/whatsapp/accounts'
import { listWatiTemplates, type WatiTemplate } from './watiApi'

type Link = { template: string; media_url: string | null; updated_at: string }
const headerType = (t: WatiTemplate) => (t.header?.typeString ?? t.header?.headerTypeString ?? '').toLowerCase()
/**
 * a template whose header can take a new link at send time: HelloRix sends any link we give (media_url);
 * WATI only when the template's header was made with the variable {{header_url}}
 */
const changeable = (t: WatiTemplate, vendor: string | undefined) =>
  vendor === 'hellorix' ||
  (vendor === 'wati' && (/\{\{\s*header_url\s*\}\}/i.test(String(t.header?.link ?? '')) || (t.customParams ?? []).some((p) => p.paramName === 'header_url')))
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/**
 * WhatsApp → Change video: one header link (video / image / PDF) per template per WhatsApp account.
 * Every workflow message with that template sends this link, so it's changed in one place (e.g. each week's video).
 */
export function WaVideosPage() {
  const tenant = useTenant()
  const { can } = useAuth()
  const manage = can('whatsapp', 'templates')
  const [sp, setSp] = useSearchParams()
  const accounts = useWaAccounts()
  const account = pickWaAccount(accounts, sp.get('account'))
  const accountId = account?.id ?? null
  const [rows, setRows] = useState<WatiTemplate[] | null>(null)
  const [links, setLinks] = useState<Map<string, Link>>(new Map())
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<WatiTemplate | null>(null)
  const [url, setUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const [formErr, setFormErr] = useState<string | null>(null)
  const [clearing, setClearing] = useState<WatiTemplate | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(() => {
    if (!accountId) return
    setLoading(true)
    setError(null)
    setRows(null)
    let live = true
    Promise.all([
      listWatiTemplates(tenant.id, accountId),
      db().from('wa_template_media_links').select('template, media_url, updated_at').eq('account_id', accountId),
    ])
      .then(
        ([t, l]) => {
          if (!live) return
          setRows(t)
          setLinks(new Map(((l.data ?? []) as Link[]).map((x) => [x.template, x])))
        },
        (e: Error) => {
          if (!live) return
          setError(e.message)
          setRows([])
        },
      )
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [tenant.id, accountId])
  useEffect(() => (accounts ? load() : undefined), [load, accounts])

  // approved templates with a media header (video first)
  const list = useMemo(
    () =>
      (rows ?? [])
        .filter((t) => ['video', 'image'].includes(headerType(t)) && String(t.status).toUpperCase() === 'APPROVED' && changeable(t, account?.vendor))
        .filter((t) => !q.trim() || t.elementName.toLowerCase().includes(q.trim().toLowerCase()))
        .sort((a, b) => Number(headerType(b) === 'video') - Number(headerType(a) === 'video') || a.elementName.localeCompare(b.elementName)),
    [rows, q, account?.vendor],
  )

  async function save(t: WatiTemplate, link: string) {
    await db().rpc('wa_media_link_set', { p_account: accountId, p_template: t.elementName, p_url: link }).then(({ error: e }) => {
      if (e) throw new Error(e.message)
    })
  }
  async function submit() {
    if (!edit) return
    const v = url.trim()
    if (!/^https:\/\//i.test(v)) return setFormErr('Paste the file’s https:// link (a direct link to the MP4 / image / PDF).')
    setSaving(true)
    setFormErr(null)
    try {
      await save(edit, v)
      setNotice(`“${edit.elementName}” now sends the new ${headerType(edit)}.`)
      setEdit(null)
      load()
    } catch (e) {
      setFormErr((e as Error).message)
    }
    setSaving(false)
  }

  const wati = account?.vendor === 'wati'
  return (
    <>
      <PageHead
        title="Change video"
        subtitle="One link per template: every workflow message with that template sends it. Change it here each week."
        actions={
          <button type="button" className="btn btn-outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={15} className={cn(loading && 'spin')} /> Refresh
          </button>
        }
      />
      {error && <div className="alert alert-error">{error}</div>}
      {wati && (
        <div className="alert alert-info">
          WATI: the link applies only if the template’s header was made with the variable <b>{'{{header_url}}'}</b> (in WATI’s template header URL). Otherwise WATI sends the template’s own media.
        </div>
      )}
      <Flash msg={notice} />
      <div className="panel">
        <div className="panel-filters">
          <div style={{ width: 300 }}>
            <WaAccountSelect compact value={accountId} onChange={(v) => setSp(v ? { account: v } : {}, { replace: true })} />
          </div>
          <SearchInput placeholder="Template name" value={q} onChange={setQ} width={240} />
        </div>
        {!rows ? (
          <p className="muted small" style={{ padding: 16 }}>
            Loading templates…
          </p>
        ) : !list.length ? (
          <Empty icon={Film}>No approved video / image template here whose video or image can be changed{account ? ` (${account.label || WA_VENDOR_LABEL[account.vendor] || 'this account'})` : ''}.{wati ? ' In WATI, make the template’s header video / image link the variable {{header_url}}.' : ''}</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Template</th>
                  <th>Header</th>
                  <th>Sends</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((t) => {
                  const l = links.get(t.elementName)
                  return (
                    <tr key={`${t.elementName}|${t.language?.value ?? ''}`}>
                      <td>
                        <span className="strong">{t.elementName}</span>
                        <div className="muted small">{t.category}</div>
                      </td>
                      <td className="small">{headerType(t)}</td>
                      <td className="small" style={{ maxWidth: 380 }}>
                        {l?.media_url ? (
                          <>
                            <a href={l.media_url} target="_blank" rel="noreferrer" className="cell-clip" style={{ display: 'inline-block', maxWidth: 360 }}>
                              {l.media_url}
                            </a>
                            <div className="muted">Changed {when(l.updated_at)}</div>
                          </>
                        ) : (
                          <span className="muted">The template’s own sample</span>
                        )}
                      </td>
                      <td className="nowrap" style={{ textAlign: 'right' }}>
                        {manage && (
                          <>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => {
                                setEdit(t)
                                setUrl(l?.media_url ?? '')
                                setFormErr(null)
                              }}
                            >
                              <Video size={14} /> Change {headerType(t)}
                            </button>{' '}
                            {l?.media_url && (
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setClearing(t)}>
                                Use sample
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Drawer
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit ? `Change ${headerType(edit)}: ${edit.elementName}` : ''}
        width={520}
        footer={
          <>
            <Button variant="outline" onClick={() => setEdit(null)}>
              Cancel
            </Button>
            <div className="foot-end">
              {formErr && <p className="err-text">{formErr}</p>}
              <Button onClick={() => void submit()} disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </>
        }
      >
        {edit && (
          <div className="stack">
            <div>
              <Label htmlFor="wv-url" required>
                {headerType(edit) === 'video' ? 'Video link (MP4)' : headerType(edit) === 'image' ? 'Image link (JPG / PNG)' : 'PDF link'}
              </Label>
              <TextInput id="wv-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/sunday-thursday.mp4" autoFocus />
              <Hint>
                A direct https link to the file (opens the file itself, not a page). Video: MP4, up to 16 MB. Use a new link each time (a changed file at the same link may still show the old one). Every
                workflow message with this template on {account?.label || WA_VENDOR_LABEL[account?.vendor ?? ''] || 'this account'} sends it from now on.
              </Hint>
            </div>
            {/^https:\/\//i.test(url.trim()) && headerType(edit) === 'video' && (
              <video key={url.trim()} src={url.trim()} controls style={{ width: '100%', maxHeight: 280, borderRadius: 8, background: '#000' }} />
            )}
            {/^https:\/\//i.test(url.trim()) && headerType(edit) === 'image' && <img src={url.trim()} alt="" style={{ width: '100%', borderRadius: 8 }} />}
            {/^https:\/\//i.test(url.trim()) && (
              <a href={url.trim()} target="_blank" rel="noreferrer" className="link-btn small">
                <ExternalLink size={13} /> Open the link
              </a>
            )}
          </div>
        )}
      </Drawer>

      <ConfirmModal
        open={!!clearing}
        icon={Film}
        title={clearing ? `Use the template’s own sample for “${clearing.elementName}”?` : ''}
        message="The link set here is removed; messages go with the media the template was approved with."
        confirmLabel="Use sample"
        onCancel={() => setClearing(null)}
        onConfirm={() => {
          const t = clearing!
          setClearing(null)
          void save(t, '')
            .then(() => {
              setNotice('Back to the template’s own sample.')
              load()
            })
            .catch((e: Error) => setError(e.message))
        }}
      />
    </>
  )
}
