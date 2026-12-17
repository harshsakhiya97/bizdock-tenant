import { readXlsx, type Cell, type Sheet } from './xlsx'

/** one supplier document from GSTR-2B (B2B invoice, or a B2B credit / debit note), as the database takes it */
export type Gstr2bRow = {
  supplier_gstin: string
  supplier_name: string | null
  doc_type: 'Invoice' | 'Credit Note' | 'Debit Note'
  invoice_no: string
  invoice_date: string | null
  invoice_type: string | null
  invoice_value: number | null
  place_of_supply: string | null
  reverse_charge: string | null
  taxable: number | null
  igst: number | null
  cgst: number | null
  sgst: number | null
  cess: number | null
  itc_available: string | null
  itc_reason: string | null
  return_period: string | null
  raw: Record<string, Cell>
}
export type Parsed = { rows: Gstr2bRow[]; recipient: string | null; period: string | null; sheets: string[]; skipped: string[] }

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
const clean = (v: Cell) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim())
const money = (v: Cell) => {
  if (v == null || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,₹\s]/g, ''))
  return Number.isFinite(n) ? n : null
}
/** dd-mm-yyyy / dd/mm/yyyy / yyyy-mm-dd / an Excel day number → yyyy-mm-dd */
function date(v: Cell): string | null {
  if (v == null || v === '') return null
  if (typeof v === 'number') {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000)
    return d.toISOString().slice(0, 10)
  }
  const s = String(v).trim()
  let m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  const months: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' }
  m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*[-\s](\d{4})/)
  if (m && months[m[2].toLowerCase()]) return `${m[3]}-${months[m[2].toLowerCase()]}-${m[1].padStart(2, '0')}`
  return null
}

type Field = keyof Omit<Gstr2bRow, 'raw' | 'doc_type'> | 'note_type'
/** a column's heading (its header rows joined) → our field */
const RULES: [Field, RegExp][] = [
  ['supplier_gstin', /gstin of supplier|supplier gstin|^gstin/],
  ['supplier_name', /trade|legal name/],
  ['invoice_no', /(invoice|note|document) (number|no)/],
  ['note_type', /note type/],
  ['invoice_type', /(invoice type|note supply type|supply type)/],
  ['invoice_date', /(invoice|note|document) date/],
  ['invoice_value', /(invoice|note|document) value/],
  ['place_of_supply', /place of supply/],
  ['reverse_charge', /reverse charge/],
  ['taxable', /taxable value/],
  ['igst', /integrated tax/],
  ['cgst', /central tax/],
  ['sgst', /state.*tax|ut tax/],
  ['cess', /cess/],
  ['return_period', /gstr-1.*period|iff.*period|^.*\bperiod\b/],
  ['itc_available', /itc availability/],
  ['itc_reason', /reason/],
]

/** B2B and B2B-CDNR sheets of a GSTR-2B Excel (amendment sheets are listed as skipped) */
function parseSheet(s: Sheet, cdn: boolean): Gstr2bRow[] {
  // the first data row: a supplier GSTIN in some column; its headings are the 1–3 rows above
  const first = s.rows.findIndex((r) => r.some((c) => GSTIN.test(clean(c).toUpperCase())))
  if (first < 0) return []
  const gcol = s.rows[first].findIndex((c) => GSTIN.test(clean(c).toUpperCase()))
  const width = Math.max(...s.rows.slice(Math.max(0, first - 3), first + 5).map((r) => r.length))
  const head: string[] = Array.from({ length: width }, (_, i) =>
    [first - 3, first - 2, first - 1]
      .filter((x) => x >= 0)
      .map((x) => clean(s.rows[x]?.[i] ?? null))
      .filter(Boolean)
      .join(' ')
      .toLowerCase(),
  )
  // a merged group heading (e.g. "Invoice details") spreads to its right
  const col = new Map<Field, number>()
  head.forEach((h, i) => {
    const own = [first - 1, first - 2].map((x) => (x >= 0 ? clean(s.rows[x]?.[i] ?? null).toLowerCase() : '')).find(Boolean) ?? h
    for (const [f, re] of RULES) if (!col.has(f) && (re.test(own) || re.test(h))) col.set(f, i)
  })
  if (!col.has('supplier_gstin')) col.set('supplier_gstin', gcol)
  const get = (r: Cell[], f: Field) => (col.has(f) ? r[col.get(f)!] ?? null : null)
  const out: Gstr2bRow[] = []
  for (const r of s.rows.slice(first)) {
    const g = clean(get(r, 'supplier_gstin')).toUpperCase()
    if (!GSTIN.test(g)) continue
    const no = clean(get(r, 'invoice_no'))
    if (!no) continue
    const nt = clean(get(r, 'note_type')).toLowerCase()
    const raw: Record<string, Cell> = {}
    head.forEach((h, i) => {
      if (h && r[i] != null && r[i] !== '') raw[h] = r[i]
    })
    out.push({
      supplier_gstin: g,
      supplier_name: clean(get(r, 'supplier_name')) || null,
      doc_type: cdn ? (nt.startsWith('d') ? 'Debit Note' : 'Credit Note') : 'Invoice',
      invoice_no: no,
      invoice_date: date(get(r, 'invoice_date')),
      invoice_type: clean(get(r, 'invoice_type')) || null,
      invoice_value: money(get(r, 'invoice_value')),
      place_of_supply: clean(get(r, 'place_of_supply')) || null,
      reverse_charge: clean(get(r, 'reverse_charge')) || null,
      taxable: money(get(r, 'taxable')),
      igst: money(get(r, 'igst')),
      cgst: money(get(r, 'cgst')),
      sgst: money(get(r, 'sgst')),
      cess: money(get(r, 'cess')),
      itc_available: clean(get(r, 'itc_available')) || null,
      itc_reason: clean(get(r, 'itc_reason')) || null,
      return_period: clean(get(r, 'return_period')) || null,
      raw,
    })
  }
  return out
}

/** a GSTR-2B Excel (from the GST portal) → its invoices and notes, the recipient GSTIN and the return period */
export async function parseGstr2b(file: File): Promise<Parsed> {
  const sheets = await readXlsx(file)
  const rows: Gstr2bRow[] = []
  const used: string[] = []
  const skipped: string[] = []
  for (const s of sheets) {
    const n = s.name.toUpperCase().replace(/\s+/g, '')
    const b2b = n === 'B2B' || n === 'B2B(ITCAVAILABLE)' || /^B2B$/.test(n)
    const cdn = n === 'B2B-CDNR' || n === 'B2BCDNR'
    if (b2b || cdn) {
      const got = parseSheet(s, cdn)
      rows.push(...got)
      used.push(`${s.name} (${got.length})`)
    } else if (/^B2B|^ECO|^IMPG|^ISD/.test(n)) skipped.push(s.name)
  }
  // a single-sheet download (or other names): any sheet with supplier GSTINs
  if (!rows.length) {
    for (const s of sheets) {
      const got = parseSheet(s, /CDN|NOTE/i.test(s.name))
      if (got.length) {
        rows.push(...got)
        used.push(`${s.name} (${got.length})`)
      }
    }
  }
  // the recipient's own GSTIN and the period, from the "Read me" sheet
  let recipient: string | null = null
  let period: string | null = null
  const readMe = sheets.find((s) => /read ?me/i.test(s.name)) ?? sheets[0]
  for (const r of readMe?.rows ?? []) {
    const cells = r.map(clean)
    const gi = cells.findIndex((c) => /^gstin$/i.test(c) || /^gstin of/i.test(c))
    if (gi >= 0 && !recipient) recipient = cells.slice(gi + 1).find((c) => GSTIN.test(c.toUpperCase()))?.toUpperCase() ?? null
    const fi = cells.findIndex((c) => /financial year|tax period|return period/i.test(c))
    if (fi >= 0 && !period) period = cells.slice(fi + 1).find(Boolean) ?? null
  }
  return { rows, recipient, period, sheets: used, skipped }
}

/** the Indian financial year (April–March) of a date: "2025-26" */
export const fyOf = (d: string | null) => {
  if (!d) return null
  const y = Number(d.slice(0, 4))
  const m = Number(d.slice(5, 7))
  const s = m >= 4 ? y : y - 1
  return `${s}-${String((s + 1) % 100).padStart(2, '0')}`
}
export function fyList() {
  const d = new Date()
  const cur = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1
  return Array.from({ length: 6 }, (_, i) => cur - i).map((s) => `${s}-${String((s + 1) % 100).padStart(2, '0')}`)
}
