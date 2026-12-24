import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ExternalLink, Film, RefreshCw, Upload, Video } from 'lucide-react'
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
import { listWatiTemplates, uploadWaMedia, type WatiTemplate } from './watiApi'

type Link = { template: string; media_url: string | null; updated_at: string }
export const headerType = (t: WatiTemplate) => (t.header?.typeString ?? t.header?.headerTypeString ?? '').toLowerCase()
/**
 * a template whose header can take a new link at send time: HelloRix sends any link we give (media_url);
 * WATI only when the template's header was made with the variable {{header_url}}
 */
export const changeable = (t: WatiTemplate, vendor: string | undefined) =>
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

  const save = (t: WatiTemplate, link: string) => saveMediaLink(accountId, t, link)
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
                              }}
                            >
                              {headerType(t) === 'video' ? <><Video size={14} /> Replace Video</> : <><Video size={14} /> Replace Image</>}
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

      <MediaLinkDrawer
        template={edit}
        accountId={accountId}
        accountName={account?.label || WA_VENDOR_LABEL[account?.vendor ?? ''] || 'this account'}
        current={edit ? (links.get(edit.elementName)?.media_url ?? '') : ''}
        onClose={() => setEdit(null)}
        onSaved={(t) => {
          setNotice(`“${t.elementName}” now sends the new ${headerType(t)}.`)
          setEdit(null)
          load()
        }}
      />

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

/** set (or clear with '') the header link a template sends on one WhatsApp account */
export async function saveMediaLink(accountId: string | null, t: WatiTemplate, link: string) {
  const { error: e } = await db().rpc('wa_media_link_set', { p_account: accountId, p_template: t.elementName, p_url: link })
  if (e) throw new Error(e.message)
}

/**
 * Right-side panel to replace a template's video / image link (used on Change video and on Templates).
 * current: the link set now; undefined = read it here.
 */
export function MediaLinkDrawer({
  template,
  accountId,
  accountName,
  current,
  onClose,
  onSaved,
}: {
  template: WatiTemplate | null
  accountId: string | null
  accountName: string
  current?: string
  onClose: () => void
  onSaved: (t: WatiTemplate) => void
}) {
  const tenant = useTenant()
  const [url, setUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [formErr, setFormErr] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!template) return
    setFormErr(null)
    setUrl(current ?? '')
    if (current !== undefined || !accountId) return
    let live = true
    void db()
      .from('wa_template_media_links')
      .select('media_url')
      .eq('account_id', accountId)
      .eq('template', template.elementName)
      .maybeSingle()
      .then(({ data }) => live && setUrl((data as { media_url: string | null } | null)?.media_url ?? ''))
    return () => {
      live = false
    }
  }, [template, accountId, current])

  async function submit() {
    if (!template) return
    const v = url.trim()
    if (!/^https:\/\//i.test(v)) return setFormErr('Paste the file’s https:// link (a direct link to the MP4 / image / PDF).')
    setSaving(true)
    setFormErr(null)
    try {
      await saveMediaLink(accountId, template, v)
      onSaved(template)
    } catch (e) {
      setFormErr((e as Error).message)
    }
    setSaving(false)
  }

  const kind = template ? headerType(template) : ''
  // upload a file to our storage (wa-media, public); its link goes in the box above and is used from Save on
  async function upload(f: File) {
    const max = kind === 'video' ? 16 : 5
    if (kind === 'video' && !/^video\/mp4$/i.test(f.type) && !/\.mp4$/i.test(f.name)) return setFormErr('Pick an MP4 video.')
    if (kind === 'image' && !/^image\/(jpe?g|png)$/i.test(f.type)) return setFormErr('Pick a JPG or PNG image.')
    if (f.size > max * 1024 * 1024) return setFormErr(`The file is ${(f.size / 1024 / 1024).toFixed(1)} MB; WhatsApp takes up to ${max} MB.`)
    setUploading(true)
    setFormErr(null)
    try {
      setUrl(await uploadWaMedia(tenant.id, f))
    } catch (e) {
      setFormErr(`Upload failed: ${(e as Error).message}`)
    }
    setUploading(false)
  }
  const ok = /^https:\/\//i.test(url.trim())
  return (
    <Drawer
      open={!!template}
      onClose={onClose}
      title={template ? `Replace ${kind === 'image' ? 'image' : kind === 'video' ? 'video' : kind}: ${template.elementName}` : ''}
      width={520}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {formErr && <p className="err-text">{formErr}</p>}
            <Button onClick={() => void submit()} disabled={saving || uploading}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </>
      }
    >
      {template && (
        <div className="stack">
          <div>
            <Label htmlFor="wv-url" required>
              {kind === 'video' ? 'Video link (MP4)' : kind === 'image' ? 'Image link (JPG / PNG)' : 'PDF link'}
            </Label>
            <div className="row" style={{ gap: 8, marginBottom: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={uploading || saving}>
                <Upload size={15} /> {uploading ? 'Uploading…' : `${url.trim() ? 'Replace' : 'Upload'} ${kind === 'image' ? 'image' : 'video'}`}
              </Button>
              <span className="muted small">{kind === 'image' ? 'JPG / PNG, up to 5 MB' : 'MP4, up to 16 MB'} · or paste a link below</span>
              <input
                ref={fileRef}
                type="file"
                hidden
                accept={kind === 'image' ? 'image/jpeg,image/png' : 'video/mp4'}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) void upload(f)
                }}
              />
            </div>
            <TextInput id="wv-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={kind === 'image' ? 'https://…/we-are-live.jpg' : 'https://…/sunday-thursday.mp4'} autoFocus />
            <Hint>
              A direct https link to the file (opens the file itself, not a page). Video: MP4, up to 16 MB. Use a new link each time (a changed file at the same link may still show the old one). Every
              workflow message with this template on {accountName} sends it from now on.
            </Hint>
          </div>
          {ok && kind === 'video' && <video key={url.trim()} src={url.trim()} controls style={{ width: '100%', maxHeight: 280, borderRadius: 8, background: '#000' }} />}
          {ok && kind === 'image' && <img src={url.trim()} alt="" style={{ width: '100%', borderRadius: 8 }} />}
          {ok && (
            <a href={url.trim()} target="_blank" rel="noreferrer" className="link-btn small">
              <ExternalLink size={13} /> Open the link
            </a>
          )}
        </div>
      )}
    </Drawer>
  )
}
