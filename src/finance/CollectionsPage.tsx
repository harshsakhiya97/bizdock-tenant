import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { AlertTriangle, CalendarClock, Clock, ExternalLink, HandCoins, MessageCircle, Wallet } from 'lucide-react'
import { useBusiness } from '@/business/useBusiness'
import { invoiceHref } from '@/bookings/BookingsTab'
import { useBookingRefs } from '@/bookings/useBookingRefs'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, Paged, SearchInput, StatCard, Tabs } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useKept } from '@/lib/useKept'
import { money } from '@/leads/labels'
import { useTenant } from '@/tenant/useTenant'
import { addDays, daysBetween, downloadCsv, fmtDay, loadInvoicesAndParts, todayIso, waLink, type Part } from './parts'

const TABS = ['Overdue', 'Due in 7 days', 'Due in 30 days', 'All due'] as const
type TabName = (typeof TABS)[number]

/** age buckets of what is overdue (days past the due date) */
const AGES = [
  { label: '0–7 days', max: 7 },
  { label: '8–30 days', max: 30 },
  { label: '31–60 days', max: 60 },
  { label: '61–90 days', max: 90 },
  { label: '90+ days', max: Infinity },
]

/**
 * Finance → Collections & EMI: every unpaid part (EMI / balance) of every invoice.
 * Overdue, due soon, outstanding by age; remind on WhatsApp; Collect opens the invoice to record the payment.
 */
export function CollectionsPage() {
  const tenant = useTenant()
  const { selected, inScope } = useBusiness()
  const refs = useBookingRefs()
  const navigate = useNavigate()
  const [parts, setParts] = useState<Part[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useKept<TabName>(`collections.${tenant.id}.tab`, 'Overdue')
  const [f, setF] = useKept(`collections.${tenant.id}`, { q: '', company: '' })

  const load = useCallback(() => {
    loadInvoicesAndParts(tenant.id)
      .then((r) => setParts(r.parts))
      .catch((e: Error) => {
        setError(e.message)
        setParts([])
      })
  }, [tenant.id])
  useEffect(load, [load])

  const today = todayIso()
  const unpaid = useMemo(
    () => (parts ?? []).filter((p) => p.state !== 'paid' && inScope(p.inv.business_id, p.inv.sub_business_id) && (!f.company || p.inv.billing_company_id === f.company)),
    [parts, inScope, f.company],
  )
  const overdue = unpaid.filter((p) => p.state === 'overdue')
  const in7 = unpaid.filter((p) => p.state === 'pending' && (p.due_on ?? today) <= addDays(today, 7))
  const in30 = unpaid.filter((p) => p.state === 'pending' && (p.due_on ?? today) <= addDays(today, 30))
  const sum = (l: Part[]) => l.reduce((n, p) => n + p.amount, 0)
  const ages = AGES.map((a, i) => {
    const min = i === 0 ? 0 : AGES[i - 1].max + 1
    const l = overdue.filter((p) => {
      const d = daysBetween(p.due_on ?? today, today)
      return d >= min && d <= a.max
    })
    return { ...a, amount: sum(l), count: l.length }
  })

  const list = tab === 'Overdue' ? overdue : tab === 'Due in 7 days' ? in7 : tab === 'Due in 30 days' ? in30 : unpaid
  const q = f.q.trim().toLowerCase()
  const shown = list
    .filter((p) => !q || p.inv.client_name.toLowerCase().includes(q) || (p.inv.phone ?? '').includes(q) || (p.inv.invoice_no ?? '').toLowerCase().includes(q))
    .sort((a, b) => (a.due_on ?? '').localeCompare(b.due_on ?? '') || b.amount - a.amount)

  const open = (p: Part) => (p.ofOrders ? navigate(`/invoices?open=${p.inv.id}`) : window.open(invoiceHref(p.inv.id), '_blank', 'noopener'))
  const reminder = (p: Part) =>
    `Hi ${p.inv.client_name}, a gentle reminder: your payment${p.label ? ` (${p.label})` : ''} of ${money(p.amount)}${p.inv.invoice_no ? ` for invoice ${p.inv.invoice_no}` : ''} ${p.state === 'overdue' ? 'was due on' : 'is due on'} ${fmtDay(p.due_on)}. Thank you!`

  function exportCsv() {
    downloadCsv(
      'collections',
      ['Due on', 'Days overdue', 'Client', 'Phone', 'Invoice', 'Payment', 'Billing company', 'Amount', 'Status'],
      shown.map((p) => [
        fmtDay(p.due_on),
        p.state === 'overdue' ? daysBetween(p.due_on ?? today, today) : '',
        p.inv.client_name,
        p.inv.phone ?? '',
        p.inv.invoice_no ?? '',
        p.label ?? '',
        refs.companyName(p.inv.billing_company_id) ?? '',
        p.amount,
        p.state === 'overdue' ? 'Overdue' : 'Due',
      ]),
    )
  }

  return (
    <>
      <PageHead
        title="Collections & EMI"
        subtitle={`Every unpaid EMI and balance of every invoice${selected ? ` · ${selected.name}` : ''}. Collect opens the invoice, where the payment is recorded.`}
        actions={
          <button type="button" className="btn btn-outline" onClick={exportCsv} disabled={!shown.length}>
            Export CSV
          </button>
        }
      />
      {error && <div className="alert alert-error">{error}</div>}

      <div className="stat-grid">
        <StatCard icon={AlertTriangle} tone="danger" value={money(sum(overdue))} label="Overdue" hint={`${overdue.length} payment${overdue.length === 1 ? '' : 's'}`} onClick={() => setTab('Overdue')} />
        <StatCard icon={Clock} tone="warning" value={money(sum(in7))} label="Due in 7 days" hint={`${in7.length} payment${in7.length === 1 ? '' : 's'}`} onClick={() => setTab('Due in 7 days')} />
        <StatCard icon={CalendarClock} tone="info" value={money(sum(in30))} label="Due in 30 days" hint={`${in30.length} payment${in30.length === 1 ? '' : 's'}`} onClick={() => setTab('Due in 30 days')} />
        <StatCard icon={Wallet} tone="brand" value={money(sum(unpaid))} label="Total outstanding" hint={`${unpaid.length} payment${unpaid.length === 1 ? '' : 's'}`} onClick={() => setTab('All due')} />
      </div>

      <section className="card card-pad db-section">
        <div className="db-head">
          <h3>
            Overdue by age <span className="muted small">· days past the due date</span>
          </h3>
        </div>
        <div className="db-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
          {ages.map((a) => (
            <div key={a.label} className="db-card">
              <b className={a.amount ? (a.max > 30 ? 'tone-danger' : 'tone-warning') : undefined}>{money(a.amount)}</b>
              <span>{a.label}</span>
              <small>
                {a.count} payment{a.count === 1 ? '' : 's'}
              </small>
            </div>
          ))}
        </div>
      </section>

      <div className="panel">
        <Tabs tabs={[...TABS]} value={tab} onChange={(t) => setTab(t as TabName)} count={shown.length} />
        <div className="panel-filters">
          <SearchInput placeholder="Client, phone or invoice no." value={f.q} onChange={(v) => setF((x) => ({ ...x, q: v }))} width={260} />
          <div className="filter-ss">
            <SearchSelect
              value={f.company || null}
              onChange={(v) => setF((x) => ({ ...x, company: v ?? '' }))}
              options={[{ value: '', label: 'All billing companies' }, ...refs.companies.map((c) => ({ value: c.id, label: c.name }))]}
              placeholder="All billing companies"
              searchPlaceholder="Search companies…"
            />
          </div>
          {(f.q || f.company) && (
            <button type="button" className="clear-btn" onClick={() => setF({ q: '', company: '' })}>
              Reset
            </button>
          )}
        </div>

        {!parts ? (
          <div className="empty">Loading collections…</div>
        ) : shown.length === 0 ? (
          <Empty icon={HandCoins}>{tab === 'Overdue' ? 'Nothing overdue.' : 'No payments due here.'}</Empty>
        ) : (
          <Paged rows={shown} reset={`${tab}|${f.q}|${f.company}`}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Due on</th>
                      <th>Client</th>
                      <th>Invoice</th>
                      <th>Payment</th>
                      <th>Billing company</th>
                      <th className="num">Amount</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((p) => {
                      const late = p.state === 'overdue' ? daysBetween(p.due_on ?? today, today) : 0
                      const wa = waLink(p.inv.phone, reminder(p))
                      return (
                        <tr key={p.id}>
                          <td className="nowrap">
                            {fmtDay(p.due_on)}
                            {late > 0 && <div className="small text-danger">{late} day{late === 1 ? '' : 's'} late</div>}
                          </td>
                          <td>
                            {p.inv.lead_id ? (
                              <Link to={`/customers/${p.inv.lead_id}`} className="strong">
                                {p.inv.client_name}
                              </Link>
                            ) : (
                              <span className="strong">{p.inv.client_name}</span>
                            )}
                            <div className="muted small">{p.inv.phone ?? ''}</div>
                          </td>
                          <td className="nowrap">
                            <b>{p.inv.invoice_no ?? '—'}</b>
                            <div className="muted small">{fmtDay(p.inv.invoice_date ?? p.inv.booking_date)}</div>
                          </td>
                          <td className="small">{p.label || '—'}</td>
                          <td className="small">{refs.companyName(p.inv.billing_company_id) ?? <span className="muted">—</span>}</td>
                          <td className="num nowrap">
                            <b>{money(p.amount)}</b>
                          </td>
                          <td>
                            <span className={cn('badge', p.state === 'overdue' ? 'badge-danger' : 'badge-warning')}>{p.state === 'overdue' ? 'Overdue' : 'Due'}</span>
                          </td>
                          <td>
                            <div className="row-actions">
                              <button type="button" className="btn btn-icon" title="Collect: open the invoice to record this payment" onClick={() => open(p)}>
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
