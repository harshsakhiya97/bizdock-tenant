import { useCallback, useEffect, useState } from 'react'
import { CalendarClock, Plus, Repeat, Wallet } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Label, TextArea, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty } from '@/components/ui'
import { listProducts } from '@/masters/api'
import type { ProductRow } from '@/masters/types'
import { useTenant } from '@/tenant/useTenant'
import { addPayment, addSub, leadSubs, listPlans, paidOf, pendingOf, setNextDue, STATUS, statusOf, type LeadSub, type Plan } from './api'
import { AddDrawer } from './SubscriptionsPage'

const rs = (v: number) => `₹${Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const day = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const addDay = (d: string) => {
  const x = new Date(`${d}T00:00:00`)
  x.setDate(x.getDate() + 1)
  return x.toLocaleDateString('en-CA')
}
const MODES = ['Bank transfer', 'UPI', 'Cash', 'Card', 'Cheque', 'TagMango', 'Other']

/** A student's subscriptions: plan, start and end, amount, paid and pending, and every part payment */
export function LeadSubscriptionsTab({ leadId, leadLabel, onPending }: { leadId: string; leadLabel: string; onPending?: (n: number) => void }) {
  const tenant = useTenant()
  const { membership } = useAuth()
  const [subs, setSubs] = useState<LeadSub[] | null>(null)
  const [plans, setPlans] = useState<Plan[]>([])
  const [products, setProducts] = useState<ProductRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [payFor, setPayFor] = useState<LeadSub | null>(null)
  const [dueFor, setDueFor] = useState<LeadSub | null>(null)
  const load = useCallback(
    () =>
      leadSubs(leadId).then(
        (r) => {
          setSubs(r)
          onPending?.(r.reduce((a, s) => a + pendingOf(s), 0))
        },
        (e: Error) => setError(e.message),
      ),
    [leadId, onPending],
  )
  useEffect(() => {
    void load()
    listPlans(tenant.id).then(setPlans, () => undefined)
    listProducts(tenant.id).then(setProducts, () => undefined)
  }, [load, tenant.id])

  const total = (subs ?? []).reduce((a, s) => a + (s.cancelled_at ? 0 : s.amount), 0)
  const paid = (subs ?? []).reduce((a, s) => a + (s.cancelled_at ? 0 : paidOf(s)), 0)
  const pending = (subs ?? []).reduce((a, s) => a + pendingOf(s), 0)

  return (
    <div className="stack">
      {error && <div className="alert alert-error small">{error}</div>}
      {notice && <div className="alert alert-success small">{notice}</div>}
      <div className="row-between">
        <span className="muted small">
          {subs?.length ?? 0} {subs?.length === 1 ? 'subscription' : 'subscriptions'} · {rs(total)} · paid {rs(paid)} ·{' '}
          {pending > 0 ? <b className="text-danger">pending {rs(pending)}</b> : 'nothing pending'}
        </span>
        <Button size="sm" onClick={() => setAdding(true)} disabled={!plans.some((p) => p.is_active)}>
          <Plus size={14} /> Add subscription
        </Button>
      </div>
      {!subs ? (
        <div className="empty">Loading…</div>
      ) : !subs.length ? (
        <Empty icon={Repeat}>No subscriptions.</Empty>
      ) : (
        subs.map((s) => {
          const st = statusOf(s)
          const pd = paidOf(s)
          const pe = pendingOf(s)
          return (
            <div key={s.id} className="card card-pad stack" style={{ gap: 10 }}>
              <div className="row-between">
                <div>
                  <b>{s.subscription_plans?.name ?? 'Subscription'}</b> <span className={`badge ${STATUS[st].badge}`}>{STATUS[st].label}</span>
                  <div className="muted small">
                    {day(s.start_date)} – {day(s.end_date)}
                    {s.start_batch ? ` · from batch ${s.start_batch}` : ''}
                    {s.source === 'tagmango' ? ' · bought on TagMango' : s.source === 'import' ? ' · imported' : ''}
                  </div>
                </div>
                {s.source !== 'tagmango' && !s.cancelled_at && (
                  <div className="row" style={{ gap: 6 }}>
                    <Button size="sm" variant="outline" onClick={() => setDueFor(s)}>
                      <CalendarClock size={14} /> Next due
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setPayFor(s)}>
                      <Wallet size={14} /> Add payment
                    </Button>
                  </div>
                )}
              </div>
              <div className="sub-money">
                <span>
                  Amount <b>{rs(s.amount)}</b>
                </span>
                <span>
                  Paid <b className="text-success">{rs(pd)}</b>
                </span>
                <span>
                  Pending <b className={pe > 0 ? 'text-danger' : undefined}>{rs(pe)}</b>
                </span>
                {s.source !== 'tagmango' && (
                  <span>
                    Last paid <b>{s.rows[0] ? `${day(s.rows[0].paid_on)} · ${rs(s.rows[0].amount)}` : '—'}</b>
                  </span>
                )}
                {pe > 0 && (
                  <span>
                    Next due{' '}
                    <b className={s.next_due_on && s.next_due_on < new Date().toLocaleDateString('en-CA') ? 'text-danger' : undefined}>
                      {s.next_due_on ? `${day(s.next_due_on)}${s.next_due_amount ? ` · ${rs(s.next_due_amount)}` : ''}` : 'not set'}
                    </b>
                  </span>
                )}
                {!s.cancelled_at && (
                  <span>
                    Renewal <b>{day(addDay(s.end_date))}</b>
                  </span>
                )}
              </div>
              {s.note && <div className="muted small">{s.note}</div>}
              {!!s.subscription_grants?.length && (
                <div className="small">
                  <span className="muted">Access on TagMango: </span>
                  {s.subscription_grants
                    .map((g) => `${g.products?.name ?? 'a course'}${g.purchases?.notes?.match(/access (active|ended[^·]*)/i) ? ` (${g.purchases.notes.match(/access (active|ended[^·]*)/i)![1].trim()})` : ''}`)
                    .join(' · ')}
                </div>
              )}
              {!!s.subscription_parts?.length && (
                <div className="small">
                  <span className="muted">Payment plan: </span>
                  {(() => {
                    // parts in date order; the payments so far cover them in that order
                    let left = pd
                    return s.subscription_parts.map((p, i) => {
                      const done = left >= p.amount
                      left = Math.max(0, left - p.amount)
                      const late = !done && p.due_on < new Date().toLocaleDateString('en-CA')
                      return (
                        <span key={i}>
                          {i > 0 && ' · '}
                          <span className={done ? 'text-success' : late ? 'text-danger' : undefined}>
                            {day(p.due_on)} {rs(p.amount)}
                            {done ? ' ✓' : ''}
                          </span>
                        </span>
                      )
                    })
                  })()}
                </div>
              )}
              {s.rows.length ? (
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th>Paid on</th>
                      <th>From</th>
                      <th>Mode / account</th>
                      <th>Note</th>
                      <th className="num">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.rows.map((p) => (
                      <tr key={p.key}>
                        <td className="nowrap">{day(p.paid_on)}</td>
                        <td className="small">
                          <span className={`badge ${p.from === 'TagMango' ? 'badge-info' : p.from === 'Manual Access sheet' ? 'badge-warning' : 'badge-muted'}`}>{p.from}</span>
                          {p.also && <div className="muted small">also in {p.also}</div>}
                        </td>
                        <td className="small">{p.mode ?? '—'}</td>
                        <td className="small muted">{p.note ?? ''}</td>
                        <td className="num">{rs(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                s.source !== 'tagmango' && <div className="muted small">No payments yet.</div>
              )}
            </div>
          )
        })
      )}

      {adding && (
        <AddDrawer
          tenantId={tenant.id}
          fixedLead={{ id: leadId, label: leadLabel }}
          plans={plans.filter((p) => p.is_active)}
          products={products}
          onClose={() => setAdding(false)}
          onSave={async (v) => {
            const r = await addSub(tenant.id, membership?.id ?? null, v)
            setAdding(false)
            setNotice(r.errors.length ? `Subscription added · TagMango: ${r.errors[0]}` : 'Subscription added.')
            void load()
          }}
        />
      )}
      {dueFor && (
        <DueDrawer
          sub={dueFor}
          onClose={() => setDueFor(null)}
          onSave={async (on, amount) => {
            await setNextDue(dueFor.id, on, amount)
            setDueFor(null)
            setNotice(on ? 'Next due saved.' : 'Next due cleared.')
            void load()
          }}
        />
      )}
      {payFor && (
        <PaymentDrawer
          sub={payFor}
          onClose={() => setPayFor(null)}
          onSave={async (v) => {
            await addPayment(tenant.id, membership?.id ?? null, { subscription_id: payFor.id, ...v })
            setPayFor(null)
            setNotice('Payment added.')
            void load()
          }}
        />
      )}
    </div>
  )
}

function PaymentDrawer({ sub, onClose, onSave }: { sub: LeadSub; onClose: () => void; onSave: (v: { amount: number; paid_on: string; mode: string; note: string }) => Promise<void> }) {
  const left = pendingOf(sub)
  const [amount, setAmount] = useState(left > 0 ? String(left) : '')
  const [on, setOn] = useState(new Date().toLocaleDateString('en-CA'))
  const [mode, setMode] = useState<string | null>('Bank transfer')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function save() {
    const a = Number(amount)
    if (!(a > 0)) return setError('Enter the amount.')
    setBusy(true)
    setError(null)
    try {
      await onSave({ amount: a, paid_on: on, mode: mode ?? '', note })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Drawer
      open
      width={480}
      onClose={onClose}
      title={`Payment · ${sub.subscription_plans?.name ?? 'subscription'}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Add payment'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Payment" description={`Pending now: ${rs(left)} of ${rs(sub.amount)}.`}>
        <div className="form-grid">
          <div>
            <Label htmlFor="sp-amt" required>
              Amount (₹)
            </Label>
            <TextInput id="sp-amt" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
          </div>
          <div>
            <Label htmlFor="sp-on" required>
              Paid on
            </Label>
            <TextInput id="sp-on" type="date" value={on} onChange={(e) => setOn(e.target.value)} />
          </div>
          <div className="span-2">
            <Label htmlFor="sp-mode">Mode / account</Label>
            <SearchSelect id="sp-mode" value={mode} onChange={setMode} options={MODES.map((m) => ({ value: m, label: m }))} allowCustom />
          </div>
          <div className="span-2">
            <Label htmlFor="sp-note">Note</Label>
            <TextArea id="sp-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
      </FormSection>
    </Drawer>
  )
}

/** when the student will pay the next part, and how much (what they promised) */
function DueDrawer({ sub, onClose, onSave }: { sub: LeadSub; onClose: () => void; onSave: (on: string | null, amount: number | null) => Promise<void> }) {
  const [on, setOn] = useState(sub.next_due_on ?? '')
  const [amount, setAmount] = useState(sub.next_due_amount != null ? String(sub.next_due_amount) : String(pendingOf(sub) || ''))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function save(clear?: boolean) {
    setBusy(true)
    setError(null)
    try {
      await onSave(clear ? null : on || null, clear ? null : Number(amount) || null)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Drawer
      open
      width={460}
      onClose={onClose}
      title={`Next due · ${sub.subscription_plans?.name ?? 'subscription'}`}
      footer={
        <>
          <Button variant="outline" onClick={() => void save(true)} disabled={busy || !sub.next_due_on}>
            Clear
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button disabled={busy || !on} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Next payment" description={`Pending now: ${rs(pendingOf(sub))}. Shown in red on the Subscriptions page once the date has passed.`}>
        <div className="form-grid">
          <div>
            <Label htmlFor="nd-on" required>
              Due on
            </Label>
            <TextInput id="nd-on" type="date" value={on} onChange={(e) => setOn(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="nd-amt">Amount (₹)</Label>
            <TextInput id="nd-amt" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
        </div>
      </FormSection>
    </Drawer>
  )
}
