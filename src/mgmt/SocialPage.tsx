import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { BarChart3, Copy, ExternalLink, Link2, Pencil, Plus, RefreshCw, Star, Trash2, TrendingDown, TrendingUp, Users, Video, Globe } from 'lucide-react'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Hint, Label, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, Empty, PageHead, StatCard } from '@/components/ui'
import { errText } from '@/aicalls/api'
import { APP_BASE } from '@/lib/base'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { Panel } from './parts'

/** Social media → Social numbers: the public numbers of the workspace's social accounts, read every morning (edge function social-tracker). */

const PLATFORMS: Record<string, { label: string; hint: string; unit: string; short: string; color: string; posts?: boolean }> = {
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
type Acc = {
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
}
type Yt = { id: string; channel_id: string; title: string; handle: string; pic: string }
type Fb = { id: string; page_id: string; name: string; username: string | null; pic: string | null; connected_by: string | null }
type LinkRow = { id: string; token: string; grp: string | null; note: string | null; expires_at: string; uses: number; last_used_at: string | null; revoked: boolean; created_at: string }
type Overview = { today: string; accounts: Acc[]; yt: Yt[]; fb: Fb[]; links: LinkRow[] }

const n = (v: number | null | undefined) => (v == null ? '—' : Number(v).toLocaleString('en-IN'))
const short = (v: number | null | undefined) => {
  if (v == null) return '—'
  const a = Math.abs(v)
  if (a >= 1e7) return `${(v / 1e7).toFixed(2)} Cr`
  if (a >= 1e5) return `${(v / 1e5).toFixed(a >= 1e6 ? 1 : 2)} L`
  if (a >= 1e3) return `${(v / 1e3).toFixed(1)}K`
  return String(v)
}
const pctOf = (d: number | null, base: number | null) => (d == null || !base ? null : (d / base) * 100)
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—')
const dayName = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
const daysAgo = (iso: string | null) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 86400_000) : null)
const nameOf = (a: Acc) => a.label || a.profile?.name || a.handle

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

export function SocialPage() {
  const tenant = useTenant()
  const [data, setData] = useState<Overview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})
  const [view, setView] = useState('all')
  const [period, setPeriod] = useState<1 | 7 | 30>(7)
  const [quiet, setQuiet] = useState(3)
  const [adding, setAdding] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [busy, setBusy] = useState('')

  const load = useCallback(() => {
    db()
      .rpc('social_overview', { p_tenant: tenant.id })
      .then(({ data: d, error: e }) => (e ? setError(e.message) : (setData(d as Overview), setError(null))))
  }, [tenant.id])
  useEffect(load, [load])
  // while anything is being read, look again every 8 seconds
  const reading = (data?.accounts ?? []).some((a) => a.status === 'queued' || a.status === 'running')
  useEffect(() => {
    if (!reading) return
    const t = window.setInterval(load, 8000)
    return () => window.clearInterval(t)
  }, [reading, load])
  // back from Connect YouTube / Connect Facebook
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const yt = q.get('yt')
    const fb = q.get('fb')
    if (!yt && !fb) return
    if (yt === 'connected') setNotice({ ok: `YouTube connected: ${q.get('name') ?? ''}. Its exact subscriber count is read from now on.` })
    else if (yt === 'error') setNotice({ error: q.get('msg') ?? 'Could not connect YouTube.' })
    else if (fb === 'ok') setNotice({ ok: `Facebook connected: ${q.get('pages') ?? 0} page(s), ${q.get('added') ?? 0} new. Their post views are read from now on.` })
    else if (fb === 'cancelled') setNotice({ error: 'Facebook connect was cancelled.' })
    window.history.replaceState(null, '', window.location.pathname)
  }, [])

  const all = data?.accounts ?? []
  const groups = useMemo(() => [...new Set(all.map((a) => a.grp).filter((g): g is string => !!g))].sort(), [all])
  const shown = all.filter((a) => (view === 'all' ? true : view === 'main' ? a.main : view === 'watching' ? !a.mine : view.startsWith('g:') ? a.grp === view.slice(2) : true))
  const total = (k: 'd1' | 'd7' | 'd30') => shown.reduce((t, a) => t + (a[k] ?? 0), 0)
  const followers = shown.reduce((t, a) => t + (Number(a.last?.followers) || 0), 0)
  const growth = (a: Acc) => (period === 1 ? pctOf(a.d1, a.f1) : period === 7 ? pctOf(a.d7, a.f7) : pctOf(a.d30, a.f30))
  const ranked = shown.filter((a) => growth(a) != null).sort((x, y) => (growth(y) ?? 0) - (growth(x) ?? 0))
  const top = ranked.slice(0, 5)
  const bottom = ranked.length > 5 ? ranked.slice(-5).reverse() : []
  const noUpload = shown.filter((a) => PLATFORMS[a.platform]?.posts !== false && (a.last_post_at == null ? a.status === 'ok' && !!a.last : (daysAgo(a.last_post_at) ?? 0) >= quiet))
  const months = (data?.accounts[0]?.months ?? []).slice(-6).map((m) => m.m)

  const act = async (what: string, body: Record<string, unknown>, ok?: string) => {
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
  const back = window.location.href.split('?')[0]
  const open = all.find((a) => a.id === openId) ?? null

  return (
    <>
      <PageHead
        title="Social media"
        subtitle="Followers, posts and views of every account, read every morning after 7 AM. Growth, accounts with no new upload, month by month."
        actions={
          <>
            <Button variant="outline" onClick={() => act('all', { action: 'refresh_all', tenant_id: tenant.id }, 'Reading {n} accounts now. It takes a minute or two.')} disabled={!!busy}>
              <RefreshCw size={15} /> Refresh all now
            </Button>
            <Button onClick={() => setAdding(true)}>
              <Plus size={15} /> Add account
            </Button>
          </>
        }
      />
      {error && <div className="alert alert-error small">{error}</div>}
      {notice.error && <div className="alert alert-error small">{notice.error}</div>}
      {notice.ok && <div className="alert alert-success small">{notice.ok}</div>}
      {!data ? (
        !error && <div className="muted small">Loading…</div>
      ) : !all.length ? (
        <Empty icon={BarChart3}>No accounts yet. Press Add account.</Empty>
      ) : (
        <>
          <div className="chip-row" style={{ marginBottom: 12 }}>
            <Seg
              value={view}
              onChange={setView}
              options={[['all', `All (${all.length})`], ...(all.some((a) => a.main) ? ([['main', '★ Main']] as [string, string][]) : []), ...groups.map((g) => [`g:${g}`, g] as [string, string]), ...(all.some((a) => !a.mine) ? ([['watching', 'Watching']] as [string, string][]) : [])]}
            />
          </div>
          <div className="stat-grid">
            <StatCard icon={Users} tone="brand" value={short(followers)} label="Followers" hint={`${n(followers)} · ${shown.length} accounts`} />
            <StatCard icon={TrendingUp} tone={total('d1') >= 0 ? 'success' : 'danger'} value={<Delta v={total('d1')} />} label="Since yesterday" />
            <StatCard icon={TrendingUp} tone={total('d7') >= 0 ? 'success' : 'danger'} value={<Delta v={total('d7')} />} label="Last 7 days" />
            <StatCard icon={TrendingUp} tone={total('d30') >= 0 ? 'success' : 'danger'} value={<Delta v={total('d30')} />} label="Last 30 days" />
          </div>

          <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginTop: 16 }}>
            <Panel title="Growing most / least" hint="By % growth, so big and small accounts compare fairly" actions={<Seg value={period} onChange={setPeriod} options={[[1, '1 day'], [7, '7 days'], [30, '30 days']]} />}>
              {!ranked.length ? (
                <div className="muted small">Shows from the 2nd day of readings.</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <RankList title="Top 5" icon={<TrendingUp size={14} />} rows={top} growth={growth} delta={(a) => (period === 1 ? a.d1 : period === 7 ? a.d7 : a.d30)} onOpen={setOpenId} />
                  <RankList title="Bottom 5" icon={<TrendingDown size={14} />} rows={bottom} growth={growth} delta={(a) => (period === 1 ? a.d1 : period === 7 ? a.d7 : a.d30)} onOpen={setOpenId} />
                </div>
              )}
            </Panel>
            <Panel title="No new upload" hint="Accounts with no post seen in the last days" actions={<Seg value={quiet} onChange={setQuiet} options={[[2, '2 days'], [3, '3'], [5, '5'], [7, '7']]} />}>
              {!noUpload.length ? (
                <div className="muted small">Every account posted in the last {quiet} days.</div>
              ) : (
                <div style={{ display: 'grid', gap: 6 }}>
                  {noUpload.map((a) => (
                    <button key={a.id} type="button" className="link-btn" style={{ justifyContent: 'space-between', width: '100%', color: 'var(--text)', fontWeight: 400 }} onClick={() => setOpenId(a.id)}>
                      <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                        <Badge p={a.platform} /> {nameOf(a)}
                      </span>
                      <span className="text-danger small">{a.last_post_at ? `${daysAgo(a.last_post_at)} days ago` : 'no post seen'}</span>
                    </button>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          {months.length > 1 && (
            <div style={{ marginTop: 16 }}>
              <Panel title="Month by month" hint="Followers at the end of each month (this month: the latest reading). The history starts with the first reading.">
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Account</th>
                        {months.map((m) => (
                          <th key={m} className="num">
                            {monthName(m)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((a) => {
                        const row = months.map((m) => a.months.find((x) => x.m === m)?.f ?? null)
                        return (
                          <tr key={a.id}>
                            <td>
                              <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                                <Badge p={a.platform} /> {nameOf(a)}
                              </span>
                            </td>
                            {row.map((f, i) => (
                              <td key={months[i]} className="num">
                                {f == null ? <span className="muted">—</span> : short(f)}
                                {f != null && i > 0 && row[i - 1] != null && f !== row[i - 1] && (
                                  <div className="small" style={{ color: f > row[i - 1]! ? 'var(--success)' : 'var(--danger)' }}>
                                    {f > row[i - 1]! ? '+' : ''}
                                    {short(f - row[i - 1]!)}
                                  </div>
                                )}
                              </td>
                            ))}
                          </tr>
                        )
                      })}
                      <tr>
                        <td>
                          <b>Total</b>
                        </td>
                        {months.map((m) => {
                          const vals = shown.map((a) => a.months.find((x) => x.m === m)?.f).filter((x): x is number => x != null)
                          return (
                            <td key={m} className="num">
                              <b>{vals.length ? short(vals.reduce((t, x) => t + x, 0)) : '—'}</b>
                            </td>
                          )
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          )}

          <div style={{ marginTop: 16 }}>
            <Panel title={`Accounts (${shown.length})`} hint="Click an account for its day-by-day numbers and latest posts">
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
                    {shown.map((a) => (
                      <tr key={a.id} style={{ cursor: 'pointer' }} onClick={() => setOpenId(a.id)}>
                        <td>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <Badge p={a.platform} />
                            {a.profile?.pic ? <img src={a.profile.pic} alt="" width={28} height={28} style={{ borderRadius: '50%', objectFit: 'cover' }} referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} /> : null}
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
        </>
      )}

      {data && <Connections data={data} tenantId={tenant.id} back={back} busy={busy} act={act} groups={groups} />}

      <AddDrawer open={adding} onClose={() => setAdding(false)} tenantId={tenant.id} groups={groups} onAdded={(msg) => (setAdding(false), setNotice({ ok: msg }), load())} />
      {open && <AccountDrawer a={open} groups={groups} onClose={() => setOpenId(null)} onChanged={(msg) => (msg && setNotice({ ok: msg }), load())} />}
    </>
  )
}

function RankList({ title, icon, rows, growth, delta, onOpen }: { title: string; icon: ReactNode; rows: Acc[]; growth: (a: Acc) => number | null; delta: (a: Acc) => number | null; onOpen: (id: string) => void }) {
  return (
    <div>
      <div className="muted small" style={{ display: 'flex', gap: 4, alignItems: 'center', marginBottom: 6 }}>
        {icon} {title}
      </div>
      {!rows.length ? (
        <div className="muted small">—</div>
      ) : (
        rows.map((a) => (
          <button key={a.id} type="button" className="link-btn" style={{ display: 'flex', justifyContent: 'space-between', width: '100%', color: 'var(--text)', fontWeight: 400, marginBottom: 4 }} onClick={() => onOpen(a.id)}>
            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', overflow: 'hidden' }}>
              <Badge p={a.platform} /> <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameOf(a)}</span>
            </span>
            <Delta v={delta(a)} pct={growth(a)} />
          </button>
        ))
      )}
    </div>
  )
}

/** Connect YouTube / Connect Facebook / share links */
function Connections({ data, tenantId, back, busy, act, groups }: { data: Overview; tenantId: string; back: string; busy: string; act: (what: string, body: Record<string, unknown>, ok?: string) => Promise<void>; groups: string[] }) {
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
      <Panel
        title="Connect YouTube"
        hint="Google sign-in (read only). Gives the exact subscriber count; the public number is rounded."
        actions={
          <Button size="sm" onClick={() => act('yt', { action: 'yt_connect', tenant_id: tenantId, return_to: back })} disabled={!!busy}>
            <Video size={14} /> Connect YouTube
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
      <Panel
        title="Connect Facebook"
        hint="The page admin signs in with Facebook. Gives views per post, free."
        actions={
          <Button size="sm" onClick={() => act('fb', { action: 'fb_connect', tenant_id: tenantId, return_to: back })} disabled={!!busy}>
            <Globe size={14} /> Connect Facebook
          </Button>
        }
      >
        {!data.fb.length ? (
          <div className="muted small">No page connected yet. Sign in with the personal profile that is admin of the pages and keep them ticked.</div>
        ) : (
          data.fb.map((p) => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
              <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                {p.pic && <img src={p.pic} alt="" width={22} height={22} style={{ borderRadius: '50%' }} referrerPolicy="no-referrer" />}
                {p.name} {p.connected_by && <span className="muted small">by {p.connected_by}</span>}
              </span>
              <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" title="Disconnect" aria-label="Disconnect" onClick={() => setRemoving({ kind: 'fb', id: p.id, name: p.name })}>
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}
      </Panel>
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
      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        title={removing?.kind === 'link' ? 'Stop this link?' : `Disconnect ${removing?.name}?`}
        message={removing?.kind === 'link' ? 'Nobody can connect through it any more.' : 'It stays tracked with its public numbers; the exact numbers / post views stop until it is connected again.'}
        confirmLabel={removing?.kind === 'link' ? 'Stop link' : 'Disconnect'}
        busy={!!busy}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const r = removing!
          setRemoving(null)
          void act('rm', { action: r.kind === 'yt' ? 'yt_remove' : r.kind === 'fb' ? 'fb_remove' : 'link_stop', id: r.id }, r.kind === 'link' ? 'Link stopped.' : 'Disconnected.')
        }}
      />
    </div>
  )
}

function AddDrawer({ open, onClose, tenantId, groups, onAdded }: { open: boolean; onClose: () => void; tenantId: string; groups: string[]; onAdded: (msg: string) => void }) {
  const [f, setF] = useState({ platform: 'instagram', handle: '', label: '', grp: '', mine: true })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (open) (setF({ platform: 'instagram', handle: '', label: '', grp: '', mine: true }), setErr(null))
  }, [open])
  const p = PLATFORMS[f.platform]
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      await call({ action: 'add', tenant_id: tenantId, ...f })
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
      title="Add an account"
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
        <Label required>Platform</Label>
        <SearchSelect value={f.platform} searchPlaceholder="Search a platform…" options={Object.entries(PLATFORMS).map(([k, x]) => ({ value: k, label: x.label }))} onChange={(v) => v && setF({ ...f, platform: v })} />
        <Label required>{f.platform === 'manual' ? 'Name' : 'Link or handle'}</Label>
        <TextInput placeholder={p?.hint} value={f.handle} onChange={(e) => setF({ ...f, handle: e.target.value })} />
        {f.platform === 'manual' && <Hint>For accounts no tool can read (e.g. an Instagram broadcast channel): you type its numbers in, e.g. on the 1st of each month.</Hint>}
        <Label>Name to show</Label>
        <TextInput placeholder="Optional, e.g. Amiett - Insta" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} />
        <Label>Section</Label>
        <SearchSelect value={f.grp || null} placeholder="Optional" searchPlaceholder="Pick or type a section…" allowCustom options={groups.map((g) => ({ value: g, label: g }))} onChange={(v) => setF({ ...f, grp: v ?? '' })} />
        <label className="check-inline" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={!f.mine} onChange={(e) => setF({ ...f, mine: !e.target.checked })} /> Someone else’s account (watching a competitor)
        </label>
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
        <Badge p={a.platform} />
        {a.profile?.pic && <img src={a.profile.pic} alt="" width={40} height={40} style={{ borderRadius: '50%' }} referrerPolicy="no-referrer" />}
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
