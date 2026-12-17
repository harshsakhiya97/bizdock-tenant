import { useEffect, useMemo, useState } from 'react'
import { Eye, Paperclip, Plus, Sparkles, Trash2, Upload } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Checkbox, FormSection, Hint, Label, TextArea, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { money } from '@/leads/labels'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import {
  INVOICE_TYPES,
  PAYMENT_MODES,
  CURRENCIES,
  PERIODS,
  fxRateOn,
  nextRepeat,
  expenseCost,
  fmtDay,
  possibleDuplicate,
  monthName,
  okGstin,
  okInvoiceFile,
  openInvoice,
  readInvoiceAi,
  spreadText,
  todayIso,
  uploadInvoice,
  type AiRead,
  type Category,
  type Expense,
  type Period,
  type Split,
} from './api'

const num = (s: string) => (s.trim() === '' ? null : Number(s))
const str = (n: number | null | undefined) => (n == null ? '' : String(n))

/**
 * Add / edit an expense (also: review an uploaded invoice and approve it). The payment (date, amount, category, what for),
 * how long it covers (spread over the months), which business carries how much, Outside this business, and the
 * invoice (file, number, GST bill and its break-up). The AI reader only fills the form when asked; nothing is saved
 * until Save.
 */
export function ExpenseDrawer({
  row,
  categories,
  all,
  defaultBusinessId,
  memberId,
  onClose,
  onSaved,
}: {
  row: Expense | null
  categories: Category[]
  /** every expense (for the duplicate invoice check) */
  all: Expense[]
  defaultBusinessId: string | null
  memberId: string | undefined
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const tenant = useTenant()
  const { businesses } = useAuth()
  const active = businesses.filter((b) => b)
  const firstBiz = defaultBusinessId ?? active[0]?.id ?? ''
  const [f, setF] = useState(() => ({
    spent_on: row?.spent_on ?? todayIso(),
    category: row?.category ?? '',
    amount: row && Number(row.amount) ? String(row.amount) : '',
    note: row?.note ?? '',
    vendor: row?.vendor ?? '',
    payment_mode: row?.payment_mode ?? '',
    period: (row?.period ?? 'one_time') as Period,
    outside: row?.outside ?? false,
    invoice_no: row?.invoice_no ?? '',
    invoice_date: row?.invoice_date ?? '',
    is_gst: row?.is_gst ?? false,
    itc_claim: row?.itc_claim ?? true,
    currency: row?.currency ?? 'INR',
    foreign_amount: str(row?.foreign_amount),
    fx_rate: str(row?.fx_rate),
    is_rcm: row?.is_rcm ?? false,
    rcm_gst: str(row?.rcm_gst),
    repeat: row?.repeat ?? false,
    repeat_mode: (row?.repeat_mode ?? 'draft') as 'auto' | 'draft',
    repeat_until: row?.repeat_until ?? '',
    supplier_gstin: row?.supplier_gstin ?? '',
    taxable_value: str(row?.taxable_value),
    igst: str(row?.igst),
    cgst: str(row?.cgst),
    sgst: str(row?.sgst),
    cess: str(row?.cess),
    invoice_total: str(row?.invoice_total),
  }))
  const [splits, setSplits] = useState<Split[]>(() => {
    const s = Array.isArray(row?.splits) ? row!.splits! : []
    if (s.length) return s.map((x) => ({ ...x, pct: Number(x.pct) }))
    return [{ business_id: row?.business_id ?? firstBiz, pct: 100 }]
  })
  const [file, setFile] = useState<File | null>(null)
  const [ai, setAi] = useState<AiRead | null>(row?.ai_data ?? null)
  const [aiBusy, setAiBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((d) => ({ ...d, [k]: v }))
  const [id] = useState(() => row?.id ?? crypto.randomUUID())
  const draft = !!row?.is_draft
  const foreign = f.currency !== 'INR'
  const [fxNote, setFxNote] = useState<string | null>(null)
  // a bill in another currency: the day's rate (saved daily rates), then ₹ = amount × rate
  useEffect(() => {
    if (!foreign || f.fx_rate) return
    let live = true
    fxRateOn(f.currency, f.spent_on || todayIso())
      .then((r) => {
        if (!live) return
        if (r) {
          setF((d) => ({ ...d, fx_rate: String(r.rate), amount: d.foreign_amount ? String(Math.round(Number(d.foreign_amount) * r.rate * 100) / 100) : d.amount }))
          setFxNote(`Rate of ${fmtDay(r.day)} (you can change it to your bank's rate).`)
        } else setFxNote('No saved rate for this currency: type the rate your bank charged.')
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [foreign, f.currency, f.spent_on, f.fx_rate])
  const setForeign = (amt: string, rate: string) =>
    setF((d) => ({ ...d, foreign_amount: amt, fx_rate: rate, amount: Number(amt) && Number(rate) ? String(Math.round(Number(amt) * Number(rate) * 100) / 100) : d.amount }))

  const amount = Number(f.amount) || 0
  const pctTotal = splits.reduce((t, s) => t + (Number(s.pct) || 0), 0)
  const gstForCost = { is_gst: f.is_gst, itc_claim: f.itc_claim, igst: Number(f.igst) || 0, cgst: Number(f.cgst) || 0, sgst: Number(f.sgst) || 0, cess: Number(f.cess) || 0, is_rcm: !f.is_gst && f.is_rcm, rcm_gst: Number(f.rcm_gst) || 0 }
  const cost = expenseCost({ amount, period: f.period, spent_on: f.spent_on || todayIso(), ...gstForCost })
  const spread = spreadText({ amount, period: f.period, spent_on: f.spent_on || todayIso(), ...gstForCost })
  const gstSum = [f.igst, f.cgst, f.sgst, f.cess].reduce((t, v) => t + (Number(v) || 0), 0)
  const catOptions = useMemo(() => {
    const list = categories.filter((c) => c.is_active).map((c) => ({ value: c.name, label: c.name }))
    if (f.category && !list.some((o) => o.value === f.category)) list.push({ value: f.category, label: `${f.category} (old)` })
    return list
  }, [categories, f.category])
  // the same invoice already entered (same number, same supplier GSTIN or none)
  const match = useMemo(
    () => possibleDuplicate(all, { id, invoice_no: f.invoice_no, supplier_gstin: f.supplier_gstin, vendor: f.vendor, amount: Number(f.amount) || 0, spent_on: f.spent_on }),
    [all, id, f.invoice_no, f.supplier_gstin, f.vendor, f.amount, f.spent_on],
  )
  const dup = match?.sure ? match.row : null
  const near = match && !match.sure ? match.row : null
  const [nearOk, setNearOk] = useState<string | null>(null)

  useEffect(() => {
    if (!f.category && catOptions.length) set('category', catOptions[0].value)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catOptions.length])

  async function runAi() {
    setAiBusy(true)
    setError(null)
    try {
      // a new file goes up first, so the reader can open it
      if (file) await saveFileOnly()
      const r = await readInvoiceAi(id)
      setAi(r)
    } catch (e) {
      setError((e as Error).message)
    }
    setAiBusy(false)
  }
  /** the file of a new or draft expense, kept before the AI reads it */
  async function saveFileOnly() {
    if (!file) return
    const up = await uploadInvoice(tenant.id, id, file)
    if (row) {
      const { error: e } = await db().from('expenses').update({ invoice_path: up.path, invoice_file_name: up.name, invoice_bucket: 'expense-invoices' }).eq('id', id)
      if (e) throw new Error(e.message)
    } else {
      // a draft, so the reader has a row to read: it is approved by Save
      const { error: e } = await db()
        .from('expenses')
        .insert({ id, tenant_id: tenant.id, spent_on: f.spent_on || todayIso(), category: f.category || 'Other', amount: amount || 0, is_draft: true, invoice_path: up.path, invoice_file_name: up.name, created_by: memberId ?? null })
      if (e) throw new Error(e.message)
    }
    setFile(null)
  }
  /** the AI's suggestions into the form (empty ones left as they are) */
  function useAi() {
    if (!ai) return
    setF((d) => ({
      ...d,
      invoice_no: ai.invoice_no ?? d.invoice_no,
      invoice_date: ai.invoice_date ?? d.invoice_date,
      vendor: ai.vendor ?? d.vendor,
      supplier_gstin: ai.supplier_gstin ?? d.supplier_gstin,
      is_gst: ai.is_gst ?? (ai.supplier_gstin ? true : d.is_gst),
      taxable_value: ai.taxable_value != null ? String(ai.taxable_value) : d.taxable_value,
      igst: ai.igst != null ? String(ai.igst) : d.igst,
      cgst: ai.cgst != null ? String(ai.cgst) : d.cgst,
      sgst: ai.sgst != null ? String(ai.sgst) : d.sgst,
      cess: ai.cess != null ? String(ai.cess) : d.cess,
      invoice_total: ai.total != null ? String(ai.total) : d.invoice_total,
      amount: d.amount || (ai.total != null ? String(ai.total) : ''),
      note: d.note || ai.description || '',
      category: ai.category && categories.some((c) => c.is_active && c.name === ai.category) ? ai.category : d.category,
    }))
  }

  async function save() {
    if (!f.spent_on) return setError('Enter the payment date.')
    if (!(amount > 0)) return setError('Enter the amount paid.')
    if (!f.category) return setError('Pick the category.')
    if (!f.outside) {
      if (splits.some((s) => !s.business_id)) return setError('Pick the business on every split row.')
      if (new Set(splits.map((s) => s.business_id)).size !== splits.length) return setError('A business is in the split twice.')
      if (Math.abs(pctTotal - 100) > 0.01) return setError(`The business split adds up to ${pctTotal}%: it must be 100%.`)
    }
    if (f.is_gst && f.supplier_gstin.trim() && !okGstin(f.supplier_gstin)) return setError('The supplier GSTIN doesn’t look right (15 characters, e.g. 27ABCDE1234F1Z5).')
    if (f.is_gst && !f.invoice_no.trim()) return setError('A GST bill needs its invoice number (it is how GSTR-2B is matched).')
    if (dup) return setError(`This invoice is already entered: ${dup.category} · ${money(dup.amount)} on ${dup.spent_on}${dup.deleted_at ? ' (in the Recycle bin)' : ''}.`)
    if (near && nearOk !== near.id) {
      setNearOk(near.id)
      return setError(`Looks like this is already entered: ${near.vendor} · ${money(near.amount)} on ${fmtDay(near.spent_on)}. Click Save again to add it anyway.`)
    }
    setBusy(true)
    setError(null)
    try {
      let path = row?.invoice_path ?? null
      let fileName = row?.invoice_file_name ?? null
      let bucket = row?.invoice_bucket ?? 'expense-invoices'
      if (file) {
        bucket = 'expense-invoices'
        const up = await uploadInvoice(tenant.id, id, file)
        path = up.path
        fileName = up.name
      }
      const main = f.outside ? null : splits.reduce((a, b) => (b.pct > a.pct ? b : a), splits[0])
      const values = {
        spent_on: f.spent_on,
        category: f.category,
        amount,
        note: f.note.trim() || null,
        vendor: f.vendor.trim() || null,
        payment_mode: f.payment_mode || null,
        period: f.period,
        outside: f.outside,
        business_id: main?.business_id ?? null,
        splits: f.outside ? [] : splits.map((s) => ({ business_id: s.business_id, pct: Number(s.pct) })),
        invoice_no: f.invoice_no.trim() || null,
        invoice_date: f.invoice_date || null,
        is_gst: f.is_gst,
        itc_claim: f.itc_claim,
        currency: f.currency,
        foreign_amount: foreign ? num(f.foreign_amount) : null,
        fx_rate: foreign ? num(f.fx_rate) : null,
        is_rcm: !f.is_gst && f.is_rcm,
        rcm_gst: !f.is_gst && f.is_rcm ? num(f.rcm_gst) : null,
        repeat: f.period !== 'one_time' && !row?.repeat_of && f.repeat,
        repeat_mode: f.repeat_mode,
        repeat_until: f.repeat_until || null,
        supplier_gstin: f.is_gst ? f.supplier_gstin.trim().toUpperCase() || null : null,
        taxable_value: f.is_gst ? num(f.taxable_value) : null,
        igst: f.is_gst ? num(f.igst) : null,
        cgst: f.is_gst ? num(f.cgst) : null,
        sgst: f.is_gst ? num(f.sgst) : null,
        cess: f.is_gst ? num(f.cess) : null,
        invoice_total: num(f.invoice_total),
        invoice_path: path,
        invoice_file_name: fileName,
        invoice_bucket: bucket,
        is_draft: false,
        ai_status: ai ? 'verified' : (row?.ai_status ?? null),
        updated_by: memberId ?? null,
      }
      const { data: exists } = await db().from('expenses').select('id').eq('id', id).maybeSingle()
      const { error: e } = exists
        ? await db().from('expenses').update(values).eq('id', id)
        : await db().from('expenses').insert({ ...values, id, tenant_id: tenant.id, created_by: memberId ?? null })
      if (e) throw new Error(e.message)
      // a repeat switched on: the ones already due are added now (then every day by itself)
      let made = 0
      if (f.period !== 'one_time' && !row?.repeat_of && f.repeat) {
        const { data: n } = await db().rpc('expense_repeat_now', { p_tenant: tenant.id })
        made = Number(n) || 0
      }
      const extra = made ? ` ${made} repeat${made === 1 ? '' : 's'} already due ${made === 1 ? 'was' : 'were'} added.` : ''
      onSaved((draft ? `${f.category} · ${money(amount)} approved.` : row ? 'Expense saved.' : `${f.category} · ${money(amount)} added.`) + extra)
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  return (
    <Drawer
      open
      width={720}
      onClose={onClose}
      title={draft ? 'Review uploaded invoice' : row ? 'Edit expense' : 'Add expense'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={() => void save()} disabled={busy}>
              {busy ? 'Saving…' : draft ? 'Approve & save' : row ? 'Save' : 'Add expense'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Payment">
        <div className="form-grid">
          <div>
            <Label htmlFor="ex-date" required>
              Payment date
            </Label>
            <TextInput id="ex-date" type="date" value={f.spent_on} onChange={(e) => set('spent_on', e.target.value)} />
          </div>
          <div>
            <Label htmlFor="ex-amt" required>
              Amount paid (₹)
            </Label>
            <div className="row" style={{ gap: 6 }}>
              <div style={{ flex: 1 }}>
                <TextInput id="ex-amt" type="number" min={0} step="0.01" value={f.amount} onChange={(e) => set('amount', e.target.value)} />
              </div>
              <div style={{ width: 96 }}>
                <SearchSelect
                  id="ex-cur"
                  value={f.currency}
                  onChange={(v) => {
                    setFxNote(null)
                    setF((d) => ({ ...d, currency: v ?? 'INR', fx_rate: '', foreign_amount: v && v !== 'INR' ? d.foreign_amount : '' }))
                  }}
                  options={CURRENCIES.map((c) => ({ value: c, label: c }))}
                />
              </div>
            </div>
          </div>
          {foreign && (
            <>
              <div>
                <Label htmlFor="ex-famt" required>
                  Bill amount ({f.currency})
                </Label>
                <TextInput id="ex-famt" type="number" min={0} step="0.01" value={f.foreign_amount} onChange={(e) => setForeign(e.target.value, f.fx_rate)} />
              </div>
              <div>
                <Label htmlFor="ex-rate" required>
                  Rate (₹ per 1 {f.currency})
                </Label>
                <TextInput id="ex-rate" type="number" min={0} step="0.0001" value={f.fx_rate} onChange={(e) => setForeign(f.foreign_amount, e.target.value)} />
              </div>
              <div className="span-2">
                <Hint>
                  {f.foreign_amount && f.fx_rate ? `${f.currency} ${f.foreign_amount} × ${f.fx_rate} = ${money(Number(f.amount) || 0)}. ` : ''}
                  {fxNote ?? 'The ₹ amount (what your bank took) is what counts; change it if the bank charged more.'}
                </Hint>
              </div>
            </>
          )}
          <div>
            <Label htmlFor="ex-cat" required>
              Category
            </Label>
            <SearchSelect id="ex-cat" value={f.category || null} onChange={(v) => set('category', v ?? '')} options={catOptions} placeholder="Pick a category" />
          </div>
          <div>
            <Label htmlFor="ex-period" required>
              Subscription period
            </Label>
            <SearchSelect id="ex-period" value={f.period} onChange={(v) => set('period', (v ?? 'one_time') as Period)} options={PERIODS.map((p) => ({ value: p.value, label: p.label }))} />
          </div>
          <div className="span-2">
            <Label htmlFor="ex-note">Payment for</Label>
            <TextArea id="ex-note" rows={2} value={f.note} placeholder="e.g. Zoom Pro yearly plan" onChange={(e) => set('note', e.target.value)} />
          </div>
          <div>
            <Label htmlFor="ex-vendor">Vendor</Label>
            <TextInput id="ex-vendor" value={f.vendor} placeholder="e.g. Zoom Video Communications" onChange={(e) => set('vendor', e.target.value)} />
          </div>
          <div>
            <Label htmlFor="ex-mode">Payment mode</Label>
            <SearchSelect id="ex-mode" value={f.payment_mode || null} onChange={(v) => set('payment_mode', v ?? '')} placeholder="—" options={PAYMENT_MODES.map((m) => ({ value: m, label: m }))} />
          </div>
        </div>
        {spread && amount > 0 && (
          <Hint>
            Paid once: {money(amount)} in {monthName(spread.from)}. Counted as {money(spread.per)} a month{cost !== amount ? ' (without the GST claimed as ITC)' : ''} from {monthName(spread.from, true)} to {monthName(spread.to, true)} in the P&amp;L.
          </Hint>
        )}
        {f.period !== 'one_time' && !row?.repeat_of && (
          <div style={{ marginTop: 12 }}>
            <Checkbox
              id="ex-repeat"
              checked={f.repeat}
              onChange={(v) => set('repeat', v)}
              label={`Repeat ${f.period === 'monthly' ? 'every month' : f.period === 'quarterly' ? 'every 3 months' : 'every year'}`}
              description="Salary, rent, subscriptions: the next one is added by itself on the same date."
            />
            {f.repeat && (
              <div className="form-grid" style={{ marginTop: 8 }}>
                <div>
                  <Label htmlFor="ex-rmode">Add it as</Label>
                  <SearchSelect
                    id="ex-rmode"
                    value={f.repeat_mode}
                    onChange={(v) => set('repeat_mode', (v ?? 'draft') as 'auto' | 'draft')}
                    options={[
                      { value: 'draft', label: 'Draft to review (add the invoice, check the amount)' },
                      { value: 'auto', label: 'Expense directly (same amount every time)' },
                    ]}
                  />
                </div>
                <div>
                  <Label htmlFor="ex-runtil">Stop after (optional)</Label>
                  <TextInput id="ex-runtil" type="date" value={f.repeat_until} onChange={(e) => set('repeat_until', e.target.value)} />
                </div>
                <div className="span-2">
                  <Hint>Next: {(() => { const nx = f.spent_on ? nextRepeat({ spent_on: f.spent_on, period: f.period }) : null; return nx ? fmtDay(nx) : '—' })()}. Switch this off any time to stop it; ones already added stay.</Hint>
                </div>
              </div>
            )}
          </div>
        )}
        {row?.repeat_of && <Hint>Added by a repeating expense. Change the repeat on the first one.</Hint>}
      </FormSection>

      <FormSection title="Which business" description="How much of this expense each business carries in its P&L.">
        <Checkbox id="ex-outside" checked={f.outside} onChange={(v) => set('outside', v)} label="Outside this business" description="Personal, or another business’s payment: kept for reference and in the cash outflow, never in the expenses or the P&L." />
        {!f.outside && (
          <div className="stack" style={{ gap: 8, marginTop: 10 }}>
            {splits.map((s, i) => (
              <div key={i} className="row" style={{ gap: 8, alignItems: 'center' }}>
                <div style={{ flex: 1 }}>
                  <SearchSelect
                    value={s.business_id || null}
                    onChange={(v) => setSplits((xs) => xs.map((x, j) => (j === i ? { ...x, business_id: v ?? '' } : x)))}
                    placeholder="Pick a business"
                    options={active.map((b) => ({ value: b.id, label: b.name }))}
                  />
                </div>
                <div style={{ width: 110 }}>
                  <TextInput
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    aria-label="Percent"
                    value={String(s.pct)}
                    onChange={(e) => setSplits((xs) => xs.map((x, j) => (j === i ? { ...x, pct: Number(e.target.value) } : x)))}
                  />
                </div>
                <span className="muted small" style={{ width: 90 }}>
                  % · {money(Math.round(((amount * (Number(s.pct) || 0)) / 100) * 100) / 100)}
                </span>
                {splits.length > 1 && (
                  <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" aria-label="Remove this business" onClick={() => setSplits((xs) => xs.filter((_, j) => j !== i))}>
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
            <div className="row" style={{ justifyContent: 'space-between' }}>
              {splits.length < active.length ? (
                <button
                  type="button"
                  className="add-chip"
                  onClick={() => {
                    const left = Math.max(0, 100 - pctTotal)
                    const free = active.find((b) => !splits.some((s) => s.business_id === b.id))
                    setSplits((xs) => [...xs, { business_id: free?.id ?? '', pct: left }])
                  }}
                >
                  <Plus size={13} /> Split with another business
                </button>
              ) : (
                <span />
              )}
              <span className={Math.abs(pctTotal - 100) > 0.01 ? 'danger-text small' : 'muted small'}>Total {pctTotal}%</span>
            </div>
          </div>
        )}
      </FormSection>

      <FormSection title="Invoice" description="Keep the invoice number always: GST Reconciliation matches GSTR-2B by it.">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
          <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
            <Upload size={14} /> {row?.invoice_path || file ? 'Change file' : 'Attach invoice (PDF / JPG / PNG)'}
            <input
              type="file"
              accept={INVOICE_TYPES}
              hidden
              onChange={(e) => {
                const x = e.target.files?.[0] ?? null
                e.target.value = ''
                if (!x) return
                const bad = okInvoiceFile(x)
                if (bad) return setError(bad)
                setError(null)
                setFile(x)
              }}
            />
          </label>
          {file && (
            <span className="small">
              <Paperclip size={12} /> {file.name}
            </span>
          )}
          {!file && row?.invoice_path && (
            <button type="button" className="link-btn small" onClick={() => void openInvoice(row.invoice_path!, row.invoice_bucket).catch((e: Error) => setError(e.message))}>
              <Eye size={12} /> {row.invoice_file_name || 'View invoice'}
            </button>
          )}
          {(file || row?.invoice_path) && (
            <Button size="sm" variant="outline" onClick={() => void runAi()} disabled={aiBusy}>
              <Sparkles size={14} /> {aiBusy ? 'Reading…' : 'AI read invoice'}
            </Button>
          )}
        </div>
        {ai && (
          <div className="exp-ai">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <b>
                <Sparkles size={13} /> AI read this ({ai.confidence ?? 'unsure'} confidence): check before saving
              </b>
              <Button size="sm" onClick={useAi}>
                Fill the form
              </Button>
            </div>
            <div className="small muted" style={{ marginTop: 6 }}>
              {[
                ai.vendor && `Vendor: ${ai.vendor}`,
                ai.invoice_no && `Invoice no. ${ai.invoice_no}`,
                ai.invoice_date && `Date ${ai.invoice_date}`,
                ai.supplier_gstin && `GSTIN ${ai.supplier_gstin}`,
                ai.taxable_value != null && `Taxable ${money(ai.taxable_value)}`,
                ai.gst_amount != null && `GST ${money(ai.gst_amount)}`,
                ai.total != null && `Total ${money(ai.total)}`,
                ai.category && `Category: ${ai.category}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
            {!!ai.unsure?.length && <div className="small danger-text">Not sure about: {ai.unsure.join(', ')}</div>}
          </div>
        )}
        <div className="form-grid">
          <div>
            <Label htmlFor="ex-inv">Invoice number</Label>
            <TextInput id="ex-inv" value={f.invoice_no} placeholder="As printed on the invoice" onChange={(e) => set('invoice_no', e.target.value)} />
          </div>
          <div>
            <Label htmlFor="ex-invd">Invoice date</Label>
            <TextInput id="ex-invd" type="date" value={f.invoice_date} onChange={(e) => set('invoice_date', e.target.value)} />
          </div>
          <div>
            <Label htmlFor="ex-total">Invoice total (₹)</Label>
            <TextInput id="ex-total" type="number" min={0} step="0.01" value={f.invoice_total} placeholder={f.amount || ''} onChange={(e) => set('invoice_total', e.target.value)} />
          </div>
        </div>
        {dup && (
          <p className="danger-text small">
            Already entered: {dup.category} · {money(dup.amount)} on {dup.spent_on}
            {dup.deleted_at ? ' (in the Recycle bin)' : ''}.
          </p>
        )}
        {!dup && near && (
          <p className="small" style={{ color: 'var(--warning, #b45309)' }}>
            Maybe already entered: {near.vendor} · {money(near.amount)} on {fmtDay(near.spent_on)} ({near.category}).
          </p>
        )}
        <div style={{ marginTop: 10 }}>
          <Checkbox id="ex-gst" checked={f.is_gst} onChange={(v) => set('is_gst', v)} label="GST bill" description="The invoice has the supplier’s GSTIN and GST charged (it should show in GSTR-2B)." />
        </div>
        {f.is_gst && (
          <div className="form-grid" style={{ marginTop: 10 }}>
            <div className="span-2">
              <Label htmlFor="ex-gstin">Supplier GSTIN</Label>
              <TextInput id="ex-gstin" value={f.supplier_gstin} placeholder="27ABCDE1234F1Z5" onChange={(e) => set('supplier_gstin', e.target.value.toUpperCase())} />
            </div>
            <div>
              <Label htmlFor="ex-tx">Taxable value (₹)</Label>
              <TextInput id="ex-tx" type="number" min={0} step="0.01" value={f.taxable_value} onChange={(e) => set('taxable_value', e.target.value)} />
            </div>
            <div>
              <Label htmlFor="ex-igst">IGST (₹)</Label>
              <TextInput id="ex-igst" type="number" min={0} step="0.01" value={f.igst} onChange={(e) => set('igst', e.target.value)} />
            </div>
            <div>
              <Label htmlFor="ex-cgst">CGST (₹)</Label>
              <TextInput id="ex-cgst" type="number" min={0} step="0.01" value={f.cgst} onChange={(e) => set('cgst', e.target.value)} />
            </div>
            <div>
              <Label htmlFor="ex-sgst">SGST (₹)</Label>
              <TextInput id="ex-sgst" type="number" min={0} step="0.01" value={f.sgst} onChange={(e) => set('sgst', e.target.value)} />
            </div>
            <div>
              <Label htmlFor="ex-cess">Cess (₹)</Label>
              <TextInput id="ex-cess" type="number" min={0} step="0.01" value={f.cess} onChange={(e) => set('cess', e.target.value)} />
            </div>
            <div className="small muted" style={{ alignSelf: 'end', paddingBottom: 8 }}>
              GST {money(gstSum)}
              {f.taxable_value ? ` · taxable + GST ${money((Number(f.taxable_value) || 0) + gstSum)}` : ''}
            </div>
            <div className="span-2">
              <Checkbox
                id="ex-itc"
                checked={f.itc_claim}
                onChange={(v) => set('itc_claim', v)}
                label="GST claimed as input tax credit (ITC)"
                description="On: the GST comes back, so the P&L counts the amount without it. Off (blocked credit, e.g. food, personal): the GST is a cost too."
              />
              {amount > 0 && gstSum > 0 && (
                <p className="small muted" style={{ marginTop: 6 }}>
                  P&amp;L cost: {money(cost)}
                  {f.itc_claim ? ` (paid ${money(amount)} − GST ${money(Math.min(amount, gstSum))})` : ' (GST included)'}
                </p>
              )}
            </div>
          </div>
        )}
        {!f.is_gst && (
          <div style={{ marginTop: 10 }}>
            <Checkbox
              id="ex-rcm"
              checked={f.is_rcm}
              onChange={(v) => setF((d) => ({ ...d, is_rcm: v, rcm_gst: v && !d.rcm_gst && Number(d.amount) ? String(Math.round(Number(d.amount) * 18) / 100) : d.rcm_gst }))}
              label="Reverse charge (RCM)"
              description="An imported service with no GST on the bill (Zoom, Google, Meta abroad…): the business pays the GST itself in GSTR-3B."
            />
            {f.is_rcm && (
              <div className="form-grid" style={{ marginTop: 8 }}>
                <div>
                  <Label htmlFor="ex-rcm-gst">RCM GST paid (₹)</Label>
                  <TextInput id="ex-rcm-gst" type="number" min={0} step="0.01" value={f.rcm_gst} onChange={(e) => set('rcm_gst', e.target.value)} />
                  <Hint>Usually 18% of the ₹ amount.</Hint>
                </div>
                <div style={{ alignSelf: 'center' }}>
                  <Checkbox id="ex-rcm-itc" checked={f.itc_claim} onChange={(v) => set('itc_claim', v)} label="Claimed back as ITC" description="Off: the RCM GST is a cost too." />
                </div>
                <div className="span-2 small muted">P&amp;L cost: {money(cost)}</div>
              </div>
            )}
          </div>
        )}
      </FormSection>
    </Drawer>
  )
}
