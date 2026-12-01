import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { Printer } from 'lucide-react'
import { inWords } from '@/bookings/InvoicePage'
import { db } from '@/lib/supabase'
import type { BillingCompanyRow } from '@/masters/types'
import { APP_BASE } from '@/lib/base'

const amt = (n: number) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const short = (d: string) => {
  const x = new Date(`${d}T00:00:00`)
  return `${String(x.getDate()).padStart(2, '0')}-${MONTHS[x.getMonth()]}-${String(x.getFullYear()).slice(2)}`
}
const r2 = (n: number) => Math.round(n * 100) / 100

type P = {
  id: string
  name: string
  price: number
  gst_rate: number | null
  gst_amount: number
  total_amount: number
  refund_amount: number | null
  purchase_date: string
  external_ref: string | null
  business_id: string
  product_id: string | null
  leads: { first_name: string; last_name: string | null; phone: string | null; email: string | null; city: string | null; state?: string | null } | null
}
type Seller = Partial<Pick<BillingCompanyRow, 'address' | 'state' | 'state_code' | 'cin' | 'pan' | 'email' | 'bank_holder' | 'bank_name' | 'bank_account' | 'bank_branch' | 'bank_ifsc'>> & { name: string; gstin: string | null }

export const tmInvoiceHref = (purchaseId: string) => `${APP_BASE}tm-invoice/${purchaseId}`

/** Printable invoice for one TagMango course purchase, in the same Tally layout as the workspace's invoices (Print → Save as PDF). */
export function TmInvoicePage() {
  const { id = '' } = useParams()
  const [p, setP] = useState<P | null | undefined>(undefined)
  const [seller, setSeller] = useState<Seller | null>(null)
  const [prod, setProd] = useState<{ gst_name: string | null; hsn_code: string | null } | null>(null)

  useEffect(() => {
    void db()
      .from('purchases')
      .select('id, name, price, gst_rate, gst_amount, total_amount, refund_amount, purchase_date, external_ref, business_id, product_id, leads(first_name, last_name, phone, email, city)')
      .eq('id', id)
      .maybeSingle()
      .then(async ({ data }) => {
        const row = (data as unknown as P) ?? null
        setP(row)
        if (!row) return
        const { data: bz } = await db().from('businesses').select('name, legal_name, address, city, state, gst_number, email, company_id').eq('id', row.business_id).maybeSingle()
        const b = bz as { name: string; legal_name: string | null; address: string | null; city: string | null; state: string | null; gst_number: string | null; email: string | null; company_id: string | null } | null
        // the seller: the business's company (Company Master), else the business itself
        const { data: co } = b?.company_id ? await db().from('billing_companies').select('*').eq('id', b.company_id).maybeSingle() : { data: null }
        const c = co as BillingCompanyRow | null
        setSeller(
          c
            ? { ...c, name: c.legal_name || c.name, gstin: c.gst_number }
            : { name: b?.legal_name || b?.name || 'Invoice', address: [b?.address, b?.city].filter(Boolean).join(', ') || null, state: b?.state ?? null, email: b?.email ?? null, gstin: b?.gst_number ?? null },
        )
        if (row.product_id) {
          const { data: pr } = await db().from('products').select('gst_name, hsn_code').eq('id', row.product_id).maybeSingle()
          setProd((pr as { gst_name: string | null; hsn_code: string | null }) ?? null)
        }
      })
  }, [id])
  const no = p ? (p.external_ref ?? '').replace(/^tagmango:/, '') || p.id.slice(0, 8) : ''
  useEffect(() => {
    if (no) document.title = `Invoice ${no}`
  }, [no])

  if (p === undefined || (p && !seller)) return <div className="empty">Loading…</div>
  if (!p || !seller) return <div className="empty">This purchase isn’t available.</div>

  const s = seller
  const tax = Number(p.gst_amount) || 0
  const gst = tax > 0
  const taxable = Number(p.price) || 0
  const rate = Number(p.gst_rate) || (taxable ? Math.round((tax / taxable) * 100) : 0)
  const cgst = r2(tax / 2)
  const sgst = r2(tax - cgst)
  const hsn = prod?.hsn_code ?? ''
  const line = (gst && prod?.gst_name) || p.name
  const buyer = [p.leads?.first_name, p.leads?.last_name].filter(Boolean).join(' ') || '—'
  const total = Number(p.total_amount)

  return (
    <div className="tinv-wrap">
      <div className="inv-actions">
        <button type="button" className="btn btn-outline" onClick={() => (window.history.length > 1 ? window.history.back() : window.close())}>
          ← Back
        </button>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
          <Printer size={15} /> Print / Save PDF
        </button>
      </div>
      <article className="tinv">
        <h1>{gst ? 'Tax Invoice' : 'INVOICE'}</h1>
        <table className="tinv-top">
          <tbody>
            <tr>
              <td className="tinv-party">
                <b className="tinv-big">{s.name}</b>
                {s.address && <div className="tinv-pre">{s.address}</div>}
                {s.gstin && <div>GSTIN/UIN: {s.gstin}</div>}
                {s.state && (
                  <div>
                    State Name : {s.state}
                    {s.state_code ? `, Code : ${s.state_code}` : ''}
                  </div>
                )}
                {s.cin && <div>CIN: {s.cin}</div>}
                {!gst && s.pan && <div>PAN NO- {s.pan}</div>}
                {s.email && <div>E-Mail : {s.email}</div>}
              </td>
              <td className="tinv-boxes" rowSpan={2}>
                <table>
                  <tbody>
                    <tr>
                      <td>
                        Invoice No.
                        <b>{no}</b>
                      </td>
                      <td>
                        Dated
                        <b>{short(p.purchase_date)}</b>
                      </td>
                    </tr>
                    <tr>
                      <td>Delivery Note</td>
                      <td>
                        Mode/Terms of Payment
                        <b>Online (TagMango)</b>
                      </td>
                    </tr>
                    <tr>
                      <td>
                        Reference No. &amp; Date.
                        <b>{no}</b>
                      </td>
                      <td>Other References</td>
                    </tr>
                    {[
                      ['Buyer’s Order No.', 'Dated'],
                      ['Dispatch Doc No.', 'Delivery Note Date'],
                      ['Dispatched through', 'Destination'],
                    ].map(([a, c]) => (
                      <tr key={a}>
                        <td>{a}</td>
                        <td>{c}</td>
                      </tr>
                    ))}
                    <tr>
                      <td colSpan={2} className="tinv-terms">
                        Terms of Delivery
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
            <tr>
              <td className="tinv-party">
                <div className="tinv-muted">Buyer (Bill to)</div>
                <b>{buyer}</b>
                {p.leads?.city && <div>{p.leads.city}</div>}
                {p.leads?.phone && <div>{p.leads.phone}</div>}
                {p.leads?.email && <div>{p.leads.email}</div>}
              </td>
            </tr>
          </tbody>
        </table>

        <table className="tinv-lines">
          <thead>
            <tr>
              <th className="tinv-sl">Sl No.</th>
              <th>Particulars</th>
              {gst && <th className="tinv-hsn">HSN/SAC</th>}
              <th className="tinv-amt">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="tinv-line">
              <td className="tinv-sl">1</td>
              <td>
                <b>{line}</b>
              </td>
              {gst && <td className="tinv-hsn">{hsn}</td>}
              <td className="tinv-amt">{amt(taxable)}</td>
            </tr>
            {gst && (
              <>
                <tr className="tinv-line">
                  <td />
                  <td className="tinv-taxname">Output CGST @ {rate / 2}%</td>
                  <td />
                  <td className="tinv-amt tinv-sub">{amt(cgst)}</td>
                </tr>
                <tr className="tinv-line">
                  <td />
                  <td className="tinv-taxname">Output SGST @ {rate / 2}%</td>
                  <td />
                  <td className="tinv-amt">{amt(sgst)}</td>
                </tr>
              </>
            )}
            <tr className="tinv-fill">
              <td />
              <td />
              {gst && <td />}
              <td />
            </tr>
            <tr className="tinv-total">
              <td />
              <td className="tinv-right">Total</td>
              {gst && <td />}
              <td className="tinv-amt">
                <b>₹ {amt(total)}</b>
              </td>
            </tr>
          </tbody>
        </table>

        <div className="tinv-words">
          <div className="row-between">
            <span className="tinv-muted">Amount Chargeable (in words)</span>
            <i className="tinv-muted">E. &amp; O.E</i>
          </div>
          <b>INR {inWords(total).replace(' Rupees', '')}</b>
        </div>

        {gst && (
          <>
            <table className="tinv-tax">
              <thead>
                <tr>
                  <th rowSpan={2}>HSN/SAC</th>
                  <th rowSpan={2}>Taxable Value</th>
                  <th colSpan={2}>CGST</th>
                  <th colSpan={2}>SGST</th>
                  <th rowSpan={2}>Total Tax Amount</th>
                </tr>
                <tr>
                  <th>Rate</th>
                  <th>Amount</th>
                  <th>Rate</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{hsn}</td>
                  <td className="tinv-amt">{amt(taxable)}</td>
                  <td className="tinv-c">{rate / 2}%</td>
                  <td className="tinv-amt">{amt(cgst)}</td>
                  <td className="tinv-c">{rate / 2}%</td>
                  <td className="tinv-amt">{amt(sgst)}</td>
                  <td className="tinv-amt">{amt(tax)}</td>
                </tr>
                <tr className="tinv-total">
                  <td className="tinv-right">Total:</td>
                  <td className="tinv-amt">{amt(taxable)}</td>
                  <td />
                  <td className="tinv-amt">{amt(cgst)}</td>
                  <td />
                  <td className="tinv-amt">{amt(sgst)}</td>
                  <td className="tinv-amt">{amt(tax)}</td>
                </tr>
              </tbody>
            </table>
            <div className="tinv-words">
              <span className="tinv-muted">Tax Amount (in words) : </span>
              <b>INR {inWords(tax).replace(' Rupees', '')}</b>
            </div>
          </>
        )}

        <table className="tinv-foot">
          <tbody>
            <tr>
              <td className="tinv-foot-l">{gst && s.pan && <div>Company’s PAN : <b>{s.pan}</b></div>}</td>
              <td className="tinv-foot-r">
                <div className="tinv-muted">Company’s Bank Details</div>
                <dl>
                  <dt>A/c Holder’s Name</dt>
                  <dd>: {s.bank_holder || s.name}</dd>
                  <dt>Bank Name</dt>
                  <dd>: {s.bank_name || ''}</dd>
                  <dt>A/c No.</dt>
                  <dd>: {s.bank_account || ''}</dd>
                  <dt>Branch &amp; IFS Code</dt>
                  <dd>: {[s.bank_branch, s.bank_ifsc].filter(Boolean).join(' & ')}</dd>
                </dl>
                <div className="tinv-sign">
                  <b>for {s.name}</b>
                  <span>Authorised Signatory</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        <p className="tinv-gen">This is a Computer Generated Invoice</p>
      </article>
    </div>
  )
}
