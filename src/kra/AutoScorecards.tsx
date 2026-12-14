import { useEffect, useMemo, useState } from 'react'
import { Award, TrendingDown, TrendingUp } from 'lucide-react'
import { Avatar } from '@/components/Avatar'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import { fmtDay, fmtMonth, loadTasks, monthStart, nextMonthStart, today, type WorkTask } from './api'
import { autoScore, bestWorst, lineName, type AutoScore } from './autoScore'
import type { useWork } from './useWork'

type Work = ReturnType<typeof useWork>

/** the last day that counts in a month: today for this month, the month's last day before */
export const monthEnd = (m: string) => {
  if (m === monthStart()) return today()
  const d = new Date(`${nextMonthStart(new Date(`${m}T00:00:00`))}T00:00:00`)
  d.setDate(d.getDate() - 1)
  return d.toLocaleDateString('en-CA')
}
const monthsBack = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date()
    return monthStart(new Date(d.getFullYear(), d.getMonth() - i, 1))
  })

/**
 * Scorecards, worked out by themselves from tasks: a task marked done counts at once, no rating and no draft.
 * Who is top and who is lowest this month (and why, in a few words), then everyone ranked. Click a person for the breakdown.
 * People shown are the ones this user may see (Owner and Admin / HR: everyone; a team lead: their teams; others: themselves).
 */
export function AutoScorecards({ w }: { w: Work }) {
  const tenant = useTenant()
  const [month, setMonth] = useState(monthStart())
  const [tasks, setTasks] = useState<WorkTask[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const to = monthEnd(month)

  useEffect(() => {
    let live = true
    setTasks(null)
    loadTasks(tenant.id, month)
      .then((t) => live && setTasks(t.filter((x) => x.due_on <= to)))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [tenant.id, month, to])

  const rows = useMemo(
    () =>
      w.scope
        .map((p) => {
          const team = w.homeTeam(p.id)
          return { p, team: team ? (w.teamName.get(team) ?? '') : '', s: autoScore(tasks ?? [], p.id, month, to, w.kras, w.krasOf(p.id, month)) }
        })
        .sort((a, b) => (b.s.total ?? -1) - (a.s.total ?? -1) || b.s.done - a.s.done || a.p.name.localeCompare(b.p.name)),
    [w, tasks, month, to],
  )

  if (error) return <div className="alert alert-error">{error}</div>
  // ranked only with 3 or more tasks due, so one task done does not make 100
  const ranked = rows.filter((r) => r.s.total != null && r.s.due >= 3)
  const top = ranked.slice(0, 3)
  const low = ranked.length > 3 ? ranked.slice(-3).reverse().filter((r) => !top.includes(r)) : []
  const scored = rows.filter((r) => r.s.total != null)
  const avg = scored.length ? Math.round(scored.reduce((s, r) => s + r.s.total!, 0) / scored.length) : null
  const openRow = rows.find((r) => r.p.id === open)

  const whyTop = (s: AutoScore) => {
    const { best } = bestWorst(s)
    return `${s.done} of ${s.due} done${best && best.done === best.due && s.lines.length > 1 ? ` · full marks on ${lineName(best)}` : ''}`
  }
  const whyLow = (s: AutoScore) => {
    const { worst } = bestWorst(s)
    return `${s.done} of ${s.due} done${worst && worst.done < worst.due ? ` · weakest: ${lineName(worst)} (${worst.done} of ${worst.due})` : ''}`
  }

  return (
    <div className="pulse">
      <div className="pulse-head">
        <div style={{ width: 200 }}>
          <SearchSelect value={month} onChange={(v) => setMonth(v ?? monthStart())} options={monthsBack(6).map((m) => ({ value: m, label: fmtMonth(m) }))} />
        </div>
        <span className="muted small">
          {fmtDay(month)} to {fmtDay(to)}
          {avg != null && rows.length > 1 ? ` · team average ${avg}/100` : ''}
        </span>
      </div>

      {!tasks ? (
        <div className="empty">Loading…</div>
      ) : (
        <>
          {(top.length > 0 || low.length > 0) && rows.length > 1 && (
            <div className="pulse-board">
              <section className="pulse-col">
                <h4>
                  <TrendingUp size={15} /> Top
                </h4>
                {top.map((r, i) => (
                  <button key={r.p.id} type="button" className="pulse-person" onClick={() => setOpen(r.p.id)}>
                    <span className="pulse-rank">{i + 1}</span>
                    <Avatar name={r.p.name} size={30} />
                    <span className="pulse-who">
                      <b>{r.p.name}</b>
                      <small>
                        {r.team} · {whyTop(r.s)}
                      </small>
                    </span>
                    <span className="pulse-score is-good">{r.s.total}</span>
                  </button>
                ))}
              </section>
              <section className="pulse-col">
                <h4>
                  <TrendingDown size={15} /> Lowest
                </h4>
                {low.length ? (
                  low.map((r) => (
                    <button key={r.p.id} type="button" className="pulse-person" onClick={() => setOpen(r.p.id)}>
                      <span className="pulse-rank">!</span>
                      <Avatar name={r.p.name} size={30} />
                      <span className="pulse-who">
                        <b>{r.p.name}</b>
                        <small>
                          {r.team} · {whyLow(r.s)}
                        </small>
                      </span>
                      <span className="pulse-score is-bad">{r.s.total}</span>
                    </button>
                  ))
                ) : (
                  <div className="muted small">Not enough people with work yet.</div>
                )}
              </section>
            </div>
          )}

          <section className="panel">
            <div className="panel-head">
              <h3>Scorecards · {fmtMonth(month)}</h3>
              <span className="muted small">Click a person for the breakdown</span>
            </div>
            {!rows.length ? (
              <Empty icon={Award}>No one here yet.</Empty>
            ) : (
              <div className="pulse-teams">
                {rows.map((r, i) => (
                  <button key={r.p.id} type="button" className="pulse-team-row sc-row" onClick={() => setOpen(r.p.id)}>
                    <span className="sc-who">
                      <span className="muted small sc-rank">{r.s.total != null ? i + 1 : ''}</span>
                      <Avatar name={r.p.name} size={24} />
                      <span>
                        <b>{r.p.name}</b>
                        <small className="muted">{r.team || 'No team'}</small>
                      </span>
                    </span>
                    <div className="kra-bar">
                      <div style={{ width: `${r.s.total ?? 0}%` }} />
                    </div>
                    <b>{r.s.total != null ? `${r.s.total}/100` : '–'}</b>
                    <span className="muted small">{r.s.due ? `${r.s.done} of ${r.s.due} done` : 'no task due'}</span>
                  </button>
                ))}
              </div>
            )}
            <p className="muted small pulse-note">
              Updates by itself: a task marked done adds its points at once. Each KRA counts by its weight; tasks without a KRA count as Other work. Only tasks due up to {month === monthStart() ? 'today' : 'the month end'} count. Top and lowest need 3 tasks or more.
            </p>
          </section>
        </>
      )}
      {openRow && <AutoScoreDrawer name={openRow.p.name} sub={openRow.team} month={month} s={openRow.s} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** one person's scorecard: each KRA's tasks done, points, and what is still not done */
export function AutoScoreDrawer({ name, sub, month, s, onClose }: { name: string; sub?: string; month: string; s: AutoScore; onClose: () => void }) {
  const open = s.lines.flatMap((l) => l.open.map((t) => ({ t, l })))
  return (
    <Drawer
      open
      width={640}
      onClose={onClose}
      title={`${name} · ${fmtMonth(month)}`}
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="sc-head">
        <div>
          <b>{s.total ?? '–'}</b>
          <small> / 100</small>
        </div>
        <span className="muted small">
          {sub ? `${sub} · ` : ''}
          {s.due ? `${s.done} of ${s.due} tasks done` : 'No task due yet'}
        </span>
      </div>
      {!s.lines.length ? (
        <Empty icon={Award}>No task was due in this month yet.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>KRA</th>
                <th className="num">Done</th>
                <th style={{ width: 120 }} />
                <th className="num">Points</th>
              </tr>
            </thead>
            <tbody>
              {s.lines.map((l) => (
                <tr key={l.id}>
                  <td>
                    {l.code && <b>{l.code} </b>}
                    {l.name}
                  </td>
                  <td className="num">
                    {l.done}/{l.due}
                  </td>
                  <td>
                    <div className="kra-bar">
                      <div style={{ width: `${Math.round((l.done / l.due) * 100)}%` }} />
                    </div>
                  </td>
                  <td className="num" style={{ whiteSpace: 'nowrap' }}>
                    <b>{l.pts}</b> <span className="muted small">/ {l.max}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!!open.length && (
        <>
          <h4 className="sc-sub">Not done yet · {open.length}</h4>
          <div className="perf-dead">
            {open.slice(0, 20).map(({ t, l }) => (
              <div key={t.id}>
                <span>
                  {t.title}
                  <span className="muted small"> · {l.code || 'Other'}</span>
                </span>
                <b className={t.due_on < today() ? 'danger-text' : undefined}>{fmtDay(t.due_on)}</b>
              </div>
            ))}
            {open.length > 20 && <p className="muted small">+ {open.length - 20} more on the Tasks page</p>}
          </div>
        </>
      )}
    </Drawer>
  )
}
