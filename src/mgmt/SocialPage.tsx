import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, ExternalLink, Link2, Pencil, Plus, RefreshCw, Star, Trash2, TrendingUp, Users, Video, Globe } from 'lucide-react'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Hint, Label, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, PageHead, StatCard } from '@/components/ui'
import { errText } from '@/aicalls/api'
import { APP_BASE } from '@/lib/base'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { AccountDash, AllDash, GoalDrawer, PlatformPills, pageOf, useRecent } from './SocialDash'
import { useAuth } from '@/auth/useAuth'
import { Flash } from '@/components/Flash'
import { Panel } from './parts'

/** Social Media Tracker: the numbers of the workspace's social accounts, read every morning (edge function social-tracker).
 *  Overview (every account) and one page per platform, each with two tabs: Report & analytics, and Accounts (connect / add). */

/** the tracker's pages: side menu, Access Control (social_media.<key>) and which account kinds each one shows */
export const SOCIAL_PAGES: { key: string; label: string; kinds: string[]; wip?: boolean }[] = [
  { key: 'youtube', label: 'YouTube', kinds: ['youtube'] },
  { key: 'instagram', label: 'Instagram', kinds: ['instagram'] },
  { key: 'facebook', label: 'Facebook', kinds: ['facebook'] },
  { key: 'threads', label: 'Threads', kinds: ['threads'] },
  { key: 'linkedin', label: 'LinkedIn', kinds: ['linkedin', 'linkedin_company'] },
  { key: 'telegram', label: 'Telegram', kinds: ['telegram'] },
  { key: 'whatsapp', label: 'WhatsApp Channel', kinds: ['whatsapp'] },
  // Twitter (X): not reliably readable yet (Apify's X tools), so no new accounts for now
  { key: 'x', label: 'Twitter (X)', kinds: ['x'], wip: true },
]
type Setup = { youtube: boolean; facebook: boolean; youtube_key: boolean; apify: boolean }
const TAB_REPORT = 'Report & analytics'
const TAB_ACCOUNTS = 'Accounts'

export const PLATFORMS: Record<string, { label: string; hint: string; unit: string; short: string; color: string; posts?: boolean }> = {
  instagram: { label: 'Instagram', hint: '@username or instagram.com/username', unit: 'followers', short: 'IG', color: '#d62976' },
  youtube: { label: 'YouTube', hint: '@handle or youtube.com/@handle', unit: 'subscribers', short: 'YT', color: '#ff0000' },
  facebook: { label: 'Facebook page', hint: 'facebook.com/pagename', unit: 'followers', short: 'FB', color: '#1877f2' },
  linkedin: { label: 'LinkedIn (person)', hint: 'linkedin.com/in/your-name', unit: 'followers', short: 'in', color: '#0a66c2' },
  linkedin_company: { label: 'LinkedIn (company page)', hint: 'linkedin.com/company/name', unit: 'followers', short: 'in', color: '#0a66c2' },
  x: { label: 'X (Twitter)', hint: '@handle or x.com/handle', unit: 'followers', short: 'X', color: '#111' },
  telegram: { label: 'Telegram channel', hint: 't.me/channelname (public channel)', unit: 'subscribers', short: 'TG', color: '#229ed9' },
  whatsapp: { label: 'WhatsApp channel', hint: 'whatsapp.com/channel/… link', unit: 'followers', short: 'WA', color: '#25d366', posts: false },
  threads: { label: 'Threads', hint: '@username or threads.net/@username', unit: 'followers', short: '@', color: '#333' },
  manual: { label: 'Other (numbers typed in)', hint: 'A name, e.g. Instagram broadcast channel', unit: 'followers', short: '✎', color: '#8a6d3b', posts: false },
}

type Snap = { day: string; followers: number | null; posts: number | null; views: number | null; avg_views: number | null; avg_likes: number | null; eng_rate: number | null; posts_7d: number | null; manual?: boolean; extra?: Record<string, unknown> | null }
export type Acc = {
  id: string
  platform: string
  handle: string
  url: string | null
  label: string | null
  mine: boolean
  main: boolean
  grp: string | null
  status: string
  error: string | null
  synced_at: string | null
  profile: { name?: string; pic?: string; bio?: string }
  source: string | null
  last: Snap | null
  d1: number | null
  d7: number | null
  d30: number | null
  f1: number | null
  f7: number | null
  f30: number | null
  spark: (number | null)[] | null
  last_post_at: string | null
  posts_3d: number | null
  posts_7d_seen: number | null
  months: { m: string; f: number | null }[]
  goal?: number | null
  goal_by?: string | null
}
type Yt = { id: string; channel_id: string; title: string; handle: string; pic: string }
type Fb = { id: string; page_id: string; name: string; username: string | null; pic: string | null; connected_by: string | null; ig_username?: string | null }
type LinkRow = { id: string; token: string; grp: string | null; note: string | null; expires_at: string; uses: number; last_used_at: string | null; revoked: boolean; created_at: string }
type Overview = { today: string; accounts: Acc[]; yt: Yt[]; fb: Fb[]; links: LinkRow[] }

const n = (v: number | null | undefined) => (v == null ? '—' : Number(v).toLocaleString('en-IN'))
export const short = (v: number | null | undefined) => {
  if (v == null) return '—'
  const a = Math.abs(v)
  if (a >= 1e7) return `${(v / 1e7).toFixed(2)} Cr`
  if (a >= 1e5) return `${(v / 1e5).toFixed(a >= 1e6 ? 1 : 2)} L`
  if (a >= 1e3) return `${(v / 1e3).toFixed(1)}K`
  return String(v)
}
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—')
const dayName = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const daysAgo = (iso: string | null) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 86400_000) : null)
export const nameOf = (a: Acc) => a.label || a.profile?.name || a.handle

function Delta({ v, pct }: { v: number | null | undefined; pct?: number | null }) {
  if (v == null) return <span className="muted">—</span>
  const color = v > 0 ? 'var(--success)' : v < 0 ? 'var(--danger)' : 'var(--text-muted)'
  return (
    <span style={{ color, whiteSpace: 'nowrap', fontWeight: 600 }}>
      {v > 0 ? '▲' : v < 0 ? '▼' : '•'} {n(Math.abs(v))}
      {pct != null && <span className="muted small" style={{ fontWeight: 400 }}> {pct >= 0 ? '+' : ''}{pct.toFixed(2)}%</span>}
    </span>
  )
}
function Badge({ p }: { p: string }) {
  const x = PLATFORMS[p]
  return (
    <span title={x?.label} style={{ display: 'inline-grid', placeItems: 'center', minWidth: 24, height: 20, padding: '0 4px', borderRadius: 5, background: x?.color ?? '#555', color: '#fff', fontSize: 10.5, fontWeight: 700 }}>
      {x?.short ?? '?'}
    </span>
  )
}

/** the account's own picture (channel / profile icon); the platform badge when there's none. tag: also a small
 *  platform badge on its corner (Overview, where accounts of every platform are listed together) */
export function AccIcon({ a, size = 26, tag }: { a: Acc; size?: number; tag?: boolean }) {
  // which picture failed to load (another account's picture starts fresh)
  const [broken, setBroken] = useState('')
  const raw = a.profile?.pic || ''
  // a Facebook photo page (older readings) is not an image: the page's own public picture instead
  const pic = /facebook\.com\/(photo|[^?#]*\/photos)/i.test(raw) ? (a.platform === 'facebook' ? `https://graph.facebook.com/${encodeURIComponent(a.handle)}/picture?type=large` : '') : raw
  if (!pic || broken === pic) return <Badge p={a.platform} />
  const x = PLATFORMS[a.platform]
  return (
    <span title={x?.label} style={{ position: 'relative', display: 'inline-block', width: size, height: size, flexShrink: 0 }}>
      <img src={pic} alt="" width={size} height={size} style={{ borderRadius: '50%', objectFit: 'cover', display: 'block' }} referrerPolicy="no-referrer" onError={() => setBroken(pic)} />
      {tag && (
        <span style={{ position: 'absolute', right: -4, bottom: -3, minWidth: 14, height: 12, padding: '0 2px', borderRadius: 3, background: x?.color ?? '#555', color: '#fff', fontSize: 7.5, fontWeight: 700, display: 'grid', placeItems: 'center', boxShadow: '0 0 0 1.5px var(--surface, #fff)' }}>
          {x?.short ?? '?'}
        </span>
      )}
    </span>
  )
}
function Spark({ data, w = 96, h = 26 }: { data: (number | null)[] | null; w?: number; h?: number }) {
  const pts = (data ?? []).filter((x): x is number => x != null)
  if (pts.length < 2) return <span className="muted small">—</span>
  const min = Math.min(...pts)
  const max = Math.max(...pts)
  const span = max - min || 1
  const d = pts.map((v, i) => `${(i / (pts.length - 1)) * w},${h - 2 - ((v - min) / span) * (h - 4)}`).join(' ')
  const up = pts[pts.length - 1] >= pts[0]
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <polyline points={d} fill="none" stroke={up ? 'var(--success)' : 'var(--danger)'} strokeWidth="1.6" />
    </svg>
  )
}
function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg seg-sm" role="radiogroup">
      {options.map(([v, l]) => (
        <button key={String(v)} type="button" role="radio" aria-checked={value === v} className={value === v ? 'is-active' : undefined} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  )
}

/** a call to the edge function: its answer, or the error text */
async function call<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().functions.invoke('social-tracker', { body })
  const why = (data as { error?: string } | null)?.error ?? (error ? await errText(error) : null)
  if (why) throw new Error(why)
  return data as T
}

/** /social and /social/<platform>: the platform tab must be one this person is ticked for */
export function SocialRoute() {
  const { platform } = useParams()
  const { can } = useAuth()
  if (platform && (!SOCIAL_PAGES.some((x) => x.key === platform) || !can('social_media', platform))) return <Navigate to="/social" replace />
  return <SocialPage platform={platform} />
}

export function SocialPage({ platform }: { platform?: string }) {
  const tenant = useTenant()
  const { can } = useAuth()
  const navigate = useNavigate()
  // the platforms as tabs at the top (each its own tick in Access Control)
  // no Overview tick: open the first platform tab this person has
  const noOverview = !platform && !can('social_media', 'overview')
  const firstTab = SOCIAL_PAGES.find((x) => can('social_media', x.key))
  useEffect(() => {
    if (noOverview && firstTab) navigate(`/social/${firstTab.key}`, { replace: true })
  }, [noOverview, firstTab, navigate])
  const page = platform ? SOCIAL_PAGES.find((x) => x.key === platform) ?? null : null
  // the dashboard only (the Manage accounts view has no button any more)
  const [tab] = useState<string>(TAB_REPORT)
  // the account picked on a platform (?acc=…), and the account whose goal is being set
  const [params, setParams] = useSearchParams()
  const accId = params.get('acc')
  const [goalFor, setGoalFor] = useState<Acc | null>(null)
  const [reloads, setReloads] = useState(0)
  const [setup, setSetup] = useState<Setup | null>(null)
  const [data, setData] = useState<Overview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})
  const [adding, setAdding] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [busy, setBusy] = useState('')

  const load = useCallback(() => {
    setReloads((n) => n + 1)
    db()
      .rpc('social_overview', { p_tenant: tenant.id })
      .then(({ data: d, error: e }) => (e ? setError(e.message) : (setData(d as Overview), setError(null))))
  }, [tenant.id])
  useEffect(load, [load])
  const recent = useRecent(tenant.id, reloads)
  useEffect(() => {
    call<Setup>({ action: 'setup', tenant_id: tenant.id }).then(setSetup, () => setSetup(null))
  }, [tenant.id])
  // while anything is being read, look again every 8 seconds
  const reading = (data?.accounts ?? []).some((a) => a.status === 'new' || a.status === 'queued' || a.status === 'running')
  useEffect(() => {
    if (!reading) return
    const t = window.setInterval(load, 8000)
    return () => window.clearInterval(t)
  }, [reading, load])
  // how a Sign in with Google / Continue with Facebook went (the popup's ?yt=… / ?fb=…)
  const showResult = useCallback((q: URLSearchParams) => {
    const yt = q.get('yt')
    const fb = q.get('fb')
    if (yt === 'connected') setNotice({ ok: `YouTube connected: ${q.get('name') ?? ''}. Its exact subscriber count is read from now on.` })
    else if (yt === 'error') setNotice({ error: q.get('msg') ?? 'Could not connect YouTube.' })
    else if (fb === 'ok') setNotice({ ok: `Facebook connected: ${q.get('pages') ?? 0} page(s) and ${q.get('igs') ?? 0} linked Instagram account(s), ${q.get('added') ?? 0} new. Their numbers and post views are read from now on.` })
    else if (fb === 'cancelled') setNotice({ error: 'Facebook connect was cancelled.' })
    else if (fb) setNotice({ error: q.get('msg') ?? 'Could not connect Facebook.' })
    else return
    load()
  }, [load])
  // older links that came back to this page itself
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    if (!q.get('yt') && !q.get('fb')) return
    showResult(q)
    window.history.replaceState(null, '', `${window.location.pathname}${q.get('tab') === 'accounts' ? '?tab=accounts' : ''}`)
  }, [showResult])

  const all = (data?.accounts ?? []).filter((a) => !page || page.kinds.includes(a.platform))
  const groups = useMemo(() => [...new Set(all.map((a) => a.grp).filter((g): g is string => !!g))].sort(), [all])

  // Sign in with Google / Continue with Facebook: in a popup (opened straight from the click, so it isn't blocked),
  // which ends on <app>/social-connect and tells this page how it went
  const connect = async (what: string, body: Record<string, unknown>) => {
    const win = window.open('about:blank', 'bizdock-social', 'width=560,height=760')
    if (!win) return setNotice({ error: 'Your browser blocked the sign-in window: allow pop-ups for this site and try again.' })
    setBusy(what)
    setNotice({})
    let done = false
    const finish = () => {
      done = true
      window.removeEventListener('message', onMsg)
      window.clearInterval(timer)
      setBusy('')
    }
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { source?: string; query?: string } | null
      if (e.origin !== window.location.origin || d?.source !== 'bizdock-social') return
      finish()
      showResult(new URLSearchParams(d.query ?? ''))
    }
    window.addEventListener('message', onMsg)
    // closed without finishing: read the numbers again anyway
    const timer = window.setInterval(() => {
      if (win.closed && !done) {
        finish()
        load()
      }
    }, 800)
    try {
      const r = await call<{ url?: string }>({ ...body, return_to: `${window.location.origin}${APP_BASE.replace(/\/$/, '')}/social-connect` })
      if (!r?.url) throw new Error('Could not start the sign-in.')
      win.location.href = r.url
    } catch (e) {
      finish()
      try {
        win.close()
      } catch {
        // already gone
      }
      setNotice({ error: (e as Error).message })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const act = async (what: string, body: Record<string, unknown>, ok?: string) => {
    if (body.action === 'yt_connect' || body.action === 'fb_connect') return connect(what, body)
    setBusy(what)
    setNotice({})
    try {
      const r = await call<{ url?: string; queued?: number }>(body)
      if (r?.url) {
        window.location.href = r.url
        return
      }
      if (ok) setNotice({ ok: typeof r?.queued === 'number' ? ok.replace('{n}', String(r.queued)) : ok })
      load()
    } catch (e) {
      setNotice({ error: (e as Error).message })
      // the message shows at the top of the page: bring it into view
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
    setBusy('')
  }
  // back from a sign-in: this page's Accounts tab
  const back = `${window.location.href.split('?')[0]}?tab=accounts`
  const open = all.find((a) => a.id === openId) ?? null

  return (
    <>
      <PageHead
        title="Social Media Tracker"
        subtitle={
          page
            ? `${page.label}: pick an account for its followers, posts and views of the last 15 days. Read every morning after 7 AM.`
            : 'Every account together: followers, posts and views of the last 15 days. Read every morning after 7 AM.'
        }
        actions={
          <>
            {!page && (
              <Button
                variant="outline"
                onClick={() => act('all', { action: 'refresh_all', tenant_id: tenant.id }, 'Reading {n} accounts now. It takes a minute or two.')}
                disabled={!!busy}
              >
                <RefreshCw size={15} /> Refresh all
              </Button>
            )}
            {!page && (
              <Button onClick={() => setAdding(true)}>
                <Plus size={15} /> Add account
              </Button>
            )}
          </>
        }
      />
      <PlatformPills
        tabs={[
          ...(can('social_media', 'overview') ? [{ key: 'all', label: 'All', color: '#410c20' }] : []),
          ...SOCIAL_PAGES.filter((x) => can('social_media', x.key)).map((x) => ({ key: x.key, label: x.label, color: PLATFORMS[x.kinds[0]]?.color ?? '#555' })),
        ]}
        value={page?.key ?? 'all'}
        counts={Object.fromEntries(SOCIAL_PAGES.map((x) => [x.key, (data?.accounts ?? []).filter((a) => x.kinds.includes(a.platform)).length]))}
        onPick={(k) => navigate(k === 'all' ? '/social' : `/social/${k}`)}
      />
      {error && <div className="alert alert-error small">{error}</div>}
      {notice.error && <div className="alert alert-error small">{notice.error}</div>}
      <Flash msg={notice.ok} dep={notice} />
      {setup && !setup.apify && (page?.key === 'threads' || page?.key === 'linkedin' || page?.key === 'x') && (
        <div className="alert alert-warning small">
          {page.label} is read through your Apify account, and it isn’t connected yet. <Link className="link" to="/integrations">System Connections → Apify</Link>
        </div>
      )}
      {!data || !recent ? (
        !error && <div className="muted small">Loading…</div>
      ) : tab === TAB_ACCOUNTS ? (
        <AccountsTab
          page={page}
          data={data}
          all={all}
          setup={setup}
          tenantId={tenant.id}
          back={back}
          busy={busy}
          act={act}
          groups={groups}
          onAdd={() => setAdding(true)}
          onOpen={setOpenId}
        />
      ) : page ? (
        <AccountDash
          accs={all}
          recent={recent}
          accId={accId}
          onPick={(id) => setParams({ acc: id }, { replace: true })}
          onSettings={(a) => setOpenId(a.id)}
          onGoal={setGoalFor}
          busy={!!busy}
          onAdd={() =>
            page.key === 'youtube'
              ? act('yt', { action: 'yt_connect', tenant_id: tenant.id })
              : page.key === 'instagram' || page.key === 'facebook'
                ? act('fb', { action: 'fb_connect', tenant_id: tenant.id })
                : setAdding(true)
          }
          wip={!!page.wip}
          onAddLink={page.key === 'youtube' || page.key === 'instagram' || page.key === 'facebook' ? () => setAdding(true) : undefined}
          signIn={page.key === 'youtube' ? 'Sign in with Google' : page.key === 'instagram' || page.key === 'facebook' ? 'Continue with Facebook' : undefined}
          onRefresh={(a) => act(`refresh:${a.id}`, { action: 'refresh', id: a.id }, `Reading ${nameOf(a)} now.`)}
          onRemove={async (a) => {
            await act('rm', { action: 'archive', id: a.id }, `${nameOf(a)} removed. Its history is kept.`)
            setParams({}, { replace: true })
          }}
        />
      ) : (
        <AllDash
          accs={all}
          recent={recent}
          onOpen={(a) => {
            const pg = pageOf(a.platform)
            if (pg) navigate(`/social/${pg.key}?acc=${a.id}`)
            else setOpenId(a.id)
          }}
        />
      )}
      {goalFor && (
        <GoalDrawer
          a={goalFor}
          onClose={() => setGoalFor(null)}
          onSave={async (goal, by) => {
            await act('goal', { action: 'update', id: goalFor.id, goal: goal || null, goal_by: by || null }, 'Goal saved.')
            setGoalFor(null)
          }}
        />
      )}

      <AddDrawer open={adding} onClose={() => setAdding(false)} tenantId={tenant.id} groups={groups} kinds={page?.kinds} title={page?.label} onAdded={(msg) => (setAdding(false), setNotice({ ok: msg }), load())} />
      {open && <AccountDrawer a={open} groups={groups} onClose={() => setOpenId(null)} onChanged={(msg) => (msg && setNotice({ ok: msg }), load())} />}
    </>
  )
}

/** the Accounts tab: how this platform's accounts are connected or added, then the accounts */
function AccountsTab({ page, data, all, setup, tenantId, back, busy, act, groups, onAdd, onOpen }: {
  page: (typeof SOCIAL_PAGES)[number] | null; data: Overview; all: Acc[]; setup: Setup | null; tenantId: string; back: string; busy: string
  act: (what: string, body: Record<string, unknown>, ok?: string) => Promise<void>; groups: string[]; onAdd: () => void; onOpen: (id: string) => void
}) {
  const k = page?.key
  const viaApify = k === 'threads' || k === 'linkedin' || k === 'x'
  const show: ('yt' | 'fb' | 'link')[] = !k ? ['yt', 'fb', 'link'] : k === 'youtube' ? ['yt', 'link'] : k === 'facebook' || k === 'instagram' ? ['fb', 'link'] : []
  return (
    <>
      {setup && !setup.apify && (viaApify || !k) && (
        <div className="alert alert-warning small">
          Threads, LinkedIn and Twitter (X) are read through your Apify account, and it isn’t connected yet.{' '}
          <Link className="link" to="/integrations">System Connections → Apify</Link>
        </div>
      )}
      {setup && !setup.facebook && (k === 'facebook' || k === 'instagram') && <div className="alert alert-warning small">Continue with Facebook isn’t ready yet: BizDock is finishing its Meta app set-up. Accounts can still be added by link.</div>}
      {setup && !setup.youtube && k === 'youtube' && <div className="alert alert-warning small">Sign in with Google isn’t ready yet: BizDock is finishing its Google set-up. Channels can still be added by link (public, rounded numbers).</div>}
      {show.length > 0 && <Connections data={data} tenantId={tenantId} back={back} busy={busy} act={act} groups={groups} show={show} instagram={k === 'instagram'} />}
      {k && !show.includes('yt') && !show.includes('fb') && (
        <div style={{ marginTop: 16 }}>
          <Panel
            title={`Add a ${page!.label} account`}
            hint={
              viaApify
                ? 'Paste the profile link or @handle. Its numbers are read through Apify (your token in System Connections).'
                : 'Paste the public channel link. No sign-in or keys needed.'
            }
            actions={
              <Button size="sm" onClick={onAdd}>
                <Plus size={14} /> Add account
              </Button>
            }
          >
            <div className="muted small">{all.length ? `${all.length} tracked below.` : 'None tracked yet.'}</div>
          </Panel>
        </div>
      )}
      {all.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <Panel title={`Accounts (${all.length})`} hint="Click an account for its day-by-day numbers and latest posts">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th className="num">Followers</th>
                      <th className="num">1 day</th>
                      <th className="num">7 days</th>
                      <th className="num">30 days</th>
                      <th>30 days</th>
                      <th>Last upload</th>
                      <th className="num">Avg views</th>
                      <th>Read</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {all.map((a) => (
                      <tr key={a.id} style={{ cursor: 'pointer' }} onClick={() => onOpen(a.id)}>
                        <td>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <AccIcon a={a} size={30} tag={!page} />
                            <div>
                              <b>
                                {a.main && <span style={{ color: '#e0a100' }}>★ </span>}
                                {nameOf(a)}
                              </b>
                              <div className="muted small">
                                {PLATFORMS[a.platform]?.label} · {a.handle}
                                {a.grp ? ` · ${a.grp}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="num">
                          <b>{short(a.last?.followers)}</b>
                          {a.last?.extra && (a.last.extra as { rounded?: boolean }).rounded && <div className="muted small" title="YouTube's public number is rounded. Connect YouTube for the exact count.">rounded</div>}
                        </td>
                        <td className="num"><Delta v={a.d1} /></td>
                        <td className="num"><Delta v={a.d7} /></td>
                        <td className="num"><Delta v={a.d30} /></td>
                        <td><Spark data={a.spark} /></td>
                        <td className="small nowrap">{PLATFORMS[a.platform]?.posts === false ? <span className="muted">—</span> : a.last_post_at ? `${daysAgo(a.last_post_at)}d ago` : <span className="muted">—</span>}</td>
                        <td className="num">{short(a.last?.avg_views)}</td>
                        <td className="small nowrap">
                          {a.status === 'queued' || a.status === 'running' ? (
                            <span className="badge badge-info">Reading…</span>
                          ) : a.status === 'error' ? (
                            <span className="badge badge-danger" title={a.error ?? ''}>Problem</span>
                          ) : a.platform === 'manual' ? (
                            <span className="muted">typed in</span>
                          ) : (
                            when(a.synced_at)
                          )}
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" title={a.main ? 'Remove from main accounts' : 'Mark as a main account (★)'} aria-label="Main account" onClick={() => act(`main:${a.id}`, { action: 'update', id: a.id, main: !a.main })}>
                            <Star size={15} fill={a.main ? '#e0a100' : 'none'} color={a.main ? '#e0a100' : 'currentColor'} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
      )}
    </>
  )
}


/** Connect YouTube / Connect Facebook / share links */
function Connections({ data, tenantId, back, busy, act, groups, show, instagram }: { data: Overview; tenantId: string; back: string; busy: string; act: (what: string, body: Record<string, unknown>, ok?: string) => Promise<void>; groups: string[]; show: ('yt' | 'fb' | 'link')[]; instagram?: boolean }) {
  const [removing, setRemoving] = useState<{ kind: 'yt' | 'fb' | 'link'; id: string; name: string } | null>(null)
  const [link, setLink] = useState({ grp: '', note: '' })
  const [copied, setCopied] = useState('')
  const linkUrl = (token: string) => new URL(`connect/${token}`, window.location.origin + APP_BASE).toString()
  const copy = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text)
    setCopied(id)
    window.setTimeout(() => setCopied(''), 1500)
  }
  const live = data.links.filter((l) => !l.revoked && Date.parse(l.expires_at) > Date.now())
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginTop: 16 }}>
      {show.includes('yt') && (
      <Panel
        title="Connect YouTube"
        hint="Google sign-in (read only). Gives the exact subscriber count; the public number is rounded."
        actions={
          <Button size="sm" onClick={() => act('yt', { action: 'yt_connect', tenant_id: tenantId, return_to: back })} disabled={!!busy}>
            <Video size={14} /> Sign in with Google
          </Button>
        }
      >
        {!data.yt.length ? (
          <div className="muted small">No channel connected yet. Each click connects the channel picked on Google’s screen.</div>
        ) : (
          data.yt.map((c) => (
            <div key={c.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
              <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                {c.pic && <img src={c.pic} alt="" width={22} height={22} style={{ borderRadius: '50%' }} referrerPolicy="no-referrer" />}
                {c.title} <span className="muted small">{c.handle}</span>
              </span>
              <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" title="Disconnect" aria-label="Disconnect" onClick={() => setRemoving({ kind: 'yt', id: c.id, name: c.title })}>
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}
      </Panel>
      )}
      {show.includes('fb') && (
      <Panel
        title={instagram ? 'Connect Instagram' : 'Connect Facebook'}
        hint={
          instagram
            ? 'Instagram connects through Facebook: sign in with the Facebook profile that manages the page (or business portfolio) linked to the Instagram professional account. Every linked Instagram account is added, with exact numbers and post insights.'
            : 'The page admin signs in with Facebook. Gives views per post, free. Instagram accounts linked to these pages are added too.'
        }
        actions={
          <Button size="sm" onClick={() => act('fb', { action: 'fb_connect', tenant_id: tenantId, return_to: back })} disabled={!!busy}>
            <Globe size={14} /> Continue with Facebook
          </Button>
        }
      >
        {!(instagram ? data.fb.filter((p) => p.ig_username) : data.fb).length ? (
          <div className="muted small">{instagram ? 'No Instagram account connected yet.' : 'No page connected yet. Sign in with the personal profile that is admin of the pages and keep them ticked.'}</div>
        ) : (
          (instagram ? data.fb.filter((p) => p.ig_username) : data.fb).map((p) => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
              <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                {p.pic && <img src={p.pic} alt="" width={22} height={22} style={{ borderRadius: '50%' }} referrerPolicy="no-referrer" />}
                {instagram ? `@${p.ig_username}` : p.name} {instagram ? <span className="muted small">via {p.name}</span> : p.connected_by && <span className="muted small">by {p.connected_by}</span>}
              </span>
              <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" title="Disconnect" aria-label="Disconnect" onClick={() => setRemoving({ kind: 'fb', id: p.id, name: p.name })}>
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}
      </Panel>
      )}
      {show.includes('link') && (
      <Panel title="Send a connect link" hint="The account owner connects their YouTube / Facebook from their own phone. No login needed; valid 30 days.">
        <div style={{ display: 'grid', gap: 8 }}>
          <SearchSelect value={link.grp || null} placeholder="Section (optional)" searchPlaceholder="Pick or type a section…" allowCustom options={groups.map((g) => ({ value: g, label: g }))} onChange={(v) => setLink({ ...link, grp: v ?? '' })} />
          <TextInput placeholder="Note shown to them (optional)" value={link.note} onChange={(e) => setLink({ ...link, note: e.target.value })} />
          <div>
            <Button size="sm" onClick={() => act('link', { action: 'link_create', tenant_id: tenantId, grp: link.grp, note: link.note }, 'Link made. Copy it below and send it on WhatsApp.').then(() => setLink({ grp: '', note: '' }))} disabled={!!busy}>
              <Link2 size={14} /> Make a link
            </Button>
          </div>
          {live.map((l) => (
            <div key={l.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, borderTop: '1px solid var(--line)', paddingTop: 6 }}>
              <div className="small">
                {l.grp ? <b>{l.grp}</b> : <span className="muted">No section</span>} · used {l.uses}× · till {dayName(l.expires_at.slice(0, 10))}
                {l.note && <div className="muted">{l.note}</div>}
              </div>
              <span style={{ display: 'inline-flex', gap: 4 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy(l.id, linkUrl(l.token))}>
                  <Copy size={13} /> {copied === l.id ? 'Copied' : 'Copy'}
                </button>
                <a className="btn btn-ghost btn-sm" href={`https://wa.me/?text=${encodeURIComponent(`Please connect your accounts here: ${linkUrl(l.token)}`)}`} target="_blank" rel="noopener noreferrer">
                  WhatsApp
                </a>
                <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" title="Stop this link" aria-label="Stop this link" onClick={() => setRemoving({ kind: 'link', id: l.id, name: l.grp || 'this link' })}>
                  <Trash2 size={14} />
                </button>
              </span>
            </div>
          ))}
        </div>
      </Panel>
      )}
      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        title={removing?.kind === 'link' ? 'Stop this link?' : `Disconnect ${removing?.name}?`}
        message={removing?.kind === 'link' ? 'Nobody can connect through it any more.' : removing?.kind === 'yt' ? 'The Google sign-in is removed and the channel is no longer tracked. Its history is kept; connect or add it again any time.' : 'The Facebook sign-in is removed, and the page and its linked Instagram account are no longer tracked. Their history is kept; connect again any time.'}
        confirmLabel={removing?.kind === 'link' ? 'Stop link' : 'Disconnect'}
        busy={!!busy}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const r = removing!
          setRemoving(null)
          void act('rm', { action: r.kind === 'yt' ? 'yt_remove' : r.kind === 'fb' ? 'fb_remove' : 'link_stop', id: r.id }, r.kind === 'link' ? 'Link stopped.' : 'Disconnected and no longer tracked.')
        }}
      />
    </div>
  )
}

function AddDrawer({ open, onClose, tenantId, groups, kinds, title, onAdded }: { open: boolean; onClose: () => void; tenantId: string; groups: string[]; kinds?: string[]; title?: string; onAdded: (msg: string) => void }) {
  const first = kinds?.[0] ?? 'instagram'
  const [f, setF] = useState({ platform: first, handle: '', label: '', grp: '', mine: true })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (open) (setF({ platform: first, handle: '', label: '', grp: '', mine: true }), setErr(null))
  }, [open, first])
  // a platform's own page: the platform comes from the page (LinkedIn: a company / showcase / school link is a company page)
  const fixed = !!kinds?.length
  const platformOf = (handle: string) => (kinds?.includes('linkedin_company') && /linkedin\.com\/(company|showcase|school)\//i.test(handle) ? 'linkedin_company' : f.platform)
  const p = PLATFORMS[f.platform]
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      await call({ action: 'add', tenant_id: tenantId, ...f, platform: platformOf(f.handle) })
      onAdded(f.platform === 'manual' ? 'Added. Open it to type its first reading.' : 'Added. Its numbers are being read now.')
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy(false)
  }
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={title ? `Add ${/^[aeiou]/i.test(title) ? 'an' : 'a'} ${title} account` : 'Add an account'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy || !f.handle.trim()}>
            {busy ? 'Adding…' : 'Add'}
          </Button>
        </>
      }
    >
      {err && <div className="alert alert-error small">{err}</div>}
      <FormSection title="Account">
        {!fixed && <Label required>Platform</Label>}
        {!fixed && <SearchSelect value={f.platform} searchPlaceholder="Search a platform…" options={Object.entries(PLATFORMS).filter(([k]) => !kinds || kinds.includes(k)).map(([k, x]) => ({ value: k, label: x.label }))} onChange={(v) => v && setF({ ...f, platform: v })} />}
        <Label required>{f.platform === 'manual' ? 'Name' : 'Link or handle'}</Label>
        <TextInput placeholder={kinds?.includes('linkedin_company') ? 'linkedin.com/in/your-name or linkedin.com/company/name' : p?.hint} value={f.handle} onChange={(e) => setF({ ...f, handle: e.target.value })} />
        {f.platform === 'manual' && <Hint>For accounts no tool can read (e.g. an Instagram broadcast channel): you type its numbers in, e.g. on the 1st of each month.</Hint>}
        {!fixed && <Label>Name to show</Label>}
        {!fixed && <TextInput placeholder="Optional, e.g. Amiett - Insta" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} />}
        {fixed && <Hint>Its name and picture come from the platform with each reading.</Hint>}
        {!fixed && <Label>Section</Label>}
        {!fixed && <SearchSelect value={f.grp || null} placeholder="Optional" searchPlaceholder="Pick or type a section…" allowCustom options={groups.map((g) => ({ value: g, label: g }))} onChange={(v) => setF({ ...f, grp: v ?? '' })} />}
        {!fixed && (
          <label className="check-inline" style={{ marginTop: 8 }}>
            <input type="checkbox" checked={!f.mine} onChange={(e) => setF({ ...f, mine: !e.target.checked })} /> Someone else’s account (watching a competitor)
          </label>
        )}
      </FormSection>
    </Drawer>
  )
}

type Detail = { snaps: (Snap & { following: number | null; avg_comments: number | null })[]; posts: { post_key: string; url: string | null; text: string | null; posted_at: string | null; views: number | null; likes: number | null; comments: number | null; shares: number | null; first_views: number | null }[] }

function AccountDrawer({ a, groups, onClose, onChanged }: { a: Acc; groups: string[]; onClose: () => void; onChanged: (msg?: string) => void }) {
  const [d, setD] = useState<Detail | null>(null)
  const [edit, setEdit] = useState({ label: a.label ?? '', grp: a.grp ?? '', mine: a.mine })
  const [reading, setReading] = useState({ day: new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10), followers: '', posts: '', views: '' })
  const [sort, setSort] = useState<'new' | 'views' | 'likes'>('new')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [stopping, setStopping] = useState(false)
  const load = useCallback(() => {
    void Promise.all([
      db().from('social_snaps').select('day, followers, following, posts, views, avg_views, avg_likes, avg_comments, eng_rate, posts_7d, manual, extra').eq('account_id', a.id).order('day', { ascending: false }).limit(120),
      db().from('social_posts').select('post_key, url, text, posted_at, views, likes, comments, shares, first_views').eq('account_id', a.id).order('posted_at', { ascending: false, nullsFirst: false }).limit(40),
    ]).then(([s, p]) => setD({ snaps: (s.data ?? []) as Detail['snaps'], posts: (p.data ?? []) as Detail['posts'] }))
  }, [a.id])
  useEffect(load, [load])
  useEffect(() => setEdit({ label: a.label ?? '', grp: a.grp ?? '', mine: a.mine }), [a.id, a.label, a.grp, a.mine])
  const run = async (what: string, body: Record<string, unknown>, msg?: string) => {
    setBusy(what)
    setErr(null)
    try {
      await call(body)
      onChanged(msg)
      load()
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy('')
  }
  const posts = [...(d?.posts ?? [])].sort((x, y) => (sort === 'views' ? (y.views ?? -1) - (x.views ?? -1) : sort === 'likes' ? (y.likes ?? -1) - (x.likes ?? -1) : 0))
  const unit = PLATFORMS[a.platform]?.unit ?? 'followers'
  return (
    <Drawer open onClose={onClose} title={nameOf(a)} width={760}>
      {err && <div className="alert alert-error small">{err}</div>}
      {a.status === 'error' && a.error && <div className="alert alert-error small">Last reading failed: {a.error}</div>}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12 }}>
        <AccIcon a={a} size={40} tag />
        <div style={{ flex: 1 }}>
          <b>{a.profile?.name || a.handle}</b>
          <div className="muted small">
            {PLATFORMS[a.platform]?.label} · {a.handle} {a.source ? `· read by ${a.source}` : ''}
          </div>
        </div>
        {a.url && (
          <a className="btn btn-ghost btn-sm" href={a.url} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={13} /> Open
          </a>
        )}
        {a.platform !== 'manual' && (
          <Button size="sm" variant="outline" disabled={!!busy || a.status === 'queued' || a.status === 'running'} onClick={() => run('refresh', { action: 'refresh', id: a.id }, 'Reading it now.')}>
            <RefreshCw size={13} /> Refresh
          </Button>
        )}
      </div>
      <div className="stat-grid">
        <StatCard icon={Users} tone="brand" value={short(a.last?.followers)} label={unit[0].toUpperCase() + unit.slice(1)} hint={n(a.last?.followers)} />
        <StatCard icon={TrendingUp} tone="success" value={<Delta v={a.d1} />} label="1 day" />
        <StatCard icon={TrendingUp} tone="success" value={<Delta v={a.d7} />} label="7 days" />
        <StatCard icon={TrendingUp} tone="success" value={<Delta v={a.d30} />} label="30 days" />
      </div>

      <FormSection title="Day by day">
        {!d ? (
          <div className="muted small">Loading…</div>
        ) : !d.snaps.length ? (
          <div className="muted small">No reading yet.</div>
        ) : (
          <div className="table-wrap" style={{ maxHeight: 280, overflow: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Day</th>
                  <th className="num">{unit}</th>
                  <th className="num">Change</th>
                  <th className="num">Posts</th>
                  <th className="num">Views</th>
                  <th className="num">Avg views</th>
                  <th className="num">Avg likes</th>
                  <th className="num">Eng.</th>
                </tr>
              </thead>
              <tbody>
                {d.snaps.map((s, i) => {
                  const prev = d.snaps[i + 1]
                  const ch = prev && s.followers != null && prev.followers != null ? s.followers - prev.followers : null
                  return (
                    <tr key={s.day}>
                      <td className="nowrap">
                        {dayName(s.day)} {s.manual && <span className="badge badge-muted">typed</span>}
                      </td>
                      <td className="num">{n(s.followers)}</td>
                      <td className="num"><Delta v={ch} /></td>
                      <td className="num">{n(s.posts)}</td>
                      <td className="num">{short(s.views)}</td>
                      <td className="num">{short(s.avg_views)}</td>
                      <td className="num">{short(s.avg_likes)}</td>
                      <td className="num">{s.eng_rate != null ? `${s.eng_rate}%` : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </FormSection>

      {PLATFORMS[a.platform]?.posts !== false && (
        <FormSection title={`Latest posts (${d?.posts.length ?? 0})`}>
          <div style={{ marginBottom: 8 }}>
            <Seg value={sort} onChange={setSort} options={[['new', 'Newest'], ['views', 'Most views'], ['likes', 'Most likes']]} />
          </div>
          {!posts.length ? (
            <div className="muted small">No posts seen yet.</div>
          ) : (
            <div className="table-wrap" style={{ maxHeight: 320, overflow: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Post</th>
                    <th>Posted</th>
                    <th className="num">Views</th>
                    <th className="num">Likes</th>
                    <th className="num">Comments</th>
                    <th className="num">Since first seen</th>
                  </tr>
                </thead>
                <tbody>
                  {posts.map((p) => (
                    <tr key={p.post_key}>
                      <td style={{ maxWidth: 280 }}>
                        {p.url ? (
                          <a href={p.url} target="_blank" rel="noopener noreferrer" className="link-btn" style={{ fontWeight: 400 }}>
                            {(p.text || 'Open').slice(0, 90)}
                          </a>
                        ) : (
                          (p.text || '—').slice(0, 90)
                        )}
                      </td>
                      <td className="small nowrap">{p.posted_at ? dayName(p.posted_at.slice(0, 10)) : '—'}</td>
                      <td className="num">{short(p.views)}</td>
                      <td className="num">{short(p.likes)}</td>
                      <td className="num">{short(p.comments)}</td>
                      <td className="num">{p.views != null && p.first_views != null && p.views > p.first_views ? <Delta v={p.views - p.first_views} /> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </FormSection>
      )}

      <FormSection title="Add a reading" description="Type the numbers yourself, e.g. on the 1st of the month for an account no tool can read. A reading on the same date is replaced.">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
          <TextInput type="date" value={reading.day} max={new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)} onChange={(e) => setReading({ ...reading, day: e.target.value })} />
          <TextInput inputMode="numeric" placeholder={`${unit} *`} value={reading.followers} onChange={(e) => setReading({ ...reading, followers: e.target.value })} />
          <TextInput inputMode="numeric" placeholder="Posts" value={reading.posts} onChange={(e) => setReading({ ...reading, posts: e.target.value })} />
          <TextInput inputMode="numeric" placeholder="Views" value={reading.views} onChange={(e) => setReading({ ...reading, views: e.target.value })} />
        </div>
        <div style={{ marginTop: 8 }}>
          <Button size="sm" disabled={!!busy || !reading.followers.trim()} onClick={() => run('manual', { action: 'manual', id: a.id, ...reading }, 'Reading saved.').then(() => setReading({ ...reading, followers: '', posts: '', views: '' }))}>
            Save reading
          </Button>
        </div>
      </FormSection>

      <FormSection title="Details">
        <Label>Name to show</Label>
        <TextInput value={edit.label} placeholder={a.profile?.name || a.handle} onChange={(e) => setEdit({ ...edit, label: e.target.value })} />
        <Label>Section</Label>
        <SearchSelect value={edit.grp || null} placeholder="No section" searchPlaceholder="Pick or type a section…" allowCustom options={groups.map((g) => ({ value: g, label: g }))} onChange={(v) => setEdit({ ...edit, grp: v ?? '' })} />
        <label className="check-inline" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={!edit.mine} onChange={(e) => setEdit({ ...edit, mine: !e.target.checked })} /> Someone else’s account (watching a competitor)
        </label>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10 }}>
          <Button size="sm" disabled={!!busy} onClick={() => run('edit', { action: 'update', id: a.id, label: edit.label, grp: edit.grp, mine: edit.mine }, 'Saved.')}>
            <Pencil size={13} /> Save details
          </Button>
          <Button size="sm" variant="outline" className="danger-text" disabled={!!busy} onClick={() => setStopping(true)}>
            <Trash2 size={13} /> Stop tracking
          </Button>
        </div>
      </FormSection>
      <ConfirmModal
        open={stopping}
        icon={Trash2}
        danger
        title={`Stop tracking ${nameOf(a)}?`}
        message="It goes off this page and is not read any more. Its history is kept."
        confirmLabel="Stop tracking"
        busy={busy === 'stop'}
        onCancel={() => setStopping(false)}
        onConfirm={() => run('stop', { action: 'archive', id: a.id }, 'Stopped tracking.').then(() => (setStopping(false), onClose()))}
      />
    </Drawer>
  )
}
