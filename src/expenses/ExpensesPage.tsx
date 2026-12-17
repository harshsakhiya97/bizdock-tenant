import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { ArchiveRestore, ChevronLeft, ChevronRight, Download, Eye, FileUp, Mail, Pencil, Plus, RefreshCw, RotateCcw, Sparkles, Tags, Trash2, Wallet } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { useBusiness } from '@/business/useBusiness'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Hint, Label, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, Empty, PageHead, SearchInput, StatCard } from '@/components/ui'
import { money } from '@/leads/labels'
import { downloadCsv } from '@/lib/csv'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import {
  INVOICE_TYPES,
  addMonths,
  counts,
  fmtDay,
  loadCategories,
  loadExpenses,
  loadMemberNames,
  loadPnl,
  foreignMoney,
  keepMailFiles,
  monthCost,
  monthDiff,
  monthName,
  monthOf,
  monthsOf,
  okInvoiceFile,
  openInvoice,
  periodLabel,
  readInvoiceAi,
  shareOf,
  thisMonth,
  todayIso,
  uploadInvoice,
  type Category,
  type Expense,
  type PnlRow,
} from './api'
import { ExpenseDrawer } from './ExpenseDrawer'
import { EmailInvoicesSection, MailSetupDrawer, loadMailSettings, type MailSettings } from './EmailInvoices'
import '@/styles/expenses.css'

const SECTIONS = [
  { id: 'email', label: 'Email invoices' },
  { id: 'cats', label: 'Category breakdown' },
  { id: 'biz', label: 'Business expenses' },
  { id: 'out', label: 'Outside this business' },
  { id: 'flow', label: 'Total outflow' },
  { id: 'pnl', label: 'Monthly P&L' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']
const PREF = 'expense-tracker-sections'
const COLORS = ['#7c3aed', '#0891b2', '#16a34a', '#f59e0b', '#db2777', '#2563eb', '#dc2626', '#0d9488', '#9333ea', '#ea580c', '#4f46e5', '#65a30d', '#64748b']
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null)

/**
 * Expense Tracker: what the business pays and what each month costs. A payment is entered once (its date and amount);
 * Quarterly / Yearly plans are spread evenly over their months; each expense is split between the businesses by %;
 * Outside this business is kept for reference and cash outflow only. With revenue and ad spend (the owner dashboard's
 * money) it gives each month's net profit and a 12-month P&L.
 */
export function ExpensesPage() {
  const tenant = useTenant()
  const { can, businesses, membership } = useAuth()
  const { selected } = useBusiness()
  const biz = selected?.id ?? null
  const canEdit = can('expenses', 'edit')
  const [rows, setRows] = useState<Expense[] | null>(null)
  const [cats, setCats] = useState<Category[]>([])
  const [names, setNames] = useState<Map<string, string>>(new Map())
  const [pnl, setPnl] = useState<PnlRow[] | null>(null)
  const [pnlError, setPnlError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | undefined>()
  const [month, setMonth] = useState(thisMonth())
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<{ row: Expense | null } | null>(null)
  const [removing, setRemoving] = useState<Expense | null>(null)
  const [busy, setBusy] = useState(false)
  const [panel, setPanel] = useState<'cats' | 'bin' | 'export' | 'mail' | null>(null)
  const [mailSet, setMailSet] = useState<MailSettings | null>(null)
  const [hidden, setHidden] = useState<SectionId[]>(() => {
    try {
      return JSON.parse(window.localStorage.getItem(PREF) ?? '[]') as SectionId[]
    } catch {
      return []
    }
  })
  const [reading, setReading] = useState<string | null>(null)
  const toggle = (id: SectionId) => {
    const next = hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id]
    setHidden(next)
    try {
      window.localStorage.setItem(PREF, JSON.stringify(next))
    } catch {
      // kept for this visit
    }
  }
  const shows = (id: SectionId) => !hidden.includes(id)

  const load = useCallback(() => {
    setError(null)
    Promise.all([loadExpenses(tenant.id), loadCategories(tenant.id), loadMemberNames(tenant.id)])
      .then(([r, c, n]) => {
        setRows(r)
        setCats(c)
        setNames(n)
        // invoices that came by mail: keep our own copy of the file (stays even if the mailbox is removed)
        if (canEdit && r.some((x) => x.invoice_bucket !== 'expense-invoices' && x.invoice_path)) {
          void keepMailFiles(tenant.id, r).then((k) => {
            if (k) loadExpenses(tenant.id).then(setRows).catch(() => undefined)
          })
        }
      })
      .catch((e: Error) => {
        setError(e.message)
        setRows([])
      })
    loadMailSettings(tenant.id)
      .then(setMailSet)
      .catch(() => setMailSet(null))
  }, [tenant.id, canEdit])
  useEffect(load, [load])
  // revenue and ad spend: the last 12 months (to this month, or the picked month if later) and the picked month
  const pnlTo = month > thisMonth() ? month : thisMonth()
  const pnlFrom = month < addMonths(pnlTo, -11) ? month : addMonths(pnlTo, -11)
  useEffect(() => {
    setPnlError(null)
    loadPnl(tenant.id, pnlFrom, pnlTo)
      .then(setPnl)
      .catch((e: Error) => {
        setPnlError(e.message)
        setPnl([])
      })
  }, [tenant.id, pnlFrom, pnlTo])

  const live = useMemo(() => (rows ?? []).filter((r) => !r.deleted_at), [rows])
  const drafts = live.filter((r) => r.is_draft && r.source !== 'email')
  const mailDrafts = live.filter((r) => r.is_draft && r.source === 'email').sort((a, b) => b.spent_on.localeCompare(a.spent_on))
  const bin = (rows ?? []).filter((r) => r.deleted_at)
  /** this month's cost of an expense for the picked business */
  const cost = useCallback((e: Expense, m: string) => monthCost(e, m) * shareOf(e, biz), [biz])
  const inBiz = (e: Expense) => !biz || shareOf(e, biz) > 0
  const expOf = useCallback((m: string) => live.filter(counts).reduce((t, e) => t + cost(e, m), 0), [live, cost])
  const revOf = (m: string) => (pnl ?? []).filter((r) => r.month === m && (!biz || r.bid === biz)).reduce((t, r) => t + r.revenue, 0)
  const adOf = (m: string) => (pnl ?? []).filter((r) => r.month === m && (!biz || r.bid === biz)).reduce((t, r) => t + r.ad_spend, 0)

  const s = q.trim().toLowerCase()
  const match = (e: Expense) => !s || `${e.category} ${e.note ?? ''} ${e.vendor ?? ''} ${e.invoice_no ?? ''}`.toLowerCase().includes(s)
  // business expenses this month: everything whose spread reaches this month, for this business
  const bizRows = live.filter((e) => counts(e) && inBiz(e) && monthCost(e, month) > 0 && match(e)).sort((a, b) => b.spent_on.localeCompare(a.spent_on))
  const outRows = live.filter((e) => !e.is_draft && e.outside && monthOf(e.spent_on) === month && match(e)).sort((a, b) => b.spent_on.localeCompare(a.spent_on))
  // cash: payments made in this month (the full amount, once)
  const paidBiz = live.filter((e) => counts(e) && inBiz(e) && monthOf(e.spent_on) === month)
  const paidOut = outRows
  const exp = expOf(month)
  const expPrev = expOf(addMonths(month, -1))
  const rev = revOf(month)
  const ad = adOf(month)
  const profit = rev - ad - exp
  const byCat = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of live.filter(counts)) {
      const v = cost(e, month)
      if (v) m.set(e.category, (m.get(e.category) ?? 0) + v)
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [live, cost, month])
  const paidBizSum = paidBiz.reduce((t, e) => t + Number(e.amount) * shareOf(e, biz), 0)
  const paidOutSum = paidOut.reduce((t, e) => t + Number(e.amount), 0)
  const months12 = Array.from({ length: 12 }, (_, i) => addMonths(pnlTo, i - 11))

  async function remove() {
    if (!removing) return
    setBusy(true)
    const { error: e } = await db().from('expenses').update({ deleted_at: new Date().toISOString(), deleted_by: membership?.id ?? null }).eq('id', removing.id)
    setBusy(false)
    if (e) setError(e.message)
    else setNotice(`${removing.category} · ${money(removing.amount)} moved to the Recycle bin.`)
    setRemoving(null)
    load()
  }
  async function restore(e: Expense) {
    const { error: err } = await db().from('expenses').update({ deleted_at: null, deleted_by: null, updated_by: membership?.id ?? null }).eq('id', e.id)
    if (err) setError(err.message)
    else setNotice(`${e.category} · ${money(e.amount)} restored.`)
    load()
  }

  /** several invoices at once: each becomes a draft to review (the AI reads it when it can); nothing counts until approved */
  async function bulkUpload(files: File[]) {
    setError(null)
    let ok = 0
    const failed: string[] = []
    for (const f of files) {
      const bad = okInvoiceFile(f)
      if (bad) {
        failed.push(`${f.name}: ${bad}`)
        continue
      }
      const id = crypto.randomUUID()
      try {
        const up = await uploadInvoice(tenant.id, id, f)
        const { error: e } = await db()
          .from('expenses')
          .insert({ id, tenant_id: tenant.id, spent_on: todayIso(), category: 'Other', amount: 0, is_draft: true, invoice_path: up.path, invoice_file_name: up.name, ai_status: 'pending', created_by: membership?.id ?? null })
        if (e) throw new Error(e.message)
        ok++
      } catch (e) {
        failed.push(`${f.name}: ${(e as Error).message}`)
      }
    }
    setNotice(`${ok} invoice${ok === 1 ? '' : 's'} uploaded for review${failed.length ? `; ${failed.length} failed` : ''}.`)
    if (failed.length) setError(failed.join(' · '))
    load()
  }
  async function aiReadAll() {
    const todo = drafts.filter((d) => d.invoice_path && d.ai_status !== 'read')
    for (const d of todo) {
      setReading(d.id)
      try {
        const r = await readInvoiceAi(d.id)
        if (r) await db().from('expenses').update({ ai_status: 'read', ai_data: r, ai_error: null }).eq('id', d.id)
      } catch (e) {
        const msg = (e as Error).message
        await db().from('expenses').update({ ai_status: 'failed', ai_error: msg.slice(0, 300) }).eq('id', d.id)
        if (/not switched on/.test(msg)) {
          setError(msg)
          break
        }
      }
    }
    setReading(null)
    load()
  }

  const row = (e: Expense, outside = false) => {
    const tm = outside ? Number(e.amount) : cost(e, month)
    const n = monthsOf(e.period)
    const k = monthDiff(monthOf(e.spent_on), month) + 1
    const split = Array.isArray(e.splits) && e.splits.length > 1 ? e.splits.map((x) => `${businesses.find((b) => b.id === x.business_id)?.name ?? '—'} ${x.pct}%`).join(', ') : null
    return (
      <tr key={e.id}>
        <td className="nowrap">{fmtDay(e.spent_on)}</td>
        <td>
          <span className="badge badge-muted">{e.category}</span>
        </td>
        <td className="small">
          {e.note || e.vendor || <span className="muted">—</span>}
          {e.note && e.vendor && <span className="muted"> · {e.vendor}</span>}
          {split && <div className="muted">{split}</div>}
        </td>
        <td className="small nowrap">
          {periodLabel(e.period)}
          {(e.repeat || e.repeat_of) && <span className="badge badge-info" style={{ marginLeft: 6 }} title={e.repeat ? 'Repeats by itself' : 'Added by a repeat'}>↻</span>}
          {n > 1 && !outside && <div className="muted">month {k} of {n}</div>}
        </td>
        <td className="num nowrap">
          {money(e.amount)}
          {e.currency && e.currency !== 'INR' && e.foreign_amount != null && <div className="muted small">{foreignMoney(e.foreign_amount, e.currency)}</div>}
        </td>
        <td className="num nowrap">
          <b>{money(Math.round(tm * 100) / 100)}</b>
        </td>
        <td>
          {e.invoice_path ? (
            <button type="button" className="btn btn-ghost btn-icon btn-sm" title={e.invoice_file_name ?? 'View invoice'} aria-label="View invoice" onClick={() => void openInvoice(e.invoice_path!, e.invoice_bucket).catch((x: Error) => setError(x.message))}>
              <Eye size={14} />
            </button>
          ) : (
            <span className="muted small">—</span>
          )}
        </td>
        <td className="small nowrap">
          {e.invoice_no || <span className="muted">—</span>}
          {e.is_gst && <span className="badge badge-info" style={{ marginLeft: 6 }}>GST</span>}
          {e.is_rcm && <span className="badge badge-warning" style={{ marginLeft: 6 }}>RCM</span>}
        </td>
        <td className="small nowrap">{e.invoice_date ? monthName(monthOf(e.invoice_date), true) : <span className="muted">—</span>}</td>
        <td className="small">{e.created_by ? names.get(e.created_by) : '—'}</td>
        {canEdit && (
          <td className="right nowrap">
            <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Edit" aria-label="Edit" onClick={() => setOpen({ row: e })}>
              <Pencil size={14} />
            </button>
            <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" title="Delete" aria-label="Delete" onClick={() => setRemoving(e)}>
              <Trash2 size={14} />
            </button>
          </td>
        )}
      </tr>
    )
  }
  const table = (list: Expense[], outside: boolean, total: number) => (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Category</th>
            <th>Payment for</th>
            <th>Period</th>
            <th className="num">Amount paid</th>
            <th className="num">{outside ? 'Paid this month' : 'This month expense'}</th>
            <th>Invoice</th>
            <th>Invoice no.</th>
            <th>Invoice month</th>
            <th>Added by</th>
            {canEdit && <th />}
          </tr>
        </thead>
        <tbody>
          {list.map((e) => row(e, outside))}
          <tr className="exp-total">
            <td colSpan={5}>
              <b>Total</b>
            </td>
            <td className="num">
              <b>{money(Math.round(total * 100) / 100)}</b>
            </td>
            <td colSpan={canEdit ? 5 : 4} />
          </tr>
        </tbody>
      </table>
    </div>
  )

  // cash outflow by day: every payment this month (business and outside), the actual amount
  const flow = [...paidBiz.map((e) => ({ e, type: 'Business' as const })), ...paidOut.map((e) => ({ e, type: 'Outside' as const }))].sort((a, b) => b.e.spent_on.localeCompare(a.e.spent_on))
  const days = [...new Set(flow.map((x) => x.e.spent_on))]
  const donut = (() => {
    const total = byCat.reduce((t, [, v]) => t + v, 0)
    let a = 0
    return byCat.map(([, v], i) => {
      const start = a
      a += total ? (v / total) * 360 : 0
      return `${COLORS[i % COLORS.length]} ${start}deg ${a}deg`
    })
  })()
  const monthOptions = Array.from({ length: 48 }, (_, i) => addMonths(thisMonth(), 12 - i)).map((m) => ({ value: m, label: monthName(m) }))

  return (
    <>
      <PageHead
        title="Expense Tracker"
        subtitle={`What ${selected ? selected.name : 'the business'} pays, what each month costs, and the profit after revenue and ad spend.`}
        noExport
        actions={
          <>
            <Button variant="outline" onClick={() => setPanel('export')}>
              <Download size={16} /> Export
            </Button>
            {canEdit && (
              <>
                <Button variant="outline" onClick={() => setPanel('cats')}>
                  <Tags size={16} /> Categories
                </Button>
                <Button variant="outline" onClick={() => setPanel('mail')}>
                  <Mail size={16} /> {mailSet ? 'Email invoices' : 'Connect email'}
                </Button>
                <Button variant="outline" onClick={() => setPanel('bin')}>
                  <ArchiveRestore size={16} /> Recycle bin{bin.length ? ` (${bin.length})` : ''}
                </Button>
                <label className="btn btn-outline" style={{ cursor: 'pointer' }}>
                  <FileUp size={16} /> Upload invoices
                  <input
                    type="file"
                    accept={INVOICE_TYPES}
                    multiple
                    hidden
                    onChange={(e) => {
                      const fs = [...(e.target.files ?? [])]
                      e.target.value = ''
                      if (fs.length) void bulkUpload(fs)
                    }}
                  />
                </label>
                <Button onClick={() => setOpen({ row: null })}>
                  <Plus size={16} /> Add expense
                </Button>
              </>
            )}
          </>
        }
      />
      {error && <div className="alert alert-error">{error}</div>}
      <Flash msg={notice} dep={notice} />

      <div className="exp-monthbar">
        <button type="button" className="btn btn-outline btn-icon btn-sm" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}>
          <ChevronLeft size={16} />
        </button>
        <div style={{ width: 200 }}>
          <SearchSelect value={month} onChange={(v) => setMonth(v ?? thisMonth())} options={monthOptions} />
        </div>
        <button type="button" className="btn btn-outline btn-icon btn-sm" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}>
          <ChevronRight size={16} />
        </button>
        {month !== thisMonth() && (
          <button type="button" className="clear-btn" onClick={() => setMonth(thisMonth())}>
            This month
          </button>
        )}
        <span className="muted small" style={{ marginLeft: 'auto' }}>
          {selected ? `${selected.name}: its share of each expense` : 'All businesses'} · revenue and ad spend as on the dashboard
        </span>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={load} title="Refresh" aria-label="Refresh">
          <RefreshCw size={14} />
        </button>
      </div>

      {!rows ? (
        <div className="empty">Loading…</div>
      ) : (
        <>
          <div className="stat-grid">
            <StatCard icon={Wallet} tone="success" value={pnl ? money(rev) : '…'} label="Revenue" hint={monthName(month, true)} />
            <StatCard icon={Wallet} tone="purple" value={pnl ? money(ad) : '…'} label="Ad spend" hint="Meta + Google, with GST" />
            <StatCard icon={Wallet} tone="warning" value={money(Math.round(exp))} label="Business expenses" hint={`${bizRows.length} ${bizRows.length === 1 ? 'entry' : 'entries'} this month`} />
            <StatCard icon={Wallet} tone={profit >= 0 ? 'success' : 'danger'} value={pnl ? money(Math.round(profit)) : '…'} label="Net profit" hint="Revenue − ad spend − expenses" />
            <StatCard icon={Wallet} tone="info" value={pct(profit, rev) == null ? 'N/A' : `${pct(profit, rev)}%`} label="Profit margin" hint="Net profit ÷ revenue" />
            <StatCard icon={Wallet} tone="ink" value={money(Math.round(expPrev))} label="Previous month expenses" hint={monthName(addMonths(month, -1), true)} />
            <StatCard
              icon={Wallet}
              tone={exp > expPrev ? 'danger' : 'success'}
              value={pct(exp - expPrev, expPrev) == null ? 'N/A' : `${(pct(exp - expPrev, expPrev) ?? 0) > 0 ? '+' : ''}${pct(exp - expPrev, expPrev)}%`}
              label="Expense change"
              hint="vs the month before"
            />
          </div>
          {pnlError && <div className="alert alert-error">Revenue / ad spend: {pnlError}</div>}

          {shows('email') && (
            <EmailInvoicesSection
              rows={mailDrafts}
              all={rows ?? []}
              settings={mailSet}
              canEdit={canEdit}
              onReview={(d) => setOpen({ row: d })}
              onRemove={setRemoving}
              onSetup={() => setPanel('mail')}
              onError={setError}
            />
          )}

          {!!drafts.length && (
            <section className="panel">
              <div className="panel-head">
                <h3>Invoices to review · {drafts.length}</h3>
                {canEdit && (
                  <Button size="sm" variant="outline" onClick={() => void aiReadAll()} disabled={!!reading}>
                    <Sparkles size={14} /> {reading ? 'Reading…' : `AI read invoices (${drafts.filter((d) => d.ai_status !== 'read').length} pending)`}
                  </Button>
                )}
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>File</th>
                      <th>AI read</th>
                      <th>Uploaded</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {drafts.map((d) => (
                      <tr key={d.id}>
                        <td className="small">
                          {d.invoice_path ? (
                            <button type="button" className="link-btn" onClick={() => void openInvoice(d.invoice_path!, d.invoice_bucket).catch((x: Error) => setError(x.message))}>
                              {d.invoice_file_name || 'Invoice'}
                            </button>
                          ) : (
                            <span>
                              ↻ {d.category} · {money(d.amount)} <span className="muted">(repeat of {fmtDay(d.spent_on)}, add the invoice)</span>
                            </span>
                          )}
                        </td>
                        <td className="small">
                          {reading === d.id
                            ? 'Reading…'
                            : d.ai_status === 'read' && d.ai_data
                              ? [d.ai_data.vendor, d.ai_data.invoice_no, d.ai_data.total != null ? money(d.ai_data.total) : null, d.ai_data.confidence && `${d.ai_data.confidence} confidence`].filter(Boolean).join(' · ')
                              : d.ai_status === 'failed'
                                ? <span className="danger-text">{d.ai_error || 'Could not read'}</span>
                                : <span className="muted">Not read yet</span>}
                        </td>
                        <td className="small nowrap">{fmtDay(d.created_at.slice(0, 10))}</td>
                        <td className="right nowrap">
                          {canEdit && (
                            <>
                              <Button size="sm" onClick={() => setOpen({ row: d })}>
                                Review
                              </Button>
                              <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" title="Delete" aria-label="Delete" onClick={() => setRemoving(d)}>
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Hint>Uploaded invoices count nowhere until they are reviewed and approved.</Hint>
            </section>
          )}

          <div className="exp-sections">
            <span className="muted small">Sections:</span>
            {SECTIONS.map((x) => (
              <button key={x.id} type="button" className={`exp-chip${shows(x.id) ? ' is-on' : ''}`} onClick={() => toggle(x.id)}>
                {x.label}
              </button>
            ))}
            {!!hidden.length && (
              <button
                type="button"
                className="clear-btn"
                onClick={() => {
                  setHidden([])
                  try {
                    window.localStorage.removeItem(PREF)
                  } catch {
                    // ok
                  }
                }}
              >
                Reset sections
              </button>
            )}
            <div style={{ marginLeft: 'auto' }}>
              <SearchInput placeholder="Search category, vendor, invoice no." value={q} onChange={setQ} width={260} />
            </div>
          </div>

          {shows('cats') && (
            <section className="panel">
              <div className="panel-head">
                <h3>Category breakdown · {monthName(month)}</h3>
                <span className="muted small">this month’s business expenses (spread plans counted by month)</span>
              </div>
              {!byCat.length ? (
                <Empty icon={Tags}>No business expenses this month.</Empty>
              ) : (
                <div className="exp-cats">
                  <div className="exp-donut" style={{ background: `conic-gradient(${donut.join(', ')})` }}>
                    <div>
                      <b>{money(Math.round(exp))}</b>
                      <small>{byCat.length} categories</small>
                    </div>
                  </div>
                  <div className="exp-cat-list">
                    {byCat.map(([c, v], i) => (
                      <div key={c} className="exp-cat-row">
                        <span>
                          <i style={{ background: COLORS[i % COLORS.length] }} /> {c}
                        </span>
                        <div className="kra-bar">
                          <div style={{ width: `${pct(v, exp) ?? 0}%`, background: COLORS[i % COLORS.length] }} />
                        </div>
                        <b>{money(Math.round(v))}</b>
                        <span className="muted small">{pct(v, exp)}%</span>
                      </div>
                    ))}
                    <div className="exp-cat-row exp-total">
                      <span>
                        <b>Total</b>
                      </span>
                      <span />
                      <b>{money(Math.round(exp))}</b>
                      <span className="muted small">100%</span>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {shows('biz') && (
            <section className="panel">
              <div className="panel-head">
                <h3>Business expenses · {monthName(month)}</h3>
                <span className="muted small">paid this month, and plans paid earlier that cover this month</span>
              </div>
              {!bizRows.length ? <Empty icon={Wallet}>No business expenses this month{s ? ' for this search' : ''}.</Empty> : table(bizRows, false, bizRows.reduce((t, e) => t + cost(e, month), 0))}
            </section>
          )}

          {shows('out') && (
            <section className="panel">
              <div className="panel-head">
                <h3>Outside this business · {monthName(month)}</h3>
                <span className="muted small">for reference: not in the expenses, the categories or the profit</span>
              </div>
              {!outRows.length ? <Empty icon={Wallet}>Nothing outside this business this month.</Empty> : table(outRows, true, paidOutSum)}
            </section>
          )}

          {shows('flow') && (
            <section className="panel">
              <div className="panel-head">
                <h3>Total outflow · {monthName(month)}</h3>
                <span className="muted small">money actually paid this month (a yearly plan counts once, in the month it was paid)</span>
              </div>
              <div className="stat-grid" style={{ padding: '0 16px' }}>
                <StatCard icon={Wallet} tone="warning" value={money(Math.round(paidBizSum))} label="Business payments" hint={`${paidBiz.length} paid`} />
                <StatCard icon={Wallet} tone="ink" value={money(Math.round(paidOutSum))} label="Outside payments" hint={`${paidOut.length} paid`} />
                <StatCard icon={Wallet} tone="danger" value={money(Math.round(paidBizSum + paidOutSum))} label="Total expense outflow" hint="Business + outside" />
                <StatCard icon={Wallet} tone="purple" value={pnl ? money(Math.round(ad)) : '…'} label="Ad spend (separate)" hint="Tracked from the ad accounts, not an expense" />
              </div>
              {!flow.length ? (
                <Empty icon={Wallet}>No payments this month.</Empty>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Payment date</th>
                        <th>Type</th>
                        <th>Category</th>
                        <th>Payment for</th>
                        <th>Period</th>
                        <th className="num">Actual amount paid</th>
                        <th className="num">This month expense</th>
                      </tr>
                    </thead>
                    <tbody>
                      {days.map((d) => {
                        const list = flow.filter((x) => x.e.spent_on === d)
                        return (
                          <Fragment key={d}>
                            {list.map(({ e, type }) => (
                              <tr key={e.id}>
                                <td className="nowrap">{fmtDay(d)}</td>
                                <td>
                                  <span className={`badge ${type === 'Business' ? 'badge-brand' : 'badge-muted'}`}>{type}</span>
                                </td>
                                <td className="small">{e.category}</td>
                                <td className="small">{e.note || e.vendor || '—'}</td>
                                <td className="small">{periodLabel(e.period)}</td>
                                <td className="num">{money(type === 'Business' ? Math.round(Number(e.amount) * shareOf(e, biz) * 100) / 100 : e.amount)}</td>
                                <td className="num muted">{type === 'Business' ? money(Math.round(cost(e, month) * 100) / 100) : '—'}</td>
                              </tr>
                            ))}
                            <tr className="exp-subtotal">
                              <td colSpan={5} className="small">
                                {fmtDay(d)} total
                              </td>
                              <td className="num">
                                <b>{money(Math.round(list.reduce((t, x) => t + (x.type === 'Business' ? Number(x.e.amount) * shareOf(x.e, biz) : Number(x.e.amount)), 0) * 100) / 100)}</b>
                              </td>
                              <td />
                            </tr>
                          </Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {shows('pnl') && (
            <section className="panel">
              <div className="panel-head">
                <h3>Monthly profit &amp; loss · last 12 months</h3>
                <span className="muted small">click a month to open it</span>
              </div>
              {!pnl ? (
                <div className="empty">Loading…</div>
              ) : (
                (() => {
                  const list = months12.map((m) => {
                    const r = revOf(m)
                    const a = adOf(m)
                    const e = expOf(m)
                    return { m, r, a, e, p: r - a - e }
                  })
                  const tot = list.reduce((t, x) => ({ r: t.r + x.r, a: t.a + x.a, e: t.e + x.e, p: t.p + x.p }), { r: 0, a: 0, e: 0, p: 0 })
                  const max = Math.max(1, ...list.map((x) => Math.max(x.r, x.a + x.e)))
                  return (
                    <>
                      <div className="exp-chart">
                        {list.map((x) => (
                          <button key={x.m} type="button" className={`exp-chart-col${x.m === month ? ' is-on' : ''}`} onClick={() => setMonth(x.m)} title={`${monthName(x.m)}\nRevenue ${money(Math.round(x.r))}\nAd spend + expenses ${money(Math.round(x.a + x.e))}\nProfit ${money(Math.round(x.p))}`}>
                            <div className="exp-chart-bars">
                              <i className="is-rev" style={{ height: `${(x.r / max) * 100}%` }} />
                              <i className="is-cost" style={{ height: `${((x.a + x.e) / max) * 100}%` }} />
                            </div>
                            <span className={x.p >= 0 ? 'success-text' : 'danger-text'}>{x.p >= 0 ? '+' : '−'}</span>
                            <small>{monthName(x.m, true).split(' ')[0]}</small>
                          </button>
                        ))}
                      </div>
                      <div className="mg-legend" style={{ padding: '0 16px' }}>
                        <span>
                          <i style={{ background: '#16a34a' }} /> Revenue
                        </span>
                        <span>
                          <i style={{ background: '#f59e0b' }} /> Ad spend + expenses
                        </span>
                      </div>
                      <div className="table-wrap">
                        <table className="table">
                          <thead>
                            <tr>
                              <th>Month</th>
                              <th className="num">Revenue</th>
                              <th className="num">Ad spend</th>
                              <th className="num">Business expenses</th>
                              <th className="num">Net profit</th>
                              <th className="num">Margin</th>
                              <th />
                            </tr>
                          </thead>
                          <tbody>
                            {list.map((x) => (
                              <tr key={x.m} className={x.m === month ? 'is-active' : undefined}>
                                <td className="nowrap">{monthName(x.m)}</td>
                                <td className="num">{money(Math.round(x.r))}</td>
                                <td className="num">{money(Math.round(x.a))}</td>
                                <td className="num">{money(Math.round(x.e))}</td>
                                <td className={`num ${x.p >= 0 ? 'success-text' : 'danger-text'}`}>
                                  <b>{money(Math.round(x.p))}</b>
                                </td>
                                <td className="num">{pct(x.p, x.r) == null ? 'N/A' : `${pct(x.p, x.r)}%`}</td>
                                <td className="right">
                                  <button type="button" className="link-btn small" onClick={() => setMonth(x.m)}>
                                    Open
                                  </button>
                                </td>
                              </tr>
                            ))}
                            <tr className="exp-total">
                              <td>
                                <b>12 months</b>
                              </td>
                              <td className="num">
                                <b>{money(Math.round(tot.r))}</b>
                              </td>
                              <td className="num">
                                <b>{money(Math.round(tot.a))}</b>
                              </td>
                              <td className="num">
                                <b>{money(Math.round(tot.e))}</b>
                              </td>
                              <td className={`num ${tot.p >= 0 ? 'success-text' : 'danger-text'}`}>
                                <b>{money(Math.round(tot.p))}</b>
                              </td>
                              <td className="num">
                                <b>{pct(tot.p, tot.r) == null ? 'N/A' : `${pct(tot.p, tot.r)}%`}</b>
                              </td>
                              <td />
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </>
                  )
                })()
              )}
            </section>
          )}
        </>
      )}

      {open && (
        <ExpenseDrawer
          row={open.row}
          categories={cats}
          all={rows ?? []}
          defaultBusinessId={biz}
          memberId={membership?.id}
          onClose={() => setOpen(null)}
          onSaved={(m) => {
            setOpen(null)
            setNotice(m)
            load()
          }}
        />
      )}
      {panel === 'mail' && (
        <MailSetupDrawer
          onClose={() => setPanel(null)}
          onChanged={(msg) => {
            if (msg) {
              setNotice(msg)
              setPanel(null)
            }
            load()
          }}
        />
      )}
      {panel === 'cats' && <CategoriesDrawer cats={cats} onClose={() => setPanel(null)} onChanged={load} />}
      {panel === 'bin' && (
        <Drawer open width={720} onClose={() => setPanel(null)} title={`Recycle bin · ${bin.length}`} footer={<Button variant="outline" onClick={() => setPanel(null)}>Close</Button>}>
          {!bin.length ? (
            <Empty icon={ArchiveRestore}>Nothing deleted.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Payment for</th>
                    <th className="num">Amount</th>
                    <th>Deleted</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {bin.map((e) => (
                    <tr key={e.id}>
                      <td className="nowrap">{fmtDay(e.spent_on)}</td>
                      <td className="small">{e.category}</td>
                      <td className="small">{e.note || e.vendor || e.invoice_file_name || '—'}</td>
                      <td className="num">{money(e.amount)}</td>
                      <td className="small nowrap">{fmtDay(e.deleted_at!.slice(0, 10))}</td>
                      <td className="right">
                        <Button size="sm" variant="outline" onClick={() => void restore(e)}>
                          <RotateCcw size={13} /> Restore
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Drawer>
      )}
      {panel === 'export' && (
        <ExportDrawer
          rows={live.filter((e) => !e.is_draft)}
          month={month}
          biz={biz}
          bizName={(id) => businesses.find((b) => b.id === id)?.name ?? '—'}
          names={names}
          pnl={(m) => ({ r: revOf(m), a: adOf(m), e: expOf(m) })}
          loadPnlFor={async (from, to) => {
            const p = await loadPnl(tenant.id, from, to)
            return (m: string) => {
              const xs = p.filter((r) => r.month === m && (!biz || r.bid === biz))
              return { r: xs.reduce((t, r) => t + r.revenue, 0), a: xs.reduce((t, r) => t + r.ad_spend, 0), e: expOf(m) }
            }
          }}
          onClose={() => setPanel(null)}
        />
      )}
      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        busy={busy}
        title="Delete this expense?"
        message={removing ? `${removing.category} · ${money(removing.amount)} on ${fmtDay(removing.spent_on)} goes to the Recycle bin (you can restore it).` : ''}
        confirmLabel="Delete"
        onConfirm={() => void remove()}
        onCancel={() => setRemoving(null)}
      />
    </>
  )
}

/** add, rename, switch off categories (old expenses keep theirs) */
function CategoriesDrawer({ cats, onClose, onChanged }: { cats: Category[]; onClose: () => void; onChanged: () => void }) {
  const tenant = useTenant()
  const [name, setName] = useState('')
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error: e } = await p
    if (e) setError(/duplicate|unique/i.test(e.message) ? 'That category is already there.' : e.message)
    else {
      setError(null)
      onChanged()
    }
    return !e
  }
  return (
    <Drawer open onClose={onClose} title="Expense categories" footer={<Button variant="outline" onClick={onClose}>Close</Button>}>
      {error && <p className="err-text">{error}</p>}
      <div className="row" style={{ gap: 8, marginBottom: 14 }}>
        <div style={{ flex: 1 }}>
          <Label htmlFor="cat-new">New category</Label>
          <TextInput id="cat-new" value={name} placeholder="e.g. Courier" onChange={(e) => setName(e.target.value)} />
        </div>
        <Button
          style={{ alignSelf: 'end' }}
          disabled={!name.trim()}
          onClick={async () => {
            if (await run(db().from('expense_categories').insert({ tenant_id: tenant.id, name: name.trim(), sort_order: cats.length + 1 }))) setName('')
          }}
        >
          <Plus size={14} /> Add
        </Button>
      </div>
      <div className="table-wrap">
        <table className="table">
          <tbody>
            {cats.map((c) => (
              <tr key={c.id}>
                <td>
                  {edit?.id === c.id ? (
                    <TextInput value={edit.name} onChange={(e) => setEdit({ id: c.id, name: e.target.value })} aria-label="Category name" />
                  ) : (
                    <span className={c.is_active ? undefined : 'muted'}>
                      {c.name}
                      {!c.is_active && ' (off)'}
                    </span>
                  )}
                </td>
                <td className="right nowrap">
                  {edit?.id === c.id ? (
                    <Button
                      size="sm"
                      onClick={async () => {
                        if (edit.name.trim() && (await run(db().from('expense_categories').update({ name: edit.name.trim() }).eq('id', c.id)))) setEdit(null)
                      }}
                    >
                      Save
                    </Button>
                  ) : (
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Rename" aria-label="Rename" onClick={() => setEdit({ id: c.id, name: c.name })}>
                      <Pencil size={14} />
                    </button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => void run(db().from('expense_categories').update({ is_active: !c.is_active }).eq('id', c.id))}>
                    {c.is_active ? 'Switch off' : 'Switch on'}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Hint>Renaming changes the name for new expenses; saved expenses keep the name they were saved with. A switched-off category is not offered any more.</Hint>
    </Drawer>
  )
}

/** CSV: business only, outside only, combined, category-wise or the monthly P&L, From / To month */
function ExportDrawer({
  rows,
  month,
  biz,
  bizName,
  names,
  pnl,
  loadPnlFor,
  onClose,
}: {
  rows: Expense[]
  month: string
  biz: string | null
  bizName: (id: string) => string
  names: Map<string, string>
  pnl: (m: string) => { r: number; a: number; e: number }
  loadPnlFor: (from: string, to: string) => Promise<(m: string) => { r: number; a: number; e: number }>
  onClose: () => void
}) {
  const [from, setFrom] = useState(month)
  const [to, setTo] = useState(month)
  const [kind, setKind] = useState('combined')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const opts = Array.from({ length: 48 }, (_, i) => addMonths(thisMonth(), 12 - i)).map((m) => ({ value: m, label: monthName(m) }))
  const months = from <= to ? Array.from({ length: monthDiff(from, to) + 1 }, (_, i) => addMonths(from, i)) : []

  async function go() {
    if (!months.length) return setError('From month must be before To month.')
    setBusy(true)
    setError(null)
    try {
      const head = ['Month', 'Payment date', 'Type', 'Category', 'Payment for', 'Vendor', 'Period', 'Amount paid (actual)', 'This month expense (allocated)', 'Business split', 'Invoice no.', 'Invoice date', 'GST bill', 'Supplier GSTIN', 'Taxable', 'IGST', 'CGST', 'SGST', 'Cess', 'Invoice total', 'Added by']
      const line = (m: string, e: Expense) => [
        monthName(m),
        e.spent_on,
        e.outside ? 'Outside' : 'Business',
        e.category,
        e.note ?? '',
        e.vendor ?? '',
        periodLabel(e.period),
        monthOf(e.spent_on) === m ? Number(e.amount) * (e.outside ? 1 : shareOf(e, biz)) : 0,
        e.outside ? '' : Math.round(monthCost(e, m) * shareOf(e, biz) * 100) / 100,
        e.outside ? '' : (Array.isArray(e.splits) && e.splits.length ? e.splits.map((x) => `${bizName(x.business_id)} ${x.pct}%`).join('; ') : e.business_id ? `${bizName(e.business_id)} 100%` : ''),
        e.invoice_no ?? '',
        e.invoice_date ?? '',
        e.is_gst ? 'Yes' : 'No',
        e.supplier_gstin ?? '',
        e.taxable_value ?? '',
        e.igst ?? '',
        e.cgst ?? '',
        e.sgst ?? '',
        e.cess ?? '',
        e.invoice_total ?? '',
        e.created_by ? (names.get(e.created_by) ?? '') : '',
      ]
      const tag = from === to ? from : `${from}_to_${to}`
      if (kind === 'pnl') {
        const get = await loadPnlFor(from, to)
        const out: unknown[][] = [['Month', 'Revenue', 'Ad spend', 'Business expenses', 'Net profit', 'Margin %']]
        for (const m of months) {
          const x = get(m)
          const p = x.r - x.a - x.e
          out.push([monthName(m), Math.round(x.r), Math.round(x.a), Math.round(x.e), Math.round(p), pct(p, x.r) ?? 'N/A'])
        }
        downloadCsv(out, `pnl_${tag}`)
      } else if (kind === 'category') {
        const out: unknown[][] = [['Month', 'Category', 'Expense (allocated)', 'Share %']]
        for (const m of months) {
          const map = new Map<string, number>()
          for (const e of rows.filter(counts)) {
            const v = monthCost(e, m) * shareOf(e, biz)
            if (v) map.set(e.category, (map.get(e.category) ?? 0) + v)
          }
          const tot = [...map.values()].reduce((a, b) => a + b, 0)
          for (const [c, v] of [...map.entries()].sort((a, b) => b[1] - a[1])) out.push([monthName(m), c, Math.round(v * 100) / 100, pct(v, tot)])
        }
        downloadCsv(out, `expense_categories_${tag}`)
      } else {
        const out: unknown[][] = [head]
        for (const m of months) {
          for (const e of rows) {
            const isBiz = counts(e) && (!biz || shareOf(e, biz) > 0) && monthCost(e, m) > 0
            const isOut = e.outside && monthOf(e.spent_on) === m
            if ((kind === 'business' || kind === 'combined') && isBiz) out.push(line(m, e))
            if ((kind === 'outside' || kind === 'combined') && isOut) out.push(line(m, e))
          }
        }
        downloadCsv(out, `expenses_${kind}_${tag}`)
      }
      void pnl
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }
  return (
    <Drawer
      open
      onClose={onClose}
      title="Export expenses"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={() => void go()} disabled={busy}>
              <Download size={14} /> {busy ? 'Preparing…' : 'Download CSV'}
            </Button>
          </div>
        </>
      }
    >
      <div className="form-grid">
        <div className="span-2">
          <Label htmlFor="exp-kind">Report</Label>
          <SearchSelect
            id="exp-kind"
            value={kind}
            onChange={(v) => setKind(v ?? 'combined')}
            options={[
              { value: 'business', label: 'Business expenses only' },
              { value: 'outside', label: 'Outside this business only' },
              { value: 'combined', label: 'Combined (business + outside)' },
              { value: 'category', label: 'Category-wise' },
              { value: 'pnl', label: 'Monthly P&L' },
            ]}
          />
        </div>
        <div>
          <Label htmlFor="exp-from">From month</Label>
          <SearchSelect id="exp-from" value={from} onChange={(v) => setFrom(v ?? month)} options={opts} />
        </div>
        <div>
          <Label htmlFor="exp-to">To month</Label>
          <SearchSelect id="exp-to" value={to} onChange={(v) => setTo(v ?? month)} options={opts} />
        </div>
      </div>
      <Hint>Each row shows the actual amount paid (in the month it was paid) and the allocated expense for that month separately. With a business picked at the top, its share is used.</Hint>
    </Drawer>
  )
}
