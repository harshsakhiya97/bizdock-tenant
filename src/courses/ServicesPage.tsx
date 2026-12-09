import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Package, Plus } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { isStaff } from '@/auth/staff'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, Paged, SearchInput } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { cn } from '@/lib/cn'
import { db } from '@/lib/supabase'
import type { ProductRow } from '@/masters/types'
import { useTenant } from '@/tenant/useTenant'
import { ServiceDrawer } from './ServiceDrawer'
import { TYPE_LABEL, rs, tmCall, type TmMeta, type TmType } from './tm'

type Row = ProductRow & { tm_meta: TmMeta | null }

/**
 * Courses → Services: what students buy on TagMango ("mangoes": a batch, an Edition, Inner Circle, a 1on1…).
 * Click one for its page (statistics, courses, students); staff create services and show / hide them on TagMango.
 */
export function ServicesPage() {
  const tenant = useTenant()
  const navigate = useNavigate()
  const { membership } = useAuth()
  const staff = isStaff(membership)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [opens, setOpens] = useState<Map<string, number>>(new Map())
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [type, setType] = useState<string | null>(null)
  const [show, setShow] = useState<string | null>('visible')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(() => {
    void db()
      .from('products')
      .select('*')
      .eq('tenant_id', tenant.id)
      .eq('source', 'tagmango')
      .order('created_at', { ascending: false })
      .limit(2000)
      .then(({ data, error: e }) => (e ? setError(e.message) : setRows((data ?? []) as Row[])))
    void db()
      .from('tm_course_services')
      .select('product_id')
      .eq('tenant_id', tenant.id)
      .eq('active', true)
      .limit(5000)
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
  }, [rows, q, type, show])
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
    const out: unknown[][] = [['Service', 'Service ID', 'Type', 'Price', 'Strike price', 'Courses it opens', 'Status', 'Checkout link']]
    for (const r of shown) out.push([r.name, r.external_ref, r.tm_meta?.type ? TYPE_LABEL[r.tm_meta.type] : '', r.tm_meta?.price ?? r.price, r.tm_meta?.strike?.inr ?? '', opens.get(r.id) ?? 0, isHidden(r) ? 'Hidden' : 'Visible', r.tm_meta?.short_link ?? r.tm_meta?.checkout_link ?? ''])
    downloadCsv(out, 'services')
  }

  return (
    <>
      <PageHead
        title="Services"
        subtitle="What students buy on TagMango: each batch, Edition, Inner Circle or 1on1. A service opens one or more courses."
        onExport={exportCsv}
        actions={
          staff ? (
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
          <span className="muted small" style={{ marginLeft: 'auto' }}>
            {rows ? `${shown.length} services` : ''}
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
                          <td onClick={(e) => e.stopPropagation()}>
                            {staff ? (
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
