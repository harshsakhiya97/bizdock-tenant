import { useState } from 'react'
import { Download, Share2 } from 'lucide-react'
import { Button } from '@/components/Button'
import { Modal } from '@/components/Modal'
import { useTenant } from '@/tenant/useTenant'
import type { Creator, CreatorDeal } from './api'
import { day, esc, igText, printPage, short, waShare } from './format'

const brandsOf = (deals: CreatorDeal[]) => [...new Set(deals.map((d) => d.brand_name))]
const audience = (c: Creator): [string, string][] => [
  ['Men / women', c.men_pct == null ? '—' : `${Number(c.men_pct)}% / ${Number((100 - c.men_pct).toFixed(1))}%`],
  [`Age ${c.age_group ?? '25-34'}`, c.age_pct == null ? '—' : `${Number(c.age_pct)}%`],
  ['Top cities', c.top_cities || '—'],
  ['Monthly reach', c.monthly_reach ? short(c.monthly_reach) : '—'],
]
const numbers = (c: Creator): [string, string][] => [
  ['Followers', short(c.followers)],
  ['Avg views / reel', short(c.avg_views)],
  ['Engagement', `${Number(c.engagement)}%`],
  ['Brand rating', c.rating == null ? '—' : `${Number(c.rating)} / 5`],
]
const dates = (c: Creator) => `Page numbers updated on ${day(c.updated_at)}.${c.insights_on ? ` Audience from the creator’s insights of ${day(c.insights_on)}.` : ''}`

/** a creator's one-page media kit for brands: WhatsApp or PDF */
export function MediaKit({ creator: c, deals, onClose }: { creator: Creator; deals: CreatorDeal[]; onClose: () => void }) {
  const tenant = useTenant()
  const [error, setError] = useState<string | null>(null)
  const brands = brandsOf(deals)
  const line = [igText(c.page_url), c.category].filter(Boolean).join(' · ')

  function pdf() {
    const ok = printPage(
      `Media kit - ${c.name}`,
      `<div class="top"><div><div class="m">Media kit · ${esc(tenant.app_name)} exclusive</div><h1>${esc(c.name)}</h1><div class="m">${esc(line)}</div></div>${tenant.logo_url ? `<img src="${esc(tenant.logo_url)}" alt="">` : ''}</div>
<div class="grid">${numbers(c).map(([l, v]) => `<div class="box"><b>${esc(v)}</b><span class="m">${esc(l)}</span></div>`).join('')}</div>
<h2>Audience</h2><table>${audience(c).map(([l, v]) => `<tr><td>${esc(l)}</td><td class="r"><b>${esc(v)}</b></td></tr>`).join('')}</table>
<h2>Brands worked with (via OnO)</h2><div>${brands.length ? brands.map((b) => `<span class="chip">${esc(b)}</span>`).join('') : 'New on the OnO roster'}</div>
<p class="m">${esc(dates(c))}</p>`,
    )
    if (!ok) setError('Your browser blocked the PDF window. Allow pop-ups for this site and try again.')
  }
  const wa = () =>
    waShare(
      [
        `*${c.name}* · media kit by ${tenant.app_name}`,
        line,
        '',
        ...numbers(c).filter(([, v]) => v !== '—').map(([l, v]) => `${l}: ${v}`),
        ...audience(c).filter(([, v]) => v !== '—').map(([l, v]) => `${l}: ${v}`),
        ...(brands.length ? ['', `Brands: ${brands.join(', ')}`] : []),
      ].join('\n'),
    )

  return (
    <Modal
      open
      onClose={onClose}
      width={620}
      title="Media kit"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button variant="outline" onClick={wa}>
              <Share2 size={15} /> WhatsApp
            </Button>
            <Button onClick={pdf}>
              <Download size={15} /> Download PDF
            </Button>
          </div>
        </>
      }
    >
      <div className="mk">
        <div className="mk-top">
          <div>
            <span className="muted small">Media kit · {tenant.app_name} exclusive</span>
            <h3>{c.name}</h3>
            <span className="muted small">{line || '—'}</span>
          </div>
          {tenant.logo_url && <img src={tenant.logo_url} alt="" />}
        </div>
        <div className="cr-nums">
          {numbers(c).map(([l, v]) => (
            <div key={l}>
              <b>{v}</b>
              <span>{l}</span>
            </div>
          ))}
        </div>
        <b className="small">Audience</b>
        <table className="table table-compact">
          <tbody>
            {audience(c).map(([l, v]) => (
              <tr key={l}>
                <td>{l}</td>
                <td className="num">
                  <b>{v}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <b className="small">Brands worked with (via OnO)</b>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
          {brands.length ? brands.map((b) => <span key={b} className="badge badge-muted">{b}</span>) : <span className="muted small">New on the OnO roster</span>}
        </div>
        <p className="muted small">{dates(c)}</p>
      </div>
    </Modal>
  )
}
