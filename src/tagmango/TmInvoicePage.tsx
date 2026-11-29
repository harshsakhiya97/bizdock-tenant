import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { Printer } from 'lucide-react'
import { inWords } from '@/bookings/InvoicePage'
import { db } from '@/lib/supabase'

const inr = (n: number) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const shortDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

type P = {
  id: string
  name: string
  price: number
  gst_rate: number | null
  gst_amount: number
  total_amount: number
  refund_amount: number | null
  refunded_on: string | null
  purchase_date: string
  notes: string | null
  external_ref: string | null
  business_id: string
  leads: { first_name: string; last_name: string | null; phone: string | null; email: string | null; city: string | null } | null
}
type Biz = { name: string; legal_name: string | null; address: string | null; city: string | null; state: string | null; gst_number: string | null }

export const tmInvoiceHref = (purchaseId: string) => `${import.meta.env.BASE_URL}tm-invoice/${purchaseId}`

/** Printable invoice for one TagMango course purchase, in the same layout as the studio invoices (Print → Save as PDF). */
export function TmInvoicePage() {
  const { id = '' } = useParams()
  const [p, setP] = useState<P | null | undefined>(undefined)
  const [biz, setBiz] = useState<Biz | null>(null)
  useEffect(() => {
    void db()
      .from('purchases')
      .select('id, name, price, gst_rate, gst_amount, total_amount, refund_amount, refunded_on, purchase_date, notes, external_ref, business_id, leads(first_name, last_name, phone, email, city)')
      .eq('id', id)
      .maybeSingle()
      .then(async ({ data }) => {
        const row = (data as unknown as P) ?? null
        setP(row)
        if (row) {
          const { data: b } = await db().from('businesses').select('name, legal_name, address, city, state, gst_number').eq('id', row.business_id).maybeSingle()
          setBiz((b as Biz) ?? null)
        }
      })
  }, [id])
  const no = p ? (p.external_ref ?? '').replace(/^tagmango:/, '') || p.id.slice(0, 8) : ''
  useEffect(() => {
    if (no) document.title = `Invoice ${no}`
  }, [no])

  if (p === undefined) return <div className="empty">Loading…</div>
  if (!p) return <div className="empty">This purchase isn’t available.</div>

  const seller = biz?.legal_name || biz?.name || 'Invoice'
  const sellerLines = [biz?.address, [biz?.city, biz?.state].filter(Boolean).join(', ') || null, biz?.gst_number ? `GSTIN: ${biz.gst_number}` : null].filter(Boolean)
  const gst = Number(p.gst_amount) || 0
  const rate = Number(p.gst_rate) || (Number(p.price) ? Math.round((gst / Number(p.price)) * 100) : 0)
  const half = Math.round((gst / 2) * 100) / 100
  const refund = Number(p.refund_amount) || 0
  const buyer = [p.leads?.first_name, p.leads?.last_name].filter(Boolean).join(' ') || '—'

  return (
    <div className="inv2-wrap">
      <div className="inv-actions">
        <button type="button" className="btn btn-outline" onClick={() => (window.history.length > 1 ? window.history.back() : window.close())}>
          ← Back
        </button>
        <button type="button" className="btn btn-primary inv2-print" onClick={() => window.print()}>
          <Printer size={15} /> Print / Save PDF
        </button>
      </div>
      <article className="inv2">
        <header className="inv2-head">
          <div>
            <h1>{seller}</h1>
            {sellerLines.map((l, i) => (
              <div key={i} className="inv2-sub">
                {l}
              </div>
            ))}
          </div>
          <div className="inv2-title">
            <div className="inv2-big">{gst > 0 ? 'TAX INVOICE' : 'INVOICE'}</div>
            <span className={`inv2-stamp ${refund > 0 ? 'is-due' : 'is-paid'}`}>{refund > 0 ? 'REFUNDED' : 'PAID'}</span>
          </div>
        </header>

        <section className="inv2-info">
          <div>
            <div className="inv2-label">Billed to</div>
            <div className="inv2-client">{buyer}</div>
            {p.leads?.phone && <div>{p.leads.phone}</div>}
            {p.leads?.email && <div>{p.leads.email}</div>}
            {p.leads?.city && <div>{p.leads.city}</div>}
          </div>
          <dl className="inv2-meta">
            <dt>Invoice No.</dt>
            <dd>
              <b>{no}</b>
            </dd>
            <dt>Invoice Date</dt>
            <dd>{shortDay(p.purchase_date)}</dd>
            <dt>Paid via</dt>
            <dd>TagMango (online)</dd>
          </dl>
        </section>

        <table className="inv2-table">
          <thead>
            <tr>
              <th>Description</th>
              <th className="r">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <b>{p.name}</b>
                <div className="inv2-muted">Course · purchased {shortDay(p.purchase_date)}</div>
              </td>
              <td className="r">{inr(p.price)}</td>
            </tr>
            {gst > 0 && (
              <>
                <tr className="inv2-tax">
                  <td>CGST {rate / 2}%</td>
                  <td className="r">{inr(half)}</td>
                </tr>
                <tr className="inv2-tax">
                  <td>SGST {rate / 2}%</td>
                  <td className="r">{inr(gst - half)}</td>
                </tr>
              </>
            )}
          </tbody>
        </table>

        <div className="inv2-totals">
          <div className="inv2-total">
            <span>Total</span>
            <span>{inr(p.total_amount)}</span>
          </div>
          <div className="inv2-row">
            <span>Received {shortDay(p.purchase_date)} · TagMango</span>
            <span>- {inr(p.total_amount)}</span>
          </div>
          {refund > 0 && (
            <div className="inv2-row">
              <span>Refunded{p.refunded_on ? ` ${shortDay(p.refunded_on)}` : ''}</span>
              <span>{inr(refund)}</span>
            </div>
          )}
          <div className="inv2-row">
            <span>Balance Due</span>
            <span>{inr(0)}</span>
          </div>
        </div>
        <p className="inv2-words">Amount in words: {inWords(Number(p.total_amount))}</p>

        <footer className="inv2-foot">
          <div>
            <div>Paid online through TagMango (order {no}).</div>
            <div>This is a computer-generated invoice.</div>
          </div>
          <div className="inv2-sign">
            <div>Authorised Signatory</div>
            <div>{seller}</div>
          </div>
        </footer>
      </article>
    </div>
  )
}
