import { useCallback, useEffect, useMemo, useState } from 'react'
import { db } from '@/lib/supabase'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Copy, Image as ImageIcon, Plus, RefreshCw, Trash2, Video } from 'lucide-react'
import { Modal } from '@/components/Modal'
import { ConfirmModal, Empty, PageHead, SearchInput } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useAuth } from '@/auth/useAuth'
import { useTenant } from '@/tenant/useTenant'
import { WaBubble } from './WaBubble'
import { deleteWatiTemplate, listWatiTemplates, type WatiTemplate } from './watiApi'
import { Flash } from '@/components/Flash'
import { Select } from '@/components/Field'
import { changeable, headerType, MediaLinkDrawer } from './WaVideosPage'
import { pickWaAccount, useWaAccounts, WaAccountSelect, WA_VENDOR_LABEL } from '@/whatsapp/accounts'

const STATUS: Record<string, { label: string; tone: string }> = {
  APPROVED: { label: 'Approved', tone: 'badge-success' },
  PENDING: { label: 'Pending', tone: 'badge-warning' },
  REJECTED: { label: 'Rejected', tone: 'badge-danger' },
  DRAFT: { label: 'Draft', tone: 'badge-muted' },
  PAUSED: { label: 'Paused', tone: 'badge-warning' },
  DISABLED: { label: 'Disabled', tone: 'badge-muted' },
}
const statusOf = (s: string) => STATUS[(s ?? '').toUpperCase()] ?? { label: s || '—', tone: 'badge-muted' }
const cap = (s: string) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : '')
export const bubbleOf = (t: WatiTemplate) => ({
  headerType: t.header?.typeString ?? t.header?.headerTypeString ?? 'none',
  headerText: t.header?.text ?? null,
  body: t.bodyOriginal || t.body || '',
  footer: t.footer,
  buttons: (t.buttons ?? []).map((b) => ({ type: b.type, text: b.parameter?.text ?? '' })),
})

/** WhatsApp → Templates: the workspace's templates from its WhatsApp provider (WATI). */
export function WaTemplatesPage() {
  const tenant = useTenant()
  const navigate = useNavigate()
  const { can } = useAuth()
  const manage = can('whatsapp', 'templates')
  // Duplicate: the new-template page, filled in from this one
  // the WhatsApp account whose templates are shown (?account=…; none = the default account)
  const [sp, setSp] = useSearchParams()
  const accounts = useWaAccounts()
  const account = pickWaAccount(accounts, sp.get('account'))
  const accountId = account?.id ?? null
  const newLink = `/whatsapp/templates/new${accountId ? `?account=${accountId}` : ''}`
  const duplicate = (t: WatiTemplate) => navigate(newLink, { state: { from: t } })
  const [rows, setRows] = useState<WatiTemplate[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState('APPROVED')
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [open, setOpen] = useState<WatiTemplate | null>(null)
  const [removing, setRemoving] = useState<WatiTemplate | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // Replace image / video: the header link this template sends (same as WhatsApp → Change video)
  const [replacing, setReplacing] = useState<WatiTemplate | null>(null)
  // the image / video / PDF each template sends now (WhatsApp → Change video), shown on its card
  const [media, setMedia] = useState<Map<string, string>>(new Map())
  const loadMedia = useCallback(() => {
    if (!accountId) return setMedia(new Map())
    type M = { template: string; media_url: string | null }
    // the link set in Change video wins; else the one it last went out with (WhatsApp logs)
    void Promise.all([
      db().from('wa_template_media_links').select('template, media_url').eq('account_id', accountId),
      db().rpc('wa_template_last_media', { p_account: accountId }),
      // the template's own approved sample (copied from WATI), by name
      db().from('wa_template_samples').select('template, media_url').eq('tenant_id', tenant.id),
    ]).then(([set, last, sample]) => {
      const m = new Map<string, string>()
      for (const x of [...((sample.data ?? []) as M[]), ...((last.data ?? []) as M[]), ...((set.data ?? []) as M[])]) if (x.media_url) m.set(x.template, x.media_url)
      setMedia(m)
    })
  }, [accountId, tenant.id])
  useEffect(() => loadMedia(), [loadMedia])
  const mediaOf = (t: WatiTemplate) => {
    const own = String(t.header?.link ?? '')
    return media.get(t.elementName) ?? (/^https:\/\//i.test(own) ? own : null)
  }
  const canReplace = (t: WatiTemplate) =>
    ['video', 'image'].includes(headerType(t)) && String(t.status).toUpperCase() === 'APPROVED' && changeable(t, account?.vendor)

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    setRows(null)
    let live = true
    listWatiTemplates(tenant.id, accountId)
      .then(
        (r) => live && setRows(r),
        (e: Error) => {
          if (!live) return
          setError(e.message)
          setRows((r) => r ?? [])
        },
      )
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [tenant.id, accountId])
  useEffect(() => (accounts ? load() : undefined), [load, accounts])

  const cats = useMemo(() => [...new Set((rows ?? []).map((t) => t.category).filter(Boolean))], [rows])
  const base = (rows ?? []).filter(
    (t) => (!cat || t.category === cat) && (!q.trim() || `${t.elementName} ${t.body}`.toLowerCase().includes(q.trim().toLowerCase())),
  )
  const count = (s: string) => base.filter((t) => (t.status ?? '').toUpperCase() === s).length
  const tabs = [
    { id: 'APPROVED', label: 'Approved', n: count('APPROVED') },
    { id: 'PENDING', label: 'Pending', n: count('PENDING') },
    { id: 'REJECTED', label: 'Rejected', n: count('REJECTED') },
    { id: 'all', label: 'All', n: base.length },
  ]
  const shown = base
    .filter((t) => tab === 'all' || (t.status ?? '').toUpperCase() === tab)
    .sort((a, b) => (b.lastModified ?? '').localeCompare(a.lastModified ?? ''))

  return (
    <>
      <PageHead
        title="WhatsApp templates"
        subtitle={`Your templates in ${account ? (WA_VENDOR_LABEL[account.vendor] ?? 'WhatsApp') : 'WATI'}${accounts && accounts.length > 1 ? ' (each WhatsApp account has its own)' : ''}. New templates go to Meta for approval; only approved ones can be sent.`}
        actions={
          <>
            <button type="button" className="btn btn-outline" onClick={() => void load()} disabled={loading}>
              <RefreshCw size={15} className={cn(loading && 'spin')} /> Refresh
            </button>
            {manage && (
              <Link to={newLink} className="btn btn-primary">
                <Plus size={16} /> New template
              </Link>
            )}
          </>
        }
      />
      {error && <div className="alert alert-error">{error}</div>}
      {account?.vendor === 'hellorix' && (
        <div className="alert alert-info">
          New templates made here go to HelloRix and on to WhatsApp for approval (variables become {'{{1}}'}, {'{{2}}'}… in order). Edit or delete them in HelloRix.{' '}
          <a href="https://app.hellorix.ai/" target="_blank" rel="noreferrer">
            Open HelloRix
          </a>
        </div>
      )}
      <Flash msg={notice} />

      <div className="panel">
        <div className="panel-tabs">
          <div className="tabs">
            {tabs.map((t) => (
              <button key={t.id} type="button" className={cn('tab', tab === t.id && 'is-active')} onClick={() => setTab(t.id)}>
                {t.label} <span className="muted small">{t.n}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="panel-filters">
          {accounts && accounts.length > 1 && (
            <div style={{ width: 280 }}>
              <WaAccountSelect compact value={accountId} onChange={(v) => setSp(v ? { account: v } : {}, { replace: true })} />
            </div>
          )}
          <SearchInput placeholder="Template name or text" value={q} onChange={setQ} width={240} />
          <Select className="input input-sm filter-select" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
            <option value="">All categories</option>
            {cats.map((c) => (
              <option key={c} value={c}>
                {cap(c)}
              </option>
            ))}
          </Select>
        </div>
        {!rows ? (
          <div className="empty">Loading templates from WATI…</div>
        ) : !shown.length ? (
          <Empty>{rows.length ? 'No templates here.' : 'No templates yet. Create one with “New template”.'}</Empty>
        ) : (
          <div className="tpl-grid">
            {shown.map((t) => {
              const st = statusOf(t.status)
              return (
                <div
                  key={t.id}
                  role="button"
                  tabIndex={0}
                  className="tpl-card"
                  onClick={() => setOpen(t)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen(t))}
                >
                  <div className="tpl-top">
                    <b>{t.elementName}</b>
                    <span className={cn('badge', st.tone)}>{st.label}</span>
                  </div>
                  <div className="row-between">
                    <span className="muted small">
                      {cap(t.category)} · {t.language?.text ?? t.language?.value ?? '—'}
                    </span>
                    {manage && (
                      <span className="nowrap">
                        {canReplace(t) && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            title={`Change the ${headerType(t)} every message with this template sends`}
                            onClick={(e) => {
                              e.stopPropagation()
                              setReplacing(t)
                            }}
                          >
                            {headerType(t) === 'video' ? <Video size={14} /> : <ImageIcon size={14} />} {headerType(t) === 'video' ? 'Replace Video' : 'Replace Image'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          title="Start a new template from this one"
                          onClick={(e) => {
                            e.stopPropagation()
                            duplicate(t)
                          }}
                        >
                          <Copy size={14} /> Duplicate
                        </button>
                      </span>
                    )}
                  </div>
                  <div className="tpl-preview">
                    <WaBubble {...bubbleOf(t)} mediaUrl={mediaOf(t)} thumb />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <MediaLinkDrawer
        template={replacing}
        accountId={accountId}
        accountName={account?.label || WA_VENDOR_LABEL[account?.vendor ?? ''] || 'this account'}
        fallback={replacing ? mediaOf(replacing) : null}
        onClose={() => setReplacing(null)}
        onSaved={(t) => {
          setNotice(`“${t.elementName}” now sends the new ${headerType(t)}.`)
          setReplacing(null)
          loadMedia()
        }}
      />

      {open && (
        <Modal
          open
          onClose={() => setOpen(null)}
          width={640}
          title={open.elementName}
          footer={
            <>
              {manage ? (
                <button type="button" className="btn btn-ghost" onClick={() => setRemoving(open)}>
                  <Trash2 size={15} /> Delete
                </button>
              ) : (
                <span />
              )}
              <div className="foot-end">
                <button type="button" className="btn btn-outline" onClick={() => setOpen(null)}>
                  Close
                </button>
                {manage && (
                  <button type="button" className="btn btn-primary" onClick={() => duplicate(open)}>
                    <Copy size={15} /> Duplicate
                  </button>
                )}
              </div>
            </>
          }
        >
          <div className="tpl-view">
            <dl className="info-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div>
                <dt>Status</dt>
                <dd>
                  <span className={cn('badge', statusOf(open.status).tone)}>{statusOf(open.status).label}</span>
                </dd>
              </div>
              <div>
                <dt>Category</dt>
                <dd>{cap(open.category)}</dd>
              </div>
              <div>
                <dt>Language</dt>
                <dd>{open.language?.text ?? open.language?.value ?? '—'}</dd>
              </div>
              <div>
                <dt>Last changed</dt>
                <dd>{open.lastModified ? new Date(open.lastModified).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</dd>
              </div>
              {!!open.customParams?.length && (
                <div style={{ gridColumn: 'span 2' }}>
                  <dt>Variables</dt>
                  <dd>{open.customParams.map((p) => `{{${p.paramName}}} e.g. ${p.paramValue}`).join(' · ')}</dd>
                </div>
              )}
            </dl>
            <div className="wa-phone">
              <WaBubble {...bubbleOf(open)} mediaUrl={mediaOf(open)} />
            </div>
          </div>
        </Modal>
      )}
      {removing && (
        <ConfirmModal
          open
          danger
          title={`Delete ${removing.elementName}?`}
          message="It is deleted in WATI and Meta too. Messages already sent are not affected."
          confirmLabel="Delete"
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            const t = removing
            setRemoving(null)
            setOpen(null)
            try {
              await deleteWatiTemplate(tenant.id, t, accountId)
              setNotice(`${t.elementName} deleted.`)
              load()
            } catch (e) {
              setError((e as Error).message)
            }
          }}
        />
      )}
    </>
  )
}
