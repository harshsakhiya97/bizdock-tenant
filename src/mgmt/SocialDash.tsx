import { fetchAll } from '@/lib/fetchAll'
import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Link2, Loader2, LogIn, Pencil, Plus, RefreshCw, Settings2, Target, Trash2 } from 'lucide-react'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Modal } from '@/components/Modal'
import { FormSection, Hint, Label, TextInput } from '@/components/Field'
import { ConfirmModal, Empty } from '@/components/ui'
import { db } from '@/lib/supabase'
import { AccIcon, PLATFORMS, SOCIAL_PAGES, nameOf, short, type Acc } from './SocialPage'

/** Social Media Tracker dashboards (as the prototype): All = every account together; a platform = one account at a time. */

export type RecentPost = { account_id: string; posted_at: string | null; views: number | null; likes: number | null; comments: number | null; text: string | null; url: string | null }
export type RecentSnap = { account_id: string; day: string; followers: number | null }
export type Recent = { posts: RecentPost[]; snaps: RecentSnap[] }

const DAYS = 15
const istDay = (ms: number) => new Date(ms + 330 * 60_000).toISOString().slice(0, 10)
const fmt = (v: number | null | undefined) => (v == null ? '–' : Math.round(v).toLocaleString('en-IN'))
const shortDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const sum = (xs: number[]) => xs.reduce((t, x) => t + x, 0)
export const pageOf = (platform: string) => SOCIAL_PAGES.find((p) => p.kinds.includes(platform)) ?? null
const colorOf = (platform: string) => PLATFORMS[platform]?.color ?? '#555'
const unitOf = (platform: string) => PLATFORMS[platform]?.unit ?? 'followers'
/** being read right now (just added, or Refresh) */
const isReading = (a: Acc) => a.status === 'new' || a.status === 'queued' || a.status === 'running'
const VIA: Record<string, string> = { threads: 'Apify', linkedin: 'Apify', linkedin_company: 'Apify', x: 'Apify', youtube: 'YouTube', instagram: 'Instagram', facebook: 'Facebook', telegram: 'its public page', whatsapp: 'its public page' }

/** the last 15 days' posts and daily readings of every account (one load for the whole page) */
export function useRecent(tenantId: string, key: unknown) {
  const [r, setR] = useState<Recent | null>(null)
  useEffect(() => {
    const since = istDay(Date.now() - (DAYS - 1) * 86400_000)
    void Promise.all([
      // every row, past the 1,000-rows-per-request cap
      fetchAll(() => db().from('social_posts').select('id, account_id, posted_at, views, likes, comments, text, url').eq('tenant_id', tenantId).gte('posted_at', `${since}T00:00:00+05:30`).order('id') as never),
      fetchAll(() => db().from('social_snaps').select('id, account_id, day, followers').eq('tenant_id', tenantId).gte('day', since).order('id') as never),
    ]).then(([p, s]) => setR({ posts: p as RecentPost[], snaps: s as RecentSnap[] }))
  }, [tenantId, key])
  return r
}

/** the next round milestone above today's count (10% or more away), by the end of next quarter */
function nextMilestone(f: number) {
  const m = 10 ** Math.floor(Math.log10(Math.max(1, f)))
  const goal = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 10, 12.5, 15, 20].map((x) => x * m).find((x) => x >= f * 1.1) ?? f * 2
  const now = new Date(Date.now() + 330 * 60_000)
  const q = Math.floor(now.getUTCMonth() / 3) + 2
  const end = new Date(Date.UTC(now.getUTCFullYear() + Math.floor((q * 3 - 1) / 12), ((q * 3) % 12), 0))
  return { goal: Math.round(goal), by: end.toISOString().slice(0, 10) }
}

/** one account's numbers for the last 15 days */
function statsOf(a: Acc, r: Recent) {
  const days = Array.from({ length: DAYS }, (_, i) => istDay(Date.now() - (DAYS - 1 - i) * 86400_000))
  const ps = r.posts.filter((p) => p.account_id === a.id && p.posted_at).map((p) => ({ ...p, day: istDay(Date.parse(p.posted_at!)) })).filter((p) => p.day >= days[0])
  const withViews = ps.filter((p) => p.views != null)
  const views = sum(withViews.map((p) => p.views ?? 0))
  const med = median(withViews.map((p) => p.views ?? 0))
  const last7 = median(withViews.filter((p) => p.day >= days[8]).map((p) => p.views ?? 0))
  const prev7 = median(withViews.filter((p) => p.day >= days[1] && p.day < days[8]).map((p) => p.views ?? 0))
  const trend = last7 != null && prev7 ? Math.round(((last7 - prev7) / prev7) * 100) : null
  const eng = views ? (sum(withViews.map((p) => (p.likes ?? 0) + (p.comments ?? 0))) / views) * 100 : null
  const perDay = days.map((d) => {
    const x = ps.filter((p) => p.day === d)
    return { day: d, n: x.length, v: sum(x.filter((p) => p.views != null).map((p) => p.views ?? 0)) }
  })
  const snaps = days.map((d) => r.snaps.find((s) => s.account_id === a.id && s.day === d)?.followers ?? null)
  const ranked = [...withViews].sort((x, y) => (y.views ?? 0) - (x.views ?? 0))
  const settled = withViews.filter((p) => p.day <= days[DAYS - 3])
  return {
    days, posts: ps.length, views, hasViews: withViews.length > 0, med, trend, eng, perDay, snaps,
    best: ranked.slice(0, 3),
    weak: settled.length >= 4 ? [...settled].sort((x, y) => (x.views ?? 0) - (y.views ?? 0)).slice(0, 2) : [],
  }
}
type Stats = ReturnType<typeof statsOf>

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: 'up' | 'down' }) {
  return (
    <div className="card sd-kpi">
      <div className="sd-kpi-label">{label}</div>
      <div className="sd-kpi-value">{value}</div>
      <div className={tone === 'up' ? 'sd-kpi-sub text-success' : tone === 'down' ? 'sd-kpi-sub text-danger' : 'sd-kpi-sub muted'}>{sub}</div>
    </div>
  )
}
const trendText = (t: number | null) => (t == null ? '' : `${t >= 0 ? '▲' : '▼'} ${Math.abs(t)}% last 7 days vs week before`)

/** the platform pills (All + each platform with its account count) */
export function PlatformPills({ tabs, value, counts, onPick }: { tabs: { key: string; label: string; color: string }[]; value: string; counts: Record<string, number>; onPick: (key: string) => void }) {
  return (
    <div className="sd-pills" role="tablist" aria-label="Platform">
      {tabs.map((t) => (
        <button key={t.key} type="button" role="tab" aria-selected={value === t.key} className={value === t.key ? 'sd-pill is-on' : 'sd-pill'} style={{ ['--c' as string]: t.color }} onClick={() => onPick(t.key)}>
          {t.label} {t.key !== 'all' && <span className="sd-pill-n">{counts[t.key] ?? 0}</span>}
        </button>
      ))}
    </div>
  )
}

/** All: every account together */
export function AllDash({ accs, recent, onOpen }: { accs: Acc[]; recent: Recent; onOpen: (a: Acc) => void }) {
  const rows = useMemo(() => accs.map((a) => ({ a, s: statsOf(a, recent) })), [accs, recent])
  if (!accs.length) return <Empty>No accounts yet. Open a platform and press Connect new account.</Empty>
  const total = sum(rows.map((x) => Number(x.a.last?.followers) || 0))
  const posts = sum(rows.map((x) => x.s.posts))
  const views = sum(rows.map((x) => x.s.views))
  const silent = rows.filter((x) => !x.s.posts && PLATFORMS[x.a.platform]?.posts !== false)
  const falling = rows.filter((x) => x.s.trend != null && x.s.trend < 0)
  const cards = SOCIAL_PAGES.map((p) => {
    const xs = rows.filter((x) => p.kinds.includes(x.a.platform))
    const f = sum(xs.map((x) => Number(x.a.last?.followers) || 0))
    return { p, xs, f, posts: sum(xs.map((x) => x.s.posts)), views: sum(xs.map((x) => x.s.views)) }
  }).filter((c) => c.xs.length)
  const top = rows
    .flatMap((x) => x.s.best.map((p) => ({ p, a: x.a })))
    .sort((x, y) => (y.p.views ?? 0) - (x.p.views ?? 0))
    .slice(0, 5)
  const attention = rows.filter((x) => x.a.status === 'error' || (!x.s.posts && PLATFORMS[x.a.platform]?.posts !== false) || (x.s.trend != null && x.s.trend <= -15))
  const months = (accs[0]?.months ?? []).slice(-6).map((m) => m.m)
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="sd-kpis">
        <Kpi label="All followers" value={short(total)} sub={`${accs.length} accounts on ${cards.length} platforms`} />
        <Kpi label={`Posts, ${DAYS} days`} value={fmt(posts)} sub={`${Math.round(posts / DAYS)} a day, all accounts`} />
        <Kpi label={`Views, ${DAYS} days`} value={views ? short(views) : '–'} sub="all posts with views" />
        <Kpi label="Growing" value={String(rows.filter((x) => x.s.trend != null && x.s.trend > 0).length)} sub="usual views up, last 7 days" tone="up" />
        <Kpi label="Falling or silent" value={String(falling.length + silent.length)} sub={`${silent.length} with no post in ${DAYS} days`} tone="down" />
      </div>

      <div className="sd-plat-cards">
        {cards.map((c) => (
          <button key={c.p.key} type="button" className="card sd-plat-card" style={{ ['--c' as string]: colorOf(c.p.kinds[0]) }} onClick={() => onOpen(c.xs[0].a)}>
            <b>{c.p.label}</b>
            <span className="sd-plat-f">{short(c.f)}</span>
            <span className="muted small">
              {unitOf(c.p.kinds[0])} · {c.xs.length} account{c.xs.length === 1 ? '' : 's'}
            </span>
            <span className="muted small">
              {c.posts} posts · {c.views ? `${short(c.views)} views` : 'no views'}
            </span>
            <span className="sd-bar">
              <span style={{ width: `${total ? (c.f / total) * 100 : 0}%` }} />
            </span>
            <span className="muted small">{total ? ((c.f / total) * 100).toFixed(1) : 0}% of all followers</span>
          </button>
        ))}
      </div>

      <div className="card card-pad stack" style={{ gap: 8 }}>
        <div className="row-between">
          <b>Every account</b>
          <span className="muted small">Click a row for its own dashboard · last {DAYS} days</span>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Account</th>
                <th>Platform</th>
                <th className="num">Followers</th>
                <th className="num">Posts</th>
                <th className="num">Views</th>
                <th className="num">Usual views</th>
                <th className="num">Last 7 days</th>
              </tr>
            </thead>
            <tbody>
              {[...rows]
                .sort((x, y) => (Number(y.a.last?.followers) || 0) - (Number(x.a.last?.followers) || 0))
                .map(({ a, s }) => (
                  <tr key={a.id} style={{ cursor: 'pointer' }} onClick={() => onOpen(a)}>
                    <td>
                      <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                        <AccIcon a={a} tag /> <b>{nameOf(a)}</b>
                      </span>
                    </td>
                    <td>
                      <span className="sd-dot" style={{ background: colorOf(a.platform) }} /> {pageOf(a.platform)?.label ?? PLATFORMS[a.platform]?.label}
                    </td>
                    <td className="num">
                      <b>{fmt(a.last?.followers)}</b>
                    </td>
                    <td className="num">{s.posts}</td>
                    <td className="num">{s.views ? short(s.views) : '–'}</td>
                    <td className="num">{s.med != null ? short(s.med) : '–'}</td>
                    <td className={s.trend == null ? (s.posts ? 'num muted' : 'num text-danger') : s.trend >= 0 ? 'num text-success' : 'num text-danger'}>
                      {s.trend == null ? (s.posts || PLATFORMS[a.platform]?.posts === false ? '–' : 'no posts') : `${s.trend >= 0 ? '▲' : '▼'} ${Math.abs(s.trend)}%`}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="sd-two">
        <div className="card card-pad stack" style={{ gap: 4 }}>
          <b>Top 5 posts, all accounts</b>
          {!top.length && <span className="muted small">No post views yet.</span>}
          {top.map(({ p, a }, i) => (
            <PostRow key={i} p={p} where={`${pageOf(a.platform)?.label ?? ''} · ${nameOf(a)}`} />
          ))}
        </div>
        <section className="od-card" style={{ alignContent: 'start' }}>
          <h3 className="od-card-title">
            <AlertTriangle size={16} /> Needs attention
          </h3>
          {!attention.length ? (
            <span className="muted small">Every account posted and none is falling.</span>
          ) : (
            <div className="od-attn">
              {attention.map(({ a, s }) => {
                const failed = a.status === 'error'
                const silent = !failed && !s.posts
                return (
                  <button key={a.id} type="button" className={`od-attn-row ${failed || silent || (s.trend ?? 0) <= -30 ? 'is-bad' : 'is-warn'}`} onClick={() => onOpen(a)}>
                    <b>{failed ? '!' : silent ? '0' : `${s.trend}%`}</b>
                    <span className="sd-attn-label">
                      <AccIcon a={a} size={18} tag />
                      <span>
                        <span className="sd-attn-name">{nameOf(a)}</span>
                        <span className="muted"> · {failed ? 'the last reading failed' : silent ? `no post in ${DAYS} days` : 'usual views, last 7 days'}</span>
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </section>
      </div>

      {months.length > 1 && (
        <div className="card card-pad stack" style={{ gap: 8 }}>
          <div>
            <b>Month by month</b>
            <div className="muted small">Followers at the end of each month (this month: the latest reading).</div>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Account</th>
                  {months.map((m) => (
                    <th key={m} className="num">
                      {new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {accs.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                        <AccIcon a={a} size={22} tag /> {nameOf(a)}
                      </span>
                    </td>
                    {months.map((m) => {
                      const f = a.months.find((x) => x.m === m)?.f ?? null
                      return (
                        <td key={m} className="num">
                          {f == null ? <span className="muted">—</span> : short(f)}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

function PostRow({ p, where, med, low }: { p: RecentPost; where?: string; med?: number | null; low?: boolean }) {
  const title = (p.text || 'Post').split('\n')[0].slice(0, 110)
  const when = p.posted_at ? shortDate(istDay(Date.parse(p.posted_at))) : ''
  return (
    <div className="sd-post">
      <div style={{ minWidth: 0 }}>
        {p.url ? (
          <a className="sd-post-title" href={p.url} target="_blank" rel="noopener noreferrer">
            {title}
          </a>
        ) : (
          <span className="sd-post-title">{title}</span>
        )}
        <div className="muted small">
          {where ? `${where} · ` : ''}
          {when}
          {!where && ` · ${fmt(p.likes)} likes · ${fmt(p.comments)} comments`}
        </div>
      </div>
      <div className={low ? 'sd-post-v text-danger' : 'sd-post-v text-success'}>
        {short(p.views)} views
        {med ? <div className="small">{((p.views ?? 0) / med).toFixed(1)}× usual</div> : null}
      </div>
    </div>
  )
}

/** a platform: pick an account, then its own dashboard */
export function AccountDash({ accs, recent, accId, onPick, onSettings, onGoal, onAdd, onAddLink, signIn, onRemove, onRefresh, wip, busy }: {
  accs: Acc[]; recent: Recent; accId: string | null; onPick: (id: string) => void; onSettings: (a: Acc) => void; onGoal: (a: Acc) => void
  /** + Add account: the sign-in popup where the platform has one, else the add panel */
  onAdd: () => void
  /** platforms with a sign-in: Add account first asks sign in or public link (signIn = the sign-in's name) */
  onAddLink?: () => void
  signIn?: string
  /** stop tracking the account (its history is kept) */
  onRemove: (a: Acc) => Promise<void>
  /** read this one account now */
  onRefresh: (a: Acc) => void
  /** a platform still being built: no Add account, a Work in progress tag instead */
  wip?: boolean
  busy?: boolean
}) {
  const [removing, setRemoving] = useState<Acc | null>(null)
  const [choosing, setChoosing] = useState(false)
  const a = accs.find((x) => x.id === accId) ?? accs[0]
  const s: Stats | null = useMemo(() => (a ? statsOf(a, recent) : null), [a, recent])
  const addRow = wip ? (
    <span className="sd-wip">Work in progress</span>
  ) : (
    <>
      <button type="button" className="sd-acc sd-acc-add" onClick={() => (onAddLink ? setChoosing(true) : onAdd())} disabled={busy}>
        <Plus size={16} /> Add account
      </button>
      {choosing && onAddLink && (
        <Modal open onClose={() => setChoosing(false)} title="Add account" width={460}>
          <div className="stack" style={{ gap: 10 }}>
            <button
              type="button"
              className="sd-choice"
              onClick={() => {
                setChoosing(false)
                onAdd()
              }}
            >
              <LogIn size={20} />
              <span>
                <b>{signIn ?? 'Sign in'}</b>
                <span className="muted small">Your own account: exact numbers and each post’s views.</span>
              </span>
            </button>
            <button
              type="button"
              className="sd-choice"
              onClick={() => {
                setChoosing(false)
                onAddLink()
              }}
            >
              <Link2 size={20} />
              <span>
                <b>Public link</b>
                <span className="muted small">Paste the account’s link: its public numbers only.</span>
              </span>
            </button>
          </div>
        </Modal>
      )}
    </>
  )
  if (!a || !s)
    return (
      <div className="stack" style={{ gap: 16 }}>
        <div className="sd-accs">{addRow}</div>
        <Empty>{wip ? 'Tracking for this platform is a work in progress.' : 'No accounts here yet. Press Add account.'}</Empty>
      </div>
    )
  const unit = unitOf(a.platform)
  const unitCap = unit.charAt(0).toUpperCase() + unit.slice(1)
  const f = Number(a.last?.followers) || null
  const color = colorOf(a.platform)
  const noViews = a.platform === 'linkedin' || a.platform === 'linkedin_company'
  const maxV = Math.max(1, ...s.perDay.map((d) => d.v))
  const fs = s.snaps.filter((x): x is number => x != null)
  const fMin = fs.length ? Math.min(...fs) : 0
  const fMax = fs.length ? Math.max(...fs) : 1
  // the goal set for this account; none yet: an example (the next round milestone by the end of next quarter)
  const own = !!a.goal
  const sample = f ? nextMilestone(f) : null
  const goal = own ? Number(a.goal) : sample?.goal ?? null
  const goalBy = own ? a.goal_by ?? null : sample?.by ?? null
  const left = goal && f ? Math.max(0, goal - f) : null
  const daysLeft = goalBy ? Math.max(1, Math.ceil((Date.parse(`${goalBy}T00:00:00+05:30`) - Date.now()) / 86400_000)) : null
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="sd-accs">
        {accs.map((x) => (
          <button key={x.id} type="button" className={x.id === a.id ? 'sd-acc is-on' : 'sd-acc'} onClick={() => onPick(x.id)}>
            {isReading(x) && !x.last ? <Loader2 size={16} className="sd-spin" /> : <AccIcon a={x} size={22} />} {nameOf(x)}
          </button>
        ))}
        {addRow}
      </div>

      <div className="card sd-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
          <AccIcon a={a} size={52} />
          <div style={{ minWidth: 0 }}>
            <div className="sd-head-name">{nameOf(a)}</div>
            <div className="muted small">
              {PLATFORMS[a.platform]?.label} · {a.handle}
              {a.grp ? ` · ${a.grp}` : ''}
            </div>
            {a.status === 'error' && a.error && <div className="text-danger small">Last reading failed: {a.error}</div>}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          {isReading(a) ? (
            <div className="sd-reading">
              <Loader2 size={18} className="sd-spin" /> {a.last ? 'Reading the latest numbers…' : 'Fetching account details…'}
            </div>
          ) : (
            <div style={{ textAlign: 'right' }}>
              <div className="sd-head-f">{fmt(f)}</div>
              <div className="muted small">{unit} today</div>
            </div>
          )}
          <button type="button" className="btn btn-ghost btn-icon" title="Read this account now" aria-label="Read this account now" disabled={busy || isReading(a)} onClick={() => onRefresh(a)}>
            <RefreshCw size={18} className={isReading(a) ? 'sd-spin' : undefined} />
          </button>
          <button type="button" className="btn btn-ghost btn-icon" title="Account settings" aria-label="Account settings" onClick={() => onSettings(a)}>
            <Settings2 size={18} />
          </button>
          <button type="button" className="btn btn-ghost btn-icon danger-text" title="Remove account" aria-label="Remove account" onClick={() => setRemoving(a)}>
            <Trash2 size={18} />
          </button>
        </div>
      </div>

      {isReading(a) && !a.last ? (
        <div className="card card-pad sd-fetching">
          <Loader2 size={28} className="sd-spin" />
          <b>Fetching {nameOf(a)} from {VIA[a.platform] ?? 'the platform'}…</b>
          <span className="muted small">Its name, picture, {unit} and recent posts. This takes a minute or two; the page updates by itself.</span>
        </div>
      ) : (
      <>
      <div className="sd-kpis">
        <Kpi label={unitCap} value={short(f)} sub={(a.last?.extra as { rounded?: boolean } | null)?.rounded ? 'YouTube rounds this number' : a.last?.day ? `read on ${shortDate(a.last.day)}` : 'not read yet'} />
        <Kpi label={`Posts, ${DAYS} days`} value={String(s.posts)} sub={s.posts ? `${(s.posts / DAYS).toFixed(1)} a day` : 'no posts'} tone={s.posts ? undefined : 'down'} />
        <Kpi label={`Views, ${DAYS} days`} value={s.hasViews ? short(s.views) : '–'} sub={noViews ? 'LinkedIn does not share views' : 'on the posts of these days'} />
        <Kpi label="Typical views a post" value={s.med != null ? short(s.med) : '–'} sub={trendText(s.trend) || 'median'} tone={s.trend == null ? undefined : s.trend >= 0 ? 'up' : 'down'} />
        <Kpi label="Engagement" value={s.eng != null ? `${s.eng.toFixed(2)}%` : '–'} sub="likes + comments per view" />
      </div>

      <div className="sd-two">
        <div className="card card-pad stack" style={{ gap: 10 }}>
          <div className="row-between">
            <b>Goal</b>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {!own && goal && goalBy && <span className="muted small">example: next milestone by {shortDate(goalBy)}</span>}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onGoal(a)}>
                {own ? <Pencil size={13} /> : <Target size={13} />} {own ? 'Change' : 'Set your own'}
              </button>
            </span>
          </div>
          {goal && f ? (
            <>
              <div>
                {fmt(f)} now → <b>{fmt(goal)}</b> {unit}
                {own && goalBy ? ` by ${shortDate(goalBy)}` : ''}
              </div>
              <div className="sd-bar sd-bar-lg">
                <span style={{ width: `${Math.min(100, (f / goal) * 100)}%`, background: color }} />
              </div>
              <div className="small" style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
                <span>
                  <b>{Math.min(100, Math.round((f / goal) * 100))}%</b> there
                </span>
                <span>
                  <b>{fmt(left)}</b> to go
                </span>
                {daysLeft && left ? (
                  <span>
                    needs <b>{fmt(Math.ceil(left / daysLeft))}</b> new {unit} a day
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <span className="muted small">The goal shows once the account has its first reading.</span>
          )}
        </div>
        <div className="card card-pad stack" style={{ gap: 10 }}>
          <div className="row-between">
            <b>{unitCap}, day by day</b>
            <span className="muted small">read every morning</span>
          </div>
          <div className="sd-chart" style={{ height: 96 }}>
            {s.snaps.map((v, i) => {
              const prev = s.snaps.slice(0, i).reverse().find((x) => x != null)
              const h = v == null ? 3 : fs.length < 2 ? 64 : 12 + ((v - fMin) / (fMax - fMin || 1)) * 70
              return (
                <div key={i} className="sd-col" title={v == null ? 'no reading' : `${fmt(v)}${prev != null ? ` (${v - prev >= 0 ? '+' : ''}${fmt(v - prev)})` : ''}`}>
                  <span className="sd-col-bar" style={{ height: h, background: v == null ? 'var(--line)' : prev != null && v < prev ? 'var(--danger)' : color }} />
                  <span className="sd-col-l">{Number(s.days[i].slice(8))}</span>
                </div>
              )
            })}
          </div>
          {fs.length < 2 && <span className="muted small">The chart fills in as a reading is taken each morning.</span>}
        </div>
      </div>

      <div className="card card-pad stack" style={{ gap: 10 }}>
        <div className="row-between">
          <b>{noViews ? 'Posts, day by day' : 'Views of each day’s posts'}</b>
          <span className="muted small">
            {shortDate(s.days[0])} to {shortDate(s.days[DAYS - 1])}
          </span>
        </div>
        <div className="sd-chart" style={{ height: 190 }}>
          {s.perDay.map((d) => (
            <div key={d.day} className="sd-col">
              <span className="sd-col-v">{!noViews && d.v ? short(d.v) : ''}</span>
              <span className="sd-col-bar" style={{ height: noViews ? (d.n ? 10 + d.n * 22 : 3) : d.v ? Math.max(4, Math.sqrt(d.v / maxV) * 130) : 3, background: d.v || (noViews && d.n) ? color : 'var(--line)' }} />
              <span className="sd-col-l">{Number(d.day.slice(8))}</span>
              <span className="sd-col-n">{d.n ? `${d.n} post${d.n === 1 ? '' : 's'}` : ''}</span>
            </div>
          ))}
        </div>
        <span className="muted small">
          {noViews ? 'LinkedIn does not share views: each bar is the posts that day.' : 'Bar height is on a square-root scale, so one viral day does not flatten the rest. Newer posts have had fewer days to gather views.'}
        </span>
      </div>

      {!noViews && (
        <div className="sd-two">
          <div className="card card-pad stack" style={{ gap: 4 }}>
            <b>Best posts, last {DAYS} days</b>
            {!s.best.length && <span className="muted small">No post views to rank for this account.</span>}
            {s.best.map((p, i) => (
              <PostRow key={i} p={p} med={s.med} />
            ))}
          </div>
          <div className="card card-pad stack" style={{ gap: 4 }}>
            <b>Weakest posts</b>
            {!s.weak.length && <span className="muted small">Too few posts to call any weak.</span>}
            {s.weak.map((p, i) => (
              <PostRow key={i} p={p} med={s.med} low />
            ))}
          </div>
        </div>
      )}

      </>
      )}

      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        title={`Remove ${removing ? nameOf(removing) : ''}?`}
        message="It is no longer tracked and leaves this list. Its history is kept: connect or add it again any time and the old numbers come back."
        confirmLabel="Remove"
        busy={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          const r = removing!
          setRemoving(null)
          await onRemove(r)
        }}
      />
    </div>
  )
}

/** the account's goal, in the side panel */
export function GoalDrawer({ a, onClose, onSave }: { a: Acc; onClose: () => void; onSave: (goal: string, by: string) => Promise<void> }) {
  const [goal, setGoal] = useState(a.goal ? String(a.goal) : '')
  const [by, setBy] = useState(a.goal_by ?? '')
  const [busy, setBusy] = useState(false)
  const unit = unitOf(a.platform)
  return (
    <Drawer
      open
      onClose={onClose}
      title={`Goal · ${nameOf(a)}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await onSave(goal, by)
              setBusy(false)
            }}
          >
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <FormSection title="Goal">
        <Label htmlFor="sd-goal">
          {unit.charAt(0).toUpperCase() + unit.slice(1)} to reach
        </Label>
        <TextInput id="sd-goal" type="number" min={0} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder={a.last?.followers ? `now ${fmt(a.last.followers)}` : ''} />
        <Label htmlFor="sd-goal-by">By</Label>
        <TextInput id="sd-goal-by" type="date" value={by} onChange={(e) => setBy(e.target.value)} />
        <Hint>Leave the number empty and save to remove the goal.</Hint>
      </FormSection>
    </Drawer>
  )
}
