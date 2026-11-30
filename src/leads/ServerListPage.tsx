import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { BadgeIndianRupee, CalendarClock, Download, Flame, GraduationCap, Plus, ShoppingBag, Upload, Users, Wallet } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { useBusiness } from '@/business/useBusiness'
import { defaultRange, DateRangePicker, type Range } from '@/components/DateRange'
import { Flash } from '@/components/Flash'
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
    { value: 'since', label: 'Newest student first' },
    { value: 'last_purchase', label: 'Latest purchase first' },
    { value: 'since_asc', label: 'Oldest student first' },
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
  const [source, setSource] = useState(String(kept.source ?? ''))
  const [owner, setOwner] = useState(String(kept.owner ?? ''))
  const [temp, setTemp] = useState(String(kept.temp ?? ''))
  const [course, setCourse] = useState(fixed ? fixed.courseId : String(kept.course ?? ''))
  const [range, setRange] = useState<Range>((kept.range as Range) ?? defaultRange())
  const [sort, setSort] = useState(String(kept.sort ?? SORTS[mode][0].value))
  const [page, setPage] = useState(Number(kept.page ?? 1))
  const [perPage, setPerPage] = useState(Number(kept.perPage ?? 20))
  const [data, setData] = useState<Page | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ ok?: string }>({})
  const [sources, setSources] = useState<Option[]>([])
  const [members, setMembers] = useState<MemberOption[]>([])
  const [courses, setCourses] = useState<{ id: string; name: string }[]>([])
  const [funnels, setFunnels] = useState<FunnelRow[]>([])
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const reqId = useRef(0)

  // the lists the filters pick from
  useEffect(() => {
    void listSources(tenant.id).then(setSources, () => setSources([]))
    void listMemberOptions(tenant.id).then(setMembers, () => setMembers([]))
    void listFunnels(tenant.id).then(setFunnels, () => setFunnels([]))
    if (students)
      void listProducts(tenant.id).then(
        (p) => setCourses(p.filter((x) => x.kind === 'product').map((x) => ({ id: x.id, name: x.name }))),
        () => setCourses([]),
      )
  }, [tenant.id, students])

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
  }, [debounced, source, owner, temp, course, range, sort, perPage, selected?.id, sub?.id])
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify({ q, source, owner, temp, course, range, sort, page, perPage }))
    } catch {
      /* storage unavailable */
    }
  }, [key, q, source, owner, temp, course, range, sort, page, perPage])

  const args = useCallback(
    (offset: number, limit: number) => ({
      p_tenant: tenant.id,
      p_mode: mode,
      p_q: debounced.trim() || null,
      p_source: source || null,
      p_owner: owner || null,
      p_temp: temp || null,
      p_from: range.from || null,
      p_to: range.to || null,
      p_course: course || null,
      p_sort: sort,
      p_offset: offset,
      p_limit: limit,
      p_business: selected?.id ?? null,
      p_sub: sub?.id ?? null,
    }),
    [tenant.id, mode, debounced, source, owner, temp, range, course, sort, selected?.id, sub?.id],
  )

  const load = useCallback(() => {
    const id = ++reqId.current
    setLoading(true)
    setError(null)
    void db()
      .rpc('leads_page', args((page - 1) * perPage, perPage))
      .then(({ data: d, error: e }) => {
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
        const { data: d, error: e } = await db().rpc('leads_page', args(off, 200))
        if (e) throw new Error(e.message)
        const rows = ((d as Page).rows ?? []) as Row[]
        all.push(...rows)
        if (rows.length < 200) break
      }
      const head = students
        ? ['Name', 'Phone', 'Email', 'City', 'Source', 'Owner', 'Student since', 'Purchases', 'Last course', 'Last purchase', 'Billed', 'Paid'].filter((h) => !noOwner || h !== 'Owner')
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
  const filtered = !!(debounced || source || owner || temp || (course && !fixed) || range.from)

  return (
    <>
      <PageHead
        title={fixed ? fixed.title : term(students ? 'Customers' : 'Leads')}
        subtitle={fixed ? fixed.subtitle : students ? term('Booked at least one purchase') : 'Everyone who hasn’t bought yet. Students are under Students.'}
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
            <StatCard icon={Flame} tone="danger" value={n(st?.hot)} label="Hot" hint={`${n(st?.warm)} warm`} onClick={() => setTemp(temp === 'hot' ? '' : 'hot')} />
            <StatCard icon={Users} tone="info" value={n(st?.cold)} label="Cold" onClick={() => setTemp(temp === 'cold' ? '' : 'cold')} />
          </>
        )}
      </div>

      <section className="panel">
        <div className="panel-filters row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <SearchInput placeholder={tmIds ? 'Name, phone, email, city or TagMango ID' : 'Name, phone, email or city'} value={q} onChange={setQ} width={300} />
          <div style={{ width: 170 }}>
            <Select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source">
              <option value="">All sources</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
          {!noOwner && (
            <div style={{ width: 170 }}>
              <Select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Owner">
                <option value="">All owners</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {fixed ? null : students ? (
            <div style={{ width: 240 }}>
              <Select value={course} onChange={(e) => setCourse(e.target.value)} aria-label={term('Product')}>
                <option value="">All {term('products')}</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : (
            <div style={{ width: 160 }}>
              <Select value={temp} onChange={(e) => setTemp(e.target.value)} aria-label="Category">
                <option value="">All categories</option>
                {TEMPERATURES.filter((t) => t.value !== 'closed').map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
                <option value="none">No category</option>
              </Select>
            </div>
          )}
          <DateRangePicker value={range} onChange={setRange} allDates />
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

        {!data && loading ? (
          <div className="empty">Loading…</div>
        ) : !rows.length ? (
          <Empty icon={Users}>{filtered ? 'Nobody matches these filters.' : students ? 'No students yet.' : 'No enquiries yet.'}</Empty>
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
                    </>
                  )}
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
                        </>
                      )}
                      {!noOwner && <td>{ownerName(r.owner_id) || <span className="muted">—</span>}</td>}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {!!data?.total && <PageFoot total={data.total} page={page} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />}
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
  return (tenant.extra_pages ?? []).includes('server-lists') ? <ServerListPage key={mode} mode={mode} /> : <>{fallback}</>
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
