import QRCode from 'qrcode'

/** QR pictures: error correction H, quiet zone, black on white */
const OPTS = { errorCorrectionLevel: 'H' as const, margin: 4, color: { dark: '#000000', light: '#ffffff' } }

/** PNG (data URL), with the short link printed under it when withText */
export async function qrPng(link: string, caption: string | null, size = 1000): Promise<string> {
  const code = document.createElement('canvas')
  await QRCode.toCanvas(code, link, { ...OPTS, width: size })
  if (!caption) return code.toDataURL('image/png')
  const pad = Math.round(size * 0.09)
  const out = document.createElement('canvas')
  out.width = size
  out.height = size + pad
  const g = out.getContext('2d')!
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, out.width, out.height)
  g.drawImage(code, 0, 0)
  g.fillStyle = '#000000'
  g.font = `600 ${Math.round(size * 0.042)}px Arial, sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(caption, size / 2, size + pad / 2 - size * 0.01, size - 20)
  return out.toDataURL('image/png')
}
/** SVG text, with the short link under it when withText */
export async function qrSvg(link: string, caption: string | null): Promise<string> {
  const svg = await QRCode.toString(link, { ...OPTS, type: 'svg' })
  if (!caption) return svg
  // the QR's own viewBox, plus a strip for the text
  const m = svg.match(/viewBox="0 0 (\d+) (\d+)"/)
  const w = Number(m?.[1] ?? 33)
  const h = w + w * 0.1
  const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
  const esc = caption.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${inner}<rect y="${w}" width="${w}" height="${h - w}" fill="#fff"/><text x="${w / 2}" y="${w + (h - w) / 2}" font-family="Arial, sans-serif" font-size="${w * 0.045}" font-weight="600" text-anchor="middle" dominant-baseline="middle">${esc}</text></svg>`
}
export function download(name: string, href: string) {
  const a = document.createElement('a')
  a.href = href
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
}
export function downloadText(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  download(name, url)
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

/**
 * Print sheet (A4): a grid of QRs with the qr_id (and the link) under each and cut lines; printed or saved as PDF from
 * the browser's print window. Grids 3x4, 4x6, 5x8.
 */
export async function printSheet(items: { qr_id: string; link: string }[], grid: '3x4' | '4x6' | '5x8', withLink: boolean) {
  const [cols, rows] = grid.split('x').map(Number)
  const win = window.open('', '_blank')
  if (!win) throw new Error('The print window was blocked: allow pop-ups for this site.')
  win.document.write('<p style="font-family:Arial;padding:20px">Making the QR codes…</p>')
  const imgs = await Promise.all(items.map((x) => qrPng(x.link, null, 600)))
  const per = cols * rows
  const pages: string[] = []
  for (let i = 0; i < items.length; i += per) {
    const cells = items
      .slice(i, i + per)
      .map((x, k) => `<div class="cell"><img src="${imgs[i + k]}"/><b>${x.qr_id}</b>${withLink ? `<small>${x.link.replace(/^https?:\/\//, '')}</small>` : ''}</div>`)
      .join('')
    pages.push(`<section class="page" style="grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},1fr)">${cells}</section>`)
  }
  win.document.open()
  win.document.write(`<!doctype html><html><head><title>QR codes</title><style>
@page { size: A4; margin: 8mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: Arial, sans-serif; }
.page { width: 194mm; height: 281mm; display: grid; page-break-after: always; }
.cell { border: 1px dashed #bbb; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 2mm; overflow: hidden; }
.cell img { width: 100%; max-height: 80%; object-fit: contain; min-width: 20mm; }
.cell b { font-size: ${grid === '5x8' ? 9 : 11}pt; margin-top: 1mm; }
.cell small { font-size: ${grid === '5x8' ? 6 : 7.5}pt; color: #333; }
</style></head><body>${pages.join('')}<script>window.onload = () => setTimeout(() => window.print(), 300)<\/script></body></html>`)
  win.document.close()
}
