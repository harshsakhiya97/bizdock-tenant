import { fetchAll } from '@/lib/fetchAll'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { CheckCircle2, ChevronDown, ChevronRight, CircleAlert, ExternalLink, PlugZap, Plus, ScrollText, Trash2 } from 'lucide-react'
import { WaVendorPicker } from './WaVendorPicker'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Checkbox, Hint, Label, Select, TextInput } from '@/components/Field'
import { ConfirmModal, PageHead } from '@/components/ui'
import { SearchSelect } from '@/components/SearchSelect'
import { errText } from '@/aicalls/api'
import { listMemberOptions } from '@/leads/api'
import type { MemberOption } from '@/leads/types'
import { cn } from '@/lib/cn'
import { ago } from '@/team/time'
import { useTenant } from '@/tenant/useTenant'
import { WaWebhookBox } from './WaWebhookBox'
import { WatiBalance } from './WatiBalance'
import { FormPromptTabs, PromptBox } from './PromptBox'
import { waAccountHook, waHookUrl } from './waLogs'
import { reloadWaAccounts } from '@/whatsapp/accounts'
import { disconnectIntegration, listIntegrations, setConnectionMembers, zoomAccountUsage, saveIntegration, setZoomDefault, type IntegrationRow } from './api'
import { db } from '@/lib/supabase'
import { FlexiFunnelsBox, ensureFlexiHooks } from './FlexiFunnelsBox'
import { listFunnels } from '@/funnels/api'
import type { FunnelRow } from '@/funnels/types'
import { EmailCard } from '@/mail/EmailCard'
import { PROVIDERS, callyzerPrompt, facebookAdsPrompt, flexiPrompt, interaktPrompt, tagmangoPrompt, zoomWebhookPrompt, claudeKeyPrompt, geminiKeyPrompt, hellorixKeyPrompt,googleAdsPrompts, razorpayKeysPrompt, WHATSAPP_VENDORS, watiPrompt, zoomKeysPrompt, type Provider, type WhatsAppVendor } from './providers'
import { Flash } from '@/components/Flash'
import { Modal } from '@/components/Modal'
import { connectZoom, testZoom } from '@/zoom/api'
import { CallyzerConnect } from '@/callyzer/CallyzerConnect'
import { syncCallyzer } from '@/callyzer/api'
import { connectMeta, listAdAccounts, syncMeta, updateAdAccount, type AdAccount } from '@/meta/api'
import { MetaTokenConnect } from '@/meta/MetaTokenConnect'
import { SavedKey } from './SavedKey'
import { AiOrderCard } from './AiOrder'
import { WatchedMeetings } from '@/zoom/WatchedMeetings'
import { ZoomWebhookBox, zoomWebhookUrl } from '@/zoom/ZoomWebhookBox'
import { FundsLine, rechargeStatus } from '@/meta/FundsLine'
import { DrivePicker } from '@/drive/DrivePicker'
import { MembersDrawer } from '@/connections/MembersDrawer'
import { cidText, connectGoogle, listGoogleAccounts, syncGoogle, testGoogle, updateGoogleAccount, type GAccount } from '@/google/api'

/** System Connections: third-party services (WhatsApp, Callyzer, Zoom, voice calls, Perisclaw). */
/** TagMango card: the import's progress, else when it last synced */
function tmStatus(r: IntegrationRow) {
  const s = (r.config as unknown as { sync?: { phase?: string; imported?: boolean; last_done_at?: string; done?: { tx?: number; free?: number }; totals?: { tx?: number; free?: number } } }).sync
  if (!s) return 'Connected · the import starts within a minute'
  const n = (x?: number) => (x ?? 0).toLocaleString('en-IN')
  if (s.phase && s.phase !== 'idle' && !s.imported) {
    if (s.phase === 'free') return `Importing sign-ups… ${n(s.done?.free)} of ${n(s.totals?.free)}`
    return `Importing… ${n(s.done?.tx)} of ${n(s.totals?.tx)} transactions`
  }
  return s.last_done_at ? `Synced ${ago(s.last_done_at)} · every 15 min` : 'Syncing…'
}

export function IntegrationsPage() {
  const tenant = useTenant()
  const { can } = useAuth()
  const [rows, setRows] = useState<IntegrationRow[] | null>(null)
  const [members, setMembers] = useState<MemberOption[]>([])
  const [open, setOpen] = useState<{ p: Provider; row: IntegrationRow | null; vendor?: WhatsAppVendor } | null>(null)
  const [removing, setRemoving] = useState<IntegrationRow | null>(null)
  /** a Zoom account being removed: how many meetings / webinars stay without it (null while counting) */
  const [removeUsage, setRemoveUsage] = useState<{ meetings: number; webinars: number } | null>(null)
  useEffect(() => {
    setRemoveUsage(null)
    if (removing?.provider !== 'zoom') return
    let live = true
    zoomAccountUsage(removing.id).then((u) => live && setRemoveUsage(u), () => live && setRemoveUsage({ meetings: 0, webinars: 0 }))
    return () => {
      live = false
    }
  }, [removing])
  // Connect Callyzer side panel (reconnect: Settings, change the key)
  const [czOpen, setCzOpen] = useState<{ reconnect: boolean; row: IntegrationRow | null; addNew?: boolean } | null>(null)
  const [czBusy, setCzBusy] = useState(false)
  // TagMango: sync now (every TagMango account of the workspace)
  const [tmBusy, setTmBusy] = useState(false)
  async function tmSync() {
    setTmBusy(true)
    try {
      const { data, error: e } = await db().functions.invoke('tagmango', { body: { action: 'sync', tenant_id: tenant.id } })
      const why = data?.error ?? (e ? await errText(e) : null)
      if (why) setNotice({ error: why })
      else setNotice({ ok: data?.busy ? 'TagMango is already syncing; it carries on by itself.' : 'Synced with TagMango. New customers, enquiries and purchases are in.' })
      load()
    } finally {
      setTmBusy(false)
    }
  }
  async function czSync() {
    setCzBusy(true)
    try {
      await syncCallyzer(tenant.id)
      setNotice({ ok: 'Checking Callyzer for new calls. They appear on leads in a minute.' })
      window.setTimeout(load, 15000)
    } catch (e) {
      setNotice({ error: (e as Error).message })
    } finally {
      setCzBusy(false)
    }
  }
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})
  // what BizDock (admin) allows this workspace: { whatsapp: { allowed, provider } }
  const [allow, setAllow] = useState<({ whatsapp?: { allowed: boolean; provider: WhatsAppVendor | null } } & Record<string, { allowed?: boolean } | undefined>) | null>(null)
  useEffect(() => {
    void db()
      .from('tenants')
      .select('connections')
      .eq('id', tenant.id)
      .maybeSingle()
      .then(({ data }) => setAllow((data?.connections as typeof allow) ?? {}))
  }, [tenant.id])
  const waAllowed = !!allow?.whatsapp?.allowed
  /** WhatsApp: the keys of one provider (WATI / Interakt), picked when an account is added */
  // adding a WATI / HelloRix account: no number field (read from the provider after connecting; editable in Change key)
  const waProvider = (p: Provider, vendor: WhatsAppVendor, adding = false): Provider => ({
    ...p,
    name: `WhatsApp · ${WHATSAPP_VENDORS[vendor]?.label ?? vendor}`,
    fields: (WHATSAPP_VENDORS[vendor]?.fields ?? []).filter((f) => !(adding && vendor !== 'interakt' && f.key === 'business_number')),
  })
  const effective = (p: Provider): Provider => p
  const blocked = (p: Provider) => !allow?.[p.id]?.allowed || (p.id === 'whatsapp' && !waAllowed)
  // WhatsApp → Connect: pick the provider first (WATI, Interakt, HelloRix soon)
  const [waPick, setWaPick] = useState(false)
  // only what BizDock has turned on for this workspace (plus anything still saved, so it can be disconnected)
  const visible = allow ? PROVIDERS.filter((p) => !blocked(p) || (rows ?? []).some((r) => r.provider === p.id)) : []

  // Facebook Ads: the ad accounts of each Facebook connection
  const [adAll, setAdAccounts] = useState<AdAccount[]>([])
  // Google Ads: the ad accounts found with the saved keys
  const [gAll, setGAccounts] = useState<GAccount[]>([])
  const [gBusy, setGBusy] = useState(false)
  // Gemini AI: this month's tokens (BizDock's own AI calls)
  const [aiUse, setAiUse] = useState<{ model: string; calls: number; input: number; output: number }[]>([])
  // AI Calling: this month's calls and their cost (HelloRix's price of each call)
  const [hxMonth, setHxMonth] = useState<{ calls: number; answered: number; cost: number; all: number } | null>(null)
  // a card's accounts: a one-line summary on the card, the full list in a modal
  const [listFor, setListFor] = useState<string | null>(null)
  // WhatsApp → View accounts: a WATI / HelloRix account without a number gets it from the provider (once per visit)
  const [numTried, setNumTried] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (listFor !== 'whatsapp') return
    const missing = (rows ?? []).filter((r) => r.provider === 'whatsapp' && r.is_enabled && ['wati', 'hellorix'].includes(r.config.vendor) && !(r.config.business_number ?? '').trim() && !numTried.has(r.id))
    if (!missing.length) return
    setNumTried((s) => new Set([...s, ...missing.map((r) => r.id)]))
    void Promise.all(missing.map((r) => db().functions.invoke('whatsapp-templates', { body: { action: 'number', tenant_id: tenant.id, account_id: r.id } }))).then((res) => {
      if (res.some((x) => (x.data as { number?: string | null } | null)?.number)) {
        reloadWaAccounts()
        load()
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listFor, rows])
  // Facebook / Google Ads → View accounts: which login groups are open (all start closed)
  const [openLogins, setOpenLogins] = useState<Set<string>>(new Set())
  const toggleLogin = (id: string) =>
    setOpenLogins((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const load = useCallback(() => {
    listIntegrations(tenant.id).then(setRows, (e: Error) => setNotice({ error: e.message }))
    listAdAccounts(tenant.id).then(setAdAccounts, () => setAdAccounts([]))
    listGoogleAccounts(tenant.id).then(setGAccounts, () => setGAccounts([]))
    db()
      .rpc('ai_usage_month', { p_tenant: tenant.id })
      .then(({ data }) => setAiUse((data ?? []) as typeof aiUse))
    const ist = new Date(Date.now() + 330 * 60_000)
    const monthStart = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 330 * 60_000).toISOString()
    // every call, past the 1,000-rows-per-request cap
    void fetchAll(() => db().from('ai_calls').select('id, placed_at, cost, talk_seconds').eq('tenant_id', tenant.id).order('id') as never)
      .then((data) => ({ data }), () => ({ data: [] }))
      .then(({ data }) => {
        const rows = (data ?? []) as { placed_at: string; cost: number | null; talk_seconds: number | null }[]
        const m = rows.filter((x) => x.placed_at >= monthStart)
        setHxMonth({ calls: m.length, answered: m.filter((x) => Number(x.talk_seconds) > 0).length, cost: m.reduce((t, x) => t + Number(x.cost ?? 0), 0), all: rows.reduce((t, x) => t + Number(x.cost ?? 0), 0) })
      })
  }, [tenant.id])
  useEffect(load, [load])
  useEffect(() => {
    void listMemberOptions(tenant.id).then(setMembers)
  }, [tenant.id])

  // a card's main account: the one connected first (more accounts: Add account → each with its own name)
  const byProvider = new Map<string, IntegrationRow>()
  for (const r of [...(rows ?? [])].sort((a, b) => String(a.connected_at ?? '').localeCompare(String(b.connected_at ?? '')))) if (!byProvider.has(r.provider)) byProvider.set(r.provider, r)
  const allOf = (id: string) => (rows ?? []).filter((r) => r.provider === id)
  // ad accounts of a login that was disconnected aren't shown any more (their numbers stay in the reports)
  const adAccounts = adAll.filter((x) => allOf('facebook_ads').some((l) => l.id === x.integration_id))
  const gAccounts = gAll.filter((x) => allOf('google_ads').some((l) => l.id === x.integration_id))
  const connected = new Set((rows ?? []).filter((r) => r.is_enabled && r.status === 'connected').map((r) => r.provider)).size

  // Connect with Zoom: the popup is open (Cancel stops waiting)
  const [zoomWait, setZoomWait] = useState<{ cancel: () => void } | null>(null)
  function connect(integrationId?: string) {
    try {
      const c = connectZoom(tenant.id, integrationId)
      setZoomWait({ cancel: c.cancel })
      c.done
        .then((r) => setNotice(r.ok ? { ok: r.message } : r.message === 'Cancelled.' ? {} : { error: r.message }))
        .catch((e: Error) => setNotice({ error: e.message }))
        .finally(() => {
          setZoomWait(null)
          load()
        })
    } catch (e) {
      setNotice({ error: (e as Error).message })
    }
  }
  // a business Drive limited to some team members
  const [accessFor, setAccessFor] = useState<IntegrationRow | null>(null)
  // Connect Google Drive: the popup is open (Cancel stops waiting)
  const [dWait, setDWait] = useState<{ cancel: () => void } | null>(null)
  function connectD(integrationId?: string) {
    try {
      const c = connectGoogle(tenant.id, 'drive', integrationId)
      setDWait({ cancel: c.cancel })
      c.done
        .then((r) => setNotice(r.ok ? { ok: r.message } : r.message === 'Cancelled.' ? {} : { error: r.message }))
        .catch((e: Error) => setNotice({ error: e.message }))
        .finally(() => {
          setDWait(null)
          load()
        })
    } catch (e) {
      setNotice({ error: (e as Error).message })
    }
  }
  // Connect Google Ads: the popup is open (Cancel stops waiting)
  const [gWait, setGWait] = useState<{ cancel: () => void } | null>(null)
  /** Connect Google Ads: a new Google login, or (integrationId) Change accounts / Reconnect of one already connected */
  function connectG(integrationId?: string) {
    try {
      const c = connectGoogle(tenant.id, 'ads', integrationId)
      setGWait({ cancel: c.cancel })
      c.done
        .then((r) => setNotice(r.ok ? { ok: r.message } : r.message === 'Cancelled.' ? {} : { error: r.message }))
        .catch((e: Error) => setNotice({ error: e.message }))
        .finally(() => {
          setGWait(null)
          load()
          window.setTimeout(load, 20000)
        })
    } catch (e) {
      setNotice({ error: (e as Error).message })
    }
  }
  // Continue with Facebook: the popup is open (Cancel stops waiting)
  const [metaWait, setMetaWait] = useState<{ cancel: () => void } | null>(null)
  const [metaBusy, setMetaBusy] = useState(false)
  // Add with keys (a system user's token)
  const [metaToken, setMetaToken] = useState<{ row: IntegrationRow | null } | null>(null)
  function connectFb(integrationId?: string) {
    try {
      const c = connectMeta(tenant.id, integrationId)
      setMetaWait({ cancel: c.cancel })
      c.done
        .then((r) => setNotice(r.ok ? { ok: `${r.message} Its numbers are being brought in.` } : r.message === 'Cancelled.' ? {} : { error: r.message }))
        .catch((e: Error) => setNotice({ error: e.message }))
        .finally(() => {
          setMetaWait(null)
          load()
        })
    } catch (e) {
      setNotice({ error: (e as Error).message })
    }
  }
  async function fbSync() {
    setMetaBusy(true)
    try {
      await syncMeta(tenant.id)
      setNotice({ ok: 'Bringing in the latest numbers from Facebook. They show in a minute.' })
      window.setTimeout(load, 20000)
    } catch (e) {
      setNotice({ error: (e as Error).message })
    } finally {
      setMetaBusy(false)
    }
  }
  async function gSync() {
    setGBusy(true)
    try {
      await syncGoogle(tenant.id)
      setNotice({ ok: 'Bringing in the latest numbers from Google Ads. They show in a minute.' })
      window.setTimeout(load, 20000)
    } catch (e) {
      setNotice({ error: (e as Error).message })
    } finally {
      setGBusy(false)
    }
  }
  async function toggleGAccount(a: GAccount) {
    try {
      await updateGoogleAccount(a.id, { is_enabled: !a.is_enabled })
      load()
    } catch (e) {
      setNotice({ error: (e as Error).message })
    }
  }
  async function toggleAdAccount(a: AdAccount) {
    try {
      await updateAdAccount(a.id, { is_enabled: !a.is_enabled })
      load()
    } catch (e) {
      setNotice({ error: (e as Error).message })
    }
  }

  // Add with keys (a Zoom Server-to-Server app): only its three keys; recording on, default when it's the first
  const zoomKeys = (p: Provider): Provider => ({ ...p, fields: p.fields.filter((f) => ['account_id', 'client_id', 'client_secret', 'webhook_secret'].includes(f.key)) })
  // Settings of a Zoom account: its keys (a Server-to-Server app) and the host key; connected with Zoom: just the host key
  const zoomSettings = (p: Provider, oauth: boolean): Provider => ({ ...p, fields: p.fields.filter((f) => (oauth ? [] : ['account_id', 'client_id', 'client_secret', 'webhook_secret']).concat('host_key', 'drive_id').includes(f.key)) })

  // the Zoom account picked first for new meetings and workflow steps (only one)
  async function makeDefault(r: IntegrationRow) {
    try {
      await setZoomDefault(allOf('zoom'), r.id)
      setNotice({ ok: `${r.label} is now the default Zoom account.` })
      load()
    } catch (e) {
      setNotice({ error: (e as Error).message })
    }
  }

  // the WhatsApp account picked first everywhere (only one)
  async function makeWaDefault(r: IntegrationRow) {
    try {
      await setZoomDefault(allOf('whatsapp'), r.id)
      setNotice({ ok: `${r.label} is now the default WhatsApp account.` })
      reloadWaAccounts()
      load()
    } catch (e) {
      setNotice({ error: (e as Error).message })
    }
  }

  return (
    <>
      <PageHead
        title="System Connections"
        subtitle={`Connect the third-party services BizDock works with. ${rows && allow ? `${connected} of ${visible.length} connected.` : ''}`}
      />
      {notice.error && <div className="alert alert-error">{notice.error}</div>}
      <Flash msg={notice.ok} dep={notice} />

      {allow && !visible.length && <div className="empty">No connections are turned on for your workspace yet. Ask BizDock to enable the ones you need.</div>}
      <div className="int-grid">
        {allow && <EmailCard onNotice={setNotice} />}
        {visible.map((p) => {
          const r = p.multiple ? undefined : byProvider.get(p.id)
          const accounts = allOf(p.id)
          // more than one account on a one-account card: listed like the multi-account cards
          const many = p.multiple || accounts.length > 1
          const Icon = p.icon
          const off = blocked(p)
          const stale = false
          // this card's sign-in window, while it is open
          const wait =
            p.id === 'zoom' && zoomWait ? { name: 'Zoom', cancel: zoomWait.cancel }
            : p.id === 'facebook_ads' && metaWait ? { name: 'Facebook', cancel: metaWait.cancel }
            : p.id === 'google_drive' && dWait ? { name: 'Google', cancel: dWait.cancel }
            : p.id === 'google_ads' && gWait ? { name: 'Google', cancel: gWait.cancel }
            : null
          const state = off
            ? 'blocked'
            : p.multiple
              ? accounts.some((a) => a.is_enabled && a.status === 'connected')
                ? 'connected'
                : accounts.length
                  ? 'paused'
                  : 'off'
              : stale
                ? 'reconnect'
                : !r
                  ? 'off'
                  : !r.is_enabled
                    ? 'paused'
                    : r.status
          return (
            <section key={p.id} className="card int-card">
              <div className="int-top">
                <div className="int-icon" style={{ ['--c' as string]: p.color }}>
                  <Icon size={20} />
                </div>
                <div className="int-title">
                  <b>{effective(p).name}</b>
                  <span
                    className={cn(
                      'badge',
                      state === 'connected' ? 'badge-success' : state === 'error' || state === 'reconnect' ? 'badge-danger' : state === 'paused' ? 'badge-warning' : 'badge-muted',
                    )}
                  >
                    {many && accounts.length ? `${accounts.length} account${accounts.length === 1 ? '' : 's'}` : ''}
                    {many && accounts.length ? ' · ' : ''}
                    {{ connected: 'Connected', error: 'Error', reconnect: 'Reconnect needed', paused: 'Paused', off: 'Not connected', blocked: 'Not enabled', disconnected: 'Not connected' }[state]}
                  </span>
                </div>
              </div>
              <p className="int-desc">{p.description}</p>
              <div className="int-used">
                <span>Used for</span> {p.usedFor}
              </div>
              {p.id === 'facebook_ads' && adAccounts.length > 0 && (
                <button type="button" className="int-summary" onClick={() => setListFor(p.id)}>
                  <span>
                    <b>
                      {adAccounts.length} ad account{adAccounts.length === 1 ? '' : 's'} connected
                    </b>
                    <span className="int-sum-sub">
                      {adAccounts.filter((x) => x.is_enabled).length} bringing in numbers
                      {adAccounts.some((x) => x.last_error) && <span className="int-summary-err"> · {adAccounts.filter((x) => x.last_error).length} with an error</span>}
                      {adAccounts.some((x) => x.is_enabled && rechargeStatus(x)?.key === 'low') && (
                        <span className="int-summary-err"> · {adAccounts.filter((x) => x.is_enabled && rechargeStatus(x)?.key === 'low').length} need{adAccounts.filter((x) => x.is_enabled && rechargeStatus(x)?.key === 'low').length === 1 ? 's' : ''} recharge</span>
                      )}
                    </span>
                    <SumLines
                      items={adAccounts.map((x) => ({
                        id: x.id,
                        text: `${x.name || x.act_id} · ${x.act_id.replace(/^act_/, '')}`,
                        tag: x.is_enabled && rechargeStatus(x)?.key === 'low' ? 'recharge needed' : !x.is_enabled ? 'off' : null,
                        bad: x.is_enabled && rechargeStatus(x)?.key === 'low',
                      }))}
                    />
                  </span>
                  <span className="int-summary-link">View accounts</span>
                </button>
              )}
              {p.id === 'facebook_ads' && adAccounts.length > 0 && listFor === p.id && (
                <Modal open onClose={() => setListFor(null)} width={680} title={`${p.name} · ${adAccounts.length} ad account${adAccounts.length === 1 ? '' : 's'}`}>
                  {(() => {
                    // same layout as Google Ads: one group per Facebook login, then ad accounts no login reads any more
                    const logins = allOf('facebook_ads')
                    const groups = [
                      ...logins.map((l) => ({ login: l as IntegrationRow | null, list: adAccounts.filter((x) => x.integration_id === l.id) })),
                      { login: null, list: adAccounts.filter((x) => !logins.some((l) => l.id === x.integration_id)) },
                    ].filter((g) => g.login || g.list.length)
                    return groups.map((g) => (
                      <div key={g.login?.id ?? 'none'} className="int-login-group">
                        <div className="int-login-head">
                          <button type="button" className="int-login-toggle" aria-expanded={openLogins.has(g.login?.id ?? 'none')} onClick={() => toggleLogin(g.login?.id ?? 'none')}>
                            {openLogins.has(g.login?.id ?? 'none') ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            <span className="int-login-title">
                            <b>{g.login ? g.login.label || g.login.config.business_name || g.login.config.fb_name || 'Facebook login' : 'Not connected any more (numbers kept)'}</b>
                            <span className="muted small">
                                {g.list.length} ad account{g.list.length === 1 ? '' : 's'}
                                {g.list.length > 0 ? ` · ${g.list.filter((x) => x.is_enabled).length} bringing in numbers` : ''}
                                {g.list.some((x) => x.last_error) ? ` · ${g.list.filter((x) => x.last_error).length} with an error` : ''}
                                {g.login?.config.auth === 'token' ? ' · connected with keys' : ''}
                                {g.login?.status === 'error' && g.login.last_error ? ` · ${g.login.last_error}` : ''}
                            </span>
                            {g.list.some((x) => x.is_enabled && rechargeStatus(x)?.key === 'low') && (
                              <span className="int-funds-badge is-low">{g.list.filter((x) => x.is_enabled && rechargeStatus(x)?.key === 'low').length} need{g.list.filter((x) => x.is_enabled && rechargeStatus(x)?.key === 'low').length === 1 ? 's' : ''} recharge</span>
                            )}
                            </span>
                          </button>
                          {g.login && !off && (
                            <span className="row" style={{ gap: 6 }}>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                disabled={!!metaWait}
                                onClick={() => (g.login!.config.auth === 'token' ? setMetaToken({ row: g.login }) : connectFb(g.login!.id))}
                              >
                                {g.login.config.auth === 'token' ? 'Change key' : g.login.status === 'connected' ? 'Change accounts' : 'Reconnect'}
                              </button>
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRemoving(g.login)}>
                                Disconnect
                              </button>
                            </span>
                          )}
                        </div>
                        {openLogins.has(g.login?.id ?? 'none') && (
                        <div className="int-accounts">
                          {g.list.map((x) => (
                            <div key={x.id} className="int-account">
                              <label className="switch" title={x.is_enabled ? 'Stop bringing in this account’s numbers' : 'Bring in this account’s numbers'}>
                                <input type="checkbox" checked={x.is_enabled} disabled={off} onChange={() => void toggleAdAccount(x)} />
                              </label>
                              <div className="int-account-main">
                                <b>{x.name || x.act_id}</b>
                                {(() => {
                                  const st = rechargeStatus(x)
                                  return st ? <span className={cn('int-funds-badge', `is-${st.key}`)}>{st.label}</span> : null
                                })()}
                                <span className="muted small int-account-sub">
                                  {x.act_id.replace(/^act_/, '')}
                                  <FundsLine a={x} inline />
                                  {x.last_error
                                    ? ` · ${x.last_error}`
                                    : x.last_sync_at
                                      ? ` · numbers ${ago(x.last_sync_at)}`
                                      : x.synced_until
                                        ? ` · bringing in history (up to ${x.synced_until})`
                                        : ' · first pull in a minute'}
                                </span>
                              </div>
                            </div>
                          ))}
                          {!g.list.length && <div className="int-account muted small">No ad accounts from this login.</div>}
                        </div>
                        )}
                      </div>
                    ))
                  })()}
                </Modal>
              )}
              {p.id === 'claude' && r && !off && (() => {
                const use = aiUse.filter((x) => /^claude/i.test(x.model))
                const calls = use.reduce((t, x) => t + Number(x.calls), 0)
                const k = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n))
                return (
                  <div className="int-summary" style={{ cursor: 'default', flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                    <span>
                      Model <b>{r.config.model || '— pick one in Settings'}</b>
                    </span>
                    <span className="muted">
                      This month: {calls} request{calls === 1 ? '' : 's'} · {k(use.reduce((t, x) => t + Number(x.input), 0))} in / {k(use.reduce((t, x) => t + Number(x.output), 0))} out tokens
                    </span>
                    <span className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
                      <a className="link-btn" href="https://console.anthropic.com/usage" target="_blank" rel="noopener noreferrer">
                        Usage on Anthropic <ExternalLink size={12} />
                      </a>
                      <Link className="link-btn" to="/callyzer/logs">
                        Sync transcripts
                      </Link>
                    </span>
                  </div>
                )
              })()}
              {p.id === 'gemini' && r && !off && (() => {
                const gUse = aiUse.filter((x) => !/^claude/i.test(x.model))
                const calls = gUse.reduce((t, x) => t + Number(x.calls), 0)
                const tin = gUse.reduce((t, x) => t + Number(x.input), 0)
                const tout = gUse.reduce((t, x) => t + Number(x.output), 0)
                const k = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n))
                return (
                  <div className="int-summary" style={{ cursor: 'default', flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                    <span>
                      Model <b>{r.config.model || '— pick one in Settings'}</b>
                    </span>
                    <span className="muted">
                      This month: {calls} call{calls === 1 ? '' : 's'} · {k(tin)} in / {k(tout)} out tokens
                    </span>
                    {(() => {
                      const cost = (tin * Number(r.config.price_in || 0) + tout * Number(r.config.price_out || 0)) / 1e6
                      const limit = Number(r.config.monthly_limit || 0)
                      return (
                        <span>
                          This month ≈ <b>₹{cost.toFixed(2)}</b>
                          {limit > 0 ? (
                            <>
                              {' '}
                              of <b>₹{limit.toLocaleString('en-IN')}</b> limit{cost >= limit && <span className="danger-text"> · used up: AI Insights is paused</span>}
                            </>
                          ) : (
                            <span className="muted"> · no monthly limit</span>
                          )}
                          {!r.config.price_in && !r.config.price_out && <span className="muted"> (set the prices in Settings)</span>}
                        </span>
                      )
                    })()}
                    <span className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
                      <a className="link-btn" href="https://aistudio.google.com/usage" target="_blank" rel="noopener noreferrer">
                        AI Studio usage <ExternalLink size={12} />
                      </a>
                      <a className="link-btn" href="https://console.cloud.google.com/billing" target="_blank" rel="noopener noreferrer">
                        Billing / pay <ExternalLink size={12} />
                      </a>
                    </span>
                  </div>
                )
              })()}
              {p.id === 'hellorix' && r && !off && (
                <div className="int-summary" style={{ cursor: 'default', flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                  <span>
                    This month: <b>{hxMonth?.calls ?? 0}</b> call{hxMonth?.calls === 1 ? '' : 's'} · {hxMonth?.answered ?? 0} answered · <b>₹{(hxMonth?.cost ?? 0).toFixed(2)}</b>
                  </span>
                  <span className="muted">
                    All time ₹{(hxMonth?.all ?? 0).toFixed(2)} · calls {r.config.hours_start || '10:00'}–{r.config.hours_end || '19:00'} (India time)
                  </span>
                  {(() => {
                    // the calling numbers linked on the HelloRix account (read when the key was checked)
                    let nums: { id: string; label: string }[] = []
                    try {
                      nums = JSON.parse(r.config.options || '{}').numbers ?? []
                    } catch {
                      nums = []
                    }
                    return (
                      <span className="muted">
                        Calling number{nums.length === 1 ? '' : 's'}: {nums.length ? nums.map((n) => n.label || n.id).join(', ') : 'none linked on HelloRix yet'}
                      </span>
                    )
                  })()}
                  <span className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
                    <a className="link-btn" href="https://app.hellorix.ai" target="_blank" rel="noopener noreferrer">
                      HelloRix wallet / recharge <ExternalLink size={12} />
                    </a>
                  </span>
                </div>
              )}
              {p.id === 'google_ads' && r && gAccounts.filter((x) => !x.is_manager).length > 0 && (() => {
                const ga = gAccounts.filter((x) => !x.is_manager)
                return (
                  <button type="button" className="int-summary" onClick={() => setListFor(p.id)}>
                    <span>
                      <b>
                        {ga.length} ad account{ga.length === 1 ? '' : 's'} connected
                      </b>
                      <span className="int-sum-sub">
                        {ga.filter((x) => x.is_enabled).length} bringing in numbers
                        {ga.some((x) => x.last_error) && <span className="int-summary-err"> · {ga.filter((x) => x.last_error).length} with an error</span>}
                      </span>
                      <SumLines items={ga.map((x) => ({ id: x.id, text: `${x.name || cidText(x.customer_id)} · ${cidText(x.customer_id)}`, tag: !x.is_enabled ? 'off' : null }))} />
                    </span>
                    <span className="int-summary-link">View accounts</span>
                  </button>
                )
              })()}
              {p.id === 'google_ads' && listFor === p.id && (
                <Modal open onClose={() => setListFor(null)} width={680} title={`Google Ads · ${gAccounts.filter((x) => !x.is_manager).length} ad accounts`}>
                  {(() => {
                    // one group per Google login (a workspace can connect several), then ad accounts no login reads any more
                    const logins = allOf('google_ads')
                    const groups = [
                      ...logins.map((l) => ({ login: l as IntegrationRow | null, list: gAccounts.filter((x) => !x.is_manager && x.integration_id === l.id) })),
                      { login: null, list: gAccounts.filter((x) => !x.is_manager && !logins.some((l) => l.id === x.integration_id)) },
                    ].filter((g) => g.login || g.list.length)
                    return groups.map((g) => (
                  <div key={g.login?.id ?? 'none'} className="int-login-group">
                    <div className="int-login-head">
                      <button type="button" className="int-login-toggle" aria-expanded={openLogins.has(g.login?.id ?? 'none')} onClick={() => toggleLogin(g.login?.id ?? 'none')}>
                        {openLogins.has(g.login?.id ?? 'none') ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        <span className="int-login-title">
                        <b>{g.login ? (g.login.config.auth === 'oauth' ? g.login.config.google_email || 'Google login' : 'Connected with keys') : 'Not connected any more (numbers kept)'}</b>
                        <span className="muted small">
                          {g.list.length} ad account{g.list.length === 1 ? '' : 's'}
                          {g.list.length > 0 ? ` · ${g.list.filter((x) => x.is_enabled).length} bringing in numbers` : ''}
                          {g.list.some((x) => x.last_error) ? ` · ${g.list.filter((x) => x.last_error).length} with an error` : ''}
                          {g.login?.status === 'error' && g.login.last_error ? ` · ${g.login.last_error}` : ''}
                        </span>
                        </span>
                      </button>
                      {g.login && !off && (
                        <span className="row" style={{ gap: 6 }}>
                          <button type="button" className="btn btn-outline btn-sm" disabled={!!gWait} onClick={() => connectG(g.login!.id)}>
                            {g.login.config.auth === 'oauth' && g.login.status === 'connected' ? 'Change accounts' : 'Reconnect'}
                          </button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRemoving(g.login)}>
                            Disconnect
                          </button>
                        </span>
                      )}
                    </div>
                  {openLogins.has(g.login?.id ?? 'none') && (
                  <div className="int-accounts">
                    {g.list
                      .map((x) => (
                        <div key={x.id} className="int-account">
                          <label className="switch" title={x.is_enabled ? 'Stop bringing in this account’s numbers' : 'Bring in this account’s numbers'}>
                            <input type="checkbox" checked={x.is_enabled} disabled={off} onChange={() => void toggleGAccount(x)} />
                          </label>
                          <div className="int-account-main">
                            <b>{x.name || cidText(x.customer_id)}</b>
                            <span className="muted small">
                              {cidText(x.customer_id)}
                              {x.currency ? ` · ${x.currency}` : ''}
                              {x.last_error ? ` · ${x.last_error}` : x.last_sync_at ? ` · numbers ${ago(x.last_sync_at)}` : ' · first pull in a minute'}
                            </span>
                          </div>
                        </div>
                      ))}
                    {!g.list.length && <div className="int-account muted small">No ad accounts ticked for this login: press Change accounts.</div>}
                  </div>
                  )}
                  </div>
                    ))
                  })()}
                </Modal>
              )}
              {p.id === 'facebook_ads' && accounts.some((a) => a.status === 'error') && (
                <div className="int-note">A Facebook connection needs attention: open Logs → Connections.</div>
              )}
              {p.id === 'whatsapp' && accounts.length > 0 && (
                <button type="button" className="int-summary" onClick={() => setListFor(p.id)}>
                  <span>
                    <b>
                      {accounts.length} account{accounts.length === 1 ? '' : 's'} connected
                    </b>
                    {(accounts.some((a) => !a.is_enabled) || accounts.some((a) => a.status === 'error')) && (
                      <span className="int-sum-sub int-summary-err">
                        {[accounts.some((a) => !a.is_enabled) ? `${accounts.filter((a) => !a.is_enabled).length} paused` : '', accounts.some((a) => a.status === 'error') ? `${accounts.filter((a) => a.status === 'error').length} need attention` : ''].filter(Boolean).join(' · ')}
                      </span>
                    )}
                    <SumLines
                      items={accounts.map((a) => ({
                        id: a.id,
                        text: [a.label || WHATSAPP_VENDORS[a.config.vendor as WhatsAppVendor]?.label || 'WhatsApp', a.config.business_number && !(a.label ?? '').includes(a.config.business_number) ? a.config.business_number : null]
                          .filter(Boolean)
                          .join(' · '),
                        tag: a.config.is_default === 'Yes' ? 'default' : null,
                      }))}
                    />
                  </span>
                  <span className="int-summary-link">View accounts</span>
                </button>
              )}
              {p.id === 'whatsapp' && accounts.length > 0 && listFor === p.id && (
                <Modal open onClose={() => setListFor(null)} width={720} title={`WhatsApp · ${accounts.length} account${accounts.length === 1 ? '' : 's'}`}>
                  <div className="int-accounts">
                    {accounts.map((a) => (
                      <div key={a.id} className="int-account">
                        {/* the radio picks the default account (picked first in templates, chats, campaigns and workflow steps) */}
                        <label className="int-default" title={a.config.is_default === 'Yes' ? 'Default account' : 'Make this the default account'}>
                          <input type="radio" name="wa-default" checked={a.config.is_default === 'Yes'} disabled={off} onChange={() => void makeWaDefault(a)} />
                        </label>
                        <div className="int-account-main">
                          <b>
                            {a.label || 'WhatsApp'}
                            {a.config.is_default === 'Yes' && <span className="badge badge-muted" style={{ marginLeft: 6 }}>Default</span>}
                            {!a.is_enabled && <span className="badge badge-warning" style={{ marginLeft: 6 }}>Paused</span>}
                          </b>
                          <span className="muted small int-account-sub">
                            {a.config.business_number || 'No number saved'} · {WHATSAPP_VENDORS[a.config.vendor as WhatsAppVendor]?.label ?? a.config.vendor}
                            {a.status === 'error' && a.last_error ? ` · ${a.last_error}` : ''}
                          </span>
                          <span className="small int-account-sub">
                            {a.config.vendor === 'wati' && a.is_enabled ? (
                              <WatiBalance tenantId={tenant.id} accountId={a.id} compact />
                            ) : a.config.vendor === 'interakt' || a.config.vendor === 'hellorix' ? (
                              <span className="wa-bal-inline">
                                <span className="muted">Balance: see {a.config.vendor === 'hellorix' ? 'HelloRix' : 'Interakt'}</span>
                                <a className="link-btn small" href={a.config.vendor === 'hellorix' ? 'https://app.hellorix.ai/' : 'https://app.interakt.ai/'} target="_blank" rel="noreferrer">
                                  Open {a.config.vendor === 'hellorix' ? 'HelloRix' : 'Interakt'} <ExternalLink size={12} />
                                </a>
                              </span>
                            ) : null}
                          </span>
                        </div>
                        <div className="int-account-actions">
                          {!off && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => {
                                setListFor(null)
                                const v = (a.config.vendor || 'wati') as WhatsAppVendor
                                setOpen({ p: waProvider(p, v), row: a, vendor: v })
                              }}
                            >
                              Change key
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                              setListFor(null)
                              setRemoving(a)
                            }}
                          >
                            Disconnect
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </Modal>
              )}
              {many && p.id !== 'facebook_ads' && p.id !== 'whatsapp' && accounts.length > 0 && (
                <button type="button" className="int-summary" onClick={() => setListFor(p.id)}>
                  <span>
                    <b>
                      {accounts.length} {p.multiple ? (p.id === 'zoom' ? 'Zoom' : p.id === 'razorpay' ? 'Razorpay' : p.id === 'google_drive' ? 'Google Drive' : '') : effective(p).name} account{accounts.length === 1 ? '' : 's'} connected
                    </b>
                    {accounts.some((a) => a.status === 'error') && <span className="int-sum-sub int-summary-err">{accounts.filter((a) => a.status === 'error').length} need attention</span>}
                    <SumLines
                      items={accounts.map((a) => ({
                        id: a.id,
                        text: [
                          a.label || (p.id === 'google_drive' ? a.config.google_email : null) || (p.multiple ? 'Account' : `${effective(p).name} (main)`),
                          p.id === 'zoom' ? a.config.zoom_email || a.config.host_email || null : p.id === 'google_drive' && a.label !== a.config.google_email ? a.config.google_email || null : null,
                        ]
                          .filter(Boolean)
                          .join(' · '),
                        tag: p.id === 'zoom' && a.config.is_default === 'Yes' ? 'default' : null,
                        bad: a.status === 'error',
                      }))}
                    />
                  </span>
                  <span className="int-summary-link">View accounts</span>
                </button>
              )}
              {many && p.id !== 'facebook_ads' && p.id !== 'whatsapp' && accounts.length > 0 && listFor === p.id && (
                <Modal open onClose={() => setListFor(null)} width={640} title={`${p.name} · ${accounts.length} account${accounts.length === 1 ? '' : 's'}`}>
                <div className="int-accounts">
                  {accounts.map((a) => (
                    <div key={a.id} className="int-account">
                      {p.id === 'zoom' ? (
                        // Zoom: the radio picks the default account (picked first for new meetings and workflow steps)
                        <label className="int-default" title={a.config.is_default === 'Yes' ? 'Default account' : 'Make this the default account'}>
                          <input type="radio" name="zoom-default" checked={a.config.is_default === 'Yes'} disabled={off} onChange={() => void makeDefault(a)} />
                        </label>
                      ) : null}
                      <div className="int-account-main">
                        <b>
                          {a.label || (p.id === 'razorpay' ? 'Razorpay (no name yet)' : p.multiple ? a.config.ad_account_id : `${effective(p).name} (main)`)}
                          {p.id === 'zoom' && a.config.is_default === 'Yes' && <span className="badge badge-muted" style={{ marginLeft: 6 }}>Default</span>}
                        </b>
                        <span className="muted small">
                          {p.id === 'google_drive'
                            ? `${a.config.google_email || 'Google login'} · ${a.access_members?.length ? `${a.access_members.length} team member${a.access_members.length === 1 ? '' : 's'}` : 'everyone with Drive access'}`
                            : p.id === 'zoom'
                            ? a.config.auth === 'oauth'
                              ? `${a.config.zoom_email || 'Zoom user'} · Connected with Zoom`
                              : a.config.host_email || 'Connected with keys'
                            : p.id === 'razorpay'
                              ? `${String(a.config.key_id ?? '').slice(0, 9)}… · ${a.config.last_sync_at ? `checked ${ago(a.config.last_sync_at)}` : 'first check within 5 minutes'}${String(a.config.auto_capture ?? '').toLowerCase() === 'off' ? '' : ' · auto-capture on'}`
                              : p.multiple
                                ? a.config.ad_account_id
                                : `${a.status === 'connected' ? 'Connected' : a.status}${a.connected_at ? ` ${ago(a.connected_at)}` : ''}${a.id === r?.id ? ' · main account' : ''}`}
                          {a.status === 'error' && a.last_error ? ` · ${a.last_error}` : ''}
                        </span>
                      </div>
                      <div className="int-account-actions">
                      {!off && p.id === 'zoom' && (a.config.auth !== 'oauth' || a.status === 'error') && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={!!zoomWait}
                          title={a.config.auth === 'oauth' ? 'Log in to Zoom again' : 'Replace this account’s keys with Connect with Zoom (same account, its meetings stay linked)'}
                          onClick={() => connect(a.id)}
                        >
                          {a.config.auth === 'oauth' ? 'Reconnect' : 'Connect with Zoom'}
                        </button>
                      )}
                      {!off && p.id === 'google_drive' && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          title="Who can use this Drive"
                          onClick={() => {
                            setListFor(null)
                            setAccessFor(a)
                          }}
                        >
                          Who can use
                        </button>
                      )}
                      {!off && p.id === 'google_drive' && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={!!dWait}
                          title="Log in to Google again"
                          onClick={() => {
                            setListFor(null)
                            connectD(a.id)
                          }}
                        >
                          Reconnect
                        </button>
                      )}
                      {!off && p.id !== 'google_drive' && (
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => {
                          setListFor(null)
                          if (p.id === 'callyzer') return setCzOpen({ reconnect: true, row: a })
                          // a one-account card's extra account keeps its name (asked like a multi-account card)
                          setOpen({ p: p.id === 'zoom' ? zoomSettings(p, a.config.auth === 'oauth') : p.multiple || a.id === r?.id ? effective(p) : { ...effective(p), multiple: true }, row: a })
                        }}>
                          {p.id === 'zoom' && a.config.auth === 'oauth' ? 'Settings' : 'Change key'}
                        </button>
                      )}
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
                        setListFor(null)
                        setRemoving(a)
                      }}>
                        Disconnect
                      </button>
                      </div>
                    </div>
                  ))}
                </div>
                </Modal>
              )}
              {off && allow && <div className="int-note">BizDock has turned {p.name} off for your workspace. Disconnect to remove the saved keys.</div>}
              {r?.status === 'error' && r.last_error && (
                <div className="int-err">
                  <CircleAlert size={14} /> {r.last_error}
                </div>
              )}
              {p.id === 'razorpay' &&
                accounts
                  .filter((a) => a.config.last_capture_error && Date.now() - new Date(a.config.last_capture_error_at ?? 0).getTime() < 7 * 864e5)
                  .map((a) => (
                    <div key={a.id} className="int-err">
                      <CircleAlert size={14} /> {a.label ? `${a.label}: ` : ''}
                      {a.config.last_capture_error} ({ago(a.config.last_capture_error_at ?? null)})
                    </div>
                  ))}
              <div className="int-foot">
                {wait ? (
                  // a sign-in window is open (Google / Zoom / Facebook): the same footer on every card
                  <>
                    <span className="muted small int-wait">
                      <span className="int-spin" aria-hidden /> Waiting for {wait.name}… log in and press Allow in the {wait.name} window
                    </span>
                    <div className="row">
                      <button type="button" className="btn btn-outline btn-sm" onClick={wait.cancel}>
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                <>
                <span className="muted small">
                  {p.id === 'tagmango' && r && !off
                    ? tmStatus(r)
                    : p.id === 'callyzer' && r && !off
                    ? r.config.cursor
                      ? 'Bringing in past calls…'
                      : r.config.last_sync_at
                        ? `Calls checked ${ago(r.config.last_sync_at)} · every 5 min`
                        : 'Connected · first check in a minute'
                    : (p.id === 'gemini' || p.id === 'hellorix' || p.id === 'claude') && r && !off
                    ? r.config.checked_at
                      ? `Key checked ${ago(r.config.checked_at)}`
                      : 'Connected'
                    : p.id === 'razorpay' && r && !off
                    ? r.config.last_sync_at
                      ? `Payments checked ${ago(r.config.last_sync_at)} · every 5 min${String(r.config.auto_capture ?? '').toLowerCase() === 'off' ? '' : ' · auto-capture on'}`
                      : 'Connected · first check within 5 minutes'
                    : p.id === 'google_drive' && !off && r && r.status === 'connected'
                      ? `Connected with Google${r.config.google_email ? ` · ${r.config.google_email}` : ''}`
                    : p.id === 'google_ads' && !off && allOf('google_ads').length > 1
                      ? `${allOf('google_ads').length} Google logins connected · numbers every 3 hours`
                    : p.id === 'google_ads' && !off && r && r.status === 'connected' && r.config.auth === 'oauth'
                      ? `Connected with Google${r.config.google_email ? ` · ${r.config.google_email}` : ''} · numbers every 3 hours`
                    : (p.id === 'facebook_ads' && !off && accounts.length) || (p.id === 'google_ads' && !off && r && r.status === 'connected')
                      ? 'Numbers every 3 hours · last 7 days again every night'
                    : off ? 'Turned off by BizDock' : p.multiple ? (accounts.length ? (p.id === 'zoom' ? 'Add as many Zoom accounts as you use' : p.id === 'whatsapp' ? 'Add as many WhatsApp numbers as you use (WATI, Interakt or HelloRix)' : p.id === 'google_drive' ? 'Add as many Google Drives as you use' : p.id === 'razorpay' ? 'Payments checked every 5 min · add as many accounts as you use' : 'Add as many ad accounts as you run') : 'Not set up yet') : r ? `Connected ${ago(r.connected_at)}${r.connected_by ? ` by ${members.find((m) => m.id === r.connected_by)?.name ?? 'someone'}` : ''}` : 'Not set up yet'}
                </span>
                <div className="row">
                  {p.id === 'zoom' && !off && (
                    <button type="button" className="btn btn-outline btn-sm" title="With a Server-to-Server app made in that Zoom account" onClick={() => setOpen({ p: zoomKeys(p), row: null })}>
                      Add with keys
                    </button>
                  )}
                  {p.id === 'zoom' && !off && (
                    <button type="button" className="btn btn-sm btn-primary" disabled={!!zoomWait} onClick={() => connect()}>
                      <PlugZap size={14} /> {zoomWait ? 'Waiting for Zoom…' : 'Connect with Zoom'}
                    </button>
                  )}
                  {p.id === 'facebook_ads' && !off && accounts.length > 0 && (
                    <button type="button" className="btn btn-outline btn-sm" disabled={metaBusy} onClick={() => void fbSync()}>
                      {metaBusy ? 'Starting…' : 'Sync now'}
                    </button>
                  )}
                  {p.id === 'facebook_ads' && !off && accounts.length > 0 && (
                    <Link to="/integrations/facebook-ads/logs" className="btn btn-outline btn-sm">
                      <ScrollText size={14} /> Logs
                    </Link>
                  )}
                  {p.id === 'facebook_ads' && !off && (
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setMetaToken({ row: null })}>
                      Add with keys
                    </button>
                  )}
                  {p.id === 'facebook_ads' && !off && (
                    <button type="button" className="btn btn-sm btn-primary" disabled={!!metaWait} onClick={() => connectFb()}>
                      <PlugZap size={14} /> {metaWait ? 'Waiting for Facebook…' : 'Continue with Facebook'}
                    </button>
                  )}
                  {p.multiple && p.id !== 'zoom' && p.id !== 'facebook_ads' && p.id !== 'google_drive' && !off && (
                    <button type="button" className={cn('btn btn-sm', accounts.length ? 'btn-outline' : 'btn-primary')} onClick={() => (p.id === 'whatsapp' ? setWaPick(true) : setOpen({ p, row: null }))}>
                      <PlugZap size={14} /> {accounts.length ? 'Add account' : 'Connect'}
                    </button>
                  )}
                  {p.id === 'google_ads' && !off && r && gAccounts.length > 0 && (
                    <button type="button" className="btn btn-outline btn-sm" disabled={gBusy} onClick={() => void gSync()}>
                      {gBusy ? 'Starting…' : 'Sync now'}
                    </button>
                  )}
                  {p.id === 'google_ads' && !off && r && gAccounts.length > 0 && (
                    <Link to="/integrations/google-ads/logs" className="btn btn-outline btn-sm">
                      <ScrollText size={14} /> Logs
                    </Link>
                  )}
                  {p.id === 'tagmango' && !off && r && (
                    <button type="button" className="btn btn-outline btn-sm" disabled={tmBusy || !r.is_enabled} onClick={() => void tmSync()}>
                      {tmBusy ? 'Syncing…' : 'Sync now'}
                    </button>
                  )}
                  {p.id === 'tagmango' && !off && r && (
                    <Link to="/integrations/tagmango/logs" className="btn btn-outline btn-sm">
                      <ScrollText size={14} /> Logs
                    </Link>
                  )}
                  {p.id === 'callyzer' && !off && r && (
                    <button type="button" className="btn btn-outline btn-sm" disabled={czBusy || !r.is_enabled} onClick={() => void czSync()}>
                      {czBusy ? 'Checking…' : 'Sync now'}
                    </button>
                  )}
                  {r && !many && !(p.id === 'google_ads' && gAccounts.some((x) => !x.is_manager)) && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRemoving(r)}>
                      Disconnect
                    </button>
                  )}
                  {r && !p.multiple && !off && !stale && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      title={`Connect another ${effective(p).name} account`}
                      onClick={() => (p.id === 'callyzer' ? setCzOpen({ reconnect: false, row: null, addNew: true }) : setOpen({ p: { ...effective(p), multiple: true }, row: null }))}
                    >
                      <Plus size={14} /> Add account
                    </button>
                  )}
                  {p.id === 'callyzer' && !off && (
                    <button type="button" className={cn('btn btn-sm', r ? 'btn-outline' : 'btn-primary')} onClick={() => setCzOpen({ reconnect: !!r, row: r ?? null })}>
                      {r ? 'Settings' : (
                        <>
                          <PlugZap size={14} /> Connect
                        </>
                      )}
                    </button>
                  )}
                  {/* Google Ads: keys (Settings) only for a connection made with keys; Connect Google Ads below */}
                  {!off && !p.multiple && p.id !== 'callyzer' && p.id !== 'google_drive' && !(p.id === 'google_ads' && r?.config.auth === 'oauth') && (
                  <button type="button" className={cn('btn btn-sm', (r && !stale) || p.id === 'google_ads' ? 'btn-outline' : 'btn-primary')} onClick={() => setOpen({ p: effective(p), row: r ?? null })}>
                    {r && !stale ? 'Settings' : (
                      <>
                        <PlugZap size={14} /> {p.id === 'razorpay' || p.id === 'google_ads' || p.id === 'gemini' || p.id === 'hellorix' || p.id === 'claude' ? 'Add with keys' : 'Connect'}
                      </>
                    )}
                  </button>
                  )}
                  {p.id === 'google_drive' && !off && dWait && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={dWait.cancel}>
                      Cancel
                    </button>
                  )}
                  {p.id === 'google_drive' && !off && (
                    <button type="button" className="btn btn-sm btn-primary" disabled={!!dWait} onClick={() => connectD()}>
                      <PlugZap size={14} /> {dWait ? 'Waiting for Google…' : accounts.length ? 'Connect another Drive' : 'Connect Google Drive'}
                    </button>
                  )}
                  {p.id === 'google_ads' && !off && gWait && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={gWait.cancel}>
                      Cancel
                    </button>
                  )}
                  {/* one Google login: only Reconnect (or switching a keys connection over) here; Change accounts is per login in View accounts */}
                  {p.id === 'google_ads' && !off && r && allOf('google_ads').length === 1 && !(r.config.auth === 'oauth' && r.status === 'connected') && (
                    <button
                      type="button"
                      className={cn('btn btn-sm', r.config.auth === 'oauth' && r.status === 'connected' ? 'btn-outline' : 'btn-primary')}
                      disabled={!!gWait}
                      title={r.config.auth !== 'oauth' ? 'Switch to Connect Google Ads (the same accounts, their numbers stay)' : 'Tick or untick this Google login’s ad accounts'}
                      onClick={() => connectG(r.config.auth === 'oauth' ? r.id : undefined)}
                    >
                      {r.config.auth !== 'oauth' && <PlugZap size={14} />}{' '}
                      {gWait ? 'Waiting for Google…' : r.config.auth === 'oauth' ? (r.status === 'connected' ? 'Change accounts' : 'Reconnect') : 'Connect Google Ads'}
                    </button>
                  )}
                  {/* another Google login (ad accounts only another Gmail can see) */}
                  {p.id === 'google_ads' && !off && (!r || r.config.auth === 'oauth') && (
                    <button type="button" className="btn btn-sm btn-primary" disabled={!!gWait} onClick={() => connectG()}>
                      <PlugZap size={14} /> {gWait ? 'Waiting for Google…' : r ? 'Connect another Google login' : 'Connect Google Ads'}
                    </button>
                  )}
                </div>
                </>
                )}
              </div>
            </section>
          )
        })}
        {allow && (byProvider.get('gemini') || byProvider.get('claude')) && (
          <AiOrderCard conns={{ gemini: byProvider.get('gemini'), claude: byProvider.get('claude') }} canEdit={can('settings', 'edit')} />
        )}
      </div>
      <Hint>Keys are visible only to people with “Settings & integrations” access. Sending messages and calls through these services is switched on module by module as each integration is built.</Hint>

      {open && (
        <ConnectDrawer
          provider={open.p}
          existing={open.row}
          replaceId={open.p.multiple ? null : (open.row?.id ?? null)}
          vendor={open.p.id === 'whatsapp' ? (open.vendor ?? null) : null}
          zoomCount={open.p.id === 'whatsapp' ? allOf('whatsapp').length : allOf('zoom').length}
          onClose={() => setOpen(null)}
          onSaved={(msg) => {
            setOpen(null)
            setNotice({ ok: msg })
            reloadWaAccounts()
            load()
          }}
        />
      )}
      {waPick && (
        <WaVendorPicker
          onClose={() => setWaPick(false)}
          onPick={(v) => {
            setWaPick(false)
            const p = PROVIDERS.find((x) => x.id === 'whatsapp')!
            setOpen({ p: waProvider(p, v, true), row: null, vendor: v })
          }}
        />
      )}
      {czOpen && (
        <CallyzerConnect
          reconnect={czOpen.reconnect}
          row={czOpen.row}
          addNew={czOpen.addNew}
          onClose={() => setCzOpen(null)}
          onDone={(msg) => {
            setCzOpen(null)
            setNotice({ ok: msg })
            load()
            window.setTimeout(load, 20000)
          }}
        />
      )}
      {metaToken && (
        <MetaTokenConnect
          integrationId={metaToken.row?.id ?? null}
          label={metaToken.row?.label}
          saved={metaToken.row?.config.access_token}
          onClose={() => setMetaToken(null)}
          onDone={(msg) => {
            setMetaToken(null)
            setNotice({ ok: msg })
            load()
            window.setTimeout(load, 20000)
          }}
        />
      )}
      <MembersDrawer
        open={!!accessFor}
        title={`Who can use ${accessFor?.label ?? 'this Drive'}`}
        members={members}
        value={accessFor?.access_members ?? []}
        onClose={() => setAccessFor(null)}
        onSave={async (ids) => {
          await setConnectionMembers(accessFor!.id, ids)
          setNotice({ ok: ids.length ? `Only ${ids.length} team member${ids.length === 1 ? '' : 's'} can use it now.` : 'Everyone with Drive access can use it now.' })
          load()
        }}
      />
      {removing && (
        <ConfirmModal
          open
          title={`Disconnect ${removing.label || PROVIDERS.find((p) => p.id === removing.provider)?.name}?`}
          message={
            removing.provider === 'facebook_ads'
              ? 'BizDock stops bringing in this Facebook login’s ad numbers. The numbers already brought in, and the funnels’ campaign links, stay.'
              : removing.provider === 'zoom'
                ? removeUsage === null
                  ? 'Checking this account’s meetings…'
                  : removeUsage.meetings + removeUsage.webinars === 0
                    ? 'This Zoom account has no meetings or webinars in BizDock. Its login is removed from BizDock.'
                    : `Only the account is removed. Its ${[
                        removeUsage.meetings ? `${removeUsage.meetings} meeting${removeUsage.meetings === 1 ? '' : 's'}` : '',
                        removeUsage.webinars ? `${removeUsage.webinars} webinar${removeUsage.webinars === 1 ? '' : 's'}` : '',
                      ].filter(Boolean).join(' and ')} stay in BizDock, but are no longer linked to this Zoom account: their attendance and recordings stop updating, and they can’t be changed on Zoom from BizDock.`
                : removing.provider === 'whatsapp'
                  ? `The saved keys of this WhatsApp account are removed. Its messages stay in Chats and History logs.${allOf('whatsapp').length > 1 ? ' Workflows, campaigns and webinar messages set to this account stop sending until another account is picked in them' + (removing.config.is_default === 'Yes' ? '; another account becomes the default.' : '.') : ' Nothing can be sent on WhatsApp until an account is connected again.'}`
                  : 'The saved keys are removed. Anything using this connection stops until it is connected again.'
          }
          confirmLabel="Disconnect"
          danger
          busy={removing.provider === 'zoom' && removeUsage === null}
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            const r = removing
            setRemoving(null)
            try {
              await disconnectIntegration(r.id, r.provider)
              // the default WhatsApp account removed: the next one becomes the default
              if (r.provider === 'whatsapp' && r.config.is_default === 'Yes') {
                const rest = allOf('whatsapp').filter((x) => x.id !== r.id)
                if (rest.length) await setZoomDefault(rest, rest[0].id)
              }
              if (r.provider === 'whatsapp') reloadWaAccounts()
              setNotice({ ok: 'Disconnected.' })
              load()
            } catch (e) {
              setNotice({ error: (e as Error).message })
            }
          }}
        />
      )}
    </>
  )
}

function ConnectDrawer({
  provider,
  existing,
  replaceId,
  vendor,
  zoomCount = 0,
  onClose,
  onSaved,
}: {
  provider: Provider
  existing: IntegrationRow | null
  /** a saved row whose keys no longer fit (WhatsApp provider changed): overwritten */
  replaceId: string | null
  vendor: WhatsAppVendor | null
  /** Zoom accounts already connected (the first one becomes the default) */
  zoomCount?: number
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const tenant = useTenant()
  const { membership } = useAuth()
  // secret fields start empty: left empty = keep the saved value
  // AI Calling: calling hours 10–7, every day
  const HX_DEFAULTS: Record<string, string> = { hours_start: '10:00', hours_end: '19:00', hours_days: '0,1,2,3,4,5,6' }
  // FlexiFunnels: the funnels to send its leads to
  const [ffFunnels, setFfFunnels] = useState<FunnelRow[]>([])
  useEffect(() => {
    if (provider.id === 'flexifunnels') void listFunnels(tenant.id).then(setFfFunnels, () => setFfFunnels([]))
  }, [provider.id, tenant.id])
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      provider.fields.map((f) => [f.key, f.secret ? '' : (existing?.config[f.key] ?? (provider.id === 'hellorix' && HX_DEFAULTS[f.key] !== undefined ? HX_DEFAULTS[f.key] : f.options ? f.options[0] : ''))]),
    ),
  )
  const [label, setLabel] = useState(existing?.label ?? '')
  // a new Zoom account's id, made now so its webhook address can be shown (and put in the prompt) before Connect
  const [newId] = useState(() => crypto.randomUUID())
  const zoomHookId = existing?.id ?? newId
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Zoom: "Delete from Zoom after it is in Drive" — asked in a confirm popup before it is ticked
  const [askZoomDel, setAskZoomDel] = useState(false)
  const zoomDel = 'zoom_delete_after_drive' in values ? values.zoom_delete_after_drive === 'Yes' : existing?.config.zoom_delete_after_drive === 'Yes'
  const Icon = provider.icon

  // Gemini: the models the key can use (the typed key, else the saved one), for the Model dropdown
  const [gModels, setGModels] = useState<{ id: string; name: string }[] | null>(() => {
    try {
      return (provider.id === 'gemini' || provider.id === 'claude') && existing?.config.models ? JSON.parse(existing.config.models) : null
    } catch {
      return null
    }
  })
  const [gModelsMsg, setGModelsMsg] = useState('Enter the API key to list the models')
  const typedKey = provider.id === 'gemini' || provider.id === 'claude' ? (values.api_key ?? '').trim() : ''
  useEffect(() => {
    if (provider.id !== 'gemini' && provider.id !== 'claude') return
    if (!typedKey && !existing) return
    if (typedKey && typedKey.length < 20) return
    let live = true
    setGModelsMsg('Checking the key…')
    const t = window.setTimeout(async () => {
      const { data, error: e } = await db().functions.invoke(provider.id, { body: { action: 'models', ...(typedKey ? { api_key: typedKey } : { id: existing?.id }) } })
      if (!live) return
      const why = data?.error ?? (e ? await errText(e) : null)
      if (why) {
        setGModels(null)
        setGModelsMsg(why)
        return
      }
      const list = (data?.models ?? []) as { id: string; name: string }[]
      setGModels(list)
      setValues((v) => ({ ...v, model: list.some((m) => m.id === v.model) ? v.model : String(data?.default ?? list[0]?.id ?? '') }))
    }, 500)
    return () => {
      live = false
      window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typedKey])

  // AI Calling: the key's caller numbers, voices, personas and templates (the typed key, else the saved one)
  type Opt = { id: string; label: string }
  const [hxOpts, setHxOpts] = useState<{ numbers: Opt[]; voices: Opt[]; personas: Opt[]; templates: Opt[] } | null>(() => {
    try {
      return provider.id === 'hellorix' && existing?.config.options ? JSON.parse(existing.config.options) : null
    } catch {
      return null
    }
  })
  const [hxMsg, setHxMsg] = useState('Enter the API key to load the options')
  const hxKey = provider.id === 'hellorix' ? (values.api_key ?? '').trim() : ''
  useEffect(() => {
    if (provider.id !== 'hellorix') return
    if (!hxKey && !existing) return
    if (hxKey && hxKey.length < 12) return
    let live = true
    setHxMsg('Checking the key…')
    const t = window.setTimeout(async () => {
      const { data, error: e } = await db().functions.invoke('hellorix', { body: { action: 'options', ...(hxKey ? { api_key: hxKey } : { id: existing?.id }) } })
      if (!live) return
      const why = data?.error ?? (e ? await errText(e) : null)
      if (why) {
        setHxOpts(null)
        setHxMsg(why)
        return
      }
      setHxOpts({ numbers: data?.numbers ?? [], voices: data?.voices ?? [], personas: data?.personas ?? [], templates: data?.templates ?? [] })
    }, 500)
    return () => {
      live = false
      window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hxKey])

  async function save() {
    if (provider.multiple && !label.trim()) return setError('Give this account a name.')
    if (provider.id === 'hellorix' && (values.hours_start || '') >= (values.hours_end || '')) return setError('The calling hours must end after they start.')
    if (provider.id === 'hellorix' && !values.hours_days) return setError('Tick at least one calling day.')
    const config: Record<string, string> = existing ? { ...existing.config } : {}
    if (vendor) config.vendor = vendor
    // WhatsApp: a number typed by hand (HelloRix then sends from it) instead of the one read from the provider
    if (provider.id === 'whatsapp' && existing && (values.business_number ?? '').trim() !== (existing.config.business_number ?? '').trim()) config.number_from = ''
    for (const f of provider.fields) {
      const v = values[f.key]?.trim() ?? ''
      if (f.secret && !v && existing?.config[f.key]) continue
      if (f.required && !v) return setError(`${f.label} is required.`)
      config[f.key] = v
    }
    // Zoom: the Drive folder its recordings go to (picked with the Drive)
    if (provider.id === 'zoom' && 'drive_folder_id' in values) {
      config.drive_folder_id = values.drive_folder_id ?? ''
      config.drive_folder_name = values.drive_folder_name ?? ''
    }
    // Zoom: delete the Zoom cloud recording once every file of it is in Drive (only recordings saved to Drive after it was ticked)
    if (provider.id === 'zoom' && 'zoom_delete_after_drive' in values) {
      const on = values.zoom_delete_after_drive === 'Yes' && !!(config.drive_id ?? '')
      if (on && config.zoom_delete_after_drive !== 'Yes') config.zoom_delete_since = new Date().toISOString()
      config.zoom_delete_after_drive = on ? 'Yes' : 'No'
    }
    if (provider.id === 'zoom' && !existing) {
      config.cloud_record = 'Yes'
      config.is_default = zoomCount ? 'No' : 'Yes'
    }
    // WhatsApp: the first account is the default one (zoomCount = WhatsApp accounts here)
    if (provider.id === 'whatsapp' && !existing && !zoomCount) config.is_default = 'Yes'
    setBusy(true)
    try {
      const id = await saveIntegration(tenant.id, membership?.id, existing ?? (replaceId ? ({ id: replaceId } as IntegrationRow) : null), provider.id, config, provider.multiple ? label.trim() : null, provider.id === 'zoom' && !existing && !replaceId ? newId : undefined)
      // FlexiFunnels: make the funnel's two webhooks (opt-ins, purchases) and keep them on the connection
      if (provider.id === 'flexifunnels' && id) {
        const hooks = await ensureFlexiHooks(tenant.id, config.funnel_id, config)
        await saveIntegration(tenant.id, membership?.id, { id } as IntegrationRow, provider.id, { ...config, ...hooks }, provider.multiple ? label.trim() : null)
        onSaved('FlexiFunnels connected. Open it again to copy the two webhook URLs into FlexiFunnels.')
        return
      }
      // TagMango: check the key and address, then the import starts (it carries on by itself every minute)
      if (provider.id === 'tagmango' && id) {
        const { data, error: e } = await db().functions.invoke('tagmango', { body: { action: 'test', id } })
        const why = data?.error ?? (e ? await errText(e) : null)
        onSaved(
          why
            ? `TagMango saved, but it refused: ${why}`
            : `TagMango connected (${data?.courses ?? 'its'} courses found). Customers, enquiries, purchases and courses are coming in now; then it syncs every 15 minutes.`,
        )
        return
      }
      // Razorpay keys: checked straight away
      if (provider.id === 'razorpay' && id) {
        const { data, error: e } = await db().functions.invoke('razorpay', { body: { action: 'test', id } })
        const why = data?.error ?? (e ? await errText(e) : null)
        onSaved(why ? `Razorpay saved, but it refused the keys: ${why}` : 'Razorpay connected. Payments are coming in now: the last 90 days first, then the older history (at least a year within the hour, all of it after that).')
        return
      }
      // Gemini: check the key, list the models (for the Model dropdown), pick a default model
      if (provider.id === 'gemini' && id) {
        const { data, error: e } = await db().functions.invoke('gemini', { body: { action: 'test', id } })
        const why = data?.error ?? (e ? await errText(e) : null)
        onSaved(why ? `Gemini saved, but Google refused the key: ${why}` : `Gemini AI connected · model ${data?.model} (${data?.models} models available; change it in Settings).`)
        return
      }
      // Claude API: check the key, list the models, pick a default model
      if (provider.id === 'claude' && id) {
        const { data, error: e } = await db().functions.invoke('claude', { body: { action: 'test', id } })
        const why = data?.error ?? (e ? await errText(e) : null)
        onSaved(why ? `Claude API saved, but Anthropic refused the key: ${why}` : `Claude API connected · model ${data?.model}. Fix the old transcripts in Callyzer → History logs → Sync transcripts.`)
        return
      }
      // AI Calling: check the key, keep its options and the webhook secret
      if (provider.id === 'hellorix' && id) {
        const { data, error: e } = await db().functions.invoke('hellorix', { body: { action: 'test', id } })
        const why = data?.error ?? (e ? await errText(e) : null)
        onSaved(why ? `AI Calling saved, but HelloRix refused the key: ${why}` : 'AI Calling connected. Make your call scripts in AI Calling → Templates.')
        return
      }
      // Google Ads keys: log in, list the ad accounts, start the first pull
      if (provider.id === 'google_ads' && id) {
        try {
          const g = await testGoogle(id)
          onSaved(`Google Ads connected: ${g.saved} ad account${g.saved === 1 ? '' : 's'} found. The last 90 days come in over the next few minutes.${g.problems.length ? ` Not read: ${g.problems.join('; ')}` : ''}`)
        } catch (e) {
          onSaved(`Google Ads saved, but Google refused: ${(e as Error).message}`)
        }
        return
      }
      // Zoom keys: checked straight away
      if (provider.id === 'zoom' && id) {
        try {
          const u = await testZoom(id)
          onSaved(`${label.trim()} connected to Zoom as ${u.name || u.email}${u.email ? ` (${u.email})` : ''}.`)
        } catch (e) {
          onSaved(`${label.trim()} saved, but Zoom refused the keys: ${(e as Error).message} Fix them with Settings on the account.`)
        }
        return
      }
      // WATI / HelloRix: the account's number, read from the provider when none is saved
      // (also after a new key, unless the number was typed by hand)
      const newKey = provider.fields.some((f) => f.secret && (values[f.key] ?? '').trim())
      if (provider.id === 'whatsapp' && id && (vendor === 'wati' || vendor === 'hellorix') && (!(config.business_number ?? '').trim() || (newKey && config.number_from === 'provider'))) {
        const { data, error: e } = await db().functions.invoke('whatsapp-templates', { body: { action: 'number', tenant_id: tenant.id, account_id: id } })
        const num = (data as { number?: string | null } | null)?.number
        const why = (data as { error?: string } | null)?.error ?? (e ? await errText(e) : null)
        onSaved(
          `${label.trim()} ${existing ? 'saved' : 'connected'}${num ? ` · number ${num}` : ` · its number couldn’t be read${why ? ` (${why})` : ''}: check the key, or type the number in Change key`}.`,
        )
        return
      }
      onSaved(provider.multiple ? (existing ? `${label.trim()} saved.` : `${label.trim()} connected.`) : existing ? `${provider.name} settings saved.` : `${provider.name} connected.`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  // Zoom keys, Razorpay and WATI: the form tab and a Prompt & steps tab (Claude in Chrome)
  // every connection: the form tab and a Prompt & steps tab (Claude in Chrome)
  const tabbed = true
  const [tab, setTab] = useState<'keys' | 'prompt'>('keys')
  const showForm = !tabbed || tab === 'keys'
  const [hookUrl, setHookUrl] = useState<string | null>(null)
  useEffect(() => {
    if (provider.id === 'whatsapp' && vendor === 'wati' && existing) void waAccountHook(existing.id).then((h) => setHookUrl(waHookUrl(h.key)), () => setHookUrl(null))
  }, [provider.id, vendor, existing])
  return (
    <Drawer
      open
      onClose={onClose}
      width={520}
      title={provider.multiple ? (existing ? `${existing.label ?? 'Account'} settings` : `Add ${provider.name}`) : existing ? `${provider.name} settings` : `Connect ${provider.name}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={save} disabled={busy}>
              {busy ? 'Saving…' : existing ? 'Save' : 'Connect'}
            </Button>
          </div>
        </>
      }
    >
      {tabbed && (
        <FormPromptTabs
          tabs={[
            ['keys', 'Keys'],
            ['prompt', 'Prompt & steps'],
          ]}
          value={tab}
          onChange={setTab}
        />
      )}
      <div className="stack">
        {showForm && (
        <div className="int-top">
          <div className="int-icon" style={{ ['--c' as string]: provider.color }}>
            <Icon size={20} />
          </div>
          <div>
            <b>{provider.name}</b>
            <div className="muted small">{provider.description}</div>
          </div>
        </div>
        )}
        {tabbed && tab === 'prompt' && provider.id === 'zoom' && (
          <PromptBox
            title="Let Claude in Chrome make the Zoom app"
            note="Log in at marketplace.zoom.us as the Zoom account’s owner or admin, open Claude in Chrome and paste this. It makes the app with every permission BizDock needs and adds this account’s webhook (so Zoom tells BizDock when a recording is ready). It stops once for you to copy the three keys and the Secret Token into the Keys tab and press Connect; then it validates the webhook."
            text={zoomKeysPrompt(zoomWebhookUrl(zoomHookId))}
          />
        )}
        {tabbed && tab === 'prompt' && provider.id === 'zoom' && existing && existing.config.auth !== 'oauth' && (
          <PromptBox
            title="Already connected: add only the webhook"
            note="For an account connected before, whose app has no webhook yet. On the same Zoom login, open Claude in Chrome and paste this. It stops once for you to copy the Secret Token into the Keys tab → Webhook Secret Token and press Save."
            text={zoomWebhookPrompt(zoomWebhookUrl(existing.id))}
          />
        )}
        {tabbed && tab === 'prompt' && provider.id === 'google_ads' && (
          <>
            <p className="muted small" style={{ margin: 0 }}>
              One BizDock manager (MCC) account reads every client’s Google Ads. Run these four prompts in Claude in Chrome, in order, each on the login it names. Steps 1–3 are per client; step 4 is once.
            </p>
            {googleAdsPrompts().map((g) => (
              <PromptBox key={g.title} title={g.title} note={g.who} text={g.text} />
            ))}
          </>
        )}
        {tab === 'prompt' && provider.id === 'tagmango' && (
          <PromptBox
            title="Let Claude in Chrome find the TagMango details"
            note="Log in to your TagMango dashboard, open Claude in Chrome and paste this. It tells you the dashboard address and where the API key is; you copy the key into the Keys tab yourself."
            text={tagmangoPrompt()}
          />
        )}
        {tab === 'prompt' && provider.id === 'flexifunnels' && (
          <PromptBox
            title="Let Claude in Chrome paste the webhooks in FlexiFunnels"
            note="Connect first (Keys tab) and copy the two webhook URLs. Then log in to FlexiFunnels, open Claude in Chrome, paste this and give it the two URLs when it asks; it adds them to the forms and products you pick."
            text={flexiPrompt()}
          />
        )}
        {tab === 'prompt' && provider.id === 'facebook_ads' && (
          <PromptBox
            title="Let Claude in Chrome get the Facebook keys"
            note="Log in at business.facebook.com as the business admin, open Claude in Chrome and paste this. It finds the IDs and makes the system user token; you copy the token into the Keys tab yourself."
            text={facebookAdsPrompt()}
          />
        )}
        {tab === 'prompt' && provider.id === 'callyzer' && (
          <PromptBox
            title="Let Claude in Chrome open Callyzer’s API key"
            note="Log in to the Callyzer web dashboard as the admin, open Claude in Chrome and paste this. It opens API Config; you copy the key into the Keys tab yourself."
            text={callyzerPrompt()}
          />
        )}
        {tab === 'prompt' && provider.id === 'whatsapp' && vendor === 'interakt' && (
          <>
            <PromptBox
              title="Let Claude in Chrome open Interakt’s secret key"
              note="Log in to Interakt as an admin, open Claude in Chrome and paste this. It opens Developer Setting; you copy the Secret Key into the Keys tab yourself."
              text={interaktPrompt()}
            />
            <div className="int-guide">
              <b>The steps</b>
              <ol>
                <li>Log in to Interakt (app.interakt.ai) as an admin.</li>
                <li>Settings → Developer Setting: copy the Secret Key exactly as shown into the Keys tab, with your WhatsApp business number.</li>
                <li>Press {existing ? 'Save' : 'Connect'} in BizDock.</li>
              </ol>
            </div>
          </>
        )}
        {tabbed && tab === 'prompt' && provider.id === 'gemini' && (
          <PromptBox
            title="Let Claude in Chrome make the Gemini API key"
            note="Log in to Google, open Claude in Chrome and paste this. It opens Google AI Studio, creates the key and tells you the plan (Free / Paid); you copy the key into the Keys tab yourself."
            text={geminiKeyPrompt()}
          />
        )}
        {tabbed && tab === 'prompt' && provider.id === 'claude' && (
          <PromptBox
            title="Let Claude in Chrome make the Claude API key"
            note="Log in at console.anthropic.com as the organisation’s admin, open Claude in Chrome and paste this. It creates the key and tells you the credit balance; you copy the key into the Keys tab yourself."
            text={claudeKeyPrompt()}
          />
        )}
        {tabbed && tab === 'prompt' && provider.id === 'hellorix' && (
          <PromptBox
            title="Let Claude in Chrome make the HelloRix API key"
            note="Log in at app.hellorix.ai as the account’s owner or admin, open Claude in Chrome and paste this. It creates the key and tells you the linked numbers and wallet balance; you copy the key into the Keys tab yourself."
            text={hellorixKeyPrompt()}
          />
        )}
        {tabbed && tab === 'prompt' && provider.id === 'razorpay' && (
          <PromptBox
            title="Let Claude in Chrome open Razorpay’s API keys"
            note="Log in at dashboard.razorpay.com as the account’s owner or admin, open Claude in Chrome and paste this. It opens API keys and generates them; you copy the Key ID and Key Secret into the Keys tab yourself."
            text={razorpayKeysPrompt()}
          />
        )}
        {tabbed && tab === 'prompt' && provider.id === 'whatsapp' && (
          <>
            <PromptBox
              title="Let Claude in Chrome open WATI’s API Docs"
              note={`Log in to WATI as an admin, open Claude in Chrome and paste this. It shows you the API endpoint and access token${hookUrl ? ' and adds BizDock’s webhook' : ''}; you copy the token yourself.`}
              text={watiPrompt(hookUrl)}
            />
            <div className="int-guide">
              <b>The steps</b>
              <ol>
                <li>Log in to WATI (app.wati.io) as an admin.</li>
                <li>Open API Docs: copy the API Endpoint and the Access Token (without “Bearer”) into the Keys tab, with your WhatsApp business number.</li>
                <li>Webhooks → Add Webhook: paste BizDock’s webhook URL (Keys tab, after connecting), Enabled, tick the message events (received, sent, delivered, read, failed). Save.</li>
                <li>Press {existing ? 'Save' : 'Connect'} in BizDock.</li>
              </ol>
            </div>
          </>
        )}
        {(!tabbed || tab === 'prompt') && provider.guide && (
          <div className="int-guide">
            <b>How to get these keys</b>
            <ol>
              {provider.guide.map((g, i) =>
                typeof g === 'string' ? (
                  <li key={i}>{g}</li>
                ) : (
                  <li key={i}>
                    {g.text}
                    <ul className="int-guide-groups">
                      {g.groups.map((grp) => (
                        <li key={grp.label}>
                          <b>{grp.label}</b>
                          <ul>
                            {grp.items.map((it) => (
                              <li key={it}>
                                <code>{it}</code>
                              </li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  </li>
                ),
              )}
            </ol>
          </div>
        )}
        {showForm && tabbed && <Hint>No keys yet? See Prompt &amp; steps.</Hint>}
        {showForm && provider.multiple && (
          <div>
            <Label htmlFor="int-label" required>
              Account name
            </Label>
            <TextInput id="int-label" placeholder={provider.accountHint ?? 'e.g. Studio ads, Webinar ads'} value={label} onChange={(e) => setLabel(e.target.value)} />
            <Hint>Your own name for this account, to tell several apart.</Hint>
          </div>
        )}
        {showForm && provider.fields.map((f) => (
          <div key={f.key}>
            <Label htmlFor={`int-${f.key}`} required={f.required && !(f.secret && existing?.config[f.key])}>
              {f.label}
            </Label>
            {provider.id === 'hellorix' && f.key !== 'api_key' ? (
              <HxField f={f.key} value={values[f.key] ?? ''} opts={hxOpts} msg={hxMsg} onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />
            ) : provider.id === 'flexifunnels' && f.key === 'funnel_id' ? (
              <SearchSelect
                id={`int-${f.key}`}
                value={values[f.key] || null}
                placeholder="Select a funnel"
                searchPlaceholder="Search funnels…"
                options={ffFunnels.map((x) => ({ value: x.id, label: x.name }))}
                onChange={(v) => setValues({ ...values, [f.key]: v ?? '' })}
              />
            ) : (provider.id === 'gemini' || provider.id === 'claude') && f.key === 'model' ? (
              <SearchSelect
                id={`int-${f.key}`}
                value={values[f.key] || null}
                disabled={!gModels?.length}
                placeholder={gModels?.length ? 'Select a model' : gModelsMsg}
                searchPlaceholder="Search models…"
                options={(gModels ?? []).map((m) => ({ value: m.id, label: m.name === m.id ? m.id : `${m.name} (${m.id})` }))}
                onChange={(v) => setValues({ ...values, [f.key]: v ?? '' })}
              />
            ) : provider.id === 'zoom' && f.key === 'drive_id' ? (
              <DrivePicker
                tenantId={tenant.id}
                value={{
                  driveId: values.drive_id ?? '',
                  folderId: 'drive_folder_id' in values ? (values.drive_folder_id ?? '') : (existing?.config.drive_folder_id ?? ''),
                  folderName: 'drive_folder_name' in values ? (values.drive_folder_name ?? '') : (existing?.config.drive_folder_name ?? ''),
                }}
                onChange={(d) => setValues((s) => ({ ...s, drive_id: d.driveId, drive_folder_id: d.folderId, drive_folder_name: d.folderName }))}
              />
            ) : f.options ? (
              <Select id={`int-${f.key}`} value={values[f.key]} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}>
                {f.options.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </Select>
            ) : (
              <>
              {f.secret && existing && <SavedKey integrationId={existing.id} field={f.key} masked={existing.config[f.key]} />}
              <TextInput
                id={`int-${f.key}`}
                type={f.secret ? 'password' : 'text'}
                autoComplete="off"
                placeholder={f.secret && existing?.config[f.key] ? 'Saved — paste a new one to replace it' : f.placeholder}
                value={values[f.key]}
                onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
              />
              </>
            )}
            {f.hint && <Hint>{f.hint}</Hint>}
            {/* a Zoom account with its own app: its webhook address, right under its Secret Token */}
            {provider.id === 'zoom' && f.key === 'webhook_secret' && existing?.config.auth !== 'oauth' && (
              <div style={{ marginTop: 14 }}>
                <ZoomWebhookBox integrationId={zoomHookId} hasSecret={!!existing?.config.webhook_secret} isNew={!existing} />
              </div>
            )}
            {provider.id === 'zoom' && f.key === 'drive_id' && values.drive_id ? (
              <label className="check-row" style={{ marginTop: 10 }}>
                <input
                  type="checkbox"
                  checked={zoomDel}
                  onChange={(e) => (e.target.checked ? setAskZoomDel(true) : setValues((s) => ({ ...s, zoom_delete_after_drive: 'No' })))}
                />
                <span>
                  <b>Delete from Zoom after it is in Drive</b>
                  <span className="muted small" style={{ display: 'block' }}>
                    Once every file of a recording is uploaded to Google Drive, it is moved to Zoom’s trash (Zoom keeps it there 30 days, then deletes it). Only recordings saved to Drive after you tick this; BizDock keeps its own copy, summary and transcript.
                  </span>
                </span>
              </label>
            ) : null}
          </div>
        ))}
        {showForm && existing && provider.id === 'whatsapp' && (vendor === 'wati' || vendor === 'interakt' || vendor === 'hellorix') && <WaWebhookBox accountId={existing.id} vendor={vendor} />}
        {showForm && existing && provider.id === 'flexifunnels' && <FlexiFunnelsBox config={existing.config} />}
        {showForm && existing && provider.id === 'zoom' && <WatchedMeetings integrationId={existing.id} />}
        <ConfirmModal
          open={askZoomDel}
          danger
          icon={Trash2}
          title="Delete recordings from Zoom?"
          message="After each new recording is fully in Google Drive, BizDock moves it to Zoom’s trash. Zoom deletes it for good after 30 days. Recordings already in Drive are not touched."
          confirmLabel="Yes, delete after upload"
          onConfirm={() => {
            setValues((s) => ({ ...s, zoom_delete_after_drive: 'Yes' }))
            setAskZoomDel(false)
          }}
          onCancel={() => setAskZoomDel(false)}
        />
        {showForm && existing && (
          <div className="muted small row" style={{ gap: 6 }}>
            <CheckCircle2 size={14} /> Last updated {ago(existing.updated_at)}
          </div>
        )}
      </div>
    </Drawer>
  )
}

/** System Connections → AI Calling: a setting below the key (dropdowns from the key's account, hours, days, switches) */
function HxField({
  f,
  value,
  opts,
  msg,
  onChange,
}: {
  f: string
  value: string
  opts: { numbers: { id: string; label: string }[]; voices: { id: string; label: string }[]; personas: { id: string; label: string }[]; templates: { id: string; label: string }[] } | null
  msg: string
  onChange: (v: string) => void
}) {
  if (f === 'from_number')
    return (
      <>
        <TextInput id={`int-${f}`} list="hx-numbers" value={value} placeholder="+91XXXXXXXXXX" onChange={(e) => onChange(e.target.value.replace(/[^\d+]/g, ''))} />
        <datalist id="hx-numbers">
          {(opts?.numbers ?? []).map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </datalist>
        {!opts && msg !== 'Enter the API key to load the options' && <Hint>{msg}</Hint>}
      </>
    )
  const list = f === 'voice_id' ? opts?.voices : f === 'persona_id' ? opts?.personas : f === 'default_objective' ? opts?.templates : null
  if (list !== null && list !== undefined)
    return (
      <Select id={`int-${f}`} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{f === 'default_objective' ? '— none —' : f === 'from_number' ? 'Any free line' : 'Account default'}</option>
        {list.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
        {value && !list.some((o) => o.id === value) && <option value={value}>{value}</option>}
      </Select>
    )
  if (f === 'from_number' || f === 'voice_id' || f === 'persona_id' || f === 'default_objective')
    return (
      <Select id={`int-${f}`} value="" disabled>
        <option value="">{msg}</option>
      </Select>
    )
  if (f === 'insights')
    return (
      <SearchSelect
        id={`int-${f}`}
        value={value || 'full'}
        onChange={(v) => onChange(v ?? 'full')}
        options={[
          { value: 'full', label: 'Full: outcome, summary and answers' },
          { value: 'outcome', label: 'Outcome only' },
        ]}
      />
    )
  if (f === 'hours_start' || f === 'hours_end') return <TextInput id={`int-${f}`} type="time" step={900} value={value} onChange={(e) => onChange(e.target.value)} />
  if (f === 'hours_days') {
    const days = value.split(',').filter(Boolean)
    return (
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => {
          const on = days.includes(String(i))
          return (
            <button
              key={d}
              type="button"
              className={cn('btn btn-sm', on ? 'btn-primary' : 'btn-outline')}
              onClick={() => onChange((on ? days.filter((x) => x !== String(i)) : [...days, String(i)]).sort().join(','))}
            >
              {d}
            </button>
          )
        })}
      </div>
    )
  }
  if (f === 'fixed_opening' || f === 'lang_step')
    return (
      <Checkbox
        id={`int-${f}`}
        checked={value !== '0'}
        onChange={(v) => onChange(v ? '1' : '0')}
        label="Added to every template"
        description={
          f === 'fixed_opening'
            ? 'Never “Hello”: starts with “Namaste {name} ji”, the company, why we called and “Kya aapke paas 2 minute hain?”; if busy it asks when to call back.'
            : 'After the opening it asks Hindi or English and goes on in that language; answers are saved in English.'
        }
      />
    )
  return <TextInput id={`int-${f}`} value={value} onChange={(e) => onChange(e.target.value)} />
}


/** a card's accounts, one per line under the count (the first few; the rest in View accounts) */
function SumLines({ items, max = 4 }: { items: { id: string; text: string; tag?: string | null; bad?: boolean }[]; max?: number }) {
  if (!items.length) return null
  return (
    <span className="int-sum-lines">
      {items.slice(0, max).map((x) => (
        <span key={x.id} className={cn('int-sum-line', x.bad && 'int-summary-err')}>
          {x.text}
          {x.tag && <span className={cn('int-sum-tag', x.bad && 'is-bad')}>{x.tag}</span>}
        </span>
      ))}
      {items.length > max && <span className="int-sum-line muted">+{items.length - max} more</span>}
    </span>
  )
}
