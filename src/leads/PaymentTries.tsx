import { useEffect, useState } from 'react'
import { CreditCard } from 'lucide-react'
import { db } from '@/lib/supabase'
import { TryAmount, WhenCell } from '@/lib/when'

export type Try = { id: string; status: string; amount: number | null; currency: string | null; amount_inr?: number | null; attempted_at: string; product_id: string | null; course: string; bought: boolean }

export const tryMoney = (t: Pick<Try, 'amount' | 'currency' | 'amount_inr'>) =>
  t.amount_inr != null ? `₹${Number(t.amount_inr).toLocaleString('en-IN', { maximumFractionDigits: 0 })}` : t.amount == null ? '' : !t.currency || t.currency === 'INR' ? `₹${Number(t.amount).toLocaleString('en-IN')}` : `${t.currency} ${t.amount}`

/** a lead's TagMango payment tries that failed, and whether they bought that course after */
export function usePaymentTries(leadId: string, boughtIds: string[] | null) {
  const [tries, setTries] = useState<Try[] | null>(null)
  const key = (boughtIds ?? []).join(',')
  useEffect(() => {
    let live = true
    db()
      .from('course_checkouts')
      .select('id, status, amount, currency, amount_inr, attempted_at, product_id, products(name)')
      .eq('lead_id', leadId)
      .order('attempted_at', { ascending: false })
      .then(({ data }) => {
        if (!live) return
        const bought = new Set(key ? key.split(',') : [])
        setTries(
          ((data ?? []) as unknown as (Omit<Try, 'course' | 'bought'> & { products: { name: string } | null })[]).map((t) => ({
            ...t,
            course: t.products?.name ?? 'A course',
            bought: !!t.product_id && bought.has(t.product_id),
          })),
        )
      })
    return () => {
      live = false
    }
  }, [leadId, key])
  return tries
}

/** Details → Payment tries: each failed TagMango checkout, newest first */
export function PaymentTriesCard({ tries }: { tries: Try[] }) {
  if (!tries.length) return null
  const open = tries.filter((t) => !t.bought)
  return (
    <section className="card lead-sec">
      <h3 className="lead-sec-title">
        <CreditCard size={17} /> Payment tries on TagMango
      </h3>
      <p className="muted small" style={{ marginTop: 0 }}>
        {tries.length} {tries.length === 1 ? 'payment' : 'payments'} failed
        {open.length ? ` · ${open.length} not bought yet: worth a follow-up` : ' · bought later'}
      </p>
      <table className="table table-compact">
        <thead>
          <tr>
            <th>When</th>
            <th>Course</th>
            <th className="num">Amount</th>
            <th>After</th>
          </tr>
        </thead>
        <tbody>
          {tries.map((t) => (
            <tr key={t.id}>
              <td className="nowrap">
                <WhenCell at={t.attempted_at} />
              </td>
              <td className="small">{t.course}</td>
              <td className="num nowrap">
                <TryAmount inr={t.amount_inr} amount={t.amount} currency={t.currency} />
              </td>
              <td>{t.bought ? <span className="badge badge-success">Bought it</span> : <span className="badge badge-warning">Not bought</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
