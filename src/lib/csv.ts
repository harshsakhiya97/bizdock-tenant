/** RFC-4180-ish CSV: quotes, "" escapes, commas / newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  const t = text.replace(/^﻿/, '')
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q) {
      if (c === '"' && t[i + 1] === '"') ((cell += '"'), i++)
      else if (c === '"') q = false
      else cell += c
    } else if (c === '"') q = true
    else if (c === ',') (row.push(cell), (cell = ''))
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell || row.length) (row.push(cell), rows.push(row))
  return rows.filter((r) => r.some((x) => x.trim()))
}

// ---- downloads: a list table on screen, or rows built in code (UTF-8 with BOM, opens in Excel / Sheets) ----
const esc = (v: unknown) => {
  const s = v == null ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** a "Sr. No." column in front: the heading row gets the label, every row after it 1, 2, 3… */
export const withSrNo = <T>(rows: T[][]): (T | string | number)[][] => rows.map((r, i) => [i === 0 ? 'Sr. No.' : i, ...r])

export function downloadCsv(rows: unknown[][], name: string) {
  const text =
    '﻿' +
    withSrNo(rows)
      .map((r) => r.map(esc).join(','))
      .join('\r\n')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${fileName(name)}-${new Date().toLocaleDateString('en-CA')}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export const fileName = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'export'

/** the text of a cell: its lines joined with " · " (e.g. name · phone) */
const cellText = (c: HTMLTableCellElement) =>
  c.innerText
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
    .join(' · ')

/** the rows of a list table as they're shown (sorted / filtered); columns without a heading (buttons) are left out */
export function tableRows(table: HTMLTableElement): string[][] {
  const head = table.tHead?.rows[0]
  if (!head) return []
  const cols = Array.from(head.cells)
    .map((c, i) => ({ i, name: c.innerText.trim() }))
    .filter((c) => c.name)
  const body = Array.from(table.tBodies).flatMap((b) => Array.from(b.rows))
  const rows = body.filter((r) => !Array.from(r.cells).some((c) => c.colSpan > 1)).map((r) => cols.map((c) => (r.cells[c.i] ? cellText(r.cells[c.i]) : '')))
  return [cols.map((c) => c.name.replace(/\s+/g, ' ')), ...rows]
}

/** the page's main list: the visible list table with the most rows, next to `near` */
export function mainTable(near: HTMLElement | null): HTMLTableElement | null {
  const scope = (near?.closest('main') as HTMLElement | null) ?? document.body
  const tables = Array.from(scope.querySelectorAll<HTMLTableElement>('table.table')).filter((t) => t.offsetParent !== null)
  if (!tables.length) return null
  return tables.reduce((a, b) => ((b.tBodies[0]?.rows.length ?? 0) > (a.tBodies[0]?.rows.length ?? 0) ? b : a))
}

/** a date and time for a CSV cell (e.g. 21 Dec 2026, 11:30 am) */
export const csvTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''

/** the same download, called as in Pride (file name first, rows second); Sr. No. added as everywhere */
export const downloadCsvAs = (filename: string, rows: unknown[][]) => downloadCsv(rows, filename.replace(/\.csv$/i, ''))
