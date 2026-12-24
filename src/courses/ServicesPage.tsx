import { fetchAll } from '@/lib/fetchAll'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Package, Plus } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { isStaff } from '@/auth/staff'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, Paged, SearchInput } from '@/components/ui'
import { ALL_DATES, DateRangePicker, type Range } from '@/components/DateRange'
import { downloadCsv } from '@/lib/csv'
import { cn } from '@/lib/cn'
import { db } from '@/lib/supabase'
import type { ProductRow } from '@/masters/types'
import { useTenant } from '@/tenant/useTenant'
import { PlatformTags } from './PlatformTags'
import { ServiceDrawer } from './ServiceDrawer'
import { TYPE_LABEL, rs, tmCall, type TmMeta, type TmType } from './tm'

type Row = ProductRow & { tm_meta: TmMeta | null }
type Stat = { product_id: string; customers: number; sales: number; earnings: number; free: number; refunds: number; leads: number }
type SortKey = 'new' | 'customers' | 'sales' | 'earnings' | 'leads' | 'name'
const SORTS: { value: SortKey; label: string }[] = [
  { value: 'new', label: 'Newest first' },
  { value: 'earnings', label: 'Highest earnings first' },
  { value: 'customers', label: 'Most customers first' },
  { value: 'sales', label: 'Most sales first' },
  { value: 'leads', label: 'Most failed payments first' },
  { value: 'name', label: 'Name A–Z' },
]
const n = (v: number) => Number(v ?? 0).toLocaleString('en-IN')
const short = (v: number) => (v >= 1e7 ? `₹${(v / 1e7).toFixed(2)}Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(2)}L` : rs(v))

/**
 * Courses → Services: what students buy on TagMango ("mangoes": a batch, an Edition, Inner Circle, a 1on1…).
 * Click one for its page (statistics, courses, students); staff create services and show / hide them on TagMango.
 */
export function ServicesPage() {
  const tenant = useTenant()
  const navigate = useNavigate()
  const { membership, can } = useAuth()
  // staff, or a team given Courses → Edit / Add in its access
  const staff = isStaff(membership) || can('courses', 'edit')
  const canCreate = isStaff(membership) || can('courses', 'add')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [opens, setOpens] = useState<Map<string, number>>(new Map())
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [type, setType] = useState<string | null>(null)
  const [show, setShow] = useState<string | null>('visible')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [range, setRange] = useState<Range>(ALL_DATES)
  const [sort, setSort] = useState<SortKey>('new')
  const [stats, setStats] = useState<Map<string, Stat> | null>(null)
  useEffect(() => {
    let live = true
    setStats(null)
    void db()
      .rpc('services_stats_all', { p_tenant: tenant.id, p_from: range.from || null, p_to: range.to || null })
      .then(({ data, error: e }) => {
        if (!live) return
        if (e) return setError(e.message)
        setStats(new Map(((data ?? []) as Stat[]).map((x) => [x.product_id, { ...x, earnings: Number(x.earnings) }])))
      })
    return () => {
      live = false
    }
  }, [tenant.id, range.from, range.to])
  const st = (id: string): Stat => stats?.get(id) ?? { product_id: id, customers: 0, sales: 0, earnings: 0, free: 0, refunds: 0, leads: 0 }

  const load = useCallback(() => {
    // every row, past the 1,000-rows-per-request cap
    void fetchAll(() =>
      db()
        .from('products')
        .select('*')
        .eq('tenant_id', tenant.id)
        // TagMango services, and the old platform's (Rigi) courses
        .in('source', ['tagmango', 'rigi'])
        .order('created_at', { ascending: false })
        .order('id') as never,
    ).then(
      (data) => setRows(data as Row[]),
      (e: Error) => setError(e.message),
    )
    void fetchAll(() => db().from('tm_course_services').select('product_id').eq('tenant_id', tenant.id).eq('active', true).order('course_id').order('product_id') as never)
      .then((data) => ({ data }), () => ({ data: [] }))
      .then(({ data }) => {
        const m = new Map<string, number>()
        for (const r of (data ?? []) as { product_id: string }[]) m.set(r.product_id, (m.get(r.product_id) ?? 0) + 1)
        setOpens(m)
      })
  }, [tenant.id])
  useEffect(load, [load])

  const isHidden = (r: Row) => r.tm_meta?.hidden ?? !r.is_active
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (rows ?? []).filter(
      (r) =>
        (!t || r.name.toLowerCase().includes(t) || (r.external_ref ?? '').includes(t)) &&
        (!type || r.tm_meta?.type === type) &&
        (!show || (show === 'hidden' ? isHidden(r) : !isHidden(r))),
    )
    .sort((a, b) =>
      sort === 'new' ? 0 : sort === 'name' ? a.name.localeCompare(b.name) : Number(st(b.id)[sort]) - Number(st(a.id)[sort]),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, type, show, sort, stats])
  const total = useMemo(
    () => shown.reduce((a, r) => { const x = st(r.id); return { customers: a.customers + x.customers, sales: a.sales + x.sales, earnings: a.earnings + x.earnings, leads: a.leads + x.leads } }, { customers: 0, sales: 0, earnings: 0, leads: 0 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown, stats],
  )
  const counts = useMemo(() => ({ visible: (rows ?? []).filter((r) => !isHidden(r)).length, hidden: (rows ?? []).filter(isHidden).length }), [rows])

  async function toggle(r: Row) {
    setBusy(r.id)
    setError(null)
    const h = !isHidden(r)
    try {
      await tmCall({ action: 'service_hide', tenant_id: tenant.id, product_id: r.id, hidden: h })
      setOk(`${r.name}: ${h ? 'hidden from customers' : 'visible to customers'} on TagMango.`)
      load()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(null)
  }
  function exportCsv() {
    const out: unknown[][] = [['Sr. No.', 'Service', 'Service ID', 'Type', 'Price', 'Strike price', 'Courses it opens', 'Customers', 'Sales', 'Earnings', 'Failed payments', 'Status', 'Checkout link']]
    shown.forEach((r, i) => {
      const x = st(r.id)
      out.push([i + 1, r.name, r.external_ref, r.tm_meta?.type ? TYPE_LABEL[r.tm_meta.type] : '', r.tm_meta?.price ?? r.price, r.tm_meta?.strike?.inr ?? '', opens.get(r.id) ?? 0, x.customers, x.sales, x.earnings, x.leads, r.source === 'rigi' ? 'Rigi (old platform)' : isHidden(r) ? 'Hidden' : 'Visible', r.tm_meta?.short_link ?? r.tm_meta?.checkout_link ?? ''])
    })
    downloadCsv(out, 'services')
  }

  return (
    <>
      <PageHead
        title="Services"
        subtitle="What students buy on TagMango: each batch, Edition, Inner Circle or 1on1. A service opens one or more courses."
        onExport={exportCsv}
        actions={
          canCreate ? (
            <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
              <Plus size={16} /> Create service
            </button>
          ) : undefined
        }
      />
      {error && <div className="alert alert-error">{error}</div>}
      <Flash msg={ok ?? undefined} dep={ok} />
      <div className="panel">
        <div className="panel-filters">
          <SearchInput placeholder="Service name or ID" value={q} onChange={setQ} width={280} />
          <SearchSelect
            value={type}
            onChange={setType}
            options={(['onetime', 'recurring', 'free'] as TmType[]).map((t) => ({ value: t, label: TYPE_LABEL[t] }))}
            placeholder="All types"
          />
          <SearchSelect
            value={show}
            onChange={setShow}
            options={[
              { value: 'visible', label: `Visible · ${counts.visible}` },
              { value: 'hidden', label: `Hidden · ${counts.hidden}` },
            ]}
            placeholder={`All · ${(rows ?? []).length}`}
          />
          <div style={{ width: 220 }}>
            <SearchSelect value={sort} onChange={(v) => setSort((v as SortKey) || 'new')} options={SORTS} ariaLabel="Sort" />
          </div>
          <div style={{ marginLeft: 'auto' }}>
            <DateRangePicker value={range} onChange={setRange} allDates />
          </div>
        </div>
        <div className="sv-totals">
          <span>
            <b>{rows ? n(shown.length) : '…'}</b> services
          </span>
          <span>
            <b>{stats ? n(total.customers) : '…'}</b> customers
          </span>
          <span>
            <b>{stats ? n(total.sales) : '…'}</b> sales
          </span>
          <span>
            <b>{stats ? short(total.earnings) : '…'}</b> earnings <span className="muted">(billed, with GST; revoked left out)</span>
          </span>
          <span>
            <b>{stats ? n(total.leads) : '…'}</b> failed payments
          </span>
        </div>
        {!rows ? (
          <div className="empty">Loading…</div>
        ) : !shown.length ? (
          <Empty icon={Package}>{rows.length ? 'No service matches.' : 'No services yet: they come from TagMango with the sync.'}</Empty>
        ) : (
          <Paged rows={shown} reset={`${q}|${type}|${show}`}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Service</th>
                      <th>Type</th>
                      <th className="right">Price</th>
                      <th className="right" title="Courses (recordings) this service opens">Courses</th>
                      <th className="right">Customers</th>
                      <th className="right">Sales</th>
                      <th className="right">Earnings</th>
                      <th className="right" title="Tried to pay, didn’t buy">Failed payments</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((r) => {
                      const m = r.tm_meta ?? {}
                      const price = Number(m.price ?? r.price ?? 0)
                      const hidden = isHidden(r)
                      return (
                        <tr key={r.id} className="is-clickable" onClick={() => navigate(`/services/${r.id}`)}>
                          <td>
                            <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
                              {m.cover?.[0] ? <img src={m.cover[0]} alt="" className="sv-thumb" /> : <span className="sv-thumb" />}
                              <div style={{ minWidth: 0 }}>
                                <b>{r.name}</b>
                                <PlatformTags p={r} tagmango={false} />
                                <div className="muted small">
                                  L{r.level ?? 0}
                                  {r.course_group ? ` · ${r.course_group}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>{m.type ? <span className="badge badge-muted">{TYPE_LABEL[m.type]}</span> : <span className="muted">—</span>}</td>
                          <td className="right nowrap">
                            {m.type === 'free' ? (
                              'Free'
                            ) : (
                              <>
                                {m.strike?.inr && m.strike.inr > price && <s className="muted small" style={{ marginRight: 6 }}>{rs(m.strike.inr)}</s>}
                                {rs(price)}
                              </>
                            )}
                          </td>
                          <td className="right">{opens.get(r.id) ?? <span className="muted">0</span>}</td>
                          <td className="right">{stats ? n(st(r.id).customers) : '…'}</td>
                          <td className="right">
                            {stats ? n(st(r.id).sales) : '…'}
                            {!!st(r.id).free && <div className="muted small">{n(st(r.id).free)} at ₹0</div>}
                          </td>
                          <td className="right nowrap">
                            <b>{stats ? short(st(r.id).earnings) : '…'}</b>
                          </td>
                          <td className="right">{stats ? n(st(r.id).leads) : '…'}</td>
                          <td onClick={(e) => e.stopPropagation()}>
                            {r.source === 'rigi' ? (
                              <span className="muted small">Old platform</span>
                            ) : staff ? (
                              <label className={cn('tgl', !hidden && 'is-on')} title={hidden ? 'Show to customers on TagMango' : 'Hide from customers on TagMango'}>
                                <input type="checkbox" role="switch" checked={!hidden} disabled={busy === r.id} onChange={() => void toggle(r)} aria-label={`${r.name} visible`} />
                                <span className="tgl-track" aria-hidden="true">
                                  <span className="tgl-knob" />
                                </span>
                                {busy === r.id ? 'Saving…' : hidden ? 'Hidden' : 'Visible'}
                              </label>
                            ) : (
                              <span className={cn('badge', hidden ? 'badge-muted' : 'badge-success')}>{hidden ? 'Hidden' : 'Visible'}</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Paged>
        )}
      </div>
      {adding && (
        <ServiceDrawer
          tenantId={tenant.id}
          productId={null}
          mango={null}
          onClose={() => setAdding(false)}
          onSaved={(pid, msg) => {
            setAdding(false)
            setOk(msg)
            if (pid) navigate(`/services/${pid}`)
            else load()
          }}
        />
      )}
    </>
  )
}
