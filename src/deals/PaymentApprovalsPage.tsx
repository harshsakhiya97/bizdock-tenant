import { useCallback, useEffect, useMemo, useState } from 'react'
import { BadgeCheck, Check, X } from 'lucide-react'
import { useBookingRefs } from '@/bookings/useBookingRefs'
import { useBusiness } from '@/business/useBusiness'
import { Button } from '@/components/Button'
import { Label, TextArea } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { Modal } from '@/components/Modal'
import { ConfirmModal, Empty, PageHead, Paged } from '@/components/ui'
import { day } from '@/creators/format'
import { listMemberOptions } from '@/leads/api'
import { money } from '@/leads/labels'
import type { MemberOption } from '@/leads/types'
import { useTenant } from '@/tenant/useTenant'
import { dealMoney, decidePayment, invoiceNoOf, listDeals, type Deal, type DealPayment } from './api'
import { ProofLink } from './ProofLink'

type Row = { d: Deal; p: DealPayment }
const forText = (p: DealPayment) => (p.kind === 'gst' ? 'GST' : 'Deal amount')

/** Payment Approvals: the team's payment entries, matched with the bank statement by the accountant */
export function PaymentApprovalsPage() {
  const tenant = useTenant()
  const { inScope } = useBusiness()
  const refs = useBookingRefs()
  const [deals, setDeals] = useState<Deal[] | null>(null)
  const [members, setMembers] = useState<MemberOption[]>([])
  const [ask, setAsk] = useState<{ row: Row; ok: boolean } | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState({ msg: '', n: 0 })

  const load = useCallback(() => {
    listDeals(tenant.id).then(setDeals, (e: Error) => {
      setError(e.message)
      setDeals((d) => d ?? [])
    })
  }, [tenant.id])
  useEffect(load, [load])
  useEffect(() => void listMemberOptions(tenant.id).then(setMembers), [tenant.id])

  const all = useMemo<Row[]>(
    () => (deals ?? []).filter((d) => inScope(d.booking.business_id, d.booking.sub_business_id)).flatMap((d) => d.brand_deal_payments.map((p) => ({ d, p }))),
    [deals, inScope],
  )
  const waiting = all.filter((r) => r.p.status === 'pending').sort((a, b) => a.p.created_at.localeCompare(b.p.created_at))
  const checked = all.filter((r) => r.p.status !== 'pending').sort((a, b) => (b.p.decided_at ?? '').localeCompare(a.p.decided_at ?? ''))

  async function decide() {
    if (!ask) return
    setBusy(true)
    setError(null)
    try {
      const made = await decidePayment(ask.row.p.id, ask.ok, reason)
      setNotice((x) => ({ n: x.n + 1, msg: ask.ok ? `Approved.${made ? ` Invoice ${made} made.` : ''}` : 'Rejected and sent back.' }))
      load()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
    setAsk(null)
  }
  const deal = ({ d }: Row) => (
    <>
      <b>{d.brand_name}</b>
      <small className="dl-sub muted">
        {d.agency ? `via ${d.agency} · ` : ''}
        {money(d.booking.amount)} + GST {money(dealMoney(d).gst)}
      </small>
    </>
  )

  return (
    <>
      <PageHead title="Payment Approvals" subtitle="The team sends payment entries with a screenshot. The accountant matches them with the bank statement." />
      {error && <div className="alert alert-error">{error}</div>}
      <Flash msg={notice.msg || null} dep={notice.n} ms={5000} />
      <section className="panel">
        <div className="panel-filters">
          <h3 className="cr-h">Waiting · {waiting.length}</h3>
        </div>
        {!deals ? (
          <div className="empty">Loading…</div>
        ) : !waiting.length ? (
          <Empty icon={BadgeCheck}>Nothing waiting. All payment entries are checked.</Empty>
        ) : (
          <Paged rows={waiting}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Deal</th>
                      <th>Added by</th>
                      <th>For</th>
                      <th className="num">Amount</th>
                      <th>Mode / ref</th>
                      <th>Proof</th>
                      <th>Invoice</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((r) => (
                      <tr key={r.p.id}>
                        <td>{deal(r)}</td>
                        <td>
                          {members.find((m) => m.id === r.p.added_by)?.name ?? '—'}
                          <small className="dl-sub muted">Paid {day(r.p.paid_on)}</small>
                        </td>
                        <td>{forText(r.p)}</td>
                        <td className="num nowrap">
                          <b>{money(r.p.amount)}</b>
                        </td>
                        <td>
                          {refs.modeName(r.p.payment_mode_id) ?? '—'}
                          {r.p.reference && <small className="dl-sub muted">{r.p.reference}</small>}
                        </td>
                        <td>{r.p.proof_path ? <ProofLink path={r.p.proof_path} /> : '—'}</td>
                        <td className="nowrap">{invoiceNoOf(r.d) ?? <span className="muted">Will be made</span>}</td>
                        <td className="nowrap">
                          <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                            <Button size="sm" onClick={() => setAsk({ row: r, ok: true })}>
                              <Check size={14} /> Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setReason('Amount not in the bank statement yet')
                                setAsk({ row: r, ok: false })
                              }}
                            >
                              <X size={14} /> Reject
                            </Button>
                          </div>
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
      {checked.length > 0 && (
        <section className="panel" style={{ marginTop: 16 }}>
          <div className="panel-filters">
            <h3 className="cr-h">Recently checked</h3>
          </div>
          <Paged rows={checked}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Deal</th>
                      <th>For</th>
                      <th className="num">Amount</th>
                      <th>Status</th>
                      <th>Invoice</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((r) => (
                      <tr key={r.p.id}>
                        <td>{deal(r)}</td>
                        <td>{forText(r.p)}</td>
                        <td className="num nowrap">{money(r.p.amount)}</td>
                        <td>
                          <span className={`badge ${r.p.status === 'approved' ? 'badge-success' : 'badge-danger'}`}>{r.p.status === 'approved' ? 'Approved' : 'Rejected'}</span>
                          <small className="dl-sub muted">{r.p.reason ?? day(r.p.decided_at)}</small>
                        </td>
                        <td className="nowrap">{invoiceNoOf(r.d) ?? <span className="muted">Not made</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Paged>
        </section>
      )}

      <ConfirmModal
        open={!!ask?.ok}
        icon={BadgeCheck}
        busy={busy}
        title={`Approve ${ask ? money(ask.row.p.amount) : ''}?`}
        message={ask ? `${ask.row.d.brand_name} · ${forText(ask.row.p)}. It counts as received${ask.row.d.booking.invoice_id ? '' : ', and the invoice is made with the next number'}.` : ''}
        confirmLabel="Approve"
        onConfirm={() => void decide()}
        onCancel={() => setAsk(null)}
      />
      <Modal
        open={!!ask && !ask.ok}
        onClose={() => setAsk(null)}
        width={480}
        title="Reject payment"
        footer={
          <>
            <Button variant="outline" onClick={() => setAsk(null)}>
              Cancel
            </Button>
            <div className="foot-end">
              <Button variant="danger" onClick={() => void decide()} disabled={busy || !reason.trim()}>
                {busy ? 'Sending…' : 'Reject'}
              </Button>
            </div>
          </>
        }
      >
        <Label htmlFor="rj-why" required>
          Reason
        </Label>
        <TextArea id="rj-why" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        <p className="muted small">It goes back to the person who added it, with this reason.</p>
      </Modal>
    </>
  )
}
