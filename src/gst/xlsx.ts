/**
 * Just enough of .xlsx (a zip of XML files) to read a GSTR-2B download in the browser, without a library: each sheet's
 * cells as rows of text / numbers. Also a tiny zip writer (no compression) to download invoice PDFs together.
 */

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8)
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw')
  const out = new Blob([data as BlobPart]).stream().pipeThrough(ds)
  return new Uint8Array(await new Response(out).arrayBuffer())
}

/** the files in a zip: name → bytes */
export async function unzip(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const b = new Uint8Array(buf)
  let eocd = -1
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
    if (u32(b, i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('This is not an Excel (.xlsx) file.')
  const count = u16(b, eocd + 10)
  let p = u32(b, eocd + 16)
  const files = new Map<string, Uint8Array>()
  const dec = new TextDecoder()
  for (let i = 0; i < count; i++) {
    if (u32(b, p) !== 0x02014b50) break
    const method = u16(b, p + 10)
    const size = u32(b, p + 20)
    const nameLen = u16(b, p + 28)
    const extraLen = u16(b, p + 30)
    const commentLen = u16(b, p + 32)
    const local = u32(b, p + 42)
    const name = dec.decode(b.subarray(p + 46, p + 46 + nameLen))
    p += 46 + nameLen + extraLen + commentLen
    const start = local + 30 + u16(b, local + 26) + u16(b, local + 28)
    const raw = b.subarray(start, start + size)
    files.set(name, method === 0 ? raw : method === 8 ? await inflate(raw) : new Uint8Array())
  }
  return files
}

const xml = (bytes: Uint8Array | undefined) => (bytes ? new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml') : null)
const colIndex = (ref: string) => {
  let n = 0
  for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}
const text = (el: Element) => Array.from(el.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('')

export type Cell = string | number | null
export type Sheet = { name: string; rows: Cell[][] }

/** every sheet of an .xlsx file, as rows of cells (numbers stay numbers; dates stay Excel day numbers) */
export async function readXlsx(file: File): Promise<Sheet[]> {
  const files = await unzip(await file.arrayBuffer())
  const wb = xml(files.get('xl/workbook.xml'))
  if (!wb) throw new Error('This is not an Excel (.xlsx) file.')
  const rels = xml(files.get('xl/_rels/workbook.xml.rels'))
  const target = new Map<string, string>()
  for (const r of Array.from(rels?.getElementsByTagName('Relationship') ?? [])) target.set(r.getAttribute('Id') ?? '', r.getAttribute('Target') ?? '')
  const ss = xml(files.get('xl/sharedStrings.xml'))
  const shared = ss ? Array.from(ss.getElementsByTagName('si')).map(text) : []
  const out: Sheet[] = []
  for (const s of Array.from(wb.getElementsByTagName('sheet'))) {
    const rid = s.getAttribute('r:id') ?? s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? ''
    let t = target.get(rid) ?? ''
    t = t.startsWith('/') ? t.slice(1) : `xl/${t.replace(/^\.\//, '')}`
    const doc = xml(files.get(t))
    if (!doc) continue
    const rows: Cell[][] = []
    for (const r of Array.from(doc.getElementsByTagName('row'))) {
      const ri = Number(r.getAttribute('r') ?? rows.length + 1) - 1
      const row: Cell[] = []
      for (const c of Array.from(r.getElementsByTagName('c'))) {
        const ci = colIndex(c.getAttribute('r') ?? '')
        const type = c.getAttribute('t')
        const v = c.getElementsByTagName('v')[0]?.textContent ?? null
        let val: Cell = null
        if (type === 's') val = v != null ? (shared[Number(v)] ?? '') : null
        else if (type === 'inlineStr') val = text(c)
        else if (type === 'str' || type === 'e') val = v
        else if (type === 'b') val = v === '1' ? 'TRUE' : 'FALSE'
        else val = v == null || v === '' ? null : Number.isNaN(Number(v)) ? v : Number(v)
        row[ci] = val
      }
      rows[ri] = row
    }
    out.push({ name: s.getAttribute('name') ?? '', rows: Array.from(rows, (r) => r ?? []) })
  }
  return out
}

// ---------- a zip to download (stored, no compression) ----------
const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
const crc32 = (b: Uint8Array) => {
  let c = 0xffffffff
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
export function zip(files: { name: string; data: Uint8Array }[]): Blob {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const f of files) {
    const name = enc.encode(f.name)
    const crc = crc32(f.data)
    const h = new DataView(new ArrayBuffer(30))
    h.setUint32(0, 0x04034b50, true)
    h.setUint16(4, 20, true)
    h.setUint16(8, 0, true)
    h.setUint32(14, crc, true)
    h.setUint32(18, f.data.length, true)
    h.setUint32(22, f.data.length, true)
    h.setUint16(26, name.length, true)
    parts.push(new Uint8Array(h.buffer), name, f.data)
    const c = new DataView(new ArrayBuffer(46))
    c.setUint32(0, 0x02014b50, true)
    c.setUint16(4, 20, true)
    c.setUint16(6, 20, true)
    c.setUint32(16, crc, true)
    c.setUint32(20, f.data.length, true)
    c.setUint32(24, f.data.length, true)
    c.setUint16(28, name.length, true)
    c.setUint32(42, offset, true)
    central.push(new Uint8Array(c.buffer), name)
    offset += 30 + name.length + f.data.length
  }
  const size = central.reduce((t, x) => t + x.length, 0)
  const e = new DataView(new ArrayBuffer(22))
  e.setUint32(0, 0x06054b50, true)
  e.setUint16(8, files.length, true)
  e.setUint16(10, files.length, true)
  e.setUint32(12, size, true)
  e.setUint32(16, offset, true)
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)] as BlobPart[], { type: 'application/zip' })
}
