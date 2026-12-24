import { useState } from 'react'
import { AlertTriangle, BellRing, CalendarClock, FileText, Handshake, Users } from 'lucide-react'
import { Button } from '@/components/Button'
import { Flash } from '@/components/Flash'
import { Empty, PageHead, Paged, StatCard } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import { notifySales, type Creator } from './api'
import { MediaKit } from './MediaKit'
import { day, shortMoney, todayIso } from './format'
import { useCreators } from './useCreators'

/** Creator Deals: how many deals each exclusive creator got this month; who to push first */
export function CreatorDealsPage() {
  const tenant = useTenant()
  const { creators, dealsOf, error } = useCreators()
  const [kit, setKit] = useState<Creator | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ ok?: string; error?: string; n: number }>({ n: 0 })
  const ym = todayIso().slice(0, 7)
  const month = new Date().toLocaleDateString('en-IN', { month: 'long' })

  const rows = (creators ?? [])
    .filter((c) => c.is_active)
    .map((c) => {
      const all = dealsOf(c.id)
      const now = all.filter((d) => d.won_on.startsWith(ym))
      return { c, now, last: all[0], revenue: now.reduce((n, d) => n + d.share, 0) }
    })
    .sort((a, b) => a.now.length - b.now.length || b.c.followers - a.c.followers)
  const none = rows.filter((r) => !r.now.length)
  const revenue = rows.reduce((n, r) => n + r.revenue, 0)

  async function notify() {
    setBusy(true)
    try {
      const n = await notifySales(tenant.id)
      setNotice((x) => ({ n: x.n + 1, ok: n ? `Sent to ${n} team member${n === 1 ? '' : 's'}.` : 'No one else in the team can open Creators yet, so nobody was notified.' }))
    } catch (e) {
      setNotice((x) => ({ n: x.n + 1, error: (e as Error).message }))
    }
    setBusy(false)
  }

  return (
    <>
      <PageHead
        title={`Creator Deals · ${month}`}
        subtitle="How many deals each exclusive creator got this month."
        actions={
          <Button onClick={() => void notify()} disabled={busy || !none.length}>
            <BellRing size={16} /> {busy ? 'Sending…' : 'Notify sales team now'}
          </Button>
        }
      />
      {(error || notice.error) && <div className="alert alert-error">{error ?? notice.error}</div>}
      <Flash msg={notice.ok} dep={notice.n} ms={5000} />
      <div className="stat-grid">
        <StatCard icon={Users} tone="brand" value={rows.length} label="Exclusive creators" />
        <StatCard icon={Handshake} tone="success" value={rows.length - none.length} label="With a deal" hint={shortMoney(revenue)} />
        <StatCard icon={AlertTriangle} tone="danger" value={none.length} label="No deal yet" hint="Push these first" />
        <StatCard icon={CalendarClock} tone="info" value="12th" label="Auto reminder" hint="After the 10th, every month" />
      </div>
      {none.length > 0 && (
        <section className="panel card-pad cr-alert">
          <h3 className="cr-h">No deal this month</h3>
          <div className="cr-list">
            {none.map(({ c, last }) => (
              <div key={c.id}>
                <span>
                  <b>{c.name}</b>
                  <small className="muted">
                    {' '}
                    · {c.category ?? 'No category'} · {last ? `last deal ${last.brand_name}, ${day(last.won_on)}` : 'no deal yet'}
                  </small>
                </span>
                <Button size="sm" variant="outline" onClick={() => setKit(c)}>
                  <FileText size={14} /> Media kit
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="panel">
        {!creators ? (
          <div className="empty">Loading…</div>
        ) : !rows.length ? (
          <Empty icon={Users}>No creators yet. Add them in Creators.</Empty>
        ) : (
          <Paged rows={rows}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Creator</th>
                      <th>Category</th>
                      <th>Deals ({month})</th>
                      <th className="num">Revenue</th>
                      <th>Brands this month</th>
                      <th>Last deal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map(({ c, now, last, revenue: r }) => (
                      <tr key={c.id}>
                        <td>
                          <b>{c.name}</b>
                        </td>
                        <td>{c.category ?? <span className="muted">—</span>}</td>
                        <td>
                          <span className={`badge ${now.length ? 'badge-success' : 'badge-danger'}`}>{now.length}</span>
                        </td>
                        <td className="num nowrap">{r ? shortMoney(r) : <span className="muted">—</span>}</td>
                        <td>{now.length ? [...new Set(now.map((d) => d.brand_name))].join(', ') : <span className="muted">—</span>}</td>
                        <td className="nowrap">{last ? `${last.brand_name} · ${day(last.won_on)}` : <span className="muted">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Paged>
        )}
      </section>
      <p className="muted small cr-foot">
        On the 12th of every month the sales team is notified about creators who have no deal that month. A deal with more than one creator counts for each of them, and its value is shared equally.
      </p>
      {kit && <MediaKit creator={kit} deals={dealsOf(kit.id)} onClose={() => setKit(null)} />}
    </>
  )
}
