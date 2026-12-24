import { useMemo, useState } from 'react'
import { FileText, Info, Pencil, Plus, Star, Users } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Act, Acts } from '@/components/Acts'
import { Avatar } from '@/components/Avatar'
import { Button } from '@/components/Button'
import { Flash } from '@/components/Flash'
import { Modal } from '@/components/Modal'
import { Empty, PageHead, Paged, SearchInput } from '@/components/ui'
import type { Creator, CreatorDeal } from './api'
import { CreatorDrawer } from './CreatorDrawer'
import { MediaKit } from './MediaKit'
import { day, igText, igUrl, short, shortMoney } from './format'
import { useCreators } from './useCreators'

/** Creators: how each one performs across OnO campaigns, and the money they bring */
export function CreatorsPage() {
  const { can } = useAuth()
  const { creators, dealsOf, error, load } = useCreators()
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<{ creator: Creator | null } | null>(null)
  const [view, setView] = useState<Creator | null>(null)
  const [kit, setKit] = useState<Creator | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const year = new Date().getFullYear()

  const rows = useMemo(
    () =>
      (creators ?? []).map((c) => {
        const d = dealsOf(c.id).filter((x) => x.won_on.startsWith(String(year)))
        return { c, count: d.length, revenue: d.reduce((n, x) => n + x.share, 0) }
      }),
    [creators, dealsOf, year],
  )
  const s = q.trim().toLowerCase()
  const shown = rows.filter(({ c }) => !s || `${c.name} ${c.category ?? ''} ${c.page_url ?? ''}`.toLowerCase().includes(s))
  const top = rows.filter((r) => r.revenue > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 10)

  return (
    <>
      <PageHead
        title="Creators"
        subtitle="How every creator performs across OnO campaigns, and the money they bring."
        actions={
          can('creators', 'add') && (
            <Button onClick={() => setEdit({ creator: null })}>
              <Plus size={16} /> Add creator
            </Button>
          )
        }
      />
      {error && <div className="alert alert-error">{error}</div>}
      <Flash msg={notice} dep={notice} />
      <div className="cr-info">
        <Info size={16} /> Followers, views and engagement are the page’s public numbers. Audience and reach come from the insights the creator shares every month.
      </div>
      <div className="cr-split">
        <section className="panel">
          <div className="panel-filters">
            <SearchInput placeholder="Name, category or page" value={q} onChange={setQ} />
          </div>
          {!creators ? (
            <div className="empty">Loading…</div>
          ) : !shown.length ? (
            <Empty icon={Users}>{rows.length ? 'No creators match.' : 'No creators yet. Add the first one.'}</Empty>
          ) : (
            <Paged rows={shown} reset={[q]}>
              {(paged) => (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Creator</th>
                        <th className="num">Followers</th>
                        <th>Category</th>
                        <th className="num">Campaigns ({year})</th>
                        <th className="num">Revenue ({year})</th>
                        <th className="num">Avg views</th>
                        <th className="num">Eng. rate</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {paged.map(({ c, count, revenue }) => (
                        <tr key={c.id} className="is-clickable" onClick={() => setView(c)}>
                          <td>
                            <div className="row nowrap" style={{ gap: 10 }}>
                              <Avatar name={c.name} size={32} />
                              <b>{c.name}</b>
                              {!c.is_active && <span className="badge badge-muted">Not active</span>}
                            </div>
                          </td>
                          <td className="num">{short(c.followers)}</td>
                          <td>{c.category ?? <span className="muted">—</span>}</td>
                          <td className="num">{count}</td>
                          <td className="num nowrap">
                            <b>{shortMoney(revenue)}</b>
                          </td>
                          <td className="num">{short(c.avg_views)}</td>
                          <td className="num">{Number(c.engagement)}%</td>
                          <td className="nowrap" onClick={(e) => e.stopPropagation()}>
                            <Acts>
                              <Act icon={FileText} label="Media kit" onClick={() => setKit(c)} />
                              {can('creators', 'edit') && <Act icon={Pencil} label="Edit" onClick={() => setEdit({ creator: c })} />}
                            </Acts>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Paged>
          )}
        </section>
        <section className="panel card-pad">
          <h3 className="cr-h">Top by revenue · {year}</h3>
          {!top.length && <div className="muted small">Shows once deals are added.</div>}
          {top.map((r, i) => (
            <button key={r.c.id} type="button" className="cr-top" onClick={() => setView(r.c)}>
              <span className="muted">#{i + 1}</span>
              <span>
                <b>{r.c.name}</b>
                <small className="muted">
                  {r.count} campaign{r.count === 1 ? '' : 's'} · {Number(r.c.engagement)}% eng.
                </small>
              </span>
              <span className="badge badge-success">{shortMoney(r.revenue)}</span>
            </button>
          ))}
        </section>
      </div>
      {view && (
        <CreatorView
          creator={view}
          deals={dealsOf(view.id)}
          onClose={() => setView(null)}
          onKit={() => {
            setKit(view)
            setView(null)
          }}
        />
      )}
      {kit && <MediaKit creator={kit} deals={dealsOf(kit.id)} onClose={() => setKit(null)} />}
      {edit && (
        <CreatorDrawer
          creator={edit.creator}
          categories={(creators ?? []).map((c) => c.category)}
          onClose={() => setEdit(null)}
          onSaved={(m) => {
            setEdit(null)
            setNotice(m)
            load()
          }}
        />
      )}
    </>
  )
}

/** a creator's pop-up: numbers, last 8 reels, campaigns with OnO */
function CreatorView({ creator: c, deals, onClose, onKit }: { creator: Creator; deals: CreatorDeal[]; onClose: () => void; onKit: () => void }) {
  const max = Math.max(1, ...c.last_reels)
  return (
    <Modal
      open
      onClose={onClose}
      width={620}
      title={c.name}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <div className="foot-end">
            <Button onClick={onKit}>
              <FileText size={15} /> Media kit (PDF)
            </Button>
          </div>
        </>
      }
    >
      <div className="mk">
        <span className="muted small">
          {c.category ?? 'No category'}
          {igText(c.page_url) && (
            <>
              {' · '}
              <a href={igUrl(c.page_url)} target="_blank" rel="noreferrer">
                {igText(c.page_url)}
              </a>
            </>
          )}
        </span>
        <div className="cr-nums">
          <div>
            <b>{short(c.followers)}</b>
            <span>Followers</span>
          </div>
          <div>
            <b>{short(c.avg_views)}</b>
            <span>Avg views</span>
          </div>
          <div>
            <b>{Number(c.engagement)}%</b>
            <span>Eng. rate</span>
          </div>
          <div>
            <b>
              {c.rating == null ? '—' : Number(c.rating)} {c.rating != null && <Star size={14} fill="#f59e0b" color="#f59e0b" />}
            </b>
            <span>Rating</span>
          </div>
        </div>
        <b className="small">Last 8 reels (views)</b>
        {c.last_reels.length ? (
          <div className="cr-bars">
            {c.last_reels.map((v, i) => (
              <div key={i} title={v.toLocaleString('en-IN')}>
                <small>{short(v)}</small>
                <i style={{ height: `${Math.max(4, (v / max) * 90)}px` }} />
              </div>
            ))}
          </div>
        ) : (
          <span className="muted small">Not added yet.</span>
        )}
        <b className="small">Campaigns with OnO</b>
        {!deals.length && <span className="muted small">No campaigns yet.</span>}
        <div className="cr-list">
          {deals.map((d) => (
            <div key={d.booking_id}>
              <span>
                <b>{d.brand_name}</b>
                {d.campaign && <small className="muted"> · {d.campaign}</small>}
              </span>
              <span className="muted small nowrap">
                {day(d.won_on)} · {shortMoney(d.share)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}
