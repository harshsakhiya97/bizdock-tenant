import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Award, ClipboardList, Gauge, History, ShieldCheck, TrendingUp } from 'lucide-react'
import { MultiSelect } from '@/components/MultiSelect'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, Paged, StatCard } from '@/components/ui'
import { db } from '@/lib/supabase'
import { useKept } from '@/lib/useKept'
import { useTenant } from '@/tenant/useTenant'
import { expected, FIELD_LABEL, pastSum, whoList, isOverdue, monthOf, prevMonth, pts, targetOn, todayIso, type VeChange } from './api'
import { ChangeValue } from './parts'
import { useVe } from './useVe'

const monthName = (from: string) => new Date(`${from}T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })

/** Management overview (Video Editing leads, the Owner and Admin / HR): the team's month against last month, the best
 *  editors, workload, and the history of every correction. */
export function VeManagementPage() {
  const tenant = useTenant()
  const ve = useVe()
  const d = ve.data
  const today = todayIso()
  const [monthDay, setMonthDay] = useKept(`ve.${tenant.id}.mmonth`, monthOf(today).from)
  const cur = monthOf(monthDay)
  const prev = prevMonth(monthDay)
  const [hist, setHist] = useState<VeChange[] | null>(null)
  const [fields, setFields] = useState<string[]>([])
  useEffect(() => {
    if (!ve.isLead) return
    void db()
      .rpc('ve_history', { p_tenant: tenant.id, p_since: null })
      .then(({ data }) => setHist(((data ?? []) as VeChange[]).filter((h) => h.field !== 'done_on')))
  }, [ve.isLead, tenant.id, d])

  const rows = useMemo(() => {
    if (!d) return []
    const sum = (m: string, from: string, to: string) => d.videos.filter((v) => v.assigned_to === m && v.editing_status === 'completed' && v.done_on && v.done_on >= from && v.done_on <= to).reduce((s, v) => s + (v.points ?? 0), 0)
    const tCur = targetOn(d.targets, cur.to)
    const tPrev = targetOn(d.targets, prev.to)
    // current editors, plus anyone who left who has points (from the sheet) in this month or the one before
    return whoList(ve.editors, d.past).map((w) => {
      const mem = w.id ?? ''
      const got = (from: string, to: string) => (w.id ? sum(w.id, from, to) : 0) + pastSum(d.past, w, from, to)
      const now = got(cur.from, cur.to)
      const before = got(prev.from, prev.to)
      const expNow = tCur ? expected(tCur.monthly, cur.from, cur.to, mem, d.off, w.start, w.end) : 0
      const expBefore = tPrev ? expected(tPrev.monthly, prev.from, prev.to, mem, d.off, w.start, w.end) : 0
      const given = d.videos.filter((v) => v.assigned_to === mem && v.assigned_on >= cur.from && v.assigned_on <= cur.to)
      return {
        e: { id: w.key, name: w.name, left: w.left },
        now,
        before,
        expNow,
        expBefore,
        pctNow: expNow > 0 ? Math.round((now / expNow) * 100) : null,
        pctBefore: expBefore > 0 ? Math.round((before / expBefore) * 100) : null,
        given: given.length,
        done: given.filter((v) => v.editing_status === 'completed').length,
        active: d.videos.filter((v) => v.assigned_to === mem && v.editing_status !== 'completed').length,
      }
    }).filter((r) => !r.e.left || r.now > 0 || r.before > 0 || r.expNow > 0)
  }, [d, ve.editors, cur.from, cur.to, prev.from, prev.to])

  if (d && !ve.isLead)
    return (
      <>
        <PageHead title="Performance" noExport />
        <Empty icon={ShieldCheck}>Only the Video Editing team leads, the Owner and Admin / HR see the performance overview.</Empty>
      </>
    )

  const total = (k: 'now' | 'before' | 'expNow' | 'given' | 'done' | 'active') => rows.reduce((s, r) => s + r[k], 0)
  const best = [...rows].filter((r) => r.now > 0).sort((a, b) => b.now - a.now).slice(0, 3)
  const vids = d?.videos ?? []
  const pending = vids.filter((v) => v.editing_status !== 'completed').length
  const overdue = vids.filter((v) => isOverdue(v, today)).length
  const months = Array.from({ length: 12 }, (_, i) => {
    const x = new Date(`${monthOf(today).from}T00:00:00`)
    x.setMonth(x.getMonth() - i)
    return monthOf(x.toLocaleDateString('en-CA')).from
  })
  const histShown = (hist ?? []).filter((h) => !fields.length || fields.includes(h.field))
  const change = (a: number, b: number) => {
    const diff = Math.round((a - b) * 10) / 10
    if (!b && !a) return <span className="muted">—</span>
    return <span className={diff >= 0 ? 'success-text' : 'danger-text'}>{diff >= 0 ? '▲' : '▼'} {pts(Math.abs(diff))}{b ? ` (${Math.round((diff / b) * 100)}%)` : ''}</span>
  }

  return (
    <>
      <PageHead
        title="Performance"
        subtitle="The whole team at a glance: productivity, target completion, workload and corrections."
        actions={
          <div style={{ width: 190 }}>
            <SearchSelect value={monthDay} onChange={(v) => v && setMonthDay(v)} options={months.map((m) => ({ value: m, label: monthName(m) }))} ariaLabel="Month" />
          </div>
        }
      />
      {ve.error && <div className="alert alert-error">{ve.error}</div>}
      {!d ? (
        <div className="empty">Loading…</div>
      ) : (
        <>
          <div className="stat-grid">
            <StatCard icon={TrendingUp} tone="brand" value={pts(total('now'))} label={`Team points · ${monthName(cur.from)}`} hint={`${pts(total('before'))} in ${monthName(prev.from)}`} />
            <StatCard icon={Gauge} tone="teal" value={total('expNow') ? `${Math.round((total('now') / total('expNow')) * 100)}%` : '—'} label="Monthly target done" hint={`${pts(total('now'))} of ${pts(total('expNow'))} points`} />
            <StatCard icon={ClipboardList} tone="info" value={`${total('done')} / ${total('given')}`} label="Completed / assigned" hint="videos given this month" />
            <StatCard icon={AlertTriangle} tone="danger" value={overdue} label="Overdue" hint={`${pending} pending in all`} />
          </div>
          <div className="mg-grid-2">
            <section className="panel">
              <div className="panel-head">
                <h3>
                  <Award size={16} /> Best-performing editors
                </h3>
              </div>
              {!best.length ? (
                <div className="muted small ve-pad">No points yet this month.</div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <tbody>
                      {best.map((r, i) => (
                        <tr key={r.e.id}>
                          <td>{i + 1}</td>
                          <td>
                            <b>{r.e.name}</b>
                            {r.e.left && <span className="badge badge-muted" style={{ marginLeft: 6 }}>Left</span>}
                          </td>
                          <td>{pts(r.now)} points</td>
                          <td>{r.pctNow != null ? `${r.pctNow}% of target` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <section className="panel">
              <div className="panel-head">
                <h3>Workload: active videos</h3>
              </div>
              <div className="ve-pad" style={{ display: 'grid', gap: 8 }}>
                {rows.map((r) => (
                  <div key={r.e.id} style={{ display: 'grid', gridTemplateColumns: '130px 1fr 30px', alignItems: 'center', gap: 8, fontSize: 13 }}>
                    <span>{r.e.name}</span>
                    <span style={{ height: 8, borderRadius: 4, background: 'var(--surface-muted)' }}>
                      <span style={{ display: 'block', height: 8, borderRadius: 4, width: `${(r.active / Math.max(1, ...rows.map((x) => x.active))) * 100}%`, background: 'var(--brand)' }} />
                    </span>
                    <b>{r.active}</b>
                  </div>
                ))}
              </div>
            </section>
          </div>
          <section className="panel" style={{ marginTop: 16 }}>
            <div className="panel-head">
              <h3>
                {monthName(cur.from)} vs {monthName(prev.from)}
              </h3>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Editor</th>
                    <th>Points ({monthName(cur.from)})</th>
                    <th>Target done</th>
                    <th>Points ({monthName(prev.from)})</th>
                    <th>Target done (last month)</th>
                    <th>Change</th>
                    <th>Completed / assigned</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.e.id}>
                      <td>
                        <b>{r.e.name}</b>
                            {r.e.left && <span className="badge badge-muted" style={{ marginLeft: 6 }}>Left</span>}
                      </td>
                      <td>
                        {pts(r.now)} <span className="muted">/ {pts(r.expNow)}</span>
                      </td>
                      <td>{r.pctNow != null ? <span className={`badge ${r.now >= r.expNow ? 'badge-success' : 'badge-danger'}`}>{r.pctNow}%</span> : '—'}</td>
                      <td>
                        {pts(r.before)} <span className="muted">/ {pts(r.expBefore)}</span>
                      </td>
                      <td>{r.pctBefore != null ? `${r.pctBefore}%` : '—'}</td>
                      <td>{change(r.now, r.before)}</td>
                      <td>
                        {r.done} / {r.given}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel" style={{ marginTop: 16 }}>
            <div className="panel-head">
              <h3>
                <History size={16} /> Correction history
              </h3>
              <div style={{ width: 220 }}>
                <MultiSelect
                  value={fields}
                  onChange={setFields}
                  placeholder="Every change"
                  noun="fields"
                  options={Object.entries(FIELD_LABEL)
                    .filter(([k]) => k !== 'done_on')
                    .map(([k, l]) => ({ value: k, label: l }))}
                />
              </div>
            </div>
            {!hist ? (
              <div className="empty">Loading…</div>
            ) : !histShown.length ? (
              <Empty icon={History}>No changes yet.</Empty>
            ) : (
              <Paged rows={histShown} reset={fields}>
                {(page) => (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>When</th>
                          <th>Video</th>
                          <th>Change</th>
                          <th>By</th>
                        </tr>
                      </thead>
                      <tbody>
                        {page.map((h) => (
                          <tr key={h.id}>
                            <td>{new Date(h.changed_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</td>
                            <td>
                              #{h.task_no} {h.title}
                            </td>
                            <td>
                              <ChangeValue h={h} ve={ve} />
                            </td>
                            <td>{ve.nameOf(h.changed_by)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Paged>
            )}
          </section>
        </>
      )}
    </>
  )
}
