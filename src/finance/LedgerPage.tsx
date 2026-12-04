import { useCallback, useEffect, useMemo, useState } from 'react'
import { BookOpenText, FileText, Printer, Wallet } from 'lucide-react'
import { useBusiness } from '@/business/useBusiness'
import { useBookingRefs } from '@/bookings/useBookingRefs'
import { DateRangePicker, type Range } from '@/components/DateRange'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, Paged, SearchInput, StatCard } from '@/components/ui'
import { useKept } from '@/lib/useKept'
import { money } from '@/leads/labels'
import type { BookingRow } from '@/bookings/types'
import { useTenant } from '@/tenant/useTenant'
import { downloadCsv, fmtDay, loadInvoicesAndParts, type Part } from './parts'

/** one ledger line: an invoice is a debit (the client owes it), a received payment a credit */
type Entry = { id: string; date: string; type: 'Invoice' | 'Payment'; inv: BookingRow; reference: string; description: string; debit: number; credit: number }

/** the financial year (1 Apr – 31 Mar) the day falls in */
function financialYear(): Range {
  const now = new Date()
  const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1
  return { key: 'custom', from: `${y}-04-01`, to: now.toLocaleDateString('en-CA') }
}

/**
 * Finance → Ledger: invoices (debit) and payments received (credit) by date, with a running balance.
 * For one client or one billing company, or everything; opening balance = what was owed before the range.
 */
export function LedgerPage() {
  const tenant = useTenant()
  const { selected, inScope } = useBusiness()
  const refs = useBookingRefs()
  const [data, setData] = useState<{ invoices: BookingRow[]; parts: Part[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [range, setRange] = useState<Range>(financialYear)
  const [f, setF] = useKept(`ledger.${tenant.id}`, { q: '', company: '', client: '' })

  const load = useCallback(() => {
    loadInvoicesAndParts(tenant.id)
      .then((r) => setData({ invoices: r.invoices, parts: r.parts }))
      .catch((e: Error) => {
        setError(e.message)
        setData({ invoices: [], parts: [] })
      })
  }, [tenant.id])
  useEffect(load, [load])

  // a client = their lead (else their name + phone)
  const clientKey = (b: BookingRow) => b.lead_id ?? `${b.client_name}|${b.phone ?? ''}`
  const clients = useMemo(() => {
    const m = new Map<string, string>()
    for (const b of data?.invoices ?? []) m.set(clientKey(b), `${b.client_name}${b.phone ? ` · ${b.phone}` : ''}`)
    return [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))
  }, [data])

  const all = useMemo(() => {
    const keep = (b: BookingRow) => inScope(b.business_id, b.sub_business_id) && (!f.company || b.billing_company_id === f.company) && (!f.client || clientKey(b) === f.client)
    const out: Entry[] = []
    for (const b of data?.invoices ?? []) {
      if (!keep(b)) continue
      out.push({ id: `i-${b.id}`, date: (b.invoice_date ?? b.booking_date).slice(0, 10), type: 'Invoice', inv: b, reference: b.invoice_no ?? '', description: b.purpose || 'Invoice', debit: Number(b.total_amount), credit: 0 })
    }
    for (const p of data?.parts ?? []) {
      if (p.state !== 'paid' || !keep(p.inv)) continue
      out.push({ id: `p-${p.id}`, date: p.date, type: 'Payment', inv: p.inv, reference: p.reference || p.inv.invoice_no || '', description: [p.label, refs.modeName(p.mode)].filter(Boolean).join(' · ') || 'Payment received', debit: 0, credit: p.amount })
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || (a.type === b.type ? 0 : a.type === 'Invoice' ? -1 : 1))
  }, [data, inScope, f.company, f.client, refs])

  const before = all.filter((e) => range.from && e.date < range.from)
  const opening = before.reduce((n, e) => n + e.debit - e.credit, 0)
  const q = f.q.trim().toLowerCase()
  const lines = useMemo(() => {
    let bal = opening
    return all
      .filter((e) => (!range.from || e.date >= range.from) && (!range.to || e.date <= range.to))
      .map((e) => {
        bal += e.debit - e.credit
        return { ...e, balance: bal }
      })
  }, [all, range, opening])
  const shown = q ? lines.filter((e) => e.inv.client_name.toLowerCase().includes(q) || e.reference.toLowerCase().includes(q) || (e.inv.phone ?? '').includes(q)) : lines
  const invoiced = lines.reduce((n, e) => n + e.debit, 0)
  const received = lines.reduce((n, e) => n + e.credit, 0)
  const closing = opening + invoiced - received
  const forWhom = f.client ? clients.find((c) => c.value === f.client)?.label : f.company ? refs.companyName(f.company) : 'All clients'

  function exportCsv() {
    downloadCsv(
      'ledger',
      ['Date', 'Type', 'Client', 'Billing company', 'Reference', 'Description', 'Debit', 'Credit', 'Balance'],
      [
        [fmtDay(range.from || null), 'Opening balance', '', '', '', '', '', '', opening],
        ...shown.map((e) => [fmtDay(e.date), e.type, e.inv.client_name, refs.companyName(e.inv.billing_company_id) ?? '', e.reference, e.description, e.debit || '', e.credit || '', e.balance]),
      ],
    )
  }

  return (
    <>
      <PageHead
        title="Ledger"
        subtitle={`${forWhom}${selected ? ` · ${selected.name}` : ''} · ${range.from ? `${fmtDay(range.from)} – ${fmtDay(range.to)}` : 'All dates'}. Invoices are debits, payments received are credits.`}
        actions={
          <>
            <button type="button" className="btn btn-outline" onClick={exportCsv} disabled={!lines.length}>
              Export CSV
            </button>
            <button type="button" className="btn btn-outline" onClick={() => window.print()}>
              <Printer size={16} /> Print
            </button>
          </>
        }
      />
      {error && <div className="alert alert-error">{error}</div>}

      <div className="stat-grid">
        <StatCard icon={BookOpenText} tone="ink" value={money(opening)} label="Opening balance" hint={range.from ? `before ${fmtDay(range.from)}` : 'all dates'} />
        <StatCard icon={FileText} tone="brand" value={money(invoiced)} label="Invoiced" hint={`${lines.filter((e) => e.type === 'Invoice').length} invoices`} />
        <StatCard icon={Wallet} tone="success" value={money(received)} label="Received" hint={`${lines.filter((e) => e.type === 'Payment').length} payments`} />
        <StatCard icon={BookOpenText} tone={closing > 0 ? 'danger' : 'success'} value={money(closing)} label="Closing balance" hint="still to be received" />
      </div>

      <div className="panel">
        <div className="panel-filters">
          <SearchInput placeholder="Client, phone or reference" value={f.q} onChange={(v) => setF((x) => ({ ...x, q: v }))} width={240} />
          <div className="filter-ss">
            <SearchSelect value={f.client || null} onChange={(v) => setF((x) => ({ ...x, client: v ?? '' }))} options={[{ value: '', label: 'All clients' }, ...clients]} placeholder="All clients" searchPlaceholder="Search clients…" />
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
          {(f.q || f.company || f.client) && (
            <button type="button" className="clear-btn" onClick={() => setF({ q: '', company: '', client: '' })}>
              Reset
            </button>
          )}
          <DateRangePicker value={range} onChange={setRange} allDates />
        </div>

        {!data ? (
          <div className="empty">Loading the ledger…</div>
        ) : shown.length === 0 ? (
          <Empty icon={BookOpenText}>No invoices or payments in this range.</Empty>
        ) : (
          <Paged rows={shown} reset={`${f.q}|${f.company}|${f.client}|${range.from}|${range.to}`}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Client</th>
                      <th>Billing company</th>
                      <th>Reference</th>
                      <th>Description</th>
                      <th className="num">Debit</th>
                      <th className="num">Credit</th>
                      <th className="num">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((e) => (
                      <tr key={e.id}>
                        <td className="nowrap">{fmtDay(e.date)}</td>
                        <td>
                          <span className={e.type === 'Invoice' ? 'badge badge-brand' : 'badge badge-success'}>{e.type}</span>
                        </td>
                        <td>
                          <span className="strong">{e.inv.client_name}</span>
                          <div className="muted small">{e.inv.phone ?? ''}</div>
                        </td>
                        <td className="small">{refs.companyName(e.inv.billing_company_id) ?? <span className="muted">—</span>}</td>
                        <td className="small">{e.reference || <span className="muted">—</span>}</td>
                        <td className="small">{e.description}</td>
                        <td className="num nowrap">{e.debit ? money(e.debit) : ''}</td>
                        <td className="num nowrap">{e.credit ? money(e.credit) : ''}</td>
                        <td className="num nowrap">
                          <b>{money(e.balance)}</b>
                        </td>
                      </tr>
                    ))}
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
