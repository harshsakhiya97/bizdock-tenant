import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { FileText, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { deleteBooking } from '@/bookings/api'
import type { BookingRefs } from '@/bookings/useBookingRefs'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection } from '@/components/Field'
import { ConfirmModal } from '@/components/ui'
import { listCreators, type Creator } from '@/creators/api'
import { day } from '@/creators/format'
import { InvoicePanel } from '@/invoices/InvoicePanel'
import { listMemberOptions } from '@/leads/api'
import { money } from '@/leads/labels'
import type { MemberOption } from '@/leads/types'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { dealMoney, dealStatus, deletePayment, getDeal, invoiceNoOf, type Deal, type DealPayment } from './api'
import { DealDrawer } from './DealDrawer'
import { PaymentForm } from './PaymentForm'
import { ProofLink } from './ProofLink'

const ST = { pending: ['Waiting for accountant', 'badge-warning'], approved: ['Approved', 'badge-success'], rejected: ['Rejected', 'badge-danger'] } as const

/** One brand deal in the side panel: money, payment entries, invoice */
export function DealPanel({ dealId, refs, onClose, onChanged }: { dealId: string; refs: BookingRefs; onClose: () => void; onChanged: (msg: string) => void }) {
  const tenant = useTenant()
  const { can, membership } = useAuth()
  const [d, setD] = useState<Deal | null | undefined>(undefined)
  const [members, setMembers] = useState<MemberOption[]>([])
  const [creators, setCreators] = useState<Creator[]>([])
  const [mode, setMode] = useState<'view' | 'edit' | 'invoice'>('view')
  const [paying, setPaying] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [dropPay, setDropPay] = useState<DealPayment | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    getDeal(dealId).then(setD, (e: Error) => {
      setError(e.message)
      setD(null)
    })
  }, [dealId])
  useEffect(load, [load])
  useEffect(() => {
    void listMemberOptions(tenant.id).then(setMembers)
    listCreators(tenant.id).then(setCreators, () => setCreators([]))
  }, [tenant.id])

  const changed = (msg: string) => {
    onChanged(msg)
    load()
  }
  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await f()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  if (d && mode === 'edit')
    return (
      <DealDrawer
        deal={d}
        onClose={() => setMode('view')}
        onSaved={(m) => {
          setMode('view')
          changed(m)
        }}
      />
    )
  if (d?.booking.invoice_id && mode === 'invoice')
    return (
      <InvoicePanel
        invoiceId={d.booking.invoice_id}
        refs={refs}
        onClose={() => {
          setMode('view')
          load()
        }}
        onChanged={onChanged}
      />
    )

  const canAdd = can('bookings', 'add') || can('bookings', 'edit')
  const m = d ? dealMoney(d) : null
  const st = d ? dealStatus(d) : null
  const who = (id: string | null) => members.find((x) => x.id === id)?.name ?? '—'
  const names = d ? d.brand_deal_creators.map((c) => creators.find((x) => x.id === c.creator_id)?.name).filter(Boolean).join(', ') : ''

  /** the invoice, with GST, from the business's billing company; Bill to = the lead's billing details */
  const makeInvoice = () =>
    run(async () => {
      const b = d!.booking.lead_id
        ? (await db().from('leads').select('bill_company, bill_address, bill_state, bill_state_code, bill_gstin').eq('id', d!.booking.lead_id).maybeSingle()).data
        : null
      const { error: e } = await db().rpc('invoice_create', {
        p_orders: [d!.booking_id],
        p_kind: 'gst',
        p_company: null,
        p_rate: Number(d!.gst_rate),
        p_buyer: { company: b?.bill_company || d!.brand_name, address: b?.bill_address ?? '', state: b?.bill_state ?? '', state_code: b?.bill_state_code ?? '', gstin: b?.bill_gstin ?? '' },
        p_parts: [],
      })
      if (e) throw new Error(e.message)
      changed('Invoice made.')
    })

  return (
    <Drawer
      open
      onClose={onClose}
      width={680}
      title={d ? d.brand_name : 'Brand deal'}
      footer={
        d ? (
          <>
            {can('bookings', 'delete') && (
              <Button variant="danger" onClick={() => setRemoving(true)} disabled={busy}>
                <Trash2 size={15} /> Delete
              </Button>
            )}
            <div className="foot-end">
              {error && <p className="err-text">{error}</p>}
              {can('bookings', 'edit') && (
                <Button variant="outline" onClick={() => setMode('edit')}>
                  <Pencil size={15} /> Edit
                </Button>
              )}
              {d.booking.invoice_id ? (
                <Button onClick={() => setMode('invoice')}>
                  <FileText size={15} /> Invoice {invoiceNoOf(d)}
                </Button>
              ) : (
                canAdd && (
                  <Button onClick={() => void makeInvoice()} disabled={busy}>
                    <FileText size={15} /> Make invoice
                  </Button>
                )
              )}
            </div>
          </>
        ) : undefined
      }
    >
      {!d || !m || !st ? (
        <div className="empty">{d === undefined ? 'Loading…' : (error ?? 'This deal was not found.')}</div>
      ) : (
        <div className="stack">
          <div className="row-between">
            <span className="muted small">{[d.booking.order_no, d.agency ? `via ${d.agency}` : 'Direct', d.category].filter(Boolean).join(' · ')}</span>
            <span className={`badge ${st.tone}`}>{st.label}</span>
          </div>
          <div className="cr-nums">
            <div>
              <b>{money(m.value)}</b>
              <span>Deal value</span>
            </div>
            <div>
              <b>{money(m.got)}</b>
              <span>Received</span>
            </div>
            <div>
              <b className={m.due >= 1 ? 'dl-due' : 'dl-ok'}>{money(m.due)}</b>
              <span>Due</span>
            </div>
            <div>
              <b>{money(m.gst)}</b>
              <span>{m.gstDue >= 1 ? `GST · ${money(m.gstDue)} due` : 'GST · received'}</span>
            </div>
          </div>
          <dl className="info-grid">
            <div>
              <dt>Lead / POC</dt>
              <dd>{d.booking.lead_id ? <Link to={`/leads/${d.booking.lead_id}`}>{d.booking.client_name}</Link> : d.booking.client_name}</dd>
            </div>
            <div>
              <dt>Won by</dt>
              <dd>
                {who(d.booking.owner_id)} · {day(d.booking.booking_date)}
              </dd>
            </div>
            <div>
              <dt>Campaign</dt>
              <dd>{d.campaign || '—'}</dd>
            </div>
            <div>
              <dt>Creators</dt>
              <dd>{names || '—'}</dd>
            </div>
            {d.booking.notes && (
              <div className="info-full">
                <dt>Notes</dt>
                <dd>{d.booking.notes}</dd>
              </div>
            )}
          </dl>
          <FormSection title="Payment entries" description="Add the payment with its screenshot. It counts as received after the accountant approves it.">
            {d.brand_deal_payments.length === 0 && !paying && <div className="muted small">No payment entry yet.</div>}
            {d.brand_deal_payments.length > 0 && (
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>For</th>
                      <th className="num">Amount</th>
                      <th>Mode / ref</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {[...d.brand_deal_payments]
                      .sort((a, b) => b.created_at.localeCompare(a.created_at))
                      .map((p) => (
                        <tr key={p.id}>
                          <td className="nowrap">{day(p.paid_on)}</td>
                          <td>{p.kind === 'gst' ? 'GST' : 'Deal amount'}</td>
                          <td className="num nowrap">{money(p.amount)}</td>
                          <td className="small">
                            {[refs.modeName(p.payment_mode_id), p.reference].filter(Boolean).join(' · ') || '—'} <ProofLink path={p.proof_path} />
                          </td>
                          <td>
                            <span className={`badge ${ST[p.status][1]}`}>{ST[p.status][0]}</span>
                            {p.reason && <small className="dl-sub muted">{p.reason}</small>}
                          </td>
                          <td className="right">
                            {p.status !== 'approved' && (p.added_by === membership?.id || can('bookings', 'delete')) && (
                              <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" aria-label="Delete" onClick={() => setDropPay(p)}>
                                <Trash2 size={14} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
            {paying ? (
              <PaymentForm
                deal={d}
                refs={refs}
                onClose={() => setPaying(false)}
                onSaved={() => {
                  setPaying(false)
                  changed('Payment sent to the accountant.')
                }}
              />
            ) : (
              canAdd &&
              m.due + m.gstDue >= 1 && (
                <div style={{ marginTop: 12 }}>
                  <Button size="sm" variant="outline" onClick={() => setPaying(true)}>
                    <Plus size={14} /> Add payment
                  </Button>
                </div>
              )
            )}
          </FormSection>
        </div>
      )}
      <ConfirmModal
        open={removing}
        danger
        icon={Trash2}
        busy={busy}
        title={`Delete the ${d?.brand_name ?? ''} deal?`}
        message="The deal is removed for good, with its payment entries, invoice and payments. This can’t be undone."
        confirmLabel="Delete"
        onCancel={() => setRemoving(false)}
        onConfirm={() =>
          void run(async () => {
            setRemoving(false)
            await deleteBooking(dealId)
            onChanged('Deal deleted.')
            onClose()
          })
        }
      />
      <ConfirmModal
        open={!!dropPay}
        danger
        icon={Trash2}
        busy={busy}
        title="Delete this payment entry?"
        message={dropPay ? `${dropPay.kind === 'gst' ? 'GST' : 'Deal amount'} · ${money(dropPay.amount)}. This can’t be undone.` : ''}
        confirmLabel="Delete"
        onCancel={() => setDropPay(null)}
        onConfirm={() =>
          void run(async () => {
            const id = dropPay!.id
            setDropPay(null)
            await deletePayment(id)
            changed('Payment entry deleted.')
          })
        }
      />
    </Drawer>
  )
}
