import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Eye, FileArchive, FileSpreadsheet, Link2, Plus, RefreshCw, RotateCcw, Unlink, Upload } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Hint, Label, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { MultiSelect } from '@/components/MultiSelect'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, Paged, SearchInput, StatCard } from '@/components/ui'
import { money } from '@/leads/labels'
import { downloadCsv } from '@/lib/csv'
import { fetchAll } from '@/lib/fetchAll'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { ExpenseDrawer } from '@/expenses/ExpenseDrawer'
import { fmtDay, invoiceUrl, loadCategories, loadExpenses, monthName, openInvoice, uploadInvoice, INVOICE_TYPES, okInvoiceFile, type Category, type Expense } from '@/expenses/api'
import { fyList, fyOf, parseGstr2b, type Gstr2bRow } from './gstr2b'
import { zip } from './xlsx'
import '@/styles/expenses.css'

type Row = {
  id: string
  fy: string
  recipient_gstin: string | null
  supplier_gstin: string
  supplier_name: string | null
  doc_type: string
  invoice_no: string
  invoice_date: string | null
  invoice_type: string | null
  invoice_value: number | null
  taxable: number | null
  igst: number | null
  cgst: number | null
  sgst: number | null
  cess: number | null
  itc_available: string | null
  itc_reason: string | null
  return_period: string | null
  expense_id: string | null
  match_status: 'matched' | 'unmatched' | 'partial' | 'amount_mismatch' | 'duplicate_suspected'
  match_manual: boolean
  match_note: string | null
  itc_status: 'pending' | 'potential' | 'ineligible' | 'verified'
  itc_note: string | null
}
type Import = { id: string; fy: string; label: string | null; file_name: string | null; recipient_gstin: string | null; rows: number; added: number; updated: number; created_at: string }

export const MATCH: Record<Row['match_status'], { label: string; badge: string }> = {
  matched: { label: 'Matched', badge: 'badge-success' },
  unmatched: { label: 'Unmatched', badge: 'badge-danger' },
  partial: { label: 'Partial', badge: 'badge-warning' },
  amount_mismatch: { label: 'Amount mismatch', badge: 'badge-warning' },
  duplicate_suspected: { label: 'Duplicate suspected', badge: 'badge-warning' },
}
export const ITC: Record<Row['itc_status'], { label: string; badge: string }> = {
  pending: { label: 'Pending review', badge: 'badge-muted' },
  potential: { label: 'Potentially eligible', badge: 'badge-info' },
  ineligible: { label: 'Ineligible', badge: 'badge-danger' },
  verified: { label: 'CA verified', badge: 'badge-success' },
}
const gstOf = (r: Pick<Row, 'igst' | 'cgst' | 'sgst' | 'cess'>) => (Number(r.igst) || 0) + (Number(r.cgst) || 0) + (Number(r.sgst) || 0) + (Number(r.cess) || 0)
/** a credit note takes the GST back */
const sign = (r: Row) => (r.doc_type === 'Credit Note' ? -1 : 1)

/**
 * GST Reconciliation: each financial year's GSTR-2B (purchase invoices the suppliers filed) against our expenses and
 * their invoice files. Matched by invoice number (spaces, dashes and case ignored) and supplier GSTIN; a match is kept
 * by hand when someone links / unlinks it. PDF status is the linked expense's invoice file. ITC status is set by people
 * (the CA): being in GSTR-2B does not make GST claimable by itself.
 */
export function GstPage() {
  const tenant = useTenant()
  const { can, membership } = useAuth()
  const canEdit = can('gst_reconciliation', 'edit')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [imports, setImports] = useState<Import[]>([])
  const [exps, setExps] = useState<Expense[]>([])
  const [cats, setCats] = useState<Category[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | undefined>()
  const [fy, setFy] = useState<string | null>(null)
  const [month, setMonth] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [match, setMatch] = useState<string[]>([])
  const [pdf, setPdf] = useState<string | null>(null)
  const [itc, setItc] = useState<string[]>([])
  const [kind, setKind] = useState<string | null>(null)
  const [upload, setUpload] = useState(false)
  const [linking, setLinking] = useState<Row | null>(null)
  const [creating, setCreating] = useState<Row | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(() => {
    setError(null)
    Promise.all([
      fetchAll<Row>(() => db().from('gst2b_invoices').select('*').eq('tenant_id', tenant.id).order('invoice_date', { ascending: false }).order('id') as never),
      db().from('gst2b_imports').select('*').eq('tenant_id', tenant.id).order('created_at', { ascending: false }),
      loadExpenses(tenant.id),
      loadCategories(tenant.id),
    ])
      .then(([r, im, e, c]) => {
        setRows(r)
        setImports((im.data ?? []) as Import[])
        setExps(e)
        setCats(c)
      })
      .catch((e: Error) => {
        setError(e.message)
        setRows([])
      })
  }, [tenant.id])
  useEffect(load, [load])

  const expById = useMemo(() => new Map(exps.map((e) => [e.id, e])), [exps])
  const exp = (r: Row) => (r.expense_id ? expById.get(r.expense_id) : undefined)
  const hasPdf = (r: Row) => !!exp(r)?.invoice_path
  const fys = useMemo(() => [...new Set([...(rows ?? []).map((r) => r.fy), ...fyList()])].sort().reverse(), [rows])
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/[^a-z0-9]/g, '')
    const s2 = q.trim().toLowerCase()
    return (rows ?? []).filter((r) => {
      const e = r.expense_id ? expById.get(r.expense_id) : undefined
      if (fy && r.fy !== fy) return false
      if (month && (r.invoice_date ?? '').slice(0, 7) !== month) return false
      if (match.length && !match.includes(r.match_status)) return false
      if (pdf === 'yes' && !e?.invoice_path) return false
      if (pdf === 'no' && e?.invoice_path) return false
      if (itc.length && !itc.includes(r.itc_status)) return false
      if (kind === 'business' && (!e || e.outside)) return false
      if (kind === 'outside' && !e?.outside) return false
      if (kind === 'no_expense' && e) return false
      if (s2 && !`${r.supplier_name ?? ''} ${r.supplier_gstin} ${r.invoice_no}`.toLowerCase().includes(s2) && !r.invoice_no.toLowerCase().replace(/[^a-z0-9]/g, '').includes(s)) return false
      return true
    })
  }, [rows, fy, month, match, pdf, itc, kind, q, expById])
  const months = useMemo(() => [...new Set((rows ?? []).filter((r) => !fy || r.fy === fy).map((r) => (r.invoice_date ?? '').slice(0, 7)).filter(Boolean))].sort().reverse(), [rows, fy])

  const sum = (list: Row[], f: (r: Row) => number) => list.reduce((t, r) => t + f(r) * sign(r), 0)
  const matched = shown.filter((r) => r.match_status === 'matched')
  const notMatched = shown.filter((r) => r.match_status !== 'matched')
  const withPdf = shown.filter(hasPdf)
  const potential = sum(shown.filter((r) => r.itc_status === 'potential' || (r.itc_status === 'pending' && /^y/i.test(r.itc_available ?? ''))), gstOf)
  const verified = sum(shown.filter((r) => r.itc_status === 'verified'), gstOf)

  // the other way round: GST bills in our books that no GSTR-2B row is linked to (the supplier hasn't filed: ITC held up)
  const linked = useMemo(() => new Set((rows ?? []).map((r) => r.expense_id).filter(Boolean) as string[]), [rows])
  const inPeriod = (e: Expense) => {
    const d = e.invoice_date || e.spent_on
    return (!fy || fyOf(d) === fy) && (!month || d.slice(0, 7) === month)
  }
  const missing = useMemo(
    () =>
      exps
        .filter((e) => e.is_gst && !e.deleted_at && !e.is_draft && !linked.has(e.id) && inPeriod(e))
        .sort((a, b) => (b.invoice_date || b.spent_on).localeCompare(a.invoice_date || a.spent_on)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [exps, linked, fy, month],
  )
  const missingGst = missing.reduce((t, e) => t + gstOf(e), 0)
  const rcm = exps.filter((e) => e.is_rcm && !e.deleted_at && !e.is_draft && inPeriod(e))
  const rcmGst = rcm.reduce((t, e) => t + (Number(e.rcm_gst) || 0), 0)
  const [showMissing, setShowMissing] = useState(false)

  async function setItcStatus(r: Row, v: Row['itc_status']) {
    const { error: e } = await db().from('gst2b_invoices').update({ itc_status: v, itc_by: membership?.id ?? null, itc_at: new Date().toISOString() }).eq('id', r.id)
    if (e) setError(e.message)
    else setRows((xs) => (xs ?? []).map((x) => (x.id === r.id ? { ...x, itc_status: v } : x)))
  }
  async function link(r: Row, expenseId: string | null, auto = false) {
    setBusy(r.id)
    const { error: e } = await db().rpc('gst2b_link', { p_row: r.id, p_expense: expenseId, p_auto: auto })
    setBusy(null)
    if (e) return setError(e.message)
    setNotice(auto ? 'Back on automatic matching.' : expenseId ? 'Linked.' : 'Unlinked.')
    setLinking(null)
    load()
  }
  async function rematch() {
    setBusy('all')
    const { error: e } = await db().rpc('gst2b_match', { p_tenant: tenant.id })
    setBusy(null)
    if (e) return setError(e.message)
    setNotice('Matched again against the expenses.')
    load()
  }
  /** the missing PDF of a row: onto its linked expense */
  async function uploadPdf(r: Row, f: File) {
    const e = exp(r)
    if (!e) return
    const bad = okInvoiceFile(f)
    if (bad) return setError(bad)
    setBusy(r.id)
    try {
      const up = await uploadInvoice(tenant.id, e.id, f)
      const { error: err } = await db().from('expenses').update({ invoice_path: up.path, invoice_file_name: up.name, invoice_bucket: 'expense-invoices', updated_by: membership?.id ?? null }).eq('id', e.id)
      if (err) throw new Error(err.message)
      setNotice(`PDF added to ${r.invoice_no}.`)
      load()
    } catch (x) {
      setError((x as Error).message)
    }
    setBusy(null)
  }

  function exportCsv() {
    const head = ['Financial year', 'Invoice date', 'Invoice month', 'Vendor', 'Supplier GSTIN', 'Recipient GSTIN', 'Invoice no.', 'Document type', 'Taxable value', 'IGST', 'CGST', 'SGST', 'Cess', 'Total GST', 'Invoice value', 'ITC availability (2B)', 'Expense category', 'Business / Outside', 'Expense paid on', 'Expense amount', 'Matching status', 'Match note', 'PDF', 'ITC status']
    const out: unknown[][] = [head]
    for (const r of shown) {
      const e = exp(r)
      out.push([
        r.fy,
        r.invoice_date ?? '',
        r.invoice_date ? monthName(r.invoice_date.slice(0, 7)) : '',
        r.supplier_name ?? '',
        r.supplier_gstin,
        r.recipient_gstin ?? '',
        r.invoice_no,
        r.doc_type,
        r.taxable ?? '',
        r.igst ?? '',
        r.cgst ?? '',
        r.sgst ?? '',
        r.cess ?? '',
        Math.round(gstOf(r) * 100) / 100,
        r.invoice_value ?? '',
        r.itc_available ?? '',
        e?.category ?? '',
        e ? (e.outside ? 'Outside' : 'Business') : 'No expense',
        e?.spent_on ?? '',
        e?.amount ?? '',
        MATCH[r.match_status].label,
        r.match_note ?? '',
        e?.invoice_path ? 'Available' : 'Missing',
        ITC[r.itc_status].label,
      ])
    }
    downloadCsv(out, `gst_reconciliation${fy ? `_${fy}` : ''}`)
  }
  async function downloadZip() {
    const list = shown.filter(hasPdf)
    if (!list.length) return setError('No PDFs in this list.')
    setBusy('zip')
    try {
      const files: { name: string; data: Uint8Array }[] = []
      const seen = new Set<string>()
      for (const r of list) {
        const e = exp(r)!
        const res = await fetch(await invoiceUrl(e.invoice_path!, undefined, e.invoice_bucket))
        if (!res.ok) continue
        const ext = (e.invoice_file_name ?? e.invoice_path!).split('.').pop() || 'pdf'
        let name = `${r.fy}/${(r.supplier_name ?? r.supplier_gstin).replace(/[^A-Za-z0-9 ._-]+/g, '').slice(0, 40)} - ${r.invoice_no.replace(/[^A-Za-z0-9._-]+/g, '-')}.${ext}`
        while (seen.has(name)) name = name.replace(/(\.\w+)$/, '_2$1')
        seen.add(name)
        files.push({ name, data: new Uint8Array(await res.arrayBuffer()) })
      }
      const url = URL.createObjectURL(zip(files))
      const a = document.createElement('a')
      a.href = url
      a.download = `gst_invoices${fy ? `_${fy}` : ''}.zip`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
      setNotice(`${files.length} PDFs downloaded.`)
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(null)
  }

  return (
    <>
      <PageHead
        title="GST Reconciliation"
        subtitle="GSTR-2B (what suppliers filed) against the expenses and their invoice PDFs, by invoice number."
        noExport
        actions={
          <>
            <Button variant="outline" onClick={exportCsv} disabled={!shown.length}>
              <Download size={16} /> Export
            </Button>
            <Button variant="outline" onClick={() => void downloadZip()} disabled={busy === 'zip'}>
              <FileArchive size={16} /> {busy === 'zip' ? 'Zipping…' : 'PDFs (ZIP)'}
            </Button>
            {canEdit && (
              <>
                <Button variant="outline" onClick={() => void rematch()} disabled={busy === 'all'}>
                  <RefreshCw size={16} /> Match again
                </Button>
                <Button onClick={() => setUpload(true)}>
                  <Upload size={16} /> Upload GSTR-2B
                </Button>
              </>
            )}
          </>
        }
      />
      {error && <div className="alert alert-error">{error}</div>}
      <Flash msg={notice} dep={notice} />

      <div className="stat-grid">
        <StatCard icon={FileSpreadsheet} tone="ink" value={shown.length} label="GST invoices" hint={fy ?? 'All years'} />
        <StatCard icon={Link2} tone="success" value={matched.length} label="Matched" onClick={() => setMatch(['matched'])} />
        <StatCard icon={Unlink} tone="danger" value={notMatched.length} label="Unmatched / to check" onClick={() => setMatch(['unmatched', 'partial', 'amount_mismatch', 'duplicate_suspected'])} />
        <StatCard icon={Eye} tone="info" value={withPdf.length} label="PDF available" onClick={() => setPdf('yes')} />
        <StatCard icon={Eye} tone="warning" value={shown.length - withPdf.length} label="PDF missing" onClick={() => setPdf('no')} />
        <StatCard icon={FileSpreadsheet} tone="ink" value={money(Math.round(sum(shown, (r) => Number(r.taxable) || 0)))} label="Taxable value" />
        <StatCard icon={FileSpreadsheet} tone="purple" value={money(Math.round(sum(shown, gstOf)))} label="GST amount" hint="IGST + CGST + SGST + cess" />
        <StatCard icon={FileSpreadsheet} tone="ink" value={money(Math.round(sum(shown, (r) => Number(r.invoice_value) || 0)))} label="Invoice value" />
        <StatCard icon={FileSpreadsheet} tone="info" value={money(Math.round(potential))} label="Potential ITC" hint="Marked potentially eligible, or pending with ITC available in 2B" />
        <StatCard icon={FileSpreadsheet} tone="success" value={money(Math.round(verified))} label="CA verified ITC" />
        <StatCard
          icon={Unlink}
          tone="warning"
          value={money(Math.round(missingGst))}
          label={`Not in GSTR-2B · ${missing.length}`}
          hint="GST bills in our books no 2B row is linked to (ITC held up)"
          onClick={() => setShowMissing(true)}
        />
        <StatCard icon={FileSpreadsheet} tone="purple" value={money(Math.round(rcmGst))} label={`RCM GST · ${rcm.length}`} hint="Reverse charge to pay in GSTR-3B (and claim as ITC)" />
      </div>

      <section className="panel">
        <div className="panel-filters">
          <SearchInput placeholder="Vendor, GSTIN or invoice no." value={q} onChange={setQ} width={240} />
          <div style={{ width: 150 }}>
            <SearchSelect value={fy} onChange={(v) => { setFy(v); setMonth(null) }} placeholder="All years" options={fys.map((x) => ({ value: x, label: `FY ${x}` }))} />
          </div>
          <div style={{ width: 160 }}>
            <SearchSelect value={month} onChange={setMonth} placeholder="All months" options={months.map((m) => ({ value: m, label: monthName(m) }))} />
          </div>
          <div style={{ width: 200 }}>
            <MultiSelect value={match} onChange={setMatch} placeholder="All matching" options={Object.entries(MATCH).map(([k, v]) => ({ value: k, label: v.label }))} />
          </div>
          <div style={{ width: 150 }}>
            <SearchSelect value={pdf} onChange={setPdf} placeholder="All PDFs" options={[{ value: 'yes', label: 'PDF available' }, { value: 'no', label: 'PDF missing' }]} />
          </div>
          <div style={{ width: 190 }}>
            <MultiSelect value={itc} onChange={setItc} placeholder="All ITC status" options={Object.entries(ITC).map(([k, v]) => ({ value: k, label: v.label }))} />
          </div>
          <div style={{ width: 170 }}>
            <SearchSelect value={kind} onChange={setKind} placeholder="Business / outside" options={[{ value: 'business', label: 'Business' }, { value: 'outside', label: 'Outside this business' }, { value: 'no_expense', label: 'No expense entry' }]} />
          </div>
          {(q || fy || month || match.length || pdf || itc.length || kind) && (
            <button
              type="button"
              className="clear-btn"
              onClick={() => {
                setQ('')
                setFy(null)
                setMonth(null)
                setMatch([])
                setPdf(null)
                setItc([])
                setKind(null)
              }}
            >
              Reset
            </button>
          )}
        </div>
        {!rows ? (
          <div className="empty">Loading…</div>
        ) : !shown.length ? (
          <Empty icon={FileSpreadsheet}>{rows.length ? 'No invoices for these filters.' : 'No GSTR-2B uploaded yet. Upload the Excel from the GST portal (Returns → GSTR-2B → Download Excel).'}</Empty>
        ) : (
          <Paged rows={shown} reset={[q, fy, month, match.join(), pdf, itc.join(), kind]}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table gst-table">
                  <thead>
                    <tr>
                      <th>FY</th>
                      <th>Invoice date</th>
                      <th>Vendor</th>
                      <th>Supplier GSTIN</th>
                      <th>Invoice no.</th>
                      <th>Type</th>
                      <th className="num">Taxable</th>
                      <th className="num">IGST</th>
                      <th className="num">CGST</th>
                      <th className="num">SGST</th>
                      <th className="num">Cess</th>
                      <th className="num">Total GST</th>
                      <th className="num">Invoice value</th>
                      <th>Expense</th>
                      <th>Matching</th>
                      <th>PDF</th>
                      <th>ITC status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((r) => {
                      const e = exp(r)
                      return (
                        <tr key={r.id}>
                          <td className="small nowrap">{r.fy}</td>
                          <td className="small nowrap">
                            {fmtDay(r.invoice_date)}
                            {r.invoice_date && <div className="muted">{monthName(r.invoice_date.slice(0, 7), true)}</div>}
                          </td>
                          <td className="small">{r.supplier_name || '—'}</td>
                          <td className="small nowrap">
                            {r.supplier_gstin}
                            {r.recipient_gstin && <div className="muted">to {r.recipient_gstin}</div>}
                          </td>
                          <td className="small nowrap">
                            <b>{r.invoice_no}</b>
                          </td>
                          <td className="small nowrap">{r.doc_type}</td>
                          <td className="num">{r.taxable != null ? money(r.taxable) : '—'}</td>
                          <td className="num">{r.igst ? money(r.igst) : '—'}</td>
                          <td className="num">{r.cgst ? money(r.cgst) : '—'}</td>
                          <td className="num">{r.sgst ? money(r.sgst) : '—'}</td>
                          <td className="num">{r.cess ? money(r.cess) : '—'}</td>
                          <td className="num">
                            <b>{money(Math.round(gstOf(r) * 100) / 100)}</b>
                          </td>
                          <td className="num">{r.invoice_value != null ? money(r.invoice_value) : '—'}</td>
                          <td className="small">
                            {e ? (
                              <>
                                {e.category} · {money(e.amount)}
                                <div className="muted">
                                  {fmtDay(e.spent_on)} · {e.outside ? 'Outside' : 'Business'}
                                </div>
                              </>
                            ) : (
                              <span className="muted">No expense entry</span>
                            )}
                          </td>
                          <td className="small">
                            <span className={`badge ${MATCH[r.match_status].badge}`}>{MATCH[r.match_status].label}</span>
                            {r.match_manual && <div className="muted">by hand</div>}
                            {r.match_note && <div className="muted">{r.match_note}</div>}
                          </td>
                          <td className="nowrap">
                            {e?.invoice_path ? (
                              <>
                                <button type="button" className="btn btn-ghost btn-icon btn-sm" title="View PDF" aria-label="View PDF" onClick={() => void openInvoice(e.invoice_path!, e.invoice_bucket).catch((x: Error) => setError(x.message))}>
                                  <Eye size={14} />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-icon btn-sm"
                                  title="Download PDF"
                                  aria-label="Download PDF"
                                  onClick={() => void invoiceUrl(e.invoice_path!, e.invoice_file_name ?? `${r.invoice_no}.pdf`, e.invoice_bucket).then((u) => window.open(u, '_blank', 'noopener')).catch((x: Error) => setError(x.message))}
                                >
                                  <Download size={14} />
                                </button>
                              </>
                            ) : e && canEdit ? (
                              <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }} title="Upload the missing PDF">
                                <Upload size={13} /> {busy === r.id ? '…' : 'PDF'}
                                <input
                                  type="file"
                                  accept={INVOICE_TYPES}
                                  hidden
                                  onChange={(ev) => {
                                    const f = ev.target.files?.[0]
                                    ev.target.value = ''
                                    if (f) void uploadPdf(r, f)
                                  }}
                                />
                              </label>
                            ) : (
                              <span className="badge badge-danger">Missing</span>
                            )}
                          </td>
                          <td style={{ minWidth: 170 }}>
                            {canEdit ? (
                              <SearchSelect value={r.itc_status} onChange={(v) => v && void setItcStatus(r, v as Row['itc_status'])} options={Object.entries(ITC).map(([k, v]) => ({ value: k, label: v.label }))} />
                            ) : (
                              <span className={`badge ${ITC[r.itc_status].badge}`}>{ITC[r.itc_status].label}</span>
                            )}
                            {r.itc_available && <div className="muted small">2B: ITC {r.itc_available}</div>}
                          </td>
                          <td className="right nowrap">
                            {canEdit && (
                              <>
                                <button type="button" className="btn btn-ghost btn-icon btn-sm" title={e ? 'Change the linked expense' : 'Link an expense'} aria-label="Link an expense" onClick={() => setLinking(r)}>
                                  <Link2 size={14} />
                                </button>
                                {!e && (
                                  <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Add the expense for this invoice" aria-label="Add the expense" onClick={() => setCreating(r)}>
                                    <Plus size={14} />
                                  </button>
                                )}
                                {e && (
                                  <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Unlink" aria-label="Unlink" disabled={busy === r.id} onClick={() => void link(r, null)}>
                                    <Unlink size={14} />
                                  </button>
                                )}
                                {r.match_manual && (
                                  <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Back to automatic matching" aria-label="Back to automatic matching" disabled={busy === r.id} onClick={() => void link(r, null, true)}>
                                    <RotateCcw size={14} />
                                  </button>
                                )}
                              </>
                            )}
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
      </section>

      {(showMissing || !!missing.length) && (
        <section className="panel">
          <div className="panel-head">
            <h3>In our books, not in GSTR-2B · {missing.length}</h3>
            <div className="row" style={{ gap: 8 }}>
              <span className="muted small">{fy ? `FY ${fy}` : 'All years'}{month ? ` · ${monthName(month, true)}` : ''}</span>
              {!!missing.length && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    downloadCsv(
                      [
                        ['Invoice date', 'Vendor', 'Supplier GSTIN', 'Invoice no.', 'Taxable', 'GST', 'Amount paid'],
                        ...missing.map((e) => [e.invoice_date || e.spent_on, e.vendor ?? '', e.supplier_gstin ?? '', e.invoice_no ?? '', e.taxable_value ?? '', Math.round(gstOf(e) * 100) / 100, e.amount]),
                      ],
                      `not_in_gstr2b${fy ? `_${fy}` : ''}`,
                    )
                  }
                >
                  <Download size={14} /> Export
                </Button>
              )}
            </div>
          </div>
          {!missing.length ? (
            <Empty icon={Link2}>Every GST bill in the books is in GSTR-2B.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Invoice date</th>
                    <th>Vendor</th>
                    <th>Supplier GSTIN</th>
                    <th>Invoice no.</th>
                    <th className="num">GST</th>
                    <th className="num">Amount</th>
                    <th>PDF</th>
                  </tr>
                </thead>
                <tbody>
                  {missing.map((e) => (
                    <tr key={e.id}>
                      <td className="nowrap small">{fmtDay(e.invoice_date || e.spent_on)}</td>
                      <td className="small">{e.vendor || e.category}</td>
                      <td className="small nowrap">{e.supplier_gstin || <span className="danger-text">No GSTIN</span>}</td>
                      <td className="small nowrap">{e.invoice_no || <span className="danger-text">No invoice no.</span>}</td>
                      <td className="num nowrap">{money(Math.round(gstOf(e) * 100) / 100)}</td>
                      <td className="num nowrap">{money(e.amount)}</td>
                      <td>
                        {e.invoice_path ? (
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" title="View PDF" aria-label="View PDF" onClick={() => void openInvoice(e.invoice_path!, e.invoice_bucket).catch((x: Error) => setError(x.message))}>
                            <Eye size={14} />
                          </button>
                        ) : (
                          <span className="muted small">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Hint>
            The supplier hasn’t shown these in their GSTR-1 yet (or the invoice number / GSTIN differs), so the ITC isn’t available. Recent bills often appear in the next month’s
            2B; older ones: ask the supplier to file, or fix the invoice number / GSTIN here.
          </Hint>
        </section>
      )}

      {!!imports.length && (
        <section className="panel">
          <div className="panel-head">
            <h3>Uploads</h3>
            <span className="muted small">every GSTR-2B file uploaded; uploading again updates the rows, never duplicates them</span>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Uploaded</th>
                  <th>FY</th>
                  <th>Label</th>
                  <th>File</th>
                  <th>Recipient GSTIN</th>
                  <th className="num">Rows</th>
                  <th className="num">New</th>
                  <th className="num">Updated</th>
                </tr>
              </thead>
              <tbody>
                {imports.slice(0, 20).map((i) => (
                  <tr key={i.id}>
                    <td className="small nowrap">{new Date(i.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</td>
                    <td className="small">{i.fy}</td>
                    <td className="small">{i.label || '—'}</td>
                    <td className="small">{i.file_name || '—'}</td>
                    <td className="small">{i.recipient_gstin || '—'}</td>
                    <td className="num">{i.rows}</td>
                    <td className="num">{i.added}</td>
                    <td className="num">{i.updated}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {upload && (
        <UploadDrawer
          onClose={() => setUpload(false)}
          onDone={(m) => {
            setUpload(false)
            setNotice(m)
            load()
          }}
        />
      )}
      {linking && <LinkDrawer row={linking} exps={exps} taken={new Set((rows ?? []).filter((x) => x.expense_id && x.id !== linking.id).map((x) => x.expense_id!))} busy={busy === linking.id} onClose={() => setLinking(null)} onLink={(id) => void link(linking, id)} />}
      {creating && (
        <ExpenseDrawer
          row={{
            id: crypto.randomUUID(),
            tenant_id: tenant.id,
            business_id: null,
            spent_on: creating.invoice_date ?? new Date().toLocaleDateString('en-CA'),
            category: '',
            amount: Number(creating.invoice_value) || 0,
            note: null,
            vendor: creating.supplier_name,
            payment_mode: null,
            period: 'one_time',
            splits: null,
            outside: false,
            is_draft: true,
            invoice_no: creating.invoice_no,
            invoice_date: creating.invoice_date,
            is_gst: true,
            supplier_gstin: creating.supplier_gstin,
            taxable_value: creating.taxable,
            igst: creating.igst,
            cgst: creating.cgst,
            sgst: creating.sgst,
            cess: creating.cess,
            invoice_total: creating.invoice_value,
            invoice_path: null,
            invoice_bucket: 'expense-invoices',
            itc_claim: true,
            currency: 'INR',
            foreign_amount: null,
            fx_rate: null,
            is_rcm: false,
            rcm_gst: null,
            repeat: false,
            repeat_mode: 'draft',
            repeat_until: null,
            repeat_of: null,
            source: 'manual',
            mail_message_id: null,
            mail_thread_id: null,
            tenant_mail_message_id: null,
            mail_ref: null,
            invoice_file_name: null,
            ai_status: null,
            ai_data: null,
            ai_error: null,
            created_by: null,
            updated_by: null,
            deleted_at: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }}
          categories={cats}
          all={exps}
          defaultBusinessId={null}
          memberId={membership?.id}
          onClose={() => setCreating(null)}
          onSaved={(m) => {
            setCreating(null)
            setNotice(`${m} It is matched by its invoice number.`)
            load()
          }}
        />
      )}
    </>
  )
}

/** upload a GSTR-2B Excel for a financial year */
function UploadDrawer({ onClose, onDone }: { onClose: () => void; onDone: (msg: string) => void }) {
  const tenant = useTenant()
  const [fy, setFy] = useState<string>(fyList()[0])
  const [label, setLabel] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [parsed, setParsed] = useState<{ rows: Gstr2bRow[]; recipient: string | null; period: string | null; sheets: string[]; skipped: string[] } | null>(null)
  const [recipient, setRecipient] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function pick(f: File) {
    setError(null)
    setParsed(null)
    setFile(f)
    if (!/\.xlsx$/i.test(f.name)) return setError('Pick the .xlsx file downloaded from the GST portal.')
    try {
      const p = await parseGstr2b(f)
      if (!p.rows.length) return setError('No supplier invoices found in this file. Is it the GSTR-2B Excel (with the B2B sheet)?')
      setParsed(p)
      if (p.recipient) setRecipient(p.recipient)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  async function save() {
    if (!parsed || !file) return setError('Pick the file.')
    setBusy(true)
    setError(null)
    const { data, error: e } = await db().rpc('gst2b_import', { p_tenant: tenant.id, p_fy: fy, p_label: label, p_file: file.name, p_recipient: recipient, p_rows: parsed.rows })
    setBusy(false)
    if (e) return setError(e.message)
    const r = (data ?? {}) as { added?: number; updated?: number; skipped?: number }
    onDone(`GSTR-2B FY ${fy}: ${r.added ?? 0} new, ${r.updated ?? 0} updated${r.skipped ? `, ${r.skipped} skipped (no invoice number)` : ''}. Matched against the expenses.`)
  }
  const tot = parsed?.rows.reduce((t, r) => t + (Number(r.invoice_value) || 0), 0) ?? 0
  return (
    <Drawer
      open
      onClose={onClose}
      title="Upload GSTR-2B"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={() => void save()} disabled={busy || !parsed}>
              {busy ? 'Saving…' : 'Upload & save'}
            </Button>
          </div>
        </>
      }
    >
      <div className="form-grid">
        <div>
          <Label htmlFor="g-fy" required>
            Financial year
          </Label>
          <SearchSelect id="g-fy" value={fy} onChange={(v) => setFy(v ?? fyList()[0])} options={fyList().map((x) => ({ value: x, label: `FY ${x}` }))} />
        </div>
        <div>
          <Label htmlFor="g-label">Label</Label>
          <TextInput id="g-label" value={label} placeholder="e.g. Apr–Jun 2026" onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div className="span-2">
          <Label htmlFor="g-file" required>
            GSTR-2B Excel (.xlsx)
          </Label>
          <label className="btn btn-outline" style={{ cursor: 'pointer' }}>
            <Upload size={14} /> {file ? file.name : 'Pick the file'}
            <input
              id="g-file"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void pick(f)
              }}
            />
          </label>
        </div>
        <div className="span-2">
          <Label htmlFor="g-rec">Recipient GSTIN (yours)</Label>
          <TextInput id="g-rec" value={recipient} placeholder="Read from the file when it has it" onChange={(e) => setRecipient(e.target.value.toUpperCase())} />
        </div>
      </div>
      {parsed && (
        <div className="exp-ai" style={{ marginTop: 12 }}>
          <b>
            {parsed.rows.length} documents found · invoice value {money(Math.round(tot))}
          </b>
          <div className="small muted">
            Sheets read: {parsed.sheets.join(', ')}
            {parsed.period ? ` · period ${parsed.period}` : ''}
          </div>
          {!!parsed.skipped.length && <div className="small muted">Not read (amendments / other sections): {parsed.skipped.join(', ')}</div>}
        </div>
      )}
      <Hint>From the GST portal: Returns → GSTR-2B → Download Excel. Upload it again any time: rows already here are updated (their link and ITC status kept), nothing is duplicated. No expense or payment is created from it.</Hint>
    </Drawer>
  )
}

/** link a GSTR-2B row to an expense by hand */
function LinkDrawer({ row, exps, taken, busy, onClose, onLink }: { row: Row; exps: Expense[]; taken: Set<string>; busy: boolean; onClose: () => void; onLink: (id: string) => void }) {
  const [pick, setPick] = useState<string | null>(row.expense_id)
  const key = row.invoice_no.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const list = exps
    .filter((e) => !e.deleted_at && !e.is_draft && !taken.has(e.id))
    .map((e) => {
      const k = (e.invoice_no ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
      const score = (k && k === key ? 4 : 0) + (e.supplier_gstin && e.supplier_gstin.toUpperCase() === row.supplier_gstin ? 2 : 0) + (row.invoice_value && Math.abs(Number(e.invoice_total ?? e.amount) - row.invoice_value) <= 1 ? 1 : 0)
      return { e, score }
    })
    .sort((a, b) => b.score - a.score || b.e.spent_on.localeCompare(a.e.spent_on))
  return (
    <Drawer
      open
      onClose={onClose}
      title={`Link ${row.invoice_no}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            <Button onClick={() => pick && onLink(pick)} disabled={!pick || busy}>
              {busy ? 'Linking…' : 'Link'}
            </Button>
          </div>
        </>
      }
    >
      <p className="small">
        {row.supplier_name || row.supplier_gstin} · {row.supplier_gstin} · {fmtDay(row.invoice_date)} · {row.invoice_value != null ? money(row.invoice_value) : '—'}
      </p>
      <Label htmlFor="lk-exp">Expense</Label>
      <SearchSelect
        id="lk-exp"
        value={pick}
        onChange={setPick}
        placeholder="Search expenses"
        options={list.map(({ e, score }) => ({
          value: e.id,
          label: `${score >= 4 ? '★ ' : ''}${fmtDay(e.spent_on)} · ${e.category} · ${money(e.amount)}${e.invoice_no ? ` · inv ${e.invoice_no}` : ''}${e.vendor ? ` · ${e.vendor}` : ''}`,
        }))}
      />
      <Hint>★ the same invoice number. A row linked by hand stays as it is when matching runs again (use ↺ to put it back on automatic).</Hint>
    </Drawer>
  )
}
