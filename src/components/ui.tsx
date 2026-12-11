import { useAiRows } from '@/ai/insights'
// Shared building blocks from the theme kit.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Download, Inbox, Search, type LucideIcon } from 'lucide-react'
import { downloadCsv, mainTable, tableRows } from '@/lib/csv'
import { cn } from '@/lib/cn'
import { Modal } from './Modal'
import { Select } from '@/components/Field'

/**
 * A page's title row. Pages with a list get an Export CSV button: `onExport` for a full export (lists that load page by
 * page), otherwise the list table as shown. Not shown when the page has no list, or has its own Export button.
 */
export function PageHead({ title, subtitle, actions, onExport, noExport }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; onExport?: () => void | Promise<void>; noExport?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [hasList, setHasList] = useState(false)
  const [ownExport, setOwnExport] = useState(false)
  const [busy, setBusy] = useState(false)
  useLayoutEffect(() => {
    if (noExport) return
    const el = ref.current
    const scope = (el?.closest('main') as HTMLElement | null) ?? document.body
    const check = () => {
      setHasList(!!mainTable(el))
      const own = Array.from(el?.querySelectorAll('.page-actions button, .page-actions a') ?? []).some((b) => !b.hasAttribute('data-auto-export') && /export/i.test((b as HTMLElement).innerText))
      setOwnExport(own)
    }
    check()
    // re-check on the next frame after the page changes (no visible delay when a list appears / goes)
    let t = 0
    const mo = new MutationObserver(() => {
      if (t) return
      t = window.requestAnimationFrame(() => {
        t = 0
        check()
      })
    })
    mo.observe(scope, { childList: true, subtree: true })
    return () => {
      mo.disconnect()
      if (t) window.cancelAnimationFrame(t)
    }
  }, [noExport])
  const showExport = !noExport && !ownExport && (!!onExport || hasList)
  const name = typeof title === 'string' ? title : (ref.current?.querySelector('h2')?.textContent ?? 'export')
  async function exportNow() {
    setBusy(true)
    try {
      if (onExport) await onExport()
      else {
        const t = mainTable(ref.current)
        if (t) downloadCsv(tableRows(t), name)
      }
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="row-between page-top" ref={ref}>
      <div className="page-head">
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {(actions || showExport) && (
        <div className="row page-actions">
          {showExport && (
            <button type="button" className="btn btn-outline" data-auto-export disabled={busy} onClick={() => void exportNow()} title={onExport ? 'Download the whole list (all pages, with these filters)' : 'Download this list as shown'}>
              <Download size={15} /> {busy ? 'Exporting…' : 'Export CSV'}
            </button>
          )}
          {actions}
        </div>
      )}
    </div>
  )
}

export type Tone = 'ink' | 'brand' | 'info' | 'warning' | 'success' | 'danger' | 'teal' | 'purple' | 'orange'
const TONES: Record<Tone, [string, string]> = {
  ink: ['var(--ink)', '#fff'],
  brand: ['var(--brand-soft)', 'var(--brand)'],
  info: ['var(--info-soft)', 'var(--info)'],
  warning: ['var(--warning-soft)', 'var(--warning)'],
  success: ['var(--success-soft)', 'var(--success)'],
  danger: ['var(--danger-soft)', 'var(--danger)'],
  teal: ['var(--teal-soft)', 'var(--teal)'],
  purple: ['var(--purple-soft)', 'var(--purple)'],
  orange: ['var(--orange-soft)', 'var(--orange)'],
}

export function StatCard({
  icon: Icon,
  value,
  label,
  hint,
  tone = 'ink',
  onClick,
  className,
  corner,
}: {
  /** extra classes on the card */
  className?: string
  icon: LucideIcon
  value: ReactNode
  label: string
  hint?: string
  tone?: Tone
  /** click: the records behind the number (a pointer cursor) */
  onClick?: () => void
  /** something small in the card's top-right corner (e.g. a "Workflow" button) */
  corner?: ReactNode
}) {
  const [bg, fg] = TONES[tone]
  return (
    <div
      className={[onClick ? 'stat is-clickable' : 'stat', className].filter(Boolean).join(' ')}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      title={onClick ? `See the ${label.toLowerCase()}` : undefined}
      onKeyDown={onClick ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onClick()) : undefined}
    >
      {corner}
      <div className="stat-icon" style={{ background: bg, color: fg }}>
        <Icon size={16} strokeWidth={2} />
      </div>
      <div>
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
        {hint && <div className="stat-hint">{hint}</div>}
      </div>
    </div>
  )
}

export function Tabs({
  tabs,
  value,
  onChange,
  count,
}: {
  tabs: string[]
  value: string
  onChange?: (t: string) => void
  count?: ReactNode
}) {
  return (
    <div className="tabs">
      {tabs.map((t) => (
        <button key={t} type="button" className={cn('tab', value === t && 'is-active')} onClick={() => onChange?.(t)}>
          {t}
        </button>
      ))}
      {count != null && <span className="badge badge-brand">{count}</span>}
    </div>
  )
}

export function SearchInput({
  placeholder = 'Search',
  value,
  onChange,
  width = 240,
}: {
  placeholder?: string
  value: string
  onChange: (v: string) => void
  width?: number
}) {
  return (
    <div className="input-wrap" style={{ width }}>
      <Search size={15} />
      <input
        className="input input-sm"
        type="search"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

export function Empty({ icon: Icon = Inbox, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <div className="empty">
      <Icon size={28} />
      <div>{children}</div>
    </div>
  )
}

export type Column<T> = { key: string; label: string; render: (row: T) => ReactNode; align?: 'right' }

/** Table with the kit's "Showing x–y of n" footer and pager. `bare`: no card around it (inside a .panel). */
export function DataTable<T extends { id: string }>({
  columns,
  rows,
  empty = 'Nothing here yet.',
  pageSize = 20,
  onRowClick,
  bare,
}: {
  columns: Column<T>[]
  rows: T[]
  empty?: ReactNode
  pageSize?: number
  onRowClick?: (row: T) => void
  bare?: boolean
}) {
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(pageSize)
  const pages = Math.max(1, Math.ceil(rows.length / perPage))
  const current = Math.min(page, pages)
  const slice = rows.slice((current - 1) * perPage, current * perPage)
  return (
    <div className={bare ? undefined : 'card'}>
      {rows.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th key={c.key} style={c.align ? { textAlign: c.align } : undefined}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {slice.map((r) => (
                  <tr
                    key={r.id}
                    onClick={onRowClick ? () => onRowClick(r) : undefined}
                    className={onRowClick ? 'is-clickable' : undefined}
                  >
                    {columns.map((c) => (
                      <td key={c.key} style={c.align ? { textAlign: c.align } : undefined}>
                        {c.render(r)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PageFoot
            total={rows.length}
            page={current}
            perPage={perPage}
            onPage={setPage}
            onPerPage={(n) => {
              setPerPage(n)
              setPage(1)
            }}
          />
        </>
      )}
    </div>
  )
}

/** Small centred confirm box ("Ready to leave?"). */
export function ConfirmModal({
  open,
  icon: Icon,
  title,
  message,
  confirmLabel = 'Confirm',
  danger,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean
  icon?: LucideIcon
  title: ReactNode
  message: ReactNode
  confirmLabel?: string
  danger?: boolean
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Modal open={open} onClose={onCancel}>
      {Icon && (
        <div
          className="modal-icon"
          style={danger ? { background: 'var(--danger-soft)', color: 'var(--danger)' } : undefined}
        >
          <Icon size={22} />
        </div>
      )}
      <h3>{title}</h3>
      <p>{message}</p>
      <div className="modal-actions">
        <button type="button" className="btn btn-outline" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className={cn('btn', danger ? 'btn-danger' : 'btn-primary')}
          disabled={busy}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}

/** the page numbers to show: all when few, else first, last and the ones around the current page (… between) */
function pageList(current: number, pages: number): (number | '…')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  const out: (number | '…')[] = [1]
  const from = Math.max(2, current - 1)
  const to = Math.min(pages - 1, current + 1)
  if (from > 2) out.push('…')
  for (let n = from; n <= to; n++) out.push(n)
  if (to < pages - 1) out.push('…')
  out.push(pages)
  return out
}

/** Under a list: "Showing 1–20 of 79", rows per page, and the pages. */
export function PageFoot({
  total,
  page,
  perPage,
  onPage,
  onPerPage,
  sizes = [10, 20, 50, 100, 500, 1000, 5000, 10000],
}: {
  total: number
  page: number
  perPage: number
  onPage: (n: number) => void
  onPerPage: (n: number) => void
  sizes?: number[]
}) {
  const pages = Math.max(1, Math.ceil(total / perPage))
  const current = Math.min(page, pages)
  return (
    <div className="table-foot">
      <span className="page-foot-info">
        Showing {total === 0 ? 0 : (current - 1) * perPage + 1}–{Math.min(current * perPage, total)} of {total}
        <label className="page-size">
          Rows
          <Select className="input input-sm" value={perPage} onChange={(e) => onPerPage(Number(e.target.value))} aria-label="Rows per page">
            {sizes.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </label>
      </span>
      {pages > 1 && (
        <div className="pager">
          <button type="button" onClick={() => onPage(Math.max(1, current - 1))} disabled={current === 1} aria-label="Previous">
            <ChevronLeft size={14} />
          </button>
          {pageList(current, pages).map((n, i) =>
            n === '…' ? (
              <span key={`gap${i}`} className="pager-gap">
                …
              </span>
            ) : (
              <button key={n} type="button" className={n === current ? 'is-active' : ''} onClick={() => onPage(n)}>
                {n}
              </button>
            ),
          )}
          <button type="button" onClick={() => onPage(Math.min(pages, current + 1))} disabled={current === pages} aria-label="Next">
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * The standard list paging: 20 a page, a Rows dropdown and the pages under the list.
 * `children` gets the rows of the current page; back to page 1 when the list's length or `reset` changes.
 */
export function Paged<T>({ rows, reset, children }: { rows: T[]; reset?: unknown; children: (rows: T[]) => ReactNode }) {
  // AI Insights reads the full list, not only this page
  useAiRows(rows)
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(20)
  const key = `${rows.length}|${typeof reset === 'object' ? JSON.stringify(reset) : String(reset ?? '')}`
  const [seen, setSeen] = useState(key)
  if (key !== seen) {
    setSeen(key)
    setPage(1)
  }
  const pages = Math.max(1, Math.ceil(rows.length / perPage))
  const current = Math.min(page, pages)
  return (
    <>
      {children(rows.slice((current - 1) * perPage, current * perPage))}
      <PageFoot
        total={rows.length}
        page={current}
        perPage={perPage}
        onPage={setPage}
        onPerPage={(n) => {
          setPerPage(n)
          setPage(1)
        }}
      />
    </>
  )
}
