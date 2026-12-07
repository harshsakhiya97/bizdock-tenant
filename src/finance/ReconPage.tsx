import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { AlertTriangle, CheckCircle2, Clock, Landmark, Upload } from 'lucide-react'
import { useBookingRefs } from '@/bookings/useBookingRefs'
import { Empty, PageHead, Paged, StatCard } from '@/components/ui'
import { parseCsv } from '@/lib/csv'
import { money } from '@/leads/labels'
import { useTenant } from '@/tenant/useTenant'
import { daysBetween, downloadCsv, fmtDay, loadInvoicesAndParts, type Part } from './parts'

/** one credit line of the bank statement */
type BankLine = { id: string; date: string; description: string; reference: string; amount: number }
type Match = { line: BankLine; part: Part; how: 'Reference' | 'Amount & date' }

const TABS = ['Queries to be resolved', 'Matched', 'Not in bank yet'] as const
type TabName = (typeof TABS)[number]

/** dd/mm/yyyy, dd-mm-yyyy, dd-Mon-yyyy, yyyy-mm-dd → yyyy-mm-dd */
function toIso(raw: string): string | null {
  const s = raw.trim()
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = s.match(/^(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{2,4})/)
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  m = s.match(/^(\d{1,2})[/\-. ]([A-Za-z]{3})[A-Za-z]*[/\-. ](\d{2,4})/)
  if (m) {
    const mon = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[2].toLowerCase())
    if (mon < 0) return null
    return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${String(mon + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`
  }
  return null
}
const num = (s: string) => Number(String(s ?? '').replace(/[,₹\s]/g, '').replace(/cr$/i, '')) || 0

/** reads a bank statement CSV: finds the date, narration, reference and credit (deposit) columns by their headings */
function readStatement(text: string): BankLine[] {
  const rows = parseCsv(text)
  const headAt = rows.findIndex((r) => r.some((c) => /date/i.test(c)) && r.some((c) => /credit|deposit|amount/i.test(c)))
  if (headAt < 0) throw new Error('Could not find the heading row (needs a Date column and a Credit / Deposit / Amount column).')
  const head = rows[headAt].map((c) => c.trim().toLowerCase())
  const col = (re: RegExp) => head.findIndex((h) => re.test(h))
  const iDate = col(/^(txn |transaction |value )?date/)
  const iDesc = col(/narration|description|particulars|remarks/)
  const iRef = col(/ref|utr|chq|cheque/)
  const iCredit = col(/credit|deposit/)
  const iAmount = iCredit >= 0 ? iCredit : col(/amount/)
  const iType = col(/cr\/dr|dr\/cr|type/)
  return rows
    .slice(headAt + 1)
    .map((r, i) => {
      const date = toIso(r[iDate] ?? '')
      const amount = num(r[iAmount] ?? '')
      const isDebit = iCredit < 0 && iType >= 0 && /^d/i.test((r[iType] ?? '').trim())
      return { id: `b${i}`, date: date ?? '', description: (r[iDesc] ?? '').trim(), reference: (iRef >= 0 ? (r[iRef] ?? '') : '').trim(), amount: isDebit ? 0 : amount }
    })
    .filter((l) => l.date && l.amount > 0)
}

/**
 * Finance → Bank reconciliation: upload a bank statement (CSV) and match its credits with the payments recorded in the
 * CRM — first by UTR / reference, then the same amount within 3 days. The match is worked out in the browser each time
 * (nothing is saved yet).
 */
export function ReconPage() {
  const tenant = useTenant()
  const refs = useBookingRefs()
  const [parts, setParts] = useState<Part[] | null>(null)
  const [lines, setLines] = useState<BankLine[] | null>(null)
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<TabName>('Queries to be resolved')

  const load = useCallback(() => {
    loadInvoicesAndParts(tenant.id)
      .then((r) => setParts(r.parts.filter((p) => p.state === 'paid')))
      .catch((e: Error) => setError(e.message))
  }, [tenant.id])
  useEffect(load, [load])

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    try {
      const l = readStatement(await file.text())
      if (!l.length) throw new Error('No credit lines found in this file.')
      setLines(l)
      setFileName(file.name)
      setTab('Queries to be resolved')
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const result = useMemo(() => {
    if (!lines || !parts) return null
    const used = new Set<string>()
    const matched: Match[] = []
    const queries: BankLine[] = []
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
    for (const line of lines) {
      const text = norm(`${line.description} ${line.reference}`)
      // 1. the payment's reference (UTR) appears in the bank line
      let part = parts.find((p) => !used.has(p.id) && p.reference && norm(p.reference).length >= 6 && text.includes(norm(p.reference)))
      let how: Match['how'] = 'Reference'
      // 2. the same amount, received within 3 days
      if (!part) {
        part = parts
          .filter((p) => !used.has(p.id) && Math.abs(p.amount - line.amount) < 0.5 && Math.abs(daysBetween(p.date, line.date)) <= 3)
          .sort((a, b) => Math.abs(daysBetween(a.date, line.date)) - Math.abs(daysBetween(b.date, line.date)))[0]
        how = 'Amount & date'
      }
      if (part) {
        used.add(part.id)
        matched.push({ line, part, how })
      } else queries.push(line)
    }
    // CRM payments inside the statement's dates that the bank doesn't show
    const from = lines.reduce((m, l) => (l.date < m ? l.date : m), lines[0].date)
    const to = lines.reduce((m, l) => (l.date > m ? l.date : m), lines[0].date)
    const missing = parts.filter((p) => !used.has(p.id) && p.date >= from && p.date <= to)
    return { matched, queries, missing, from, to }
  }, [lines, parts])

  const sum = (l: { amount: number }[]) => l.reduce((n, x) => n + x.amount, 0)

  function exportCsv() {
    if (!result) return
    if (tab === 'Matched')
      downloadCsv('recon-matched', ['Bank date', 'Narration', 'Amount', 'Client', 'Invoice', 'CRM date', 'Matched by'], result.matched.map((m) => [fmtDay(m.line.date), m.line.description, m.line.amount, m.part.inv.client_name, m.part.inv.invoice_no ?? '', fmtDay(m.part.date), m.how]))
    else if (tab === 'Not in bank yet')
      downloadCsv('recon-not-in-bank', ['Paid on', 'Client', 'Invoice', 'Mode', 'Reference', 'Amount'], result.missing.map((p) => [fmtDay(p.date), p.inv.client_name, p.inv.invoice_no ?? '', refs.modeName(p.mode) ?? '', p.reference ?? '', p.amount]))
    else downloadCsv('recon-queries', ['Date', 'Narration', 'Reference', 'Amount'], result.queries.map((l) => [fmtDay(l.date), l.description, l.reference, l.amount]))
  }

  return (
    <>
      <PageHead
        title="Bank reconciliation"
        subtitle="Upload a bank statement (CSV). Its credits are matched with the payments recorded here: by UTR / reference first, then the same amount within 3 days."
        actions={
          <>
            {result && (
              <button type="button" className="btn btn-outline" onClick={exportCsv}>
                Export CSV
              </button>
            )}
            <label className="btn btn-primary">
              <Upload size={16} /> Upload & match
              <input type="file" accept=".csv,text/csv" hidden onChange={onFile} />
            </label>
          </>
        }
      />
      {error && <div className="alert alert-error">{error}</div>}

      {!result ? (
        <div className="panel">
          <Empty icon={Landmark}>
            {parts ? 'Upload a bank statement CSV (download it from net banking as CSV / Excel → save as CSV) to match it with the payments recorded here.' : 'Loading payments…'}
          </Empty>
        </div>
      ) : (
        <>
          <div className="muted small" style={{ marginBottom: 12 }}>
            {fileName} · {fmtDay(result.from)} – {fmtDay(result.to)} · {lines?.length} credits
          </div>
          <div className="stat-grid">
            <StatCard icon={AlertTriangle} tone="danger" value={money(sum(result.queries))} label="Queries to be resolved" hint={`${result.queries.length} in the bank, not in the CRM`} onClick={() => setTab('Queries to be resolved')} />
            <StatCard icon={CheckCircle2} tone="success" value={money(sum(result.matched.map((m) => m.line)))} label="Matched" hint={`${result.matched.length} credits`} onClick={() => setTab('Matched')} />
            <StatCard icon={Clock} tone="warning" value={money(sum(result.missing))} label="Not in bank yet" hint={`${result.missing.length} recorded, not in this statement`} onClick={() => setTab('Not in bank yet')} />
          </div>

          <div className="panel">
            <div className="panel-bar">
              <div className="tabs">
                {TABS.map((t) => (
                  <button key={t} type="button" className={'tab' + (tab === t ? ' is-active' : '')} onClick={() => setTab(t)}>
                    {t} <span className="muted small">{t === 'Matched' ? result.matched.length : t === 'Not in bank yet' ? result.missing.length : result.queries.length}</span>
                  </button>
                ))}
              </div>
            </div>
            {tab === 'Queries to be resolved' &&
              (result.queries.length === 0 ? (
                <Empty icon={CheckCircle2}>Every credit in the statement matches a payment.</Empty>
              ) : (
                <Paged rows={result.queries}>
                  {(paged) => (
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Narration</th>
                            <th>Reference</th>
                            <th className="num">Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {paged.map((l) => (
                            <tr key={l.id}>
                              <td className="nowrap">{fmtDay(l.date)}</td>
                              <td className="small">{l.description || '—'}</td>
                              <td className="small">{l.reference || '—'}</td>
                              <td className="num nowrap">
                                <b>{money(l.amount)}</b>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Paged>
              ))}
            {tab === 'Matched' &&
              (result.matched.length === 0 ? (
                <Empty icon={Landmark}>Nothing matched yet.</Empty>
              ) : (
                <Paged rows={result.matched.map((m) => ({ ...m, id: m.line.id }))}>
                  {(paged) => (
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Bank date</th>
                            <th>Narration</th>
                            <th>Client</th>
                            <th>Invoice</th>
                            <th>Recorded on</th>
                            <th>Matched by</th>
                            <th className="num">Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {paged.map((m) => (
                            <tr key={m.id}>
                              <td className="nowrap">{fmtDay(m.line.date)}</td>
                              <td className="small">{m.line.description || '—'}</td>
                              <td className="strong">{m.part.inv.client_name}</td>
                              <td className="nowrap">{m.part.inv.invoice_no ?? '—'}</td>
                              <td className="nowrap">{fmtDay(m.part.date)}</td>
                              <td>
                                <span className="badge badge-success">{m.how}</span>
                              </td>
                              <td className="num nowrap">
                                <b>{money(m.line.amount)}</b>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Paged>
              ))}
            {tab === 'Not in bank yet' &&
              (result.missing.length === 0 ? (
                <Empty icon={CheckCircle2}>Every payment recorded in these dates is in the statement.</Empty>
              ) : (
                <Paged rows={result.missing}>
                  {(paged) => (
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Paid on</th>
                            <th>Client</th>
                            <th>Invoice</th>
                            <th>Mode</th>
                            <th>Reference</th>
                            <th className="num">Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {paged.map((p) => (
                            <tr key={p.id}>
                              <td className="nowrap">{fmtDay(p.date)}</td>
                              <td className="strong">{p.inv.client_name}</td>
                              <td className="nowrap">{p.inv.invoice_no ?? '—'}</td>
                              <td>{refs.modeName(p.mode) ?? '—'}</td>
                              <td className="small">{p.reference || '—'}</td>
                              <td className="num nowrap">
                                <b>{money(p.amount)}</b>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Paged>
              ))}
          </div>
        </>
      )}
    </>
  )
}
