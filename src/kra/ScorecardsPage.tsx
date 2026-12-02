import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { MultiSelect } from '@/components/MultiSelect'
import { Award, CheckCircle2, ClipboardList, Hourglass, RotateCcw, Send } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Avatar } from '@/components/Avatar'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, Paged, StatCard } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import {
  fmtMonth,
  loadScorecards,
  loadTasks,
  monthStart,
  nextMonthStart,
  points,
  RATED_BY,
  saveScorecard,
  SCORE_STATUS,
  setFor,
  type Kra,
  type Scorecard,
  type ScoreStatus,
  type WorkTask,
} from './api'
import { useWork } from './useWork'

const months = () => {
  const d = new Date()
  return [0, 1, 2, 3, 4, 5].map((i) => monthStart(new Date(d.getFullYear(), d.getMonth() - i, 1)))
}

/**
 * Monthly KPI scorecards. Each KRA is rated 1–10; points = rating ÷ 10 × weight; total out of 100.
 * Team lead rates → submits to Admin / HR → approved & published → the employee sees it. Leads are rated by Owner / Admin HR.
 */
export function ScorecardsPage({ embedded }: { embedded?: boolean } = {}) {
  const tenant = useTenant()
  const w = useWork()
  const [month, setMonth] = useState(monthStart())
  const [cards, setCards] = useState<Scorecard[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string>()
  const [st, setSt] = useState<string[]>([])
  const [open, setOpen] = useState<string | null>(null)

  const load = useCallback(() => {
    setCards(null)
    loadScorecards(tenant.id, month)
      .then(setCards)
      .catch((e: Error) => {
        setError(e.message)
        setCards([])
      })
  }, [tenant.id, month])
  useEffect(load, [load])

  const people = useMemo(() => w.scope.filter((m) => m.designation && (w.roleOf(m.id)?.level ?? 3) >= 2 && (w.isOwner || w.inHr || m.id !== w.me)), [w])
  const cardOf = useCallback((id: string) => cards?.find((c) => c.member_id === id), [cards])
  const statusOf = (id: string): ScoreStatus => cardOf(id)?.status ?? 'draft'
  const list = people.filter((p) => !st.length || st.includes(statusOf(p.id)))
  const c = (s: ScoreStatus) => people.filter((p) => statusOf(p.id) === s).length
  const isLeadOf = (id: string) => w.teamsOf(id).some((t) => w.leadOf(t) === id)

  return (
    <>
      {!embedded && <PageHead title="Scorecards" subtitle="Monthly KPI score: each KRA rated 1–10 × its weight, out of 100. Team lead rates → Admin / HR approves → published to the employee." />}
      {(error || w.error) && <div className="alert alert-error">{error || w.error}</div>}
      <Flash msg={notice} dep={notice} />
      <div className="stat-grid">
        <StatCard icon={ClipboardList} tone="ink" value={c('draft') + c('sent_back')} label="Waiting for team lead" onClick={() => setSt(['draft', 'sent_back'])} />
        <StatCard icon={Hourglass} tone="warning" value={c('submitted')} label="Waiting for approval" onClick={() => setSt(['submitted'])} />
        <StatCard icon={CheckCircle2} tone="info" value={c('approved')} label="Approved" onClick={() => setSt(['approved'])} />
        <StatCard icon={Award} tone="success" value={c('published')} label="Published" onClick={() => setSt(['published'])} />
      </div>
      <section className="panel">
        <div className="panel-filters">
          <div style={{ width: 200 }}>
            <SearchSelect value={month} onChange={(v) => setMonth(v ?? monthStart())} options={months().map((m) => ({ value: m, label: fmtMonth(m) }))} />
          </div>
          <div style={{ width: 200 }}>
            <MultiSelect value={st} onChange={setSt} placeholder="Any status" noun="statuses" options={Object.entries(SCORE_STATUS).map(([value, s]) => ({ value, label: s.label }))} />
          </div>
        </div>
        {!cards || !w.members ? (
          <div className="empty">Loading…</div>
        ) : !list.length ? (
          <Empty icon={Award}>{people.length ? 'No scorecards with this status.' : 'No one to rate yet. People need a designation with KRAs (Teams).'}</Empty>
        ) : (
          <Paged rows={list} reset={[month, st]}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Team</th>
                      <th>Team</th>
                      <th>Rated by</th>
                      <th className="num">Score</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((p) => {
                      const card = cardOf(p.id)
                      const status = statusOf(p.id)
                      const team = w.homeTeam(p.id)
                      const lead = isLeadOf(p.id)
                      return (
                        <tr key={p.id} className="is-clickable" onClick={() => setOpen(p.id)}>
                          <td>
                            <div className="row" style={{ gap: 8 }}>
                              <Avatar name={p.name} size={26} />
                              <b>{p.name}</b>
                              {lead && <span className="badge badge-brand">Lead</span>}
                            </div>
                          </td>
                          <td className="small">{team ? w.teamName.get(team) : '—'}</td>
                          <td className="small">{w.roleOf(p.id)?.name ?? p.designation}</td>
                          <td className="small">{w.roleOf(p.id)?.is_admin ? 'Owner' : lead ? 'Owner / Admin HR' : w.leadOf(team) ? w.nameOf(w.leadOf(team)) : 'Admin / HR'}</td>
                          <td className="num">
                            <b>{card?.total != null ? card.total : '—'}</b>
                            {card?.total != null && <span className="muted"> / 100</span>}
                          </td>
                          <td>
                            <span className={`badge ${SCORE_STATUS[status].badge}`}>{SCORE_STATUS[status].label}</span>
                          </td>
                          <td className="right">
                            <Button size="sm" variant="outline">
                              Open
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Paged>
        )}
      </section>
      {open && (
        <ScorecardDrawer
          memberId={open}
          month={month}
          card={cardOf(open)}
          onClose={() => setOpen(null)}
          onSaved={(m) => {
            setOpen(null)
            setNotice(m)
            load()
          }}
        />
      )}
    </>
  )
}

export function ScorecardDrawer({ memberId, month, card, onClose, onSaved }: { memberId: string; month: string; card?: Scorecard; onClose: () => void; onSaved: (m: string) => void }) {
  const tenant = useTenant()
  const { membership } = useAuth()
  const w = useWork()
  const person = (w.members ?? []).find((m) => m.id === memberId)
  const set = card?.kra_set_id ? (w.sets.find((s) => s.id === card.kra_set_id) ?? null) : setFor(w.sets, person?.designation, month)
  // every team they're in: lead KRAs where they lead, member KRAs elsewhere
  const rows: Kra[] = w.krasOf(memberId, month)
  const [ratings, setRatings] = useState<Record<string, number | null>>(() => Object.fromEntries((card?.scorecard_items ?? []).map((i) => [i.kra_id, i.rating])))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const status: ScoreStatus = card?.status ?? 'draft'
  // evidence for the rater: this month's tasks under each KRA (KRA tasks + add-on tasks given under it)
  const [tasks, setTasks] = useState<WorkTask[]>([])
  useEffect(() => {
    const end = nextMonthStart(new Date(`${month}T00:00:00`))
    loadTasks(tenant.id, month)
      .then((t) => setTasks(t.filter((x) => x.assigned_to === memberId && x.due_on < end)))
      .catch(() => setTasks([]))
  }, [tenant.id, month, memberId])
  const evidence = (kraId: string) => {
    const t = tasks.filter((x) => x.kra_id === kraId)
    return { v: t.filter((x) => x.status === 'verified').length, n: t.length, extra: t.filter((x) => x.kind === 'addon').length }
  }
  const team = w.homeTeam(memberId)
  const isLeadPerson = w.teamsOf(memberId).some((t) => w.leadOf(t) === memberId)
  const myLeadOfHim = !isLeadPerson && w.leadOf(team) === w.me && memberId !== w.me
  const approver = w.isOwner || w.inHr
  const locked = status === 'published' || month < monthStart()
  const canRate = (k: Kra) => {
    if (locked) return false
    if (k.rated_by === 'owner') return w.isOwner || (w.inHr && !w.roleOf(person?.id)?.is_admin)
    if (k.rated_by === 'admin_hr') return approver
    if (myLeadOfHim && (status === 'draft' || status === 'sent_back')) return true
    return approver
  }
  // in more than one team the weights add up past 100: scale them so the score stays out of 100
  const wSum = rows.reduce((t, k) => t + Number(k.weight), 0)
  const scale = wSum > 100 ? 100 / wSum : 1
  const weights = Object.fromEntries(rows.map((k) => [k.id, Number(k.weight) * scale]))
  const total = Math.round(rows.reduce((t, k) => t + points(ratings[k.id], weights[k.id]), 0) * 10) / 10

  async function save(next: ScoreStatus, msg: string) {
    if (!set) return
    if (next !== 'draft' && next !== 'sent_back' && rows.some((k) => !ratings[k.id])) return setError('Rate every KRA from 1 to 10 first.')
    setBusy(true)
    setError(null)
    try {
      const t = await saveScorecard(tenant.id, { id: card?.id, member_id: memberId, month, kra_set_id: set.id }, ratings, weights, next, membership?.id)
      onSaved(msg.replace('{t}', String(t)))
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  const flow: [string, boolean][] = [
    ['Team lead rates', status !== 'draft'],
    ['Admin / HR approves', status === 'approved' || status === 'published'],
    ['Published', status === 'published'],
  ]

  return (
    <Drawer
      open
      width={820}
      onClose={onClose}
      title={`${person?.name ?? 'Scorecard'} · ${fmtMonth(month)}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            {!locked && myLeadOfHim && (status === 'draft' || status === 'sent_back') && (
              <>
                <Button variant="outline" disabled={busy} onClick={() => void save('draft', 'Ratings saved as draft.')}>
                  Save draft
                </Button>
                <Button disabled={busy} onClick={() => void save('submitted', `Sent to Admin / HR · {t}/100.`)}>
                  <Send size={14} /> Submit to Admin / HR
                </Button>
              </>
            )}
            {!locked && approver && (
              <>
                {(status === 'submitted' || status === 'approved') && (
                  <Button variant="outline" disabled={busy} onClick={() => void save('sent_back', 'Sent back to the team lead.')}>
                    <RotateCcw size={14} /> Send back
                  </Button>
                )}
                <Button disabled={busy} onClick={() => void save('published', `${person?.name}'s scorecard published · {t}/100.`)}>
                  <CheckCircle2 size={14} /> Approve & publish
                </Button>
              </>
            )}
          </div>
        </>
      }
    >
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <span className="muted small">
          {person?.designation} · {team ? w.teamName.get(team) : 'No team'} · KRA v{set?.version ?? '—'}
        </span>
        <span className={`badge ${SCORE_STATUS[status].badge}`}>{SCORE_STATUS[status].label}</span>
      </div>
      <div className="kra-flow">
        {flow.map(([t, ok], i) => (
          <span key={t}>
            {i > 0 && <i>→</i>}
            <b className={ok ? 'is-ok' : ''}>{t}</b>
          </span>
        ))}
      </div>
      {!set ? (
        <Empty icon={Award}>No KRAs for this designation yet (KRA Setup).</Empty>
      ) : (
        <FormSection title="KRAs" description="Points = rating ÷ 10 × weight">
          <div className="table-wrap">
            <table className="table kra-score">
              <thead>
                <tr>
                  <th>KRA</th>
                  <th className="num">Weight</th>
                  <th>Rated by</th>
                  <th title="Verified tasks this month / all tasks under the KRA">Tasks</th>
                  <th>Rating</th>
                  <th className="num">Points</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((k, i) => (
                  <Fragment key={k.id}>
                    {k.section && k.section !== rows[i - 1]?.section && (
                      <tr key={`s${k.section}`} className="kra-sec">
                        <td colSpan={5}>{k.section === 'A' ? 'A. Team / lead performance' : 'B. Individual performance'}</td>
                        <td className="num">
                          {(() => {
                            const part = rows.filter((x) => x.section === k.section)
                            const got = Math.round(part.reduce((t, x) => t + points(ratings[x.id], weights[x.id]), 0) * 10) / 10
                            return `${got} / ${part.reduce((t, x) => t + Number(x.weight), 0)}`
                          })()}
                        </td>
                      </tr>
                    )}
                    <tr>
                      <td>
                        <b>{k.code}</b> {k.name}
                      </td>
                      <td className="num">{Number(k.weight)}%</td>
                      <td className="small">{RATED_BY[k.rated_by]}</td>
                      <td className="small nowrap">
                        {(() => {
                          const e = evidence(k.id)
                          return e.n ? (
                            <span title={e.extra ? `${e.extra} add-on` : undefined}>
                              <b>{e.v}</b>/{e.n} verified{e.extra ? ` · +${e.extra}` : ''}
                            </span>
                          ) : (
                            <span className="muted">—</span>
                          )
                        })()}
                      </td>
                      <td>
                        {canRate(k) ? (
                          <input
                            className="input kra-rate"
                            type="number"
                            min={1}
                            max={10}
                            placeholder="1–10"
                            value={ratings[k.id] ?? ''}
                            onChange={(e) => {
                              const v = e.target.value ? Math.max(1, Math.min(10, Number(e.target.value))) : null
                              setRatings((r) => ({ ...r, [k.id]: v }))
                            }}
                          />
                        ) : ratings[k.id] ? (
                          `${ratings[k.id]}/10`
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="num">
                        <b>{ratings[k.id] ? points(ratings[k.id], weights[k.id]) : '—'}</b>
                      </td>
                    </tr>
                  </Fragment>
                ))}
                <tr className="kra-total">
                  <td colSpan={5}>Total monthly KPI score</td>
                  <td className="num">
                    <b>{total}</b> / 100
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </FormSection>
      )}
      {locked && <p className="muted small">Locked. Scored on KRA version v{set?.version}; later KRA changes don't change this month.</p>}
    </Drawer>
  )
}
