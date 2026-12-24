import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CalendarClock, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Pencil, Plus, Send, Trash2, XCircle } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Act, Acts } from '@/components/Acts'
import { Button } from '@/components/Button'
import { Flash } from '@/components/Flash'
import { MultiSelect } from '@/components/MultiSelect'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, Empty, PageHead, Paged, StatCard } from '@/components/ui'
import { db } from '@/lib/supabase'
import { useKept } from '@/lib/useKept'
import { useTenant } from '@/tenant/useTenant'
import { addDays, fmtDay, fmtTime, isoDay, loadPosts, monthOf, shownStatus, STATUS, todayIso, type PostStatus, type SmPost } from './api'
import { PostDrawer } from './PostDrawer'

const FILTERS = { channels: [] as string[], platforms: [] as string[], types: [] as string[], status: [] as string[] }
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MAX_CHIPS = 3
const HOUR_PX = 48
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
type View = 'list' | 'day' | 'week' | 'month'
const VIEWS: { id: View; label: string }[] = [
  { id: 'list', label: 'List' },
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
]
/** Monday of the week holding the day */
const weekStart = (s: string) => addDays(s, -((new Date(`${s}T00:00:00`).getDay() + 6) % 7))

/** Social media → Post Calendar: what each account should post, when, and whether it went out. */
export function PostCalendarPage() {
  const tenant = useTenant()
  const { can } = useAuth()
  const canEdit = can('social_posts', 'edit')
  const today = todayIso()
  // the day the view is on (Day: that day; Week: its week; Month and List: its month)
  const [anchor, setAnchor] = useKept(`sp.${tenant.id}.anchor`, today)
  const [view, setViewRaw] = useKept<View>(`sp.${tenant.id}.view2`, 'month')
  const [f, setF] = useKept(`sp.${tenant.id}.f`, FILTERS)
  const [q, setQ] = useKept(`sp.${tenant.id}.q`, '')
  // List view can be narrowed to one day (a calendar day's "+ more")
  const [oneDay, setOneDay] = useState<string | null>(null)
  const set = <K extends keyof typeof FILTERS>(k: K, v: string[]) => setF((x) => ({ ...x, [k]: v }))
  const [rows, setRows] = useState<SmPost[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string>()
  const [open, setOpen] = useState<{ post: SmPost | null; day?: string; time?: string } | null>(null)
  const [removing, setRemoving] = useState<SmPost | null>(null)
  const [busy, setBusy] = useState(false)
  const setView = (v: View) => (setViewRaw(v), setOneDay(null))
  const m = monthOf(anchor)
  const wk = { from: weekStart(anchor), to: addDays(weekStart(anchor), 6) }
  // the period on screen: the cards count it
  const period = view === 'day' ? { from: anchor, to: anchor } : view === 'week' ? wk : m
  // load the month and the week around the day (a week can cross months)
  const from = wk.from < m.from ? wk.from : m.from
  const to = wk.to > m.to ? wk.to : m.to

  const load = useCallback(() => {
    loadPosts(tenant.id, from, to).then(
      (r) => (setRows(r), setError(null)),
      (e: Error) => setError(e.message),
    )
  }, [tenant.id, from, to])
  useEffect(load, [load])

  const all = useMemo(() => (rows ?? []).map((p) => ({ ...p, shown: shownStatus(p) })), [rows])
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return all.filter(
      (p) =>
        p.post_on >= period.from &&
        p.post_on <= period.to &&
        (!f.channels.length || f.channels.includes(p.channel)) &&
        (!f.platforms.length || f.platforms.includes(p.platform)) &&
        (!f.types.length || f.types.includes(p.content_type)) &&
        (!f.status.length || f.status.includes(p.shown)) &&
        (!s || `${p.title ?? ''} ${p.remark ?? ''} ${p.channel} ${p.platform}`.toLowerCase().includes(s)),
    )
  }, [all, f, q, period.from, period.to])
  const opts = (k: 'channel' | 'platform' | 'content_type') => [...new Set(all.map((p) => p[k]))].sort().map((v) => ({ value: v, label: v }))
  const count = (s: PostStatus) => shown.filter((p) => p.shown === s).length
  const anyFilter = !!q || Object.values(f).some((x) => x.length)
  const byDay = useMemo(() => {
    const out = new Map<string, typeof shown>()
    for (const p of shown) out.set(p.post_on, [...(out.get(p.post_on) ?? []), p])
    return out
  }, [shown])

  async function setStatus(p: SmPost, status: PostStatus) {
    const { error: e } = await db().from('sm_posts').update({ status }).eq('id', p.id)
    if (e) return setError(e.message)
    setNotice(`${p.channel} · ${p.platform}: ${STATUS[status].label}.`)
    load()
  }
  async function remove() {
    if (!removing) return
    setBusy(true)
    const { error: e } = await db().from('sm_posts').delete().eq('id', removing.id)
    setBusy(false)
    if (e) return setError(e.message)
    setNotice('Post deleted.')
    setRemoving(null)
    load()
  }

  // the month grid, Monday first, with the days around it to fill the weeks
  const first = new Date(`${m.from}T00:00:00`)
  const start = addDays(m.from, -((first.getDay() + 6) % 7))
  const days: string[] = []
  for (let d = start; d <= m.to || days.length % 7; d = addDays(d, 1)) days.push(d)
  const monthLabel = first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  const short = (s: string) => new Date(`${s}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  const label = view === 'day' ? fmtDay(anchor) : view === 'week' ? `${short(wk.from)} – ${short(wk.to)} ${wk.to.slice(0, 4)}` : monthLabel
  const shift = (n: number) => {
    if (view === 'day') setAnchor(addDays(anchor, n))
    else if (view === 'week') setAnchor(addDays(anchor, 7 * n))
    else {
      const d = new Date(`${m.from}T00:00:00`)
      d.setMonth(d.getMonth() + n)
      setAnchor(isoDay(d))
    }
    setOneDay(null)
  }
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(wk.from, i))
  // ---------- Day / Week: the same time grid as the Calendar; a post takes an hour, posts at one time sit side by side ----------
  function timeGrid(cols: string[]) {
    const timed = cols.flatMap((d) => (byDay.get(d) ?? []).filter((p) => p.post_time))
    const fromH = Math.min(8, ...timed.map((p) => Math.floor(mins(p.post_time!) / 60)))
    const toH = Math.max(20, ...timed.map((p) => Math.floor(mins(p.post_time!) / 60) + 1))
    const hours = Array.from({ length: toH - fromH }, (_, i) => fromH + i)
    const now = new Date()
    const nowMin = now.getHours() * 60 + now.getMinutes()
    const grid = `56px repeat(${cols.length}, minmax(${cols.length > 1 ? 110 : 200}px, 1fr))`
    return (
      <div className="cal-wrap">
        <div className="tg" style={{ minWidth: cols.length > 1 ? 56 + 7 * 110 : undefined }}>
          <div className="tg-row tg-head" style={{ gridTemplateColumns: grid }}>
            <div />
            {cols.map((d) => (
              <button key={d} type="button" className={['tg-dayhead', d === today && 'is-today'].filter(Boolean).join(' ')} onClick={() => (setAnchor(d), setView('day'))}>
                <small>{new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' })}</small>
                <b>{Number(d.slice(8))}</b>
              </button>
            ))}
          </div>
          {/* only when a post here has no time (as the Calendar shows "All day" only when needed) */}
          {cols.some((d) => (byDay.get(d) ?? []).some((p) => !p.post_time)) && (
            <div className="tg-row tg-allday" style={{ gridTemplateColumns: grid }}>
              <div className="tg-label">No time</div>
              {cols.map((d) => (
                <div key={d} className="tg-allday-cell">
                  {(byDay.get(d) ?? []).filter((p) => !p.post_time).map(chip)}
                </div>
              ))}
            </div>
          )}
          <div className="tg-row tg-body" style={{ gridTemplateColumns: grid }}>
            <div className="tg-hours">
              {hours.map((h) => (
                <div key={h} className="tg-hour-label" style={{ height: HOUR_PX }}>
                  {new Date(2000, 0, 1, h).toLocaleTimeString('en-IN', { hour: 'numeric' })}
                </div>
              ))}
            </div>
            {cols.map((d) => {
              const list = (byDay.get(d) ?? []).filter((p) => p.post_time)
              return (
                <div
                  key={d}
                  className={['tg-col', canEdit && 'is-clickable'].filter(Boolean).join(' ')}
                  style={{ height: hours.length * HOUR_PX }}
                  onClick={(ev) => {
                    if (!canEdit || (ev.target as HTMLElement).closest('.tg-event')) return
                    const top = ev.currentTarget.getBoundingClientRect().top
                    const m = fromH * 60 + Math.floor(((ev.clientY - top) / HOUR_PX) * 4) * 15
                    setOpen({ post: null, day: d, time: hhmm(Math.max(0, Math.min(23 * 60 + 45, m))) })
                  }}
                >
                  {hours.map((h) => (
                    <div key={h} className="tg-slot" style={{ height: HOUR_PX }} />
                  ))}
                  {d === today && nowMin >= fromH * 60 && nowMin <= toH * 60 && <div className="tg-now" style={{ top: ((nowMin - fromH * 60) / 60) * HOUR_PX }} />}
                  {(() => {
                    // posts at one time: shown one by one when few, else as one block ("12 posts") that opens the day
                    const limit = cols.length > 1 ? 2 : 8
                    const byTime = new Map<string, typeof list>()
                    for (const p of list) byTime.set(p.post_time!.slice(0, 5), [...(byTime.get(p.post_time!.slice(0, 5)) ?? []), p])
                    const units = [...byTime.entries()].flatMap(([t, ps]) => (ps.length > limit ? [{ t, ps }] : ps.map((p) => ({ t, ps: [p] }))))
                    return units.map((u, _i, arr) => {
                      const s = mins(u.t)
                      const overl = arr.filter((o) => {
                        const os = mins(o.t)
                        return os < s + 60 && os + 60 > s
                      })
                      const idx = overl.indexOf(u)
                      const style = {
                        top: ((s - fromH * 60) / 60) * HOUR_PX,
                        height: HOUR_PX - 2,
                        left: `calc(${(idx / overl.length) * 100}% + 2px)`,
                        width: `calc(${100 / overl.length}% - 4px)`,
                      }
                      if (u.ps.length > 1) {
                        const miss = u.ps.filter((p) => p.shown === 'missed').length
                        const sched = u.ps.filter((p) => p.shown === 'scheduled').length
                        const tone: PostStatus = miss ? 'missed' : sched ? 'scheduled' : 'published'
                        return (
                          <button
                            key={`g-${u.t}`}
                            type="button"
                            className="tg-event"
                            style={{ ...style, ['--c' as string]: STATUS[tone].color }}
                            onClick={(ev) => {
                              ev.stopPropagation()
                              setAnchor(d)
                              // from a week: open the day; from the day: the list of that day's posts
                              if (cols.length > 1) setView('day')
                              else (setViewRaw('list'), setOneDay(d))
                            }}
                            title={`${fmtTime(u.t)}: ${u.ps.map((p) => `${p.channel} · ${p.platform}`).join(', ')}`}
                          >
                            <b>{u.ps.length} posts</b>
                            <span>
                              {fmtTime(u.t)}
                              {miss ? ` · ${miss} missed` : sched ? ` · ${sched} scheduled` : ' · all published'}
                            </span>
                          </button>
                        )
                      }
                      const p = u.ps[0]
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className="tg-event"
                          style={{ ...style, ['--c' as string]: STATUS[p.shown].color }}
                          onClick={(ev) => {
                            ev.stopPropagation()
                            setOpen({ post: p })
                          }}
                          title={`${p.channel} · ${p.platform} · ${p.content_type}${p.title ? ` · ${p.title}` : ''} · ${fmtTime(p.post_time)} · ${STATUS[p.shown].label}`}
                        >
                          <b>
                            {p.channel} · {p.platform}
                          </b>
                          <span>
                            {fmtTime(p.post_time)} · {STATUS[p.shown].label}
                          </span>
                          {cols.length === 1 && p.title && <span>{p.title}</span>}
                        </button>
                      )
                    })
                  })()}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  const chip = (p: (typeof shown)[number]) => (
    <button
      key={p.id}
      type="button"
      className="cal-chip"
      style={{ ['--c' as string]: STATUS[p.shown].color }}
      onClick={(ev) => {
        ev.stopPropagation()
        setOpen({ post: p })
      }}
      title={`${p.channel} · ${p.platform} · ${p.content_type}${p.title ? ` · ${p.title}` : ''} · ${STATUS[p.shown].label}`}
    >
      {p.post_time && <span className="cal-time">{fmtTime(p.post_time)}</span>}
      {p.channel} · {p.platform}
    </button>
  )
  const listed = oneDay ? shown.filter((p) => p.post_on === oneDay) : shown

  return (
    <>
      <PageHead
        title="Post Calendar"
        subtitle="What each account should post and when: platform, type, title and status. A post still Scheduled after its time shows as Missed."
        actions={
          canEdit ? (
            <Button onClick={() => setOpen({ post: null })}>
              <Plus size={16} /> Add post
            </Button>
          ) : undefined
        }
      />
      {error && <div className="alert alert-error">{error}</div>}
      <Flash msg={notice} dep={notice} />
      <div className="stat-grid">
        <StatCard icon={CalendarDays} tone="brand" value={shown.length} label="Planned" hint={label} onClick={() => set('status', [])} />
        <StatCard icon={CheckCircle2} tone="success" value={count('published')} label="Published" hint={shown.length ? `${Math.round((count('published') / shown.length) * 100)}% of planned` : undefined} onClick={() => set('status', ['published'])} />
        <StatCard icon={AlertTriangle} tone="danger" value={count('missed')} label="Missed" hint="not posted on time" onClick={() => set('status', ['missed'])} />
        <StatCard icon={CalendarClock} tone="info" value={count('scheduled')} label="Scheduled" hint="still to go out" onClick={() => set('status', ['scheduled'])} />
        <StatCard icon={XCircle} tone="ink" value={count('content_na')} label="Content NA" hint="no content ready" onClick={() => set('status', ['content_na'])} />
      </div>
      <div className="panel">
        <div className="panel-bar">
          <div className="row cal-nav">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => (setAnchor(today), setOneDay(null))}>
              Today
            </button>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => shift(-1)} aria-label="Previous">
              <ChevronLeft size={18} />
            </button>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => shift(1)} aria-label="Next">
              <ChevronRight size={18} />
            </button>
            <b className="cal-label">{label}</b>
          </div>
          <div className="row">
            <div className="seg">
              {VIEWS.map((v) => (
                <button key={v.id} type="button" className={view === v.id ? 'is-active' : undefined} onClick={() => setView(v.id)}>
                  {v.label}
                </button>
              ))}
            </div>
          </div>
          {/* the filters on their own line under the dates, as on the Calendar */}
          <div className="row cal-filters">
            <input className="input input-sm cal-filter" type="search" placeholder="Search posts" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
            <MultiSelect className="input-sm filter-select cal-filter" value={f.channels} onChange={(v) => set('channels', v)} placeholder="All accounts" noun="accounts" ariaLabel="Account" options={opts('channel')} />
            <MultiSelect className="input-sm filter-select cal-filter" value={f.platforms} onChange={(v) => set('platforms', v)} placeholder="All platforms" noun="platforms" ariaLabel="Platform" options={opts('platform')} />
            <MultiSelect className="input-sm filter-select cal-filter" value={f.types} onChange={(v) => set('types', v)} placeholder="All types" noun="types" ariaLabel="Type" options={opts('content_type')} />
            <MultiSelect
              className="input-sm filter-select cal-filter"
              value={f.status}
              onChange={(v) => set('status', v)}
              placeholder="All statuses"
              noun="statuses"
              ariaLabel="Status"
              options={(Object.keys(STATUS) as PostStatus[]).map((k) => ({ value: k, label: STATUS[k].label }))}
            />
            {(anyFilter || oneDay) && (
              <button type="button" className="clear-btn" onClick={() => (setF(FILTERS), setQ(''), setOneDay(null))}>
                Clear filters
              </button>
            )}
          </div>
        </div>
        {!rows ? (
          <div className="empty">Loading…</div>
        ) : view === 'day' || view === 'week' ? (
          timeGrid(view === 'day' ? [anchor] : weekDays)
        ) : view === 'month' ? (
          <div className="cal-wrap">
            <div className="cal-grid">
              {WEEK.map((w) => (
                <div key={w} className="cal-head">
                  {w}
                </div>
              ))}
              {days.map((d) => {
                const list = byDay.get(d) ?? []
                const out = d < m.from || d > m.to
                return (
                  <div
                    key={d}
                    className={['cal-cell', out && 'is-out', canEdit && 'is-clickable'].filter(Boolean).join(' ')}
                    onClick={canEdit ? () => setOpen({ post: null, day: d }) : undefined}
                    title={canEdit ? `Add a post on ${fmtDay(d)}` : undefined}
                  >
                    <button
                      type="button"
                      className={d === today ? 'cal-day is-today' : 'cal-day'}
                      onClick={(ev) => {
                        ev.stopPropagation()
                        setAnchor(d)
                        setViewRaw('day')
                      }}
                      title="Open this day"
                    >
                      {Number(d.slice(8))}
                    </button>
                    {list.slice(0, MAX_CHIPS).map(chip)}
                    {list.length > MAX_CHIPS && (
                      <button
                        type="button"
                        className="cal-more"
                        onClick={(ev) => {
                          ev.stopPropagation()
                          setAnchor(d)
                          setViewRaw('day')
                        }}
                      >
                        +{list.length - MAX_CHIPS} more
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        ) : !listed.length ? (
          <Empty icon={Send}>{all.length ? 'No post for these filters.' : `No posts planned in ${monthLabel} yet.`}</Empty>
        ) : (
          <>
            {oneDay && <div className="muted small ve-pad">Showing {fmtDay(oneDay)} only.</div>}
            <Paged rows={listed} reset={[f, q, anchor, oneDay]}>
              {(page) => (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Time</th>
                        <th>Account</th>
                        <th>Platform</th>
                        <th>Type</th>
                        <th style={{ minWidth: 220 }}>Title</th>
                        <th>Status</th>
                        <th>Remark</th>
                        {canEdit && <th />}
                      </tr>
                    </thead>
                    <tbody>
                      {page.map((p) => (
                        <tr key={p.id} className={canEdit ? 'is-clickable' : undefined} onClick={canEdit ? () => setOpen({ post: p }) : undefined}>
                          <td className="nowrap">{fmtDay(p.post_on)}</td>
                          <td className="nowrap">{fmtTime(p.post_time) || <span className="muted">—</span>}</td>
                          <td className="nowrap">
                            <b>{p.channel}</b>
                          </td>
                          <td className="nowrap">{p.platform}</td>
                          <td className="nowrap">{p.content_type}</td>
                          <td>{p.title || <span className="muted">—</span>}</td>
                          <td onClick={(e) => e.stopPropagation()}>
                            {canEdit ? (
                              <div style={{ width: 150 }}>
                                <SearchSelect
                                  value={p.status}
                                  onChange={(v) => v && v !== p.status && void setStatus(p, v as PostStatus)}
                                  options={(Object.keys(STATUS) as PostStatus[]).map((k) => ({ value: k, label: STATUS[k].label }))}
                                  ariaLabel="Status"
                                />
                                {p.shown === 'missed' && p.status === 'scheduled' && <span className="badge badge-danger" style={{ marginTop: 4 }}>Missed</span>}
                              </div>
                            ) : (
                              <span className={`badge ${STATUS[p.shown].badge}`}>{STATUS[p.shown].label}</span>
                            )}
                          </td>
                          <td className="small muted">{p.remark}</td>
                          {canEdit && (
                            <td>
                              <Acts>
                                <Act icon={Pencil} label="Edit" onClick={() => setOpen({ post: p })} />
                                <Act icon={Trash2} label="Delete" tone="danger" onClick={() => setRemoving(p)} />
                              </Acts>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Paged>
          </>
        )}
      </div>
      <div className="cal-legend">
        {(Object.keys(STATUS) as PostStatus[]).map((k) => (
          <span key={k} className="stage-pill" style={{ ['--c' as string]: STATUS[k].color }}>
            {STATUS[k].label}
          </span>
        ))}
      </div>
      {open && (
        <PostDrawer
          post={open.post}
          day={open.day}
          time={open.time}
          channels={[...new Set(all.map((p) => p.channel))]}
          onClose={() => setOpen(null)}
          onSaved={(msg) => {
            setOpen(null)
            setNotice(msg)
            load()
          }}
        />
      )}
      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        title="Delete this post?"
        message={removing ? `${removing.channel} · ${removing.platform} on ${fmtDay(removing.post_on)}${removing.title ? ` (“${removing.title}”)` : ''}. This can’t be undone.` : ''}
        confirmLabel="Delete"
        danger
        busy={busy}
        onConfirm={() => void remove()}
        onCancel={() => setRemoving(null)}
      />
    </>
  )
}
