import { money } from '@/leads/labels'

/** creator and brand categories offered in the lists (another can be typed) */
export const CATEGORIES = ['Finance', 'Business', 'Trading', 'Career & Education', 'Lifestyle']
export const categoryOptions = (used: (string | null)[] = []) =>
  [...new Set([...CATEGORIES, ...used.filter((x): x is string => !!x)])].map((c) => ({ value: c, label: c }))

const trim = (n: number, d: number) => String(Number(n.toFixed(d)))
/** 3000000 → 3M, 820000 → 820K */
export const short = (n: number) => (n >= 1e6 ? `${trim(n / 1e6, 2)}M` : n >= 1000 ? `${trim(n / 1000, n >= 1e5 ? 0 : 1)}K` : String(n))
/** ₹1.84 Cr, ₹18.2L, ₹45,000 */
export const shortMoney = (n: number) => (n >= 1e7 ? `₹${trim(n / 1e7, 2)} Cr` : n >= 1e5 ? `₹${trim(n / 1e5, 1)}L` : money(n))
/** "820K", "1.2M", "3,00,000" or "3L" → a number; null: not a number */
export function parseCount(s: string): number | null {
  const t = s.trim().replace(/,/g, '')
  if (!t) return 0
  const m = t.match(/^(\d+(?:\.\d+)?)\s*(k|l|m|cr)?$/i)
  if (!m) return null
  const by = { k: 1e3, l: 1e5, m: 1e6, cr: 1e7 }[(m[2] ?? '').toLowerCase()] ?? 1
  return Math.round(Number(m[1]) * by)
}

/** the creator's Instagram handle, from a link or a handle */
export const handleOf = (page: string | null) =>
  (page ?? '').trim().replace(/^https?:\/\//i, '').replace(/^(www\.)?instagram\.com\//i, '').replace(/^@/, '').split(/[/?]/)[0]
export const igText = (page: string | null) => (handleOf(page) ? `instagram.com/${handleOf(page)}` : '')
export const igUrl = (page: string | null) => (handleOf(page) ? `https://www.instagram.com/${handleOf(page)}/` : '')

export const day = (d: string | null | undefined) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
export const todayIso = () => new Date().toLocaleDateString('en-CA')
export const waShare = (text: string) => window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener')

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

/** a clean A4 page in a new window with the print dialog open (Save as PDF); false: the browser blocked the window */
export function printPage(title: string, body: string) {
  const w = window.open('', '_blank')
  if (!w) return false
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font: 13px/1.5 Inter, Arial, sans-serif; color: #14180f; margin: 0; padding: 24px; }
.top { display: flex; justify-content: space-between; align-items: center; gap: 20px; border-bottom: 3px solid #4d7c0f; padding-bottom: 14px; margin-bottom: 18px; }
.top img { width: 58px; height: 58px; border-radius: 50%; object-fit: cover; }
h1 { font-size: 23px; margin: 2px 0; } h2 { font-size: 13px; margin: 20px 0 8px; } .m { color: #5f6858; font-size: 12px; }
.grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.box { border: 1px solid #e5e9df; border-radius: 10px; padding: 12px; text-align: center; background: #f8faf5; }
.box b { display: block; font-size: 19px; }
table { width: 100%; border-collapse: collapse; } th, td { text-align: left; padding: 8px 9px; border-bottom: 1px solid #e5e9df; }
th { background: #f4fbe6; font-size: 11.5px; } .r { text-align: right; }
.chip { display: inline-block; border: 1px solid #d3dac9; border-radius: 99px; padding: 3px 11px; margin: 0 6px 6px 0; font-size: 12px; }
@media print { body { padding: 0; } }
</style></head><body>${body}</body></html>`)
  w.document.close()
  const go = () => {
    w.focus()
    w.print()
  }
  // the logo is loaded before the print dialog opens
  const imgs = [...w.document.images].filter((i) => !i.complete)
  if (!imgs.length) window.setTimeout(go, 250)
  else void Promise.all(imgs.map((i) => new Promise((r) => (i.onload = i.onerror = r)))).then(go)
  return true
}
