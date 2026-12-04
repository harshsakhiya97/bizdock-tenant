import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Gift, GraduationCap, Lock, Plus, Repeat, ShieldCheck, Undo2 } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { isStaff } from '@/auth/staff'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Hint, Label, TextArea, TextInput } from '@/components/Field'
import { MultiSelect } from '@/components/MultiSelect'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageFoot, PageHead, SearchInput, StatCard, Tabs } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { endOf, listPlans, type Plan } from './api'

type Row = {
  id: string
  lead_id: string
  student: string
  phone: string | null
  email: string | null
  product_id: string
  course: string
  given_on: string
  note: string | null
  access_kind: 'subscription' | 'free' | 'course' | null
  subscription_id: string | null
  plan: string | null
  suggest_id: string | null
  suggest: string | null
  subs: { id: string; label: string }[]
  /** why it looks off */
  issues: string[]
}
const KIND = {
  subscription: { label: 'Subscription', badge: 'badge-info' },
  free: { label: 'Given free', badge: 'badge-muted' },
  course: { label: 'Course purchase', badge: 'badge-success' },
} as const
const TABS = ['To review', 'Subscription', 'Given free', 'Course purchase', 'All'] as const
type Tab = (typeof TABS)[number]
const day = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
/** "Given on TagMango · access ended 01 Sep 2026" → "ended 01 Sep 2026" */
const accessOf = (note: string | null) => (note ?? '').replace(/^Given on TagMango\s*·\s*access\s*/i, '') || '—'

/** Access review: TagMango manual accesses (₹0 "Given on TagMango"). Mark each one as part of a subscription, given free, or a course purchase.
    Owner, Admin / HR and support only. */
export function AccessReviewPage() {
  const tenant = useTenant()
  const { membership } = useAuth()
  const staff = isStaff(membership)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [plans, setPlans] = useState<Plan[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('To review')
  const [q, setQ] = useState('')
  const [courses, setCourses] = useState<string[]>([])
  const [issues, setIssues] = useState<string[]>([])
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(50)
  const [busy, setBusy] = useState(false)
  const [newSub, setNewSub] = useState<Row[] | null>(null)

  const load = useCallback(() => {
    db()
      .rpc('access_review_list', { p_tenant: tenant.id })
      .then(({ data, error: e }) => (e ? setError(e.message) : setRows((data ?? []) as Row[])))
  }, [tenant.id])
  useEffect(() => {
    if (!staff) return
    load()
    listPlans(tenant.id).then(setPlans, () => undefined)
  }, [load, staff, tenant.id])
  useEffect(() => (setPage(1), setPicked(new Set())), [tab, q, courses, issues])

  const all = rows ?? []
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return all.filter(
      (r) =>
        (tab === 'All' ||
          (tab === 'To review' ? !r.access_kind : tab === 'Subscription' ? r.access_kind === 'subscription' : tab === 'Given free' ? r.access_kind === 'free' : r.access_kind === 'course')) &&
        (!courses.length || courses.includes(r.course)) &&
        (!issues.length || issues.some((i) => (i === '__none' ? !r.issues.length : r.issues.includes(i)))) &&
        (!t || `${r.student} ${r.phone ?? ''} ${r.email ?? ''} ${r.course}`.toLowerCase().includes(t)),
    )
  }, [all, tab, q, courses, issues])
  const paged = shown.slice((page - 1) * perPage, page * perPage)
  const count = (k: Row['access_kind']) => all.filter((r) => r.access_kind === k).length
  const issueOpts = useMemo(() => [...[...new Set(all.flatMap((r) => r.issues))].sort().map((i) => ({ value: i, label: `${i} (${all.filter((r) => r.issues.includes(i)).length})` })), { value: '__none', label: 'Nothing odd' }], [all])
  const courseOpts = useMemo(() => [...new Set(all.map((r) => r.course))].sort().map((c) => ({ value: c, label: c })), [all])
  const sel = all.filter((r) => picked.has(r.id))
  const oneStudent = sel.length > 0 && sel.every((r) => r.lead_id === sel[0].lead_id)

  if (!staff)
    return (
      <div className="card">
        <Empty icon={Lock}>
          <b>No access</b>
          <div>Only the Owner, Admin / HR and support can rectify data.</div>
        </Empty>
      </div>
    )

  async function mark(ids: string[], kind: Row['access_kind'], sub?: string | null) {
    setBusy(true)
    setError(null)
    const { data, error: e } = await db().rpc('access_review_set', { p_tenant: tenant.id, p_ids: ids, p_kind: kind, p_sub: sub ?? null })
    setBusy(false)
    if (e) return setError(e.message)
    setNotice(`${data ?? ids.length} ${ids.length === 1 ? 'access' : 'accesses'} ${kind ? `marked “${KIND[kind].label}”` : 'back to review'}.`)
    setPicked(new Set())
    load()
  }
  /** the suggested subscription for each picked row (rows with none are skipped) */
  async function toSuggested(list: Row[]) {
    const bySub = new Map<string, string[]>()
    for (const r of list) if (r.suggest_id) bySub.set(r.suggest_id, [...(bySub.get(r.suggest_id) ?? []), r.id])
    if (!bySub.size) return setError('None of these students has a subscription yet. Use “New subscription”.')
    for (const [sub, ids] of bySub) await mark(ids, 'subscription', sub)
    const skipped = list.length - [...bySub.values()].flat().length
    if (skipped) setNotice(`Linked ${list.length - skipped}; ${skipped} have no subscription yet.`)
  }

  function exportCsv() {
    const out: unknown[][] = [['Student', 'Phone', 'Email', 'Course', 'Given on', 'Access', 'Why it looks off', 'Marked as', 'Subscription']]
    for (const r of shown) out.push([r.student, r.phone, r.email, r.course, r.given_on, accessOf(r.note), r.issues.join(' · '), r.access_kind ? KIND[r.access_kind].label : 'To review', r.plan ?? ''])
    downloadCsv(out, 'access-review')
  }

  return (
    <>
      <PageHead
        title="Rectify Data"
        subtitle="Accesses given by hand on TagMango come in as ₹0 purchases. Mark each one: part of a subscription, given free, or a real course purchase. Once marked as subscription or free, they no longer count as course students."
        onExport={exportCsv}
      />
      {error && <div className="alert alert-error small">{error}</div>}
      {notice && <div className="alert alert-success small">{notice}</div>}
      <div className="stat-grid">
        <StatCard icon={ShieldCheck} tone="warning" value={all.filter((r) => !r.access_kind).length} label="To review" onClick={() => setTab('To review')} />
        <StatCard icon={Repeat} tone="info" value={count('subscription')} label="Subscription" onClick={() => setTab('Subscription')} />
        <StatCard icon={Gift} tone="ink" value={count('free')} label="Given free" onClick={() => setTab('Given free')} />
        <StatCard icon={GraduationCap} tone="success" value={count('course')} label="Course purchase" onClick={() => setTab('Course purchase')} />
      </div>
      <section className="panel">
        <div className="panel-filters">
          <Tabs tabs={[...TABS]} value={tab} onChange={(t) => setTab(t as Tab)} />
          <SearchInput placeholder="Student, phone, email or course" value={q} onChange={setQ} width={240} />
          <div style={{ width: 240 }}>
            <MultiSelect value={courses} onChange={setCourses} options={courseOpts} placeholder="All courses" noun="courses" />
          </div>
          <div style={{ width: 260 }}>
            <MultiSelect value={issues} onChange={setIssues} options={issueOpts} placeholder="Any reason" noun="reasons" />
          </div>
        </div>
        {sel.length > 0 && (
          <div className="ar-bulk">
            <b>{sel.length} picked</b>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void toSuggested(sel)} title="Each to the student’s suggested subscription">
              <Repeat size={14} /> To their subscription
            </Button>
            <Button size="sm" variant="outline" disabled={busy || !oneStudent} onClick={() => setNewSub(sel)} title={oneStudent ? '' : 'Pick accesses of one student'}>
              <Plus size={14} /> New subscription
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void mark(sel.map((r) => r.id), 'free')}>
              <Gift size={14} /> Given free
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void mark(sel.map((r) => r.id), 'course')}>
              <GraduationCap size={14} /> Course purchase
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void mark(sel.map((r) => r.id), null)}>
              <Undo2 size={14} /> Back to review
            </Button>
          </div>
        )}
        {!rows ? (
          <div className="empty">Loading…</div>
        ) : !shown.length ? (
          <Empty icon={ShieldCheck}>{tab === 'To review' ? 'Nothing left to review.' : 'Nothing here.'}</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 32 }}>
                    <input
                      type="checkbox"
                      aria-label="Pick all on this page"
                      checked={paged.length > 0 && paged.every((r) => picked.has(r.id))}
                      onChange={(e) => setPicked(new Set(e.target.checked ? [...picked, ...paged.map((r) => r.id)] : [...picked].filter((id) => !paged.some((r) => r.id === id))))}
                    />
                  </th>
                  <th>Student</th>
                  <th>Course given</th>
                  <th>Given on</th>
                  <th>Why it looks off</th>
                  <th>Marked as</th>
                  <th>Subscription</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Pick ${r.student}`}
                        checked={picked.has(r.id)}
                        onChange={(e) => {
                          const n = new Set(picked)
                          if (e.target.checked) n.add(r.id)
                          else n.delete(r.id)
                          setPicked(n)
                        }}
                      />
                    </td>
                    <td>
                      <Link to={`/customers/${r.lead_id}`}>
                        <b>{r.student || '—'}</b>
                      </Link>
                      <div className="muted small">{r.phone ?? r.email ?? ''}</div>
                    </td>
                    <td className="small">{r.course}</td>
                    <td className="nowrap">
                      {day(r.given_on)}
                      <div className="muted small">access {accessOf(r.note)}</div>
                    </td>
                    <td className="small" style={{ minWidth: 220 }}>
                      {r.issues.length ? r.issues.map((i) => <div key={i} className="text-danger">• {i}</div>) : <span className="muted">—</span>}
                    </td>
                    <td>{r.access_kind ? <span className={`badge ${KIND[r.access_kind].badge}`}>{KIND[r.access_kind].label}</span> : <span className="badge badge-warning">To review</span>}</td>
                    <td style={{ minWidth: 260 }}>
                      {r.subs.length ? (
                        <SearchSelect
                          value={r.subscription_id}
                          onChange={(v) => v && void mark([r.id], 'subscription', v)}
                          options={r.subs.map((s) => ({ value: s.id, label: s.label }))}
                          placeholder={r.suggest ? `Suggested: ${r.suggest}` : 'Pick a subscription'}
                        />
                      ) : (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNewSub([r])}>
                          <Plus size={14} /> New subscription
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!!shown.length && <PageFoot total={shown.length} page={page} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />}
      </section>

      {newSub && (
        <NewSubDrawer
          rows={newSub}
          plans={plans.filter((p) => p.is_active)}
          onClose={() => setNewSub(null)}
          onSave={async (v) => {
            const { error: e } = await db().rpc('access_review_new_sub', {
              p_tenant: tenant.id,
              p_lead: newSub[0].lead_id,
              p_plan: v.plan,
              p_start: v.start,
              p_end: v.end,
              p_amount: v.amount,
              p_note: v.note,
              p_ids: newSub.map((r) => r.id),
            })
            if (e) throw new Error(e.message)
            setNewSub(null)
            setNotice(`Subscription added for ${newSub[0].student} with ${newSub.length} ${newSub.length === 1 ? 'access' : 'accesses'}.`)
            setPicked(new Set())
            load()
          }}
        />
      )}
    </>
  )
}

/** a subscription for the student, made from their accesses: plan, start (the first access by default), end, amount */
function NewSubDrawer({ rows, plans, onClose, onSave }: { rows: Row[]; plans: Plan[]; onClose: () => void; onSave: (v: { plan: string; start: string; end: string; amount: number; note: string }) => Promise<void> }) {
  const first = [...rows].sort((a, b) => a.given_on.localeCompare(b.given_on))[0]
  const fit = plans.find((p) => rows.some((r) => p.fixed_courses.includes(r.product_id))) ?? plans[0]
  const [plan, setPlan] = useState<string | null>(fit?.id ?? null)
  const pl = plans.find((p) => p.id === plan) ?? null
  const [start, setStart] = useState(first.given_on)
  const [end, setEnd] = useState(pl ? endOf(first.given_on, pl.months) : '')
  useEffect(() => setEnd(pl ? endOf(start, pl.months) : ''), [pl, start])
  const [amount, setAmount] = useState(String(pl?.price ?? ''))
  useEffect(() => setAmount(String(pl?.price ?? '')), [pl])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function save() {
    if (!plan) return setError('Pick the plan.')
    if (!start || !end || end < start) return setError('Check the dates.')
    setBusy(true)
    setError(null)
    try {
      await onSave({ plan, start, end, amount: Number(amount) || 0, note })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Drawer
      open
      width={540}
      onClose={onClose}
      title={`New subscription · ${first.student}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Add subscription'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Accesses in it">
        <div className="small">{rows.map((r) => r.course).join(' · ')}</div>
        <Hint>A record only: nothing is ordered on TagMango (they already have these accesses). Add its part payments on the student’s Subscriptions tab.</Hint>
      </FormSection>
      <FormSection title="Subscription">
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="ns-plan" required>
              Plan
            </Label>
            <SearchSelect id="ns-plan" value={plan} onChange={setPlan} options={plans.map((p) => ({ value: p.id, label: p.name }))} />
          </div>
          <div>
            <Label htmlFor="ns-start" required>
              Starts on
            </Label>
            <TextInput id="ns-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="ns-end" required>
              Ends on
            </Label>
            <TextInput id="ns-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="ns-amt">Amount (₹)</Label>
            <TextInput id="ns-amt" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="span-2">
            <Label htmlFor="ns-note">Note</Label>
            <TextArea id="ns-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
      </FormSection>
    </Drawer>
  )
}
