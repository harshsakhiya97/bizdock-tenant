import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { AlertTriangle, CalendarClock, Clock, ExternalLink, MessageCircle, Wallet } from 'lucide-react'
import { useBusiness } from '@/business/useBusiness'
import { invoiceHref } from '@/bookings/BookingsTab'
import { useBookingRefs } from '@/bookings/useBookingRefs'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, Paged, SearchInput, StatCard } from '@/components/ui'
import { cn } from '@/lib/cn'
import { db } from '@/lib/supabase'
import { useKept } from '@/lib/useKept'
import { money } from '@/leads/labels'
import { useTenant } from '@/tenant/useTenant'
import { addDays, daysBetween, downloadCsv, fmtDay, loadInvoicesAndParts, todayIso, waLink } from './parts'

const TABS = ['Overdue', 'Due in 7 days', 'Due in 30 days', 'All due'] as const
type TabName = (typeof TABS)[number]

/** age buckets of what is overdue (days past the due date) */
const AGES = [
  { key: 'a7', label: '0–7 days', min: 0, max: 7 },
  { key: 'a30', label: '8–30 days', min: 8, max: 30 },
  { key: 'a60', label: '31–60 days', min: 31, max: 60 },
  { key: 'a90', label: '61–90 days', min: 61, max: 90 },
  { key: 'a90p', label: '90+ days', min: 91, max: Infinity },
]

/** one unpaid EMI / balance: of an invoice (bookings, orders) or of a course purchase */
type Due = {
  id: string
  due_on: string | null
  overdue: boolean
  amount: number
  label: string | null
  client: string
  phone: string | null
  leadId: string | null
  /** invoice no., or the course */
  ref: string
  refSub: string
  companyId: string | null
  businessId: string
  subId: string | null
  open: () => void
}

type PP = {
  id: string
  amount: number
  due_on: string | null
  label: string | null
  purchases: { name: string; business_id: string; lead_id: string | null; status: string; purchase_date: string; leads: { first_name: string; last_name: string | null; phone: string | null } | null } | null
}

/**
 * Finance → Collections & EMI: every unpaid EMI / balance — of invoices (bookings, orders) and of course purchases.
 * Overdue, due soon, overdue by age (click an age to list it); remind on WhatsApp; Collect opens where it's recorded.
 */
export function CollectionsPage() {
  const tenant = useTenant()
  const { selected, inScope } = useBusiness()
  const refs = useBookingRefs()
  const navigate = useNavigate()
  const [rows, setRows] = useState<Due[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useKept<TabName>(`collections.${tenant.id}.tab`, 'Overdue')
  const [age, setAge] = useState('')
  const [f, setF] = useKept(`collections.${tenant.id}`, { q: '', company: '' })

  const load = useCallback(() => {
    const today = todayIso()
    Promise.all([
      loadInvoicesAndParts(tenant.id),
      db()
        .from('purchase_payments')
        .select('id, amount, due_on, label, purchases!inner(name, business_id, lead_id, status, purchase_date, leads(first_name, last_name, phone))')
        .eq('tenant_id', tenant.id)
        .neq('status', 'paid'),
    ])
      .then(([inv, pp]) => {
        if (pp.error) throw pp.error
        const a: Due[] = inv.parts
          .filter((p) => p.state !== 'paid')
          .map((p) => ({
            id: `i-${p.id}`,
            due_on: p.due_on,
            overdue: p.state === 'overdue',
            amount: p.amount,
            label: p.label,
            client: p.inv.client_name,
            phone: p.inv.phone,
            leadId: p.inv.lead_id,
            ref: p.inv.invoice_no ?? '—',
            refSub: fmtDay(p.inv.invoice_date ?? p.inv.booking_date),
            companyId: p.inv.billing_company_id,
            businessId: p.inv.business_id,
            subId: p.inv.sub_business_id,
            open: () => (p.ofOrders ? navigate(`/invoices?open=${p.inv.id}`) : window.open(invoiceHref(p.inv.id), '_blank', 'noopener')),
          }))
        const b: Due[] = ((pp.data ?? []) as unknown as PP[])
          .filter((x) => x.purchases && x.purchases.status !== 'cancelled' && x.purchases.status !== 'refunded')
          .map((x) => {
            const p = x.purchases!
            const name = p.leads ? [p.leads.first_name, p.leads.last_name].filter(Boolean).join(' ') : '—'
            return {
              id: `p-${x.id}`,
              due_on: x.due_on,
              overdue: !!x.due_on && x.due_on < today,
              amount: Number(x.amount),
              label: x.label,
              client: name,
              phone: p.leads?.phone ?? null,
              leadId: p.lead_id,
              ref: p.name,
              refSub: `bought ${fmtDay(p.purchase_date)}`,
              companyId: null,
              businessId: p.business_id,
              subId: null,
              open: () => p.lead_id && navigate(`/customers/${p.lead_id}`),
            }
          })
        setRows([...a, ...b])
      })
      .catch((e: Error) => {
        setError(e.message)
        setRows([])
      })
  }, [tenant.id, navigate])
  useEffect(load, [load])

  const today = todayIso()
  const unpaid = useMemo(() => (rows ?? []).filter((d) => inScope(d.businessId, d.subId) && (!f.company || d.companyId === f.company)), [rows, inScope, f.company])
  const late = (d: Due) => (d.overdue ? daysBetween(d.due_on ?? today, today) : 0)
  const overdue = unpaid.filter((d) => d.overdue)
  const in7 = unpaid.filter((d) => !d.overdue && (d.due_on ?? today) <= addDays(today, 7))
  const in30 = unpaid.filter((d) => !d.overdue && (d.due_on ?? today) <= addDays(today, 30))
  const sum = (l: Due[]) => l.reduce((n, d) => n + d.amount, 0)
  const inAge = (d: Due, a: (typeof AGES)[number]) => d.overdue && late(d) >= a.min && late(d) <= a.max
  const ages = AGES.map((a) => {
    const l = overdue.filter((d) => inAge(d, a))
    return { ...a, amount: sum(l), count: l.length }
  })
  const ageDef = AGES.find((a) => a.key === age)

  const list = ageDef ? overdue.filter((d) => inAge(d, ageDef)) : tab === 'Overdue' ? overdue : tab === 'Due in 7 days' ? in7 : tab === 'Due in 30 days' ? in30 : unpaid
  const q = f.q.trim().toLowerCase()
  const shown = list
    .filter((d) => !q || d.client.toLowerCase().includes(q) || (d.phone ?? '').includes(q) || d.ref.toLowerCase().includes(q))
    .sort((a, b) => (a.due_on ?? '').localeCompare(b.due_on ?? '') || b.amount - a.amount)

  const reminder = (d: Due) =>
    `Hi ${d.client}, a gentle reminder: your payment${d.label ? ` (${d.label})` : ''} of ${money(d.amount)} for ${d.ref} ${d.overdue ? 'was due on' : 'is due on'} ${fmtDay(d.due_on)}. Thank you!`
  const pickTab = (t: TabName) => {
    setAge('')
    setTab(t)
  }

  function exportCsv() {
    downloadCsv(
      'collections',
      ['Due on', 'Days overdue', 'Client', 'Phone', 'Invoice / course', 'Payment', 'Billing company', 'Amount', 'Status'],
      shown.map((d) => [fmtDay(d.due_on), late(d) || '', d.client, d.phone ?? '', d.ref, d.label ?? '', refs.companyName(d.companyId) ?? '', d.amount, d.overdue ? 'Overdue' : 'Due']),
    )
  }

  return (
    <>
      <PageHead
        title="Collections & EMI"
        subtitle={`Every unpaid EMI and balance — invoices and course purchases${selected ? ` · ${selected.name}` : ''}. Collect opens where the payment is recorded.`}
        actions={
          <button type="button" className="btn btn-outline" onClick={exportCsv} disabled={!shown.length}>
            Export CSV
          </button>
        }
      />
      {error && <div className="alert alert-error">{error}</div>}

      <div className="stat-grid">
        <StatCard icon={AlertTriangle} tone="danger" value={money(sum(overdue))} label="Overdue" hint={`${overdue.length} payment${overdue.length === 1 ? '' : 's'}`} onClick={() => pickTab('Overdue')} />
        <StatCard icon={Clock} tone="warning" value={money(sum(in7))} label="Due in 7 days" hint={`${in7.length} payment${in7.length === 1 ? '' : 's'}`} onClick={() => pickTab('Due in 7 days')} />
        <StatCard icon={CalendarClock} tone="info" value={money(sum(in30))} label="Due in 30 days" hint={`${in30.length} payment${in30.length === 1 ? '' : 's'}`} onClick={() => pickTab('Due in 30 days')} />
        <StatCard icon={Wallet} tone="brand" value={money(sum(unpaid))} label="Total outstanding" hint={`${unpaid.length} payment${unpaid.length === 1 ? '' : 's'}`} onClick={() => pickTab('All due')} />
      </div>

      <div className="panel">
        <div className="panel-bar">
          <div className="tabs">
            {TABS.map((t) => (
              <button key={t} type="button" className={cn('tab', !ageDef && tab === t && 'is-active')} onClick={() => pickTab(t)}>
                {t} <span className="muted small">{(t === 'Overdue' ? overdue : t === 'Due in 7 days' ? in7 : t === 'Due in 30 days' ? in30 : unpaid).length}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="panel-filters">
          <SearchInput placeholder="Client, phone, invoice no. or course" value={f.q} onChange={(v) => setF((x) => ({ ...x, q: v }))} width={240} />
          <div className="filter-ss">
            <SearchSelect
              value={age || null}
              onChange={(v) => setAge(v ?? '')}
              options={[{ value: '', label: 'Overdue: any age' }, ...ages.map((a) => ({ value: a.key, label: `Overdue ${a.label} · ${money(a.amount)} (${a.count})` }))]}
              placeholder="Overdue: any age"
              searchPlaceholder="Search…"
            />
          </div>
          <div className="filter-ss">
            <SearchSelect
              value={f.company || null}
              onChange={(v) => setF((x) => ({ ...x, company: v ?? '' }))}
              options={[{ value: '', label: 'All billing companies' }, ...refs.companies.map((c) => ({ value: c.id, label: c.name }))]}
              placeholder="All billing companies"
              searchPlaceholder="Search companies…"
            />
          </div>
          {(f.q || f.company || age) && (
            <button
              type="button"
              className="clear-btn"
              onClick={() => {
                setF({ q: '', company: '' })
                setAge('')
              }}
            >
              Reset
            </button>
          )}
        </div>

        {!rows ? (
          <div className="empty">Loading collections…</div>
        ) : shown.length === 0 ? (
          <Empty icon={Wallet}>{ageDef ? `Nothing overdue ${ageDef.label}.` : tab === 'Overdue' ? 'Nothing overdue.' : 'No payments due here.'}</Empty>
        ) : (
          <Paged rows={shown} reset={`${tab}|${age}|${f.q}|${f.company}`}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Due on</th>
                      <th>Client</th>
                      <th>Invoice / course</th>
                      <th>Payment</th>
                      <th>Billing company</th>
                      <th className="num">Amount</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((d) => {
                      const l = late(d)
                      const wa = waLink(d.phone, reminder(d))
                      return (
                        <tr key={d.id}>
                          <td className="nowrap">
                            {fmtDay(d.due_on)}
                            {l > 0 && <div className="small tone-danger">{l} day{l === 1 ? '' : 's'} late</div>}
                          </td>
                          <td>
                            {d.leadId ? (
                              <Link to={`/customers/${d.leadId}`} className="strong">
                                {d.client}
                              </Link>
                            ) : (
                              <span className="strong">{d.client}</span>
                            )}
                            <div className="muted small">{d.phone ?? ''}</div>
                          </td>
                          <td>
                            <b>{d.ref}</b>
                            <div className="muted small">{d.refSub}</div>
                          </td>
                          <td className="small">{d.label || '—'}</td>
                          <td className="small">{refs.companyName(d.companyId) ?? <span className="muted">—</span>}</td>
                          <td className="num nowrap">
                            <b>{money(d.amount)}</b>
                          </td>
                          <td>
                            <span className={cn('badge', d.overdue ? 'badge-danger' : 'badge-warning')}>{d.overdue ? 'Overdue' : 'Due'}</span>
                          </td>
                          <td>
                            <div className="row-actions">
                              <button type="button" className="btn btn-icon" title="Collect: open where this payment is recorded" onClick={d.open}>
                                <ExternalLink size={16} />
                              </button>
                              {wa && (
                                <a className="btn btn-icon" title="Send a WhatsApp reminder" href={wa} target="_blank" rel="noopener noreferrer">
                                  <MessageCircle size={16} />
                                </a>
                              )}
                            </div>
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
    </>
  )
}
