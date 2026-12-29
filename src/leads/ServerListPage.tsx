import { BT } from '@/auth/auth-context'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { withRetry } from '@/lib/retry'
import { useNavigate } from 'react-router'
import { BadgeIndianRupee, CalendarClock, Download, Flame, GraduationCap, KanbanSquare, List, Plus, ShoppingBag, Upload, Users, Video, Wallet } from 'lucide-react'
import { useBoardView } from '@/components/Kanban'
import { ServerBoard, type BoardCol } from './ServerBoard'
import { WebinarBoard } from './WebinarBoard'
import { activeType } from '@/business/activeType'
import { useAuth } from '@/auth/useAuth'
import { useBusiness } from '@/business/useBusiness'
import { defaultRange, DateRangePicker, type Range } from '@/components/DateRange'
import { Flash } from '@/components/Flash'
import { MultiSelect } from '@/components/MultiSelect'
import { Select } from '@/components/Field'
import { Empty, PageFoot, PageHead, SearchInput, StatCard } from '@/components/ui'
import { listFunnels } from '@/funnels/api'
import type { FunnelRow } from '@/funnels/types'
import { db } from '@/lib/supabase'
import { cn } from '@/lib/cn'
import { listProducts } from '@/masters/api'
import { useTenant } from '@/tenant/useTenant'
import { useTerm } from '@/tenant/useTerm'
import { listMemberOptions, listSources } from './api'
import { ImportLeadsModal } from './ImportLeadsModal'
import { fullName, money, TEMPERATURES, tempOf } from './labels'
import { QuickAddLead } from './QuickAddLead'
import type { MemberOption, Option } from './types'
import { StatusPill, statusOf, useLeadStatuses } from './leadStatus'
import { LeadWorkList } from './LeadWorkList'
import { listWebinars } from '@/webinars/api'
import { useWebinarTypes } from '@/webinars/webinarTypes'

type Mode = 'enquiries' | 'students'
type Row = {
  id: string
  first_name: string
  last_name: string | null
  phone: string
  email: string | null
  city: string | null
  source_id: string | null
  owner_id: string | null
  /** Lead Status (none: the first, Inquiry) */
  lead_status_id?: string | null
  temperature: string | null
  tags: string[] | null
  created_at: string
  next_follow_up_at: string | null
  purchases: number
  billed: number
  paid: number
  first_date: string | null
  last_date: string | null
  /** the moment of the first / last purchase (null: only the day is known) */
  first_at?: string | null
  last_at?: string | null
  last_course: string | null
}
type Stats = { total: number; new_week: number; new_students_week: number; due: number; overdue: number; purchases: number; billed: number; paid: number; hot: number; warm: number; cold: number }
type Page = { total: number; rows: Row[]; stats: Stats }

const clock = (d: string | null | undefined) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }) : '')
const day = (d: string | null) => (d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const SORTS: Record<Mode, { value: string; label: string }[]> = {
  enquiries: [
    { value: 'newest', label: 'Newest first' },
    { value: 'oldest', label: 'Oldest first' },
    { value: 'follow_up', label: 'Follow-up date' },
    { value: 'follow_up_desc', label: 'Follow-up date, latest first' },
    { value: 'name', label: 'Name A–Z' },
    { value: 'name_desc', label: 'Name Z–A' },
  ],
  students: [
    { value: 'last_purchase', label: 'Latest purchase first' },
    { value: 'since', label: 'Newest customer first' },
    { value: 'since_asc', label: 'Oldest customer first' },
    { value: 'last_purchase_asc', label: 'Oldest purchase first' },
    { value: 'revenue', label: 'Highest paid first' },
    { value: 'revenue_asc', label: 'Lowest paid first' },
    { value: 'purchases', label: 'Most purchases first' },
    { value: 'purchases_asc', label: 'Fewest purchases first' },
    { value: 'name', label: 'Name A–Z' },
    { value: 'name_desc', label: 'Name Z–A' },
  ],
}

/** a header that sorts on the server: first click one order, again the reverse (both are in the sort menu too) */
function ColSort({
  first,
  second,
  sort,
  onSort,
  right,
  asc,
  children,
}: {
  first: string
  second: string
  sort: string
  onSort: (v: string) => void
  right?: boolean
  asc?: boolean
  children: React.ReactNode
}) {
  const on = sort === first || sort === second
  return (
    <th
      className={cn('sort-th', on && 'is-sorted')}
      data-dir={sort === first ? (asc ? 'asc' : 'desc') : sort === second ? (asc ? 'desc' : 'asc') : ''}
      style={right ? { textAlign: 'right' } : undefined}
      onClick={() => onSort(sort === first ? second : first)}
    >
      {children}
    </th>
  )
}

/**
 * Enquiries / Students for big workspaces (tenants.extra_pages has 'server-lists'): the database searches, filters,
 * sorts and counts (public.leads_page) and sends one page at a time, so it opens fast with 50,000+ people.
 * Enquiries = bought nothing; Students = paid for at least one purchase.
 */
/** `fixed`: a list of one course's buyers (e.g. Inner Circle): the course filter is locked to it */
export type FixedCourse = { courseId: string; title: string; subtitle: string; key: string }

export function ServerListPage({ mode, fixed }: { mode: Mode; fixed?: FixedCourse }) {
  const tenant = useTenant()
  const term = useTerm()
  const navigate = useNavigate()
  const { can } = useAuth()
  const { selected, sub } = useBusiness()
  const students = mode === 'students'
  // no lead owners in this workspace (e.g. Dr. Amiett Kumar): no Owner filter or column
  const noOwner = !!tenant.extra_pages?.includes('no-lead-owner')
  const tmIds = !!tenant.extra_pages?.includes('courses-from-tagmango')
  const key = `srvlist.${fixed ? fixed.key : mode}.${tenant.id}`
  const kept = useMemo(() => {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? '{}') as Record<string, unknown>
    } catch {
      return {}
    }
  }, [key])

  const [q, setQ] = useState(String(kept.q ?? ''))
  const [debounced, setDebounced] = useState(q)
  // filters take several values (none ticked = all); older saved filters were one value
  const many = (v: unknown) => (Array.isArray(v) ? v.map(String) : v ? [String(v)] : [])
  const [source, setSource] = useState<string[]>(many(kept.source))
  const [owner, setOwner] = useState<string[]>(many(kept.owner))
  // Lead Status (Masters → Lead statuses): leads with any of the statuses picked
  const [status, setStatus] = useState<string[]>(many(kept.status))
  const statuses = useLeadStatuses(tenant.id)
  const [temp, setTemp] = useState<string[]>(many(kept.temp))
  // Tags filter: leads with any of the tags picked
  // Webinar filter (in place of Tags): BizDock webinars / batches (w:<id>) and the imported webinar tags (t:<tag>)
  const [webinarSel, setWebinarSel] = useState<string[]>(many(kept.webinar))
  const tag = useMemo(() => webinarSel.filter((v) => v.startsWith('t:')).map((v) => v.slice(2)), [webinarSel])
  const webinarIds = useMemo(() => webinarSel.filter((v) => v.startsWith('w:')).map((v) => v.slice(2)), [webinarSel])
  // y:<id> = a whole webinar type (its webinars + its imported tags)
  const wtypeIds = useMemo(() => webinarSel.filter((v) => v.startsWith('y:')).map((v) => v.slice(2)), [webinarSel])
  const webinarTypes = useWebinarTypes(tenant.id)
  const [webinarList, setWebinarList] = useState<{ id: string; title: string; is_batch?: boolean }[]>([])
  const [tagOptions, setTagOptions] = useState<{ tag: string; n: number }[]>([])
  const [course, setCourse] = useState<string[]>(fixed ? [fixed.courseId] : many(kept.course))
  const [range, setRange] = useState<Range>((kept.range as Range) ?? defaultRange())
  const [sort, setSort] = useState(String(kept.sort ?? SORTS[mode][0].value))
  const [page, setPage] = useState(Number(kept.page ?? 1))
  const [perPage, setPerPage] = useState(Number(kept.perPage ?? 20))
  const [data, setData] = useState<Page | null>(null)
  // TagMango payments that failed, for the leads on this page (count, last try, its course)
  const [tries, setTries] = useState<Record<string, { n: number; last: string; course: string }>>({})
  useEffect(() => {
    const ids = (data?.rows ?? []).map((r) => r.id)
    if (mode !== 'enquiries' || !ids.length) return setTries({})
    let live = true
    db()
      .from('course_checkouts')
      .select('lead_id, attempted_at, products(name)')
      .in('lead_id', ids)
      .order('attempted_at', { ascending: false })
      .then(({ data: d }) => {
        if (!live) return
        const out: Record<string, { n: number; last: string; course: string }> = {}
        for (const x of (d ?? []) as unknown as { lead_id: string; attempted_at: string; products: { name: string } | null }[]) {
          const o = out[x.lead_id]
          if (o) o.n++
          else out[x.lead_id] = { n: 1, last: x.attempted_at, course: x.products?.name ?? 'a course' }
        }
        setTries(out)
      })
    return () => {
      live = false
    }
  }, [data, mode])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})
  const [sources, setSources] = useState<Option[]>([])
  const [members, setMembers] = useState<MemberOption[]>([])
  const [courses, setCourses] = useState<{ id: string; name: string }[]>([])
  const [funnels, setFunnels] = useState<FunnelRow[]>([])
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const reqId = useRef(0)
  // Leads: List / Board (Lead → Follow-ups → Not interested), remembered in this browser
  const [boardView, setView] = useBoardView(students ? 'srv-students' : 'srv-leads')
  const canBoard = !fixed
  // course (Webinar) leads: a third view, Webinars (a column per webinar session)
  const webinarBoard = canBoard && !students && activeType(selected, sub) === BT.WEBINAR
  const view = canBoard ? (boardView === 'webinars' && !webinarBoard ? 'board' : boardView) : 'list'
  // Students → Board: one column per course level (Masters → Courses), a student under their highest one
  // each level and its courses (hover a column's title to see them)
  const [levelCourses, setLevelCourses] = useState<Map<number, string[]>>(new Map([[0, []]]))
  useEffect(() => {
    if (!students || view !== 'board') return
    void listProducts(tenant.id).then(
      (p) => {
        const m = new Map<number, string[]>([[0, []]])
        for (const x of p.filter((c) => c.kind === 'product')) m.set(x.level ?? 0, [...(m.get(x.level ?? 0) ?? []), x.name])
        setLevelCourses(m)
      },
      () => setLevelCourses(new Map([[0, []]])),
    )
  }, [students, view, tenant.id])
  const levels = useMemo(() => [...levelCourses.keys()].sort((a, b) => a - b), [levelCourses])
  const LEVEL_COLORS = ['#94a3b8', '#0ea5e9', '#8b5cf6', '#f59e0b', '#16a34a', '#ef4444', '#ec4899', '#14b8a6']
  const levelCols: BoardCol[] = useMemo(
    () => levels.map((n, i) => ({ key: `l${n}`, label: `Level ${n}`, color: LEVEL_COLORS[i % LEVEL_COLORS.length], arg: { p_level: n }, courses: levelCourses.get(n) ?? [] })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [levels, levelCourses],
  )

  // the lists the filters pick from
  useEffect(() => {
    void listSources(tenant.id).then(setSources, () => setSources([]))
    void db()
      .rpc('lead_tag_counts', { p_tenant: tenant.id, p_mode: mode })
      .then(({ data: d }) => setTagOptions(((d ?? []) as { tag: string; n: number }[]).map((x) => ({ tag: x.tag, n: Number(x.n) }))))
    void listMemberOptions(tenant.id).then(setMembers, () => setMembers([]))
    void listWebinars(tenant.id).then(setWebinarList, () => setWebinarList([]))
    void listFunnels(tenant.id).then(setFunnels, () => setFunnels([]))
    if (students)
      void listProducts(tenant.id).then(
        (p) => setCourses(p.filter((x) => x.kind === 'product').map((x) => ({ id: x.id, name: x.name }))),
        () => setCourses([]),
      )
  }, [tenant.id, students, mode])

  // search waits until typing stops
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(q), 300)
    return () => window.clearTimeout(t)
  }, [q])
  // a filter change goes back to page 1
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setPage(1)
  }, [debounced, source, owner, status, temp, webinarSel, course, range, sort, perPage, selected?.id, sub?.id])
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify({ q, source, owner, status, temp, webinar: webinarSel, course, range, sort, page, perPage }))
    } catch {
      /* storage unavailable */
    }
  }, [key, q, source, owner, status, temp, webinarSel, course, range, sort, page, perPage])

  const args = useCallback(
    (offset: number, limit: number) => ({
      p_tenant: tenant.id,
      p_mode: mode,
      p_q: debounced.trim() || null,
      p_sources: source.length ? source : null,
      p_owners: owner.length ? owner : null,
      p_statuses: status.length ? status : null,
      p_temps: temp.length ? temp : null,
      p_tags: tag.length ? tag : null,
      p_webinars: webinarIds.length ? webinarIds : null,
      p_wtypes: wtypeIds.length ? wtypeIds : null,
      p_from: range.from || null,
      p_to: range.to || null,
      p_courses: course.length ? course : null,
      p_sort: sort,
      p_offset: offset,
      p_limit: limit,
      p_business: selected?.id ?? null,
      p_sub: sub?.id ?? null,
    }),
    [tenant.id, mode, debounced, source, owner, status, temp, tag, webinarIds, wtypeIds, range, course, sort, selected?.id, sub?.id],
  )

  const load = useCallback(() => {
    const id = ++reqId.current
    setLoading(true)
    setError(null)
    // a busy database (statement timeout): asked again before showing the error
    void withRetry(() => db().rpc('leads_page_tagged', args((page - 1) * perPage, perPage))).then(({ data: d, error: e }) => {
      if (id !== reqId.current) return
      setLoading(false)
      if (e) setError(e.message)
      else setData(d as Page)
    })
  }, [args, page, perPage])
  useEffect(load, [load])

  async function exportCsv() {
    setExporting(true)
    try {
      const all: Row[] = []
      for (let off = 0; off < 100_000; off += 200) {
        const { data: d, error: e } = await db().rpc('leads_page_tagged', args(off, 200))
        if (e) throw new Error(e.message)
        const rows = ((d as Page).rows ?? []) as Row[]
        all.push(...rows)
        if (rows.length < 200) break
      }
      const head = students
        ? ['Name', 'Phone', 'Email', 'City', 'Source', 'Owner', 'Customer since', 'Purchases', 'Last course', 'Last purchase', 'Billed', 'Paid'].filter((h) => !noOwner || h !== 'Owner')
        : ['Name', 'Phone', 'Email', 'City', 'Source', 'Owner', 'Category', 'Added', 'Next follow-up'].filter((h) => !noOwner || h !== 'Owner')
      const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
      const lines = all.map((r, i) =>
        [
          i + 1,
          ...(students
            ? [fullName(r), r.phone, r.email, r.city, srcName(r.source_id), ...(noOwner ? [] : [ownerName(r.owner_id)]), r.first_date, r.purchases, r.last_course, r.last_date, r.billed, r.paid]
            : [
                fullName(r),
                r.phone,
                r.email,
                r.city,
                srcName(r.source_id),
                ...(noOwner ? [] : [ownerName(r.owner_id)]),
                tempOf(r.temperature as never)?.label,
                r.created_at.slice(0, 10),
                r.next_follow_up_at?.slice(0, 10),
              ]),
        ]
          .map(cell)
          .join(','),
      )
      const blob = new Blob([[['Sr. No.', ...head].map(cell).join(','), ...lines].join('\n')], { type: 'text/csv' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${term(students ? 'customers' : 'leads')}.csv`
      a.click()
      URL.revokeObjectURL(a.href)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setExporting(false)
    }
  }

  const srcName = (id: string | null) => sources.find((s) => s.id === id)?.name ?? ''
  const ownerName = (id: string | null) => members.find((m) => m.id === id)?.name ?? ''
  const rows = data?.rows ?? []
  const st = data?.stats
  const n = (x?: number) => Number(x ?? 0).toLocaleString('en-IN')
  const open = (id: string) => navigate(students ? `/customers/${id}` : `/leads/${id}`)
  const filtered = !!(debounced || source || owner || status.length || temp || webinarSel.length || (course && !fixed) || range.from)

  return (
    <>
      <PageHead
        title={fixed ? fixed.title : term(students ? 'Customers' : 'Leads')}
        subtitle={fixed ? fixed.subtitle : students ? term('Booked at least one purchase') : 'Everyone who hasn’t bought yet. Customers are under Customers.'}
        actions={
          <>
            {can('leads', 'export') && (
              <button type="button" className="btn btn-outline" onClick={() => void exportCsv()} disabled={exporting || !data?.total}>
                <Download size={15} /> {exporting ? 'Exporting…' : 'Export CSV'}
              </button>
            )}
            {!students && can('leads', 'add') && (
              <button type="button" className="btn btn-outline" onClick={() => setImporting(true)}>
                <Upload size={15} /> Import
              </button>
            )}
            {!students && can('leads', 'add') && (
              <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
                <Plus size={16} /> Add {term('lead')}
              </button>
            )}
          </>
        }
      />
      {error && <div className="alert alert-error">{error}</div>}
      <Flash msg={notice.ok} dep={notice} />
      {notice.error && (
        <div className="alert alert-error" role="alert" onClick={() => setNotice({})}>
          {notice.error}
        </div>
      )}

      <div className="stat-grid">
        {students ? (
          <>
            <StatCard
              icon={GraduationCap}
              tone="brand"
              value={n(st?.total)}
              label={fixed ? 'Members' : term('Customers')}
              hint={fixed ? 'bought this course' : `${n(st?.new_students_week)} new this week`}
            />
            <StatCard icon={ShoppingBag} tone="info" value={n(st?.purchases)} label="Purchases" hint={filtered ? 'with these filters' : 'all time'} />
            <StatCard icon={BadgeIndianRupee} tone="success" value={money(st?.billed ?? 0)} label="Revenue" hint={fixed ? 'all their purchases, with GST' : 'Billed, with GST'} />
            <StatCard icon={Wallet} tone="warning" value={money(st?.paid ?? 0)} label="Received" hint={`${money(Math.max(0, (st?.billed ?? 0) - (st?.paid ?? 0)))} balance`} />
          </>
        ) : (
          <>
            <StatCard icon={Users} tone="brand" value={n(st?.total)} label={term('Leads')} hint={`${n(st?.new_week)} new this week`} />
            <StatCard icon={CalendarClock} tone="warning" value={n(st?.due)} label="Follow-ups due" hint={`${n(st?.overdue)} overdue`} onClick={() => setSort('follow_up')} />
            <StatCard icon={Flame} tone="danger" value={n(st?.hot)} label="Hot" hint={`${n(st?.warm)} warm`} onClick={() => setTemp(temp.length === 1 && temp[0] === 'hot' ? [] : ['hot'])} />
            <StatCard icon={Users} tone="info" value={n(st?.cold)} label="Cold" onClick={() => setTemp(temp.length === 1 && temp[0] === 'cold' ? [] : ['cold'])} />
          </>
        )}
      </div>

      <section className="panel">
        <div className="panel-filters row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <SearchInput placeholder={tmIds ? 'Name, phone, email, city or TagMango ID' : 'Name, phone, email or city'} value={q} onChange={setQ} width={300} />
          <div style={{ width: 170 }}>
            <MultiSelect value={source} onChange={setSource} ariaLabel="Source" placeholder="All sources" noun="sources" options={sources.map((s) => ({ value: s.id, label: s.name }))} />
          </div>
          {!!statuses.length && (
            <div style={{ width: 170 }}>
              <MultiSelect value={status} onChange={setStatus} ariaLabel="Lead status" placeholder="All statuses" noun="statuses" options={statuses.filter((s) => s.is_active || status.includes(s.id)).map((s) => ({ value: s.id, label: s.name }))} />
            </div>
          )}
          {!noOwner && (
            <div style={{ width: 170 }}>
              <MultiSelect value={owner} onChange={setOwner} ariaLabel="Owner" placeholder="All owners" noun="owners" options={members.map((m) => ({ value: m.id, label: m.name }))} />
            </div>
          )}
          {fixed ? null : students ? (
            <div style={{ width: 240 }}>
              <MultiSelect
                value={course}
                onChange={setCourse}
                ariaLabel={term('Product')}
                placeholder={`All ${term('products')}`}
                noun={term('products')}
                options={courses.map((c) => ({ value: c.id, label: c.name }))}
              />
            </div>
          ) : (
            <div style={{ width: 160 }}>
              <MultiSelect
                value={temp}
                onChange={setTemp}
                ariaLabel="Category"
                placeholder="All categories"
                noun="categories"
                options={[...TEMPERATURES.filter((t) => t.value !== 'closed').map((t) => ({ value: t.value, label: t.label })), { value: 'none', label: 'No category' }]}
              />
            </div>
          )}
          {(webinarList.length > 0 || webinarTypes.some((t) => t.is_active) || tagOptions.some((t) => /webinar/i.test(t.tag))) && (
            <div style={{ width: 220 }}>
              <MultiSelect
                value={webinarSel}
                onChange={setWebinarSel}
                ariaLabel="Webinar"
                placeholder="All webinars"
                noun="webinars"
                options={[
                  ...webinarTypes.filter((t) => t.is_active).map((t) => ({ value: `y:${t.id}`, label: `${t.name} (all)` })),
                  ...webinarList.map((w) => ({ value: `w:${w.id}`, label: `${w.title}${w.is_batch ? ' · Batch' : ''}` })),
                  ...tagOptions.filter((t) => /webinar/i.test(t.tag)).map((t) => ({ value: `t:${t.tag}`, label: `${t.tag} (${t.n.toLocaleString('en-IN')})` })),
                ]}
              />
            </div>
          )}
          <DateRangePicker value={range} onChange={setRange} allDates />
          {canBoard && (
            <div className="seg" role="group" aria-label="View">
              <button type="button" className={view === 'list' ? 'is-active' : undefined} onClick={() => setView('list')} title="List">
                <List size={15} /> List
              </button>
              <button type="button" className={view === 'board' ? 'is-active' : undefined} onClick={() => setView('board')} title="Board">
                <KanbanSquare size={15} /> Board
              </button>
              {webinarBoard && (
                <button type="button" className={view === 'webinars' ? 'is-active' : undefined} onClick={() => setView('webinars')} title="Webinars">
                  <Video size={15} /> Webinars
                </button>
              )}
            </div>
          )}
          <div style={{ width: 210 }}>
            <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
              {SORTS[mode].map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {view === 'webinars' ? (
          <WebinarBoard
            tenantId={tenant.id}
            businessId={selected?.id ?? null}
            args={args}
            canMove={can('leads', 'edit')}
            owner={(id) => ownerName(id) || undefined}
            onOpen={open}
            onDone={(ok) => setNotice({ ok })}
          />
        ) : view === 'board' ? (
          <ServerBoard
            key={students ? `students-${levels.join('.')}` : statuses.length ? `status-${statuses.map((x) => x.id).join('.')}` : 'leads'}
            cols={students ? levelCols : statuses.length ? statuses.filter((x) => x.is_active).map((x) => ({ key: x.id, label: x.name, color: x.color, arg: { p_statuses: [x.id] } })) : undefined}
            statusCols={!students && !!statuses.length}
            students={students}
            args={args}
            srcName={srcName}
            onOpen={open}
            onChanged={(msg) => setNotice({ ok: msg })}
          />
        ) : !data && loading ? (
          <div className="empty">Loading…</div>
        ) : !rows.length ? (
          <Empty icon={Users}>{filtered ? 'Nobody matches these filters.' : students ? 'No customers yet.' : 'No enquiries yet.'}</Empty>
        ) : statuses.length ? (
          // working rows: details · Lead Status, Category and Owner changed in place · note · actions
          <LeadWorkList
            rows={rows}
            students={students}
            members={members}
            srcName={srcName}
            noOwner={noOwner}
            loading={loading}
            onPatch={(id, patch) => setData((d) => (d ? { ...d, rows: d.rows.map((x) => (x.id === id ? { ...x, ...patch } : x)) } : d))}
            onNotice={setNotice}
          />
        ) : (
          <div className={cn('table-wrap', loading && 'is-loading')} style={{ opacity: loading ? 0.6 : 1, transition: 'opacity .15s' }}>
            <table className="table" data-nosort>
              <thead>
                <tr>
                  <ColSort first="name" second="name_desc" sort={sort} onSort={setSort} asc>
                    {term(students ? 'Customer' : 'Lead')}
                  </ColSort>
                  <th>Source</th>
                  {students ? (
                    <>
                      <ColSort first="since" second="since_asc" sort={sort} onSort={setSort}>
                        {term('Customer since')}
                      </ColSort>
                      <ColSort first="purchases" second="purchases_asc" sort={sort} onSort={setSort} right>
                        Purchases
                      </ColSort>
                      <ColSort first="last_purchase" second="last_purchase_asc" sort={sort} onSort={setSort}>
                        Last {term('product')}
                      </ColSort>
                      <ColSort first="revenue" second="revenue_asc" sort={sort} onSort={setSort} right>
                        Paid
                      </ColSort>
                    </>
                  ) : (
                    <>
                      <th>Category</th>
                      <ColSort first="newest" second="oldest" sort={sort} onSort={setSort}>
                        Added
                      </ColSort>
                      <ColSort first="follow_up" second="follow_up_desc" sort={sort} onSort={setSort} asc>
                        Next follow-up
                      </ColSort>
                      <th>Payment tries</th>
                    </>
                  )}
                  {!!statuses.length && <th>Lead status</th>}
                  {!noOwner && <th>Owner</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const t = tempOf(r.temperature as never)
                  return (
                    <tr key={r.id} className="is-clickable" onClick={() => open(r.id)}>
                      <td>
                        <b>{fullName(r)}</b>
                        <div className="muted small">{[r.phone, r.city].filter(Boolean).join(' · ')}</div>
                        {!!r.tags?.length && (
                          <div className="row" style={{ gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                            {r.tags.slice(0, 3).map((x) => (
                              <span key={x} className="badge badge-muted">
                                {x}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>{srcName(r.source_id) || '—'}</td>
                      {students ? (
                        <>
                          <td className="nowrap">
                            {day(r.first_date)}
                            {r.first_at && <div className="muted small">{clock(r.first_at)}</div>}
                          </td>
                          <td style={{ textAlign: 'right' }}>{r.purchases}</td>
                          <td>
                            {r.last_course ?? '—'}
                            <div className="muted small">
                              {day(r.last_date)}
                              {r.last_at ? `, ${clock(r.last_at)}` : ''}
                            </div>
                          </td>
                          <td style={{ textAlign: 'right' }} className="nowrap">
                            {money(r.paid)}
                          </td>
                        </>
                      ) : (
                        <>
                          <td>{t ? <span className={cn('badge', t.tone)}>{t.label}</span> : <span className="muted">—</span>}</td>
                          <td className="nowrap">
                            {day(r.created_at)}
                            <div className="muted small">{clock(r.created_at)}</div>
                          </td>
                          <td className="nowrap">{r.next_follow_up_at ? day(r.next_follow_up_at) : <span className="muted">—</span>}</td>
                          <td className="nowrap">
                            {tries[r.id] ? (
                              <>
                                <b className="text-danger">{tries[r.id].n} failed</b>
                                <div className="muted small" title={tries[r.id].course}>
                                  {day(tries[r.id].last)} · {tries[r.id].course.length > 28 ? `${tries[r.id].course.slice(0, 28)}…` : tries[r.id].course}
                                </div>
                              </>
                            ) : (
                              <span className="muted">—</span>
                            )}
                          </td>
                        </>
                      )}
                      {!!statuses.length && (
                        <td>
                          <StatusPill s={statusOf(statuses, r.lead_status_id)} />
                        </td>
                      )}
                      {!noOwner && <td>{ownerName(r.owner_id) || <span className="muted">Unassigned</span>}</td>}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {view === 'list' && !!data?.total && <PageFoot total={data.total} page={page} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />}
      </section>

      {adding && (
        <QuickAddLead
          funnels={funnels}
          defaultFunnelId={null}
          sources={sources}
          onClose={() => setAdding(false)}
          onAdded={(id, name) => {
            setAdding(false)
            setNotice({ ok: `${name} added.` })
            navigate(`/leads/${id}`)
          }}
          onDeal={(id, name) => {
            setAdding(false)
            setNotice({ ok: `${name} added.` })
            navigate(`/leads/${id}?tab=purchases&add=purchase`)
          }}
        />
      )}
      {importing && (
        <ImportLeadsModal
          funnels={funnels}
          defaultFunnelId={null}
          defaultBusinessId={selected?.id ?? null}
          onClose={() => setImporting(false)}
          onDone={(msg) => {
            setImporting(false)
            setNotice({ ok: msg })
            load()
          }}
        />
      )}
    </>
  )
}

/** /leads and /customers: the server-side list in workspaces that turn it on (extra_pages 'server-lists'), else the usual page */
export function ServerListSwitch({ mode, fallback }: { mode: Mode; fallback: React.ReactNode }) {
  const tenant = useTenant()
  const { selected } = useBusiness()
  // a Paid Podcast or Studio Rental business keeps the funnel lists, as in Pride
  const server = (tenant.extra_pages ?? []).includes('server-lists') && selected?.type !== BT.PAID_PODCAST && selected?.type !== BT.STUDIO_RENTAL
  return server ? <ServerListPage key={mode} mode={mode} /> : <>{fallback}</>
}

/** Inner Circle: the students who bought the "Inner Circle" course (found by name in the courses list) */
export function InnerCirclePage() {
  const tenant = useTenant()
  const [course, setCourse] = useState<{ id: string; name: string } | null | undefined>(undefined)
  useEffect(() => {
    void listProducts(tenant.id).then(
      (p) => setCourse(p.find((x) => /inner\s*circle/i.test(x.name)) ?? null),
      () => setCourse(null),
    )
  }, [tenant.id])
  if (course === undefined) return <div className="empty">Loading…</div>
  if (!course)
    return (
      <>
        <PageHead title="Inner Circle" subtitle="Members of the Inner Circle." />
        <section className="panel">
          <Empty icon={Users}>No "Inner Circle" course in Masters yet. It appears here once someone buys it on TagMango.</Empty>
        </section>
      </>
    )
  return <ServerListPage mode="students" fixed={{ courseId: course.id, title: 'Inner Circle', subtitle: `Everyone who bought “${course.name}”.`, key: 'inner-circle' }} />
}
