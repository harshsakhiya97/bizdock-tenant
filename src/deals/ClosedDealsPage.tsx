import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { CheckCircle2, Clock3, FileSpreadsheet, Handshake, Plus, ReceiptIndianRupee, Trophy, Wallet } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { useBookingRefs } from '@/bookings/useBookingRefs'
import { useBusiness } from '@/business/useBusiness'
import { Button } from '@/components/Button'
import { Flash } from '@/components/Flash'
import { Empty, PageHead, Paged, SearchInput, StatCard } from '@/components/ui'
import { day, shortMoney, todayIso } from '@/creators/format'
import { listMemberOptions } from '@/leads/api'
import { money } from '@/leads/labels'
import type { MemberOption } from '@/leads/types'
import { downloadCsv, withSrNo } from '@/lib/csv'
import { useTenant } from '@/tenant/useTenant'
import { dealMoney, dealStatus, invoiceNoOf, listDeals, type Deal } from './api'
import { DealDrawer } from './DealDrawer'
import { DealPanel } from './DealPanel'

const ago = (d: string) => {
  const n = Math.max(0, Math.round((new Date(todayIso()).getTime() - new Date(d).getTime()) / 864e5))
  return n ? `won ${n} day${n === 1 ? '' : 's'} ago` : 'won today'
}
const deals_ = (n: number) => `${n} deal${n === 1 ? '' : 's'}`

/** Closed Deals: every won deal; agency, money received, money due, and GST separately */
export function ClosedDealsPage() {
  const tenant = useTenant()
  const { can } = useAuth()
  const { inScope } = useBusiness()
  const refs = useBookingRefs()
  const [params, setParams] = useSearchParams()
  const open = params.get('deal')
  const setOpen = (id: string | null) => setParams(id ? { deal: id } : {}, { replace: true })
  const [deals, setDeals] = useState<Deal[] | null>(null)
  const [members, setMembers] = useState<MemberOption[]>([])
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState({ msg: '', n: 0 })
  const say = (msg: string) => setNotice((x) => ({ msg, n: x.n + 1 }))

  const load = useCallback(() => {
    listDeals(tenant.id).then(setDeals, (e: Error) => {
      setError(e.message)
      setDeals((d) => d ?? [])
    })
  }, [tenant.id])
  useEffect(load, [load])
  useEffect(() => void listMemberOptions(tenant.id).then(setMembers), [tenant.id])
  const who = (id: string | null) => members.find((m) => m.id === id)?.name ?? '—'

  const rows = useMemo(
    () => (deals ?? []).filter((d) => inScope(d.booking.business_id, d.booking.sub_business_id)).map((d) => ({ d, m: dealMoney(d), st: dealStatus(d) })),
    [deals, inScope],
  )
  const s = q.trim().toLowerCase()
  const shown = rows.filter(({ d }) => !s || `${d.brand_name} ${d.agency ?? ''} ${d.booking.client_name} ${invoiceNoOf(d) ?? ''}`.toLowerCase().includes(s))
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((n, r) => n + f(r), 0)
  const month = rows.filter((r) => r.d.booking.booking_date.startsWith(todayIso().slice(0, 7)))
  const due = rows.filter((r) => r.m.due >= 1)
  const gstDue = sum((r) => r.m.gstDue)
  const noInvoice = rows.filter((r) => !r.d.booking.invoice_id)

  const excel = () =>
    downloadCsv(
      `Closed deals ${todayIso()}.csv`,
      withSrNo<string | number>([
        ['Brand', 'Category', 'Agency', 'POC', 'Won by', 'Won on', 'Deal value', 'Received', 'Due', 'GST', 'GST received', 'GST due', 'Invoice', 'Status'],
        ...shown.map(({ d, m, st }) => [
          d.brand_name, d.category ?? '', d.agency ?? 'Direct', d.booking.client_name, who(d.booking.owner_id), day(d.booking.booking_date),
          m.value, m.got, m.due, m.gst, m.gstGot, m.gstDue, invoiceNoOf(d) ?? 'Not made', st.label,
        ]),
      ]),
    )

  return (
    <>
      <PageHead
        title="Closed Deals"
        subtitle="Every won deal: agency, money received, money due, and GST separately."
        actions={
          <>
            <Button variant="outline" onClick={excel} disabled={!shown.length}>
              <FileSpreadsheet size={16} /> Excel
            </Button>
            {can('bookings', 'add') && (
              <Button onClick={() => setAdding(true)}>
                <Plus size={16} /> Add deal
              </Button>
            )}
          </>
        }
      />
      {error && <div className="alert alert-error">{error}</div>}
      <Flash msg={notice.msg || null} dep={notice.n} />
      <div className="stat-grid">
        <StatCard
          icon={Trophy}
          tone="brand"
          value={shortMoney(month.reduce((n, r) => n + r.m.value, 0))}
          label={`Won (${new Date().toLocaleDateString('en-IN', { month: 'long' })})`}
          hint={`${deals_(month.length)} · without GST`}
        />
        <StatCard icon={Wallet} tone="success" value={shortMoney(sum((r) => r.m.got))} label="Received" hint="Approved by accountant" />
        <StatCard icon={Clock3} tone="orange" value={shortMoney(sum((r) => r.m.due))} label="Due" hint={deals_(due.length)} />
        <StatCard icon={ReceiptIndianRupee} tone="info" value={shortMoney(sum((r) => r.m.gst))} label="GST" hint={gstDue >= 1 ? `${shortMoney(gstDue)} GST still due` : 'All received'} />
      </div>
      {noInvoice.length > 0 && (
        <section className="panel card-pad cr-alert is-warning">
          <h3 className="cr-h">
            Won, but invoice not made yet · {deals_(noInvoice.length)} · {shortMoney(noInvoice.reduce((n, r) => n + r.m.value, 0))}
          </h3>
          <div className="cr-list">
            {noInvoice.map(({ d, m }) => (
              <div key={d.booking_id}>
                <span>
                  <b>{d.brand_name}</b>{' '}
                  <small className="muted">
                    {d.agency ? `via ${d.agency} · ` : '· '}
                    {d.booking.client_name}
                  </small>
                  <small className="dl-sub muted">
                    {money(m.value)} + GST {money(m.gst)} · {ago(d.booking.booking_date)} · {m.pending.length ? 'payment entry waiting for the accountant' : 'no payment entry yet'}
                  </small>
                </span>
                <Button size="sm" variant="outline" onClick={() => setOpen(d.booking_id)}>
                  Open
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="panel">
        <div className="panel-filters">
          <SearchInput placeholder="Brand, agency, POC or invoice" value={q} onChange={setQ} width={280} />
        </div>
        {!deals ? (
          <div className="empty">Loading…</div>
        ) : !shown.length ? (
          <Empty icon={Handshake}>{rows.length ? 'No deals match.' : 'No closed deals yet.'}</Empty>
        ) : (
          <Paged rows={shown} reset={[q]}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Brand</th>
                      <th>Agency</th>
                      <th>Won by</th>
                      <th className="num">Deal value</th>
                      <th className="num">Received</th>
                      <th className="num">Due</th>
                      <th className="num">GST (18%)</th>
                      <th>Invoice</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map(({ d, m, st }) => (
                      <tr key={d.booking_id} className="is-clickable" onClick={() => setOpen(d.booking_id)}>
                        <td>
                          <b>{d.brand_name}</b>{' '}
                          {d.booking.invoice_id && (
                            <span className="badge badge-success">
                              <CheckCircle2 size={11} /> Invoiced
                            </span>
                          )}
                          <small className="dl-sub muted">{d.category ?? day(d.booking.booking_date)}</small>
                        </td>
                        <td>{d.agency ?? <span className="muted">Direct</span>}</td>
                        <td>{who(d.booking.owner_id)}</td>
                        <td className="num nowrap">
                          <b>{money(m.value)}</b>
                        </td>
                        <td className="num nowrap">{money(m.got)}</td>
                        <td className={`num nowrap ${m.due >= 1 ? 'dl-due' : 'dl-ok'}`}>{money(m.due)}</td>
                        <td className="num nowrap">
                          {money(m.gst)}
                          <small className={`dl-sub ${m.gstDue >= 1 ? 'dl-due' : 'dl-ok'}`}>{m.gstDue >= 1 ? `${money(m.gstDue)} due` : 'received'}</small>
                        </td>
                        <td className="nowrap">{invoiceNoOf(d) ?? <span className="muted">Not made</span>}</td>
                        <td>
                          <span className={`badge ${st.tone}`}>
                            {st.label}
                            {st.label === 'Part paid' && ` · ${money(m.due + m.gstDue)} due`}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Paged>
        )}
      </section>
      <p className="muted small cr-foot">One row per brand deal. An agency with three brands has three rows, each with its own invoice.</p>

      {adding && (
        <DealDrawer
          deal={null}
          onClose={() => setAdding(false)}
          onSaved={(m, id) => {
            setAdding(false)
            say(m)
            load()
            setOpen(id)
          }}
        />
      )}
      {open && (
        <DealPanel
          key={open}
          dealId={open}
          refs={refs}
          onClose={() => setOpen(null)}
          onChanged={(m) => {
            say(m)
            load()
          }}
        />
      )}
    </>
  )
}
