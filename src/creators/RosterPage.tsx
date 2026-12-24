import { useMemo, useState } from 'react'
import { Copy, FileDown, FileSpreadsheet, Users } from 'lucide-react'
import { Button } from '@/components/Button'
import { Label, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead } from '@/components/ui'
import { downloadCsv, withSrNo } from '@/lib/csv'
import { useTenant } from '@/tenant/useTenant'
import type { Creator } from './api'
import { MediaKit } from './MediaKit'
import { categoryOptions, esc, igText, printPage, short } from './format'
import { useCreators } from './useCreators'

/** Creator Roster: pick creators and send the brand a clean list */
export function RosterPage() {
  const tenant = useTenant()
  const { creators, dealsOf, error } = useCreators()
  const [brand, setBrand] = useState('')
  const [cat, setCat] = useState<string | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [kit, setKit] = useState<Creator | null>(null)
  const [notice, setNotice] = useState<{ ok?: string; error?: string; n: number }>({ n: 0 })
  const say = (m: { ok?: string; error?: string }) => setNotice((x) => ({ ...m, n: x.n + 1 }))

  const active = useMemo(() => (creators ?? []).filter((c) => c.is_active), [creators])
  const list = active.filter((c) => !cat || c.category === cat)
  const roster = active.filter((c) => picked.includes(c.id))
  const title = brand.trim() ? `For ${brand.trim()}` : 'Recommended creators'
  const file = `Creator roster${brand.trim() ? ` - ${brand.trim()}` : ''}`

  async function copy() {
    const text = [
      `*OnO Creators roster${brand.trim() ? ` for ${brand.trim()}` : ''}*`,
      '',
      ...roster.map((c, i) => `${i + 1}. *${c.name}*${c.category ? ` (${c.category})` : ''}: ${short(c.followers)} followers, ${short(c.avg_views)} avg views, ${Number(c.engagement)}% engagement${igText(c.page_url) ? `\n${igText(c.page_url)}` : ''}`),
    ].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      say({ ok: 'Copied. Paste it in WhatsApp.' })
    } catch {
      say({ error: 'Could not copy: the browser blocked it.' })
    }
  }
  const heads = ['Creator', 'Page', 'Followers', 'Category', 'Avg views', 'Engagement']
  function pdf() {
    const ok = printPage(
      file,
      `<div class="top"><div><div class="m">Creator roster by OnO Creators</div><h1>${esc(title)}</h1></div>${tenant.logo_url ? `<img src="${esc(tenant.logo_url)}" alt="">` : ''}</div>
<table><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr>${roster
        .map((c) => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(igText(c.page_url) || '—')}</td><td>${short(c.followers)}</td><td>${esc(c.category ?? '—')}</td><td>${short(c.avg_views)}</td><td>${Number(c.engagement)}%</td></tr>`)
        .join('')}</table>`,
    )
    if (!ok) say({ error: 'Your browser blocked the PDF window. Allow pop-ups for this site and try again.' })
  }
  const excel = () => downloadCsv(`${file}.csv`, withSrNo<string | number>([heads, ...roster.map((c) => [c.name, igText(c.page_url), c.followers, c.category ?? '', c.avg_views, `${Number(c.engagement)}%`])]))

  return (
    <>
      <PageHead title="Creator Roster" subtitle="Pick creators and send the brand a clean roster in one click." />
      {(error || notice.error) && <div className="alert alert-error">{error ?? notice.error}</div>}
      <Flash msg={notice.ok} dep={notice.n} />
      <div className="cr-split cr-split-even">
        <section className="panel card-pad stack">
          <h3 className="cr-h">Pick creators · {roster.length} picked</h3>
          <div className="form-grid">
            <div>
              <Label htmlFor="ro-brand">For brand</Label>
              <TextInput id="ro-brand" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Brand name" />
            </div>
            <div>
              <Label htmlFor="ro-cat">Category</Label>
              <SearchSelect
                id="ro-cat"
                value={cat ?? ''}
                onChange={(v) => setCat(v || null)}
                options={[{ value: '', label: 'All categories' }, ...categoryOptions(active.map((c) => c.category))]}
              />
            </div>
          </div>
          {!creators ? (
            <div className="empty">Loading…</div>
          ) : !list.length ? (
            <Empty icon={Users}>{active.length ? 'No creators in this category.' : 'No creators yet. Add them in Creators.'}</Empty>
          ) : (
            <div className="cr-pick">
              {list.map((c) => (
                <label key={c.id}>
                  <input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))} />
                  <span>
                    <b>{c.name}</b>
                    <small className="muted">
                      {[c.category, `${short(c.followers)} followers`, `${short(c.avg_views)} avg views`, `${Number(c.engagement)}%`].filter(Boolean).join(' · ')}
                    </small>
                  </span>
                </label>
              ))}
            </div>
          )}
        </section>
        <section className="panel card-pad stack">
          <div className="row-between">
            <h3 className="cr-h">Roster to send</h3>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <Button size="sm" onClick={() => void copy()} disabled={!roster.length}>
                <Copy size={14} /> Copy for WhatsApp
              </Button>
              <Button size="sm" variant="outline" onClick={pdf} disabled={!roster.length}>
                <FileDown size={14} /> PDF
              </Button>
              <Button size="sm" variant="outline" onClick={excel} disabled={!roster.length}>
                <FileSpreadsheet size={14} /> Excel
              </Button>
            </div>
          </div>
          <div className="cr-sheet">
            <div className="mk-top">
              <div>
                <span className="muted small">Creator roster by OnO Creators</span>
                <h3>{title}</h3>
              </div>
              {tenant.logo_url && <img src={tenant.logo_url} alt="" />}
            </div>
            {!roster.length ? (
              <Empty icon={Users}>Tick creators on the left.</Empty>
            ) : (
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      {heads.map((h, i) => (
                        <th key={h} className={i === 2 || i > 3 ? 'num' : undefined}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {roster.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <b>{c.name}</b>
                        </td>
                        <td className="small">{igText(c.page_url) || '—'}</td>
                        <td className="num">{short(c.followers)}</td>
                        <td>{c.category ?? '—'}</td>
                        <td className="num">{short(c.avg_views)}</td>
                        <td className="num">{Number(c.engagement)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {roster.length > 0 && (
            <div className="row small" style={{ flexWrap: 'wrap', gap: 8 }}>
              <span className="muted">Media kits:</span>
              {roster.map((c) => (
                <button key={c.id} type="button" className="link-btn" onClick={() => setKit(c)}>
                  {c.name}
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
      {kit && <MediaKit creator={kit} deals={dealsOf(kit.id)} onClose={() => setKit(null)} />}
    </>
  )
}
