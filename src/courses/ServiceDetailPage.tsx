import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, BookOpen, Check, Copy, Eye, EyeOff, ExternalLink, IndianRupee, Link2, MoreHorizontal, Pencil, RotateCcw, ShoppingBag, UserPlus, Users, Layers, Percent } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { isStaff } from '@/auth/staff'
import { ALL_DATES, DateRangePicker, type Range } from '@/components/DateRange'
import { Flash } from '@/components/Flash'
import { Empty, PageFoot, SearchInput, StatCard } from '@/components/ui'
import { cn } from '@/lib/cn'
import { db } from '@/lib/supabase'
import { LevelDrawer } from '@/masters/MastersPage'
import type { ProductRow } from '@/masters/types'
import { useTenant } from '@/tenant/useTenant'
import { groupPeople, type GroupLead, type GroupStudent } from './api'
import { ServiceDrawer } from './ServiceDrawer'
import { TYPE_LABEL, rs, tmCall, type Mango, type TmMeta } from './tm'

type Row = ProductRow & { tm_meta: TmMeta | null }
type Stats = { customers: number; sales: number; earnings: number; paid: number; free: number; refunds: number; refund_value: number; referrals: number; referral_earnings: number; leads: number; courses: number }
type Tab = 'courses' | 'students' | 'leads'

const n = (v: number | null | undefined) => Number(v ?? 0).toLocaleString('en-IN')
const short = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)}Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)}L` : v >= 1e3 ? `₹${(v / 1e3).toFixed(2)}K` : rs(v))
const nameOf = (r: { first_name: string; last_name: string | null }) => [r.first_name, r.last_name].filter(Boolean).join(' ') || '—'
const day = (d: string | null) => (d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

/** Courses → Services → one service: like TagMango's service page (card on the left, statistics and tabs on the right) */
export function ServiceDetailPage() {
  const { id = '' } = useParams()
  const tenant = useTenant()
  const navigate = useNavigate()
  const { membership } = useAuth()
  const staff = isStaff(membership)
  const [row, setRow] = useState<Row | null>(null)
  const [mango, setMango] = useState<Mango | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [range, setRange] = useState<Range>(ALL_DATES)
  const [stats, setStats] = useState<Stats | null>(null)
  const [tab, setTab] = useState<Tab>('courses')
  const [drawer, setDrawer] = useState<'edit' | 'clone' | 'level' | null>(null)
  const [menu, setMenu] = useState(false)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const [groups, setGroups] = useState<string[]>([])

  const loadRow = useCallback(() => {
    void db()
      .from('products')
      .select('*')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error: e }) => (e ? setError(e.message) : setRow(data as Row | null)))
  }, [id])
  useEffect(loadRow, [loadRow])
  // the latest from TagMango (cover, prices, links…), saved on the way
  const refresh = useCallback(() => {
    tmCall<{ mango: Mango }>({ action: 'service_get', tenant_id: tenant.id, product_id: id }).then(
      (r) => {
        setMango(r.mango)
        loadRow()
      },
      (e: Error) => setError(e.message),
    )
  }, [tenant.id, id, loadRow])
  useEffect(refresh, [refresh])
  useEffect(() => {
    setStats(null)
    void db()
      .rpc('service_stats', { p_tenant: tenant.id, p_product: id, p_from: range.from || null, p_to: range.to || null })
      .then(({ data, error: e }) => (e ? setError(e.message) : setStats((data ?? {}) as Stats)))
  }, [tenant.id, id, range.from, range.to])
  useEffect(() => {
    void db()
      .from('products')
      .select('course_group')
      .eq('tenant_id', tenant.id)
      .not('course_group', 'is', null)
      .then(({ data }) => setGroups([...new Set(((data ?? []) as { course_group: string }[]).map((r) => r.course_group))].sort()))
  }, [tenant.id])

  const meta = row?.tm_meta ?? {}
  const type = mango?.type ?? meta.type
  const price = Number(mango?.price ?? meta.price ?? row?.price ?? 0)
  const strike = mango?.pricing?.strikeThrough?.inr ?? meta.strike?.inr ?? null
  const hidden = mango?.isHidden ?? meta.hidden ?? !row?.is_active
  const cover = mango?.coverContents?.[0] ?? meta.cover?.[0] ?? null
  const link = mango?.shortLink ?? meta.short_link ?? mango?.checkoutLink ?? meta.checkout_link ?? null
  const copy = (text: string, what: string) => {
    void navigator.clipboard.writeText(text)
    setCopied(what)
    window.setTimeout(() => setCopied(null), 1500)
  }
  async function setHidden(h: boolean) {
    setBusy(true)
    setMenu(false)
    setError(null)
    try {
      await tmCall({ action: 'service_hide', tenant_id: tenant.id, product_id: id, hidden: h })
      setOk(h ? 'Hidden from customers on TagMango.' : 'Visible to customers on TagMango.')
      refresh()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }
  const conv = stats && stats.customers + stats.leads ? Math.round((stats.customers / (stats.customers + stats.leads)) * 100) : null

  return (
    <>
      <div className="row page-top" style={{ gap: 8 }}>
        <Link to="/services" className="btn btn-ghost btn-sm">
          <ArrowLeft size={15} /> Back to Services
        </Link>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      <Flash msg={ok ?? undefined} dep={ok} />
      {!row ? (
        <div className="empty">Loading…</div>
      ) : (
        <div className="sv-layout">
          <aside className="panel sv-card">
            <div className="sv-cover">
              {cover ? <img src={cover} alt="" /> : <div className="sv-cover-empty">No cover</div>}
              <span className={cn('badge', hidden ? 'badge-muted' : 'badge-success', 'sv-cover-badge')}>{hidden ? 'Hidden' : 'Active'}</span>
            </div>
            <div className="sv-body">
              <h2 className="sv-title">{row.name}</h2>
              {row.external_ref && (
                <button type="button" className="sv-id" onClick={() => copy(row.external_ref!, 'id')} title="Copy the service ID">
                  Service ID: {row.external_ref} {copied === 'id' ? <Check size={13} /> : <Copy size={13} />}
                </button>
              )}
              <div className="sv-price">
                {type === 'free' ? (
                  <b>Free</b>
                ) : (
                  <>
                    {strike && strike > price && <s className="muted">{rs(strike)}</s>}
                    <b>{rs(price)}</b>
                  </>
                )}
                {type && <span className="badge badge-brand">{TYPE_LABEL[type].toUpperCase()}</span>}
                {mango?.settings?.includeGST && <span className="muted small">{mango.settings.priceIncludesGST ? 'incl. GST' : '+ GST'}</span>}
              </div>
              {link && (
                <div className="sv-link">
                  <Link2 size={16} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="small">Service checkout link</div>
                    <a href={link} target="_blank" rel="noreferrer" className="cell-clip small">
                      {link}
                    </a>
                  </div>
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => copy(link, 'link')} aria-label="Copy the checkout link">
                    {copied === 'link' ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                </div>
              )}
              {staff && (
                <div className="row" style={{ gap: 8, flexWrap: 'nowrap', position: 'relative' }}>
                  <button type="button" className="btn btn-primary" style={{ flex: 1 }} disabled={!mango} onClick={() => setDrawer('edit')}>
                    <Pencil size={14} /> Edit
                  </button>
                  <button type="button" className="btn btn-outline" style={{ flex: 1 }} disabled={!mango} onClick={() => setDrawer('clone')}>
                    Clone
                  </button>
                  <button type="button" className="btn btn-outline btn-icon" aria-label="More" onClick={() => setMenu((m) => !m)}>
                    <MoreHorizontal size={16} />
                  </button>
                  {menu && (
                    <div className="sv-menu" onMouseLeave={() => setMenu(false)}>
                      <button type="button" disabled={busy} onClick={() => void setHidden(!hidden)}>
                        {hidden ? <Eye size={14} /> : <EyeOff size={14} />} {hidden ? 'Show to customers' : 'Hide from customers'}
                      </button>
                      <button type="button" onClick={() => (setMenu(false), setDrawer('level'))}>
                        <Layers size={14} /> Level & major course
                      </button>
                      {link && (
                        <a href={link} target="_blank" rel="noreferrer" onClick={() => setMenu(false)}>
                          <ExternalLink size={14} /> Open checkout page
                        </a>
                      )}
                      <button type="button" onClick={() => (setMenu(false), refresh())}>
                        <RotateCcw size={14} /> Refresh from TagMango
                      </button>
                    </div>
                  )}
                </div>
              )}
              <div className="muted small">
                Level L{row.level ?? 0}
                {row.course_group ? ` · ${row.course_group}` : ''}
              </div>
            </div>
          </aside>

          <div className="stack" style={{ gap: 14, minWidth: 0 }}>
            <section className="panel" style={{ padding: 16 }}>
              <div className="row-between" style={{ marginBottom: 12 }}>
                <h3 style={{ margin: 0 }}>Statistics</h3>
                <DateRangePicker value={range} onChange={setRange} allDates />
              </div>
              <div className="stat-grid">
                <StatCard icon={Users} tone="success" value={stats ? n(stats.customers) : '…'} label="Total Customers" onClick={() => setTab('students')} />
                <StatCard icon={ShoppingBag} tone="info" value={stats ? n(stats.sales) : '…'} label="Total Sales" hint={stats?.free ? `${n(stats.free)} at ₹0` : undefined} />
                <StatCard icon={IndianRupee} tone="brand" value={stats ? short(stats.earnings) : '…'} label="Total Earnings" hint="billed, with GST" />
                <StatCard icon={UserPlus} tone="warning" value={stats ? n(stats.leads) : '…'} label="Leads" hint="payment tried, not bought" onClick={() => setTab('leads')} />
                <StatCard icon={Percent} tone="ink" value={conv == null ? '—' : `${conv}%`} label="Conversion" hint="customers of customers + leads" />
              </div>
              <div className="sv-two">
                <div>
                  <h4>Refund</h4>
                  <div className="stat-grid">
                    <StatCard icon={RotateCcw} tone="danger" value={stats ? n(stats.refunds) : '…'} label="No. of Refunds" />
                    <StatCard icon={IndianRupee} tone="danger" value={stats ? rs(stats.refund_value) : '…'} label="Total Refund Value" />
                  </div>
                </div>
                <div>
                  <h4>Referrals</h4>
                  <div className="stat-grid">
                    <StatCard icon={Link2} tone="info" value={stats ? n(stats.referrals) : '…'} label="No. of Referrals" hint="through affiliate links" />
                    <StatCard icon={IndianRupee} tone="info" value={stats ? rs(stats.referral_earnings) : '…'} label="Earnings from Affiliates" />
                  </div>
                </div>
              </div>
            </section>

            <section className="panel">
              <div className="panel-tabs">
                <div className="tabs">
                  <button type="button" className={cn('tab', tab === 'courses' && 'is-active')} onClick={() => setTab('courses')}>
                    <BookOpen size={14} /> Courses {stats ? `· ${n(stats.courses)}` : ''}
                  </button>
                  <button type="button" className={cn('tab', tab === 'students' && 'is-active')} onClick={() => setTab('students')}>
                    <Users size={14} /> Students {stats ? `· ${n(stats.customers)}` : ''}
                  </button>
                  <button type="button" className={cn('tab', tab === 'leads' && 'is-active')} onClick={() => setTab('leads')}>
                    <UserPlus size={14} /> Leads {stats ? `· ${n(stats.leads)}` : ''}
                  </button>
                </div>
              </div>
              {tab === 'courses' ? (
                <ServiceCourses tenantId={tenant.id} productId={id} />
              ) : (
                <People tenantId={tenant.id} productId={id} kind={tab === 'leads' ? 'leads' : 'students'} range={range} onOpen={(lid) => navigate(tab === 'leads' ? `/leads/${lid}` : `/customers/${lid}`)} />
              )}
            </section>
          </div>
        </div>
      )}
      {(drawer === 'edit' || drawer === 'clone') && mango && (
        <ServiceDrawer
          tenantId={tenant.id}
          productId={id}
          mango={mango}
          clone={drawer === 'clone'}
          onClose={() => setDrawer(null)}
          onSaved={(pid, msg) => {
            setDrawer(null)
            setOk(msg)
            if (drawer === 'clone' && pid) navigate(`/services/${pid}`)
            else refresh()
          }}
        />
      )}
      {drawer === 'level' && row && (
        <LevelDrawer
          course={row}
          groups={groups}
          onClose={() => setDrawer(null)}
          onSaved={(msg) => {
            setDrawer(null)
            setOk(msg)
            loadRow()
          }}
        />
      )}
    </>
  )
}

/** the courses this service opens */
function ServiceCourses({ tenantId, productId }: { tenantId: string; productId: string }) {
  const [rows, setRows] = useState<{ id: string; title: string; is_published: boolean | null; services: number }[] | null>(null)
  useEffect(() => {
    void db()
      .rpc('service_courses', { p_tenant: tenantId, p_product: productId })
      .then(({ data }) => setRows((data ?? []) as never))
  }, [tenantId, productId])
  if (!rows) return <div className="empty">Loading…</div>
  if (!rows.length) return <Empty icon={BookOpen}>This service doesn’t open any course (e.g. a live session or a 1on1).</Empty>
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Course</th>
            <th className="right">Opened by</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}>
              <td>
                <Link to={`/courses/${c.id}`}>
                  <b>{c.title}</b>
                </Link>
              </td>
              <td className="right">{c.services} services</td>
              <td>
                <span className={cn('badge', c.is_published === false ? 'badge-muted' : 'badge-success')}>{c.is_published === false ? 'Draft' : 'Published'}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** the service's students (bought it) or leads (payment tried, not bought), in the chosen dates */
function People({ tenantId, productId, kind, range, onOpen }: { tenantId: string; productId: string; kind: 'students' | 'leads'; range: Range; onOpen: (leadId: string) => void }) {
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(20)
  const [data, setData] = useState<{ total: number; rows: (GroupStudent | GroupLead)[] } | null>(null)
  useEffect(() => {
    const t = window.setTimeout(() => setTerm(q.trim()), 300)
    return () => window.clearTimeout(t)
  }, [q])
  useEffect(() => setPage(1), [term, kind, perPage, range.from, range.to])
  useEffect(() => {
    let live = true
    setData(null)
    groupPeople(tenantId, { course: productId }, kind, term, perPage, (page - 1) * perPage, range.from, range.to).then((d) => live && setData(d), () => live && setData({ total: 0, rows: [] }))
    return () => {
      live = false
    }
  }, [tenantId, productId, kind, term, page, perPage, range.from, range.to])
  return (
    <>
      <div className="panel-filters">
        <SearchInput placeholder="Name, phone, email or city" value={q} onChange={setQ} width={300} />
      </div>
      {!data ? (
        <div className="empty">Loading…</div>
      ) : !data.rows.length ? (
        <Empty icon={kind === 'leads' ? UserPlus : Users}>{term ? 'No one matches.' : kind === 'leads' ? 'No leads in these dates.' : 'No students in these dates.'}</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              {kind === 'students' ? (
                <tr>
                  <th>Student</th>
                  <th className="num">Purchases</th>
                  <th className="num">Paid</th>
                  <th>Bought on</th>
                </tr>
              ) : (
                <tr>
                  <th>Lead</th>
                  <th className="num">Tries</th>
                  <th>Last try</th>
                  <th className="num">Amount</th>
                </tr>
              )}
            </thead>
            <tbody>
              {kind === 'students'
                ? (data.rows as GroupStudent[]).map((r) => (
                    <tr key={r.lead_id} className="is-clickable" onClick={() => onOpen(r.lead_id)}>
                      <td>
                        <b>{nameOf(r)}</b>
                        <div className="muted small">{[r.phone, r.city].filter(Boolean).join(' · ') || r.email || '—'}</div>
                      </td>
                      <td className="num">{r.purchases}</td>
                      <td className="num">{rs(r.paid)}</td>
                      <td className="nowrap">{day(r.last_date)}</td>
                    </tr>
                  ))
                : (data.rows as GroupLead[]).map((r) => (
                    <tr key={r.lead_id} className="is-clickable" onClick={() => onOpen(r.lead_id)}>
                      <td>
                        <b>{nameOf(r)}</b>
                        <div className="muted small">{[r.phone, r.city].filter(Boolean).join(' · ') || r.email || '—'}</div>
                      </td>
                      <td className="num">{r.tries}</td>
                      <td className="nowrap">{day(r.last_at)}</td>
                      <td className="num">{r.amount == null ? '—' : rs(r.amount, r.currency ?? 'INR')}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      )}
      {!!data?.total && <PageFoot total={data.total} page={page} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />}
    </>
  )
}
