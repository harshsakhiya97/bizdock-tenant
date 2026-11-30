/**
 * Column sorting for every list table (`table.table`): click a header to sort by it, again to reverse; an arrow shows
 * which way. Works on the rows already on screen, by what the cells show: amounts / numbers, dates (with times), text.
 *
 * Not for:
 *  - a table or header marked `data-nosort` (e.g. printed invoices, headers that sort on the server — see SortTh)
 *  - empty headers (action columns), and tables whose rows aren't one row per item (a cell spanning columns)
 *
 * The rows stay where React put them in its own list; when React changes the table (new data, a page), the chosen
 * order is put back.
 */
type Dir = 'asc' | 'desc'
type State = { col: number; dir: Dir }

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 }
const DATE_RE = /(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*,?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})\s*(am|pm)?)?/i
const TIME_ONLY_RE = /^(\d{1,2}):(\d{2})\s*(am|pm)?$/i
const NUM_RE = /^[-+]?\s*₹?\s*[-+]?[\d,]*\.?\d+\s*(%|k|l|cr|m)?\b/i

const states = new WeakMap<HTMLTableElement, State>()
const observers = new WeakMap<HTMLTableElement, MutationObserver>()
let busy = false

function cellText(row: HTMLTableRowElement, col: number) {
  return (row.cells[col]?.innerText ?? '').trim()
}

/** a value to sort by: [kind, value] — numbers / dates before text; empty and "—" last */
function keyOf(text: string): [number, number | string] {
  const t = text.replace(/\s+/g, ' ').trim()
  if (!t || t === '—' || t === '-') return [3, '']
  const d = DATE_RE.exec(t)
  if (d) {
    let h = d[4] ? Number(d[4]) : 0
    if (d[6]) h = (h % 12) + (d[6].toLowerCase() === 'pm' ? 12 : 0)
    return [1, new Date(Number(d[3]), MONTHS[d[2].slice(0, 3).toLowerCase()], Number(d[1]), h, d[5] ? Number(d[5]) : 0).getTime()]
  }
  const tm = TIME_ONLY_RE.exec(t)
  if (tm) {
    let h = Number(tm[1])
    if (tm[3]) h = (h % 12) + (tm[3].toLowerCase() === 'pm' ? 12 : 0)
    return [1, h * 60 + Number(tm[2])]
  }
  const n = NUM_RE.exec(t)
  if (n) {
    let v = Number(n[0].replace(/[^\d.+-]/g, ''))
    const unit = (n[1] ?? '').toLowerCase()
    if (unit === 'k') v *= 1e3
    else if (unit === 'l') v *= 1e5
    else if (unit === 'cr') v *= 1e7
    else if (unit === 'm') v *= 1e6
    if (!Number.isNaN(v)) return [0, v]
  }
  return [2, t.toLowerCase()]
}

function sortable(table: HTMLTableElement) {
  if (table.hasAttribute('data-nosort')) return false
  const body = table.tBodies[0]
  if (!body) return false
  // one row per item: no cell spanning columns (detail rows, "Loading…" rows)
  for (const r of Array.from(body.rows)) for (const c of Array.from(r.cells)) if (c.colSpan > 1) return false
  return true
}

function apply(table: HTMLTableElement) {
  const st = states.get(table)
  const body = table.tBodies[0]
  if (!st || !body || !sortable(table)) return
  const rows = Array.from(body.rows)
  const keyed = rows.map((r, i) => ({ r, i, k: keyOf(cellText(r, st.col)) }))
  keyed.sort((a, b) => {
    if (a.k[0] !== b.k[0]) return a.k[0] - b.k[0] // empty always last
    const x = a.k[1]
    const y = b.k[1]
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en-IN', { numeric: true })
    return (st.dir === 'asc' ? c : -c) || a.i - b.i
  })
  if (keyed.every((x, i) => x.r === rows[i])) return
  busy = true
  for (const x of keyed) body.appendChild(x.r)
  busy = false
}

function mark(table: HTMLTableElement) {
  const st = states.get(table)
  const head = table.tHead?.rows[0]
  if (!head) return
  Array.from(head.cells).forEach((th, i) => {
    th.classList.toggle('is-sorted', !!st && st.col === i)
    if (st && st.col === i) th.setAttribute('aria-sort', st.dir === 'asc' ? 'ascending' : 'descending')
    else th.removeAttribute('aria-sort')
    th.dataset.dir = st && st.col === i ? st.dir : ''
  })
}

function watch(table: HTMLTableElement) {
  if (observers.has(table)) return
  let queued = false
  const mo = new MutationObserver(() => {
    if (busy || queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      if (!table.isConnected) {
        mo.disconnect()
        return
      }
      apply(table)
    })
  })
  mo.observe(table, { childList: true, subtree: true, characterData: true })
  observers.set(table, mo)
}

function onClick(e: MouseEvent) {
  const th = (e.target as HTMLElement | null)?.closest?.('th') as HTMLTableCellElement | null
  if (!th || th.closest('tbody')) return
  const table = th.closest('table') as HTMLTableElement | null
  if (!table || !table.classList.contains('table') || th.hasAttribute('data-nosort') || !th.innerText.trim()) return
  // a button / input in the header does its own thing
  if ((e.target as HTMLElement).closest('button, input, select, a, label')) return
  if (!sortable(table)) return
  const col = th.cellIndex
  const cur = states.get(table)
  const dir: Dir = cur && cur.col === col ? (cur.dir === 'asc' ? 'desc' : 'asc') : th.classList.contains('num') ? 'desc' : 'asc'
  states.set(table, { col, dir })
  mark(table)
  apply(table)
  watch(table)
}

let installed = false
export function installTableSort() {
  if (installed || typeof document === 'undefined') return
  installed = true
  document.addEventListener('click', onClick)
}
