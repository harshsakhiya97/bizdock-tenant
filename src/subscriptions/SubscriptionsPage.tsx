import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { AlarmClock, Ban, CalendarClock, IndianRupee, Pencil, Plus, Repeat, Send, Trash2, Users } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { StudentPick } from '@/affiliates/AffiliateLinksPage'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Hint, Label, Select, TextArea, TextInput } from '@/components/Field'
import { MultiSelect } from '@/components/MultiSelect'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, Empty, PageFoot, PageHead, SearchInput, StatCard, Tabs } from '@/components/ui'
import { downloadCsv } from '@/lib/csv'
import { listProducts } from '@/masters/api'
import type { ProductRow } from '@/masters/types'
import { useTenant } from '@/tenant/useTenant'
import { addSub, batchNo, cancelSub, endOf, listContinued, listPlans, listSubs, savePlan, sendToTagMango, STATUS, type Plan, type Sub, type SubPart } from './api'

const n = (v: number) => Number(v ?? 0).toLocaleString('en-IN')
const rs = (v: number) => `₹${Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
const day = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const today = () => new Date().toLocaleDateString('en-CA')
const PAY_MODES = ['Bank transfer', 'UPI', 'Cash', 'Card', 'Cheque', 'TagMango', 'Other']
const TABS = ['Active', 'Expiring soon', 'Dues', 'Expired', 'Carried on', 'All', 'Plans'] as const
type Tab = (typeof TABS)[number]
type Cont = Map<string, { how: string; on: string | null }>
/** an expired plan whose student carried on (bought a Sampann Sadhana batch or a newer plan): not "Expired" for follow-up */
const carried = (s: Sub, c: Cont) => s.status === 'expired' && c.has(s.id)
const inTab = (s: Sub, t: Tab, c: Cont) =>
  t === 'All'
    ? true
    : t === 'Dues'
      ? s.pending > 0 && s.status !== 'cancelled'
      : t === 'Active'
        ? s.status === 'active' || s.status === 'expiring' || s.status === 'upcoming'
        : t === 'Expiring soon'
          ? s.status === 'expiring'
          : t === 'Carried on'
            ? carried(s, c)
            : s.status === 'expired' && !c.has(s.id)

/** Subscriptions: a student gets several courses / batches for 6 or 12 months. Active, expiring and expired, with reports; and the plans. */
export function SubscriptionsPage() {
  const tenant = useTenant()
  const { membership } = useAuth()
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>('Active')
  const [subs, setSubs] = useState<Sub[] | null>(null)
  const [cont, setCont] = useState<Cont>(new Map())
  const [plans, setPlans] = useState<Plan[]>([])
  const [products, setProducts] = useState<ProductRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [planPick, setPlanPick] = useState<string[]>([])
  const [source, setSource] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(20)
  const [adding, setAdding] = useState(false)
  const [planEdit, setPlanEdit] = useState<Plan | 'new' | null>(null)
  const [cancelling, setCancelling] = useState<Sub | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    listSubs(tenant.id).then(setSubs, (e: Error) => setError(e.message))
    listContinued(tenant.id).then(setCont, () => undefined)
    listPlans(tenant.id).then(setPlans, (e: Error) => setError(e.message))
  }, [tenant.id])
  useEffect(() => {
    load()
    listProducts(tenant.id).then(setProducts, () => undefined)
  }, [load, tenant.id])
  useEffect(() => setPage(1), [tab, q, planPick, source, perPage])

  const all = subs ?? []
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return all.filter(
      (s) =>
        inTab(s, tab, cont) &&
        (!planPick.length || planPick.includes(s.plan_id)) &&
        (!source.length || source.includes(s.source)) &&
        (!t || `${s.student} ${s.phone ?? ''} ${s.plan}`.toLowerCase().includes(t)),
    )
  }, [all, tab, q, planPick, source, cont])
  const live = all.filter((s) => s.status === 'active' || s.status === 'expiring' || s.status === 'upcoming')
  const stats = {
    active: live.length,
    expiring: all.filter((s) => s.status === 'expiring').length,
    expired: all.filter((s) => s.status === 'expired' && !cont.has(s.id)).length,
    carried: all.filter((s) => carried(s, cont)).length,
    revenue: live.reduce((a, s) => a + s.amount, 0),
    pending: all.filter((s) => s.status !== 'cancelled').reduce((a, s) => a + s.pending, 0),
    overdue: all.filter((s) => s.status !== 'cancelled' && s.pending > 0 && s.next_due_on && s.next_due_on < today()).length,
  }

  function exportCsv() {
    const out: unknown[][] = [['Student', 'Phone', 'Plan', 'Start', 'End', 'Renewal', 'Days left', 'Status', 'From batch', 'Amount', 'Paid', 'Pending', 'Parts paid', 'Last paid on', 'Last paid', 'Next due on', 'Next due', 'Source', 'Courses given', 'Note']]
    for (const s of shown)
      out.push([s.student, s.phone, s.plan, s.start_date, s.end_date, s.renewal_on, s.days_left, carried(s, cont) ? `Carried on: ${cont.get(s.id)?.how ?? ''}` : STATUS[s.status].label, s.start_batch ?? '', s.amount, s.paid, s.pending, s.payments, s.last_paid_on ?? '', s.last_paid_amount ?? '', s.next_due_on ?? '', s.next_due_amount ?? '', s.source === 'tagmango' ? 'TagMango' : s.source === 'import' ? 'Imported' : 'CRM', s.courses.map((c) => c.name).join(' · '), s.note ?? ''])
    downloadCsv(out, `subscriptions-${tab.toLowerCase().replace(/\s+/g, '-')}`)
  }

  return (
    <>
      <PageHead
        title="Subscriptions"
        subtitle="Students on a 6-month or 1-year plan get its courses and batches; new batches are added to them as they open. Reminders go 7 days and 1 day before the end."
        onExport={tab === 'Plans' ? undefined : exportCsv}
        noExport={tab === 'Plans'}
        actions={
          tab === 'Plans' ? (
            <Button onClick={() => setPlanEdit('new')}>
              <Plus size={15} /> New plan
            </Button>
          ) : (
            <Button onClick={() => setAdding(true)} disabled={!plans.some((p) => p.is_active)}>
              <Plus size={15} /> Add subscription
            </Button>
          )
        }
      />
      {error && <div className="alert alert-error small">{error}</div>}
      {notice && <div className="alert alert-success small">{notice}</div>}
      <div className="stat-grid">
        <StatCard icon={Users} tone="success" value={n(stats.active)} label="Active" onClick={() => setTab('Active')} />
        <StatCard icon={AlarmClock} tone="warning" value={n(stats.expiring)} label="Expiring soon" hint="within 15 days" onClick={() => setTab('Expiring soon')} />
        <StatCard icon={CalendarClock} tone="info" value={n(stats.expired)} label="Expired" hint={stats.carried ? `${n(stats.carried)} more carried on (batch or new plan)` : undefined} onClick={() => setTab('Expired')} />
        <StatCard icon={IndianRupee} tone="danger" value={rs(stats.pending)} label="Pending (OS)" hint={stats.overdue ? `${stats.overdue} past their due date` : `${rs(stats.revenue)} active value`} onClick={() => setTab('Dues')} />
      </div>
      <section className="panel">
        <div className="panel-filters">
          <Tabs tabs={[...TABS]} value={tab} onChange={(t) => setTab(t as Tab)} />
          {tab !== 'Plans' && (
            <>
              <SearchInput placeholder="Student, phone or plan" value={q} onChange={setQ} width={240} />
              <div style={{ width: 220 }}>
                <MultiSelect value={planPick} onChange={setPlanPick} options={plans.map((p) => ({ value: p.id, label: p.name }))} placeholder="All plans" noun="plans" />
              </div>
              <div style={{ width: 170 }}>
                <MultiSelect
                  value={source}
                  onChange={setSource}
                  options={[
                    { value: 'crm', label: 'Added in the CRM' },
                    { value: 'tagmango', label: 'Bought on TagMango' },
                    { value: 'import', label: 'Imported from a sheet' },
                  ]}
                  placeholder="Any source"
                  noun="sources"
                />
              </div>
            </>
          )}
        </div>
        {tab === 'Plans' ? (
          <PlansTable plans={plans} products={products} onEdit={setPlanEdit} counts={all} />
        ) : !subs ? (
          <div className="empty">Loading…</div>
        ) : !shown.length ? (
          <Empty icon={Repeat}>{all.length ? 'No subscriptions here.' : 'No subscriptions yet. Add one, or they come in from TagMango Edition purchases.'}</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Plan</th>
                  <th>Period</th>
                  <th>Status</th>
                  <th>Courses given</th>
                  <th className="num">Amount</th>
                  <th className="num">Pending</th>
                  <th>Last paid</th>
                  <th>Next due</th>
                  <th>Renewal</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.slice((page - 1) * perPage, page * perPage).map((s) => {
                  const failed = s.courses.filter((c) => c.tm === 'failed').length
                  const waiting = s.courses.filter((c) => c.tm !== 'sent').length
                  return (
                    <tr key={s.id} className="is-clickable" onClick={() => navigate(`/customers/${s.lead_id}`)}>
                      <td>
                        <b>{s.student || '—'}</b>
                        <div className="muted small">{s.phone ?? ''}</div>
                      </td>
                      <td>
                        {s.plan}
                        <div className="muted small">
                          {s.start_batch ? `From batch ${s.start_batch}` : ''}
                          {s.source === 'tagmango' ? `${s.start_batch ? ' · ' : ''}TagMango` : ''}
                        </div>
                      </td>
                      <td className="nowrap">
                        {day(s.start_date)} – {day(s.end_date)}
                        <div className="muted small">{s.status === 'expired' ? `ended ${-s.days_left} days ago` : s.status === 'cancelled' ? 'cancelled' : `${s.days_left} days left`}</div>
                      </td>
                      <td>
                        {carried(s, cont) ? (
                          <>
                            <span className="badge badge-success">Carried on</span>
                            <div className="muted small">
                              {cont.get(s.id)?.how}
                              {cont.get(s.id)?.on ? ` · ${day(cont.get(s.id)?.on ?? null)}` : ''}
                            </div>
                          </>
                        ) : (
                          <span className={`badge ${STATUS[s.status].badge}`}>{STATUS[s.status].label}</span>
                        )}
                      </td>
                      <td className="small" title={s.courses.map((c) => `${c.name}${c.tm === 'sent' ? ' · on TagMango' : c.tm === 'failed' ? ` · TagMango: ${c.error ?? 'failed'}` : ''}`).join('\n')}>
                        {s.source !== 'crm' ? (
                          <span className="muted">{s.source === 'tagmango' ? 'Given by the TagMango Edition' : 'Imported record'}</span>
                        ) : s.courses.length ? (
                          <>
                            {s.courses.length} {s.courses.length === 1 ? 'course' : 'courses'}
                            {failed > 0 ? <div className="text-danger">{failed} not on TagMango</div> : waiting > 0 ? <div className="muted">{waiting} to send to TagMango</div> : <div className="muted">all on TagMango</div>}
                          </>
                        ) : (
                          <span className="muted">none open yet</span>
                        )}
                      </td>
                      <td className="num">
                        {rs(s.amount)}
                        <div className="muted small">paid {rs(s.paid)}</div>
                      </td>
                      <td className="num">{s.pending > 0 ? <b className="text-danger">{rs(s.pending)}</b> : <span className="muted">—</span>}</td>
                      <td className="nowrap">
                        {s.last_paid_on ? day(s.last_paid_on) : s.payments ? 'date not noted' : <span className="muted">—</span>}
                        {s.last_paid_amount != null && <div className="muted small">{rs(s.last_paid_amount)} · {s.payments} {s.payments === 1 ? 'part' : 'parts'}</div>}
                      </td>
                      <td className="nowrap">
                        {s.pending > 0 && s.next_due_on ? (
                          <span className={s.next_due_on < today() ? 'text-danger' : undefined}>
                            {day(s.next_due_on)}
                            <div className="small">{s.next_due_amount ? rs(s.next_due_amount) : ''}{s.next_due_on < today() ? ' · overdue' : ''}</div>
                          </span>
                        ) : s.pending > 0 ? (
                          <span className="muted small">not set</span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="nowrap">{s.status === 'cancelled' ? '—' : day(s.renewal_on)}</td>
                      <td className="nowrap" onClick={(e) => e.stopPropagation()}>
                        {s.source === 'crm' && s.status !== 'cancelled' && s.status !== 'expired' && waiting > 0 && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            title="Send its courses to TagMango again"
                            onClick={() => {
                              setNotice(null)
                              void sendToTagMango(s.id).then((r) => {
                                setNotice(r.errors.length ? `TagMango: ${r.ok} sent, ${r.errors.length} failed (${r.errors[0]}).` : `Sent ${r.ok} to TagMango.`)
                                load()
                              })
                            }}
                          >
                            <Send size={14} />
                          </button>
                        )}
                        {s.status !== 'cancelled' && s.status !== 'expired' && (
                          <button type="button" className="btn btn-ghost btn-sm" title="Cancel subscription" onClick={() => (setWhy(''), setCancelling(s))}>
                            <Ban size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {tab !== 'Plans' && !!shown.length && <PageFoot total={shown.length} page={page} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />}
      </section>

      {adding && (
        <AddDrawer
          tenantId={tenant.id}
          plans={plans.filter((p) => p.is_active)}
          products={products}
          onClose={() => setAdding(false)}
          onAddPlan={async (v) => {
            const id = await savePlan(tenant.id, v)
            setPlans(await listPlans(tenant.id))
            return id
          }}
          onSave={async (v) => {
            const r = await addSub(tenant.id, membership?.id ?? null, v)
            setAdding(false)
            setNotice(
              r.given === 0
                ? 'Subscription added. Its courses are given as they open.'
                : r.errors.length
                  ? `Subscription added · ${r.ok} of ${r.given} courses ordered on TagMango; ${r.errors.length} failed: ${r.errors[0]}`
                  : `Subscription added · ${r.ok} ${r.ok === 1 ? 'course' : 'courses'} ordered on TagMango.`,
            )
            load()
          }}
        />
      )}
      {planEdit && (
        <PlanDrawer
          plan={planEdit === 'new' ? null : planEdit}
          products={products}
          onClose={() => setPlanEdit(null)}
          onSave={async (v) => {
            await savePlan(tenant.id, v, planEdit === 'new' ? undefined : planEdit.id)
            setPlanEdit(null)
            setNotice('Plan saved.')
            load()
          }}
        />
      )}
      <ConfirmModal
        open={!!cancelling}
        icon={Ban}
        danger
        title="Cancel this subscription?"
        message={
          <>
            <b>{cancelling?.student}</b> · {cancelling?.plan}. New batches won’t be given to them any more; courses already given stay. It stays in the list as cancelled.
            <TextInput style={{ marginTop: 10 }} placeholder="Reason (optional)" value={why} onChange={(e) => setWhy(e.target.value)} />
          </>
        }
        confirmLabel="Cancel subscription"
        busy={busy}
        onCancel={() => setCancelling(null)}
        onConfirm={() => {
          if (!cancelling) return
          setBusy(true)
          void cancelSub(cancelling.id, why)
            .then(() => (setNotice('Subscription cancelled.'), load()), (e: Error) => setError(e.message))
            .finally(() => (setBusy(false), setCancelling(null)))
        }}
      />
    </>
  )
}

function PlansTable({ plans, products, counts, onEdit }: { plans: Plan[]; products: ProductRow[]; counts: Sub[]; onEdit: (p: Plan) => void }) {
  const name = new Map(products.map((p) => [p.id, p.name]))
  if (!plans.length) return <Empty icon={Repeat}>No plans yet.</Empty>
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Plan</th>
            <th>Length</th>
            <th>Includes</th>
            <th className="num">Price</th>
            <th className="num">Active</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {plans.map((p) => (
            <tr key={p.id} className="is-clickable" onClick={() => onEdit(p)}>
              <td>
                <b>{p.name}</b>
                {!!p.tm_products.length && <div className="muted small">Starts from {p.tm_products.length} TagMango Edition{p.tm_products.length === 1 ? '' : 's'}</div>}
              </td>
              <td>{p.months === 12 ? '1 year' : `${p.months} months`}</td>
              <td className="small">
                {[p.series_group ? `${p.months} batches of ${p.series_group} (one a month)` : null, ...p.fixed_courses.map((id) => name.get(id) ?? 'a course'), ...(p.upcoming_courses ?? []).map((u) => `${u} (coming)`)].filter(Boolean).join(' · ') || '—'}
              </td>
              <td className="num">{rs(p.price)}</td>
              <td className="num">{n(counts.filter((s) => s.plan_id === p.id && (s.status === 'active' || s.status === 'expiring' || s.status === 'upcoming')).length)}</td>
              <td>
                <span className={`badge ${p.is_active ? 'badge-success' : 'badge-muted'}`}>{p.is_active ? 'On sale' : 'Off'}</span>
              </td>
              <td className="right">
                <Pencil size={14} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** add a subscription: student, plan, start date (and first batch); the end date follows the plan's length */
export function AddDrawer({
  tenantId,
  fixedLead,
  plans,
  products,
  onClose,
  onSave,
  onAddPlan,
}: {
  tenantId: string
  /** adding from a student's page: that student */
  fixedLead?: { id: string; label: string }
  plans: Plan[]
  products: ProductRow[]
  onClose: () => void
  onSave: (v: { lead_id: string; plan_id: string; start_date: string; end_date: string; start_batch: number | null; amount: number; note: string; courses: string[]; upcoming_courses: string[]; parts: SubPart[] }) => Promise<void>
  /** a new plan made from here: saved, then picked (no button when left out) */
  onAddPlan?: (v: Omit<Plan, 'id' | 'tenant_id'>) => Promise<string>
}) {
  const [planNew, setPlanNew] = useState(false)
  const [lead, setLead] = useState<{ id: string; label: string } | null>(fixedLead ?? null)
  const [planId, setPlanId] = useState<string | null>(plans[0]?.id ?? null)
  const plan = plans.find((p) => p.id === planId) ?? null
  const [start, setStart] = useState(today())
  const batches = useMemo(() => {
    if (!plan?.series_group) return []
    return products
      .filter((p) => p.course_group === plan.series_group && batchNo(p.name) != null)
      .map((p) => batchNo(p.name)!)
      .sort((a, b) => b - a)
  }, [plan, products])
  // the newest batch by default (the one open now)
  const [batch, setBatch] = useState<string | null>(null)
  useEffect(() => setBatch(batches.length ? String(batches[0]) : null), [batches])
  const [amount, setAmount] = useState('')
  useEffect(() => setAmount(plan ? String(plan.price) : ''), [plan])
  const [note, setNote] = useState('')
  // payment parts, like a purchase's: part name, due date, amount, status; a paid one also has the day received, mode and comment
  type PartRow = { key: number; label: string; due_on: string; amount: string; paid: boolean; paid_on: string; mode: string | null; note: string }
  const [parts, setParts] = useState<PartRow[]>([])
  const setPart = (k: number, patch: Partial<PartRow>) => setParts((ps) => ps.map((p) => (p.key === k ? { ...p, ...patch } : p)))
  const total = Number(amount) || 0
  const partsSum = parts.reduce((a, p) => a + (Number(p.amount) || 0), 0)
  const partsPaid = parts.filter((p) => p.paid).reduce((a, p) => a + (Number(p.amount) || 0), 0)
  function addPart() {
    setParts((ps) => {
      const rest = Math.max(0, total - ps.reduce((a, p) => a + (Number(p.amount) || 0), 0))
      const last = ps[ps.length - 1]?.due_on
      const next = last ? new Date(`${last}T00:00:00`) : null
      if (next) next.setMonth(next.getMonth() + 1)
      return [
        ...ps,
        { key: Date.now(), label: ps.length ? `Part ${ps.length + 1}` : 'Full payment', due_on: next ? next.toLocaleDateString('en-CA') : start, amount: rest ? String(rest) : '', paid: false, paid_on: '', mode: null, note: '' },
      ]
    })
  }
  // the courses it gives: the plan's by default, changeable here; and courses not on TagMango yet
  const [courses, setCourses] = useState<string[]>(plan?.fixed_courses ?? [])
  const [upcoming, setUpcoming] = useState<string[]>(plan?.upcoming_courses ?? [])
  useEffect(() => {
    setCourses(plan?.fixed_courses ?? [])
    setUpcoming(plan?.upcoming_courses ?? [])
  }, [plan])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const end = plan ? endOf(start, plan.months) : ''
  const courseOpts = products.filter((p) => p.kind === 'product' || p.source === 'tagmango').map((p) => ({ value: p.id, label: p.name }))
  const nb = batch ? Number(batch) : null
  const included = plan
    ? [
        ...(plan.series_group && nb ? [`${plan.series_group}: batches ${nb} to ${nb + plan.months - 1}`] : []),
        ...courses.map((id) => products.find((p) => p.id === id)?.name ?? 'a course'),
        ...upcoming.map((u) => `${u} (when it’s on TagMango)`),
      ]
    : []
  async function save() {
    if (!lead) return setError('Pick the student.')
    if (!plan) return setError('Pick the plan.')
    if (plan.series_group && !nb) return setError('Pick the first batch.')
    if (!plan.series_group && !courses.length && !upcoming.length) return setError('Pick at least one course.')
    if (parts.some((p) => !p.due_on || !(Number(p.amount) > 0))) return setError('Enter a due date and an amount for every payment part, or remove it.')
    if (parts.some((p) => p.paid && !p.paid_on)) return setError('Enter the day each paid part was received.')
    if (partsSum > total) return setError(`The payment parts add up to ${rs(partsSum)}, more than the total ${rs(total)}.`)
    setBusy(true)
    setError(null)
    try {
      await onSave({ lead_id: lead.id, plan_id: plan.id, start_date: start, end_date: end, start_batch: plan.series_group ? nb : null, amount: Number(amount) || 0, note, courses, upcoming_courses: upcoming, parts: parts.map((p) => ({ label: p.label.trim(), due_on: p.due_on, amount: Number(p.amount), paid: p.paid, paid_on: p.paid ? p.paid_on : '', mode: p.paid ? (p.mode ?? '') : '', note: p.note.trim() })) })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Drawer
      open
      width={560}
      onClose={onClose}
      title="Add subscription"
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
      <FormSection title="Student">
        {fixedLead ? <b>{fixedLead.label}</b> : <StudentPick tenantId={tenantId} label={lead?.label ?? ''} onPick={(id, label) => setLead({ id, label })} />}
      </FormSection>
      <FormSection title="Plan">
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="s-plan" required>
              Plan
            </Label>
            <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
              <div style={{ flex: 1 }}>
                <SearchSelect id="s-plan" value={planId} onChange={setPlanId} options={plans.map((p) => ({ value: p.id, label: p.name }))} />
              </div>
              {onAddPlan && (
                <Button variant="outline" size="sm" onClick={() => setPlanNew(true)}>
                  <Plus size={14} /> New plan
                </Button>
              )}
            </div>
          </div>
          <div>
            <Label htmlFor="s-start" required>
              Starts on
            </Label>
            <TextInput id="s-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="s-end">Ends on</Label>
            <TextInput id="s-end" type="date" value={end} disabled title="Set from the start date and the plan's length" />
          </div>
          {!!plan?.series_group && (
            <div>
              <Label htmlFor="s-batch" required>
                First batch
              </Label>
              <SearchSelect id="s-batch" value={batch} onChange={setBatch} options={[...new Set([...(batches.length ? [batches[0] + 1] : []), ...batches])].map((b) => ({ value: String(b), label: `Batch ${b}` }))} />
            </div>
          )}
          <div>
            <Label htmlFor="s-amt">Total amount (₹)</Label>
            <TextInput id="s-amt" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
        </div>
        {!!included.length && <Hint>Includes: {included.join(' · ')}. Courses that exist now are given and ordered on TagMango at once; later batches and courses as they open.</Hint>}
      </FormSection>
      <FormSection title="Payment plan" description="Optional. Split the total into parts; mark each Paid when the money comes in. Next due follows these parts as payments come in.">
        {!!parts.length && (
          <div className="stack" style={{ gap: 8 }}>
            {parts.map((p) => {
              const late = !p.paid && !!p.due_on && p.due_on < today()
              return (
                <div key={p.key} className={`bk-part is-${p.paid ? 'paid' : late ? 'overdue' : 'pending'}`}>
                  <div className="bk-part-row">
                    <label className="bk-cell">
                      <span>Part</span>
                      <TextInput placeholder="e.g. Advance" value={p.label} onChange={(e) => setPart(p.key, { label: e.target.value })} />
                    </label>
                    <label className="bk-cell">
                      <span>Due date</span>
                      <TextInput type="date" value={p.due_on} onChange={(e) => setPart(p.key, { due_on: e.target.value })} />
                    </label>
                    <label className="bk-cell">
                      <span>Amount (₹)</span>
                      <TextInput type="number" min={0} value={p.amount} onChange={(e) => setPart(p.key, { amount: e.target.value })} />
                    </label>
                    <label className="bk-cell">
                      <span>Status</span>
                      <Select
                        className={late ? 'is-overdue' : undefined}
                        value={p.paid ? 'paid' : 'pending'}
                        onChange={(e) => setPart(p.key, e.target.value === 'paid' ? { paid: true, paid_on: p.paid_on || today(), mode: p.mode ?? 'Bank transfer' } : { paid: false, paid_on: '', mode: null })}
                      >
                        <option value="pending">{late ? 'Overdue' : 'Pending'}</option>
                        <option value="paid">Paid</option>
                      </Select>
                    </label>
                    <button type="button" className="btn btn-ghost btn-icon" aria-label="Remove part" onClick={() => setParts((ps) => ps.filter((x) => x.key !== p.key))}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                  {p.paid ? (
                    <div className="bk-part-row2">
                      <label className="bk-cell">
                        <span>Received on</span>
                        <TextInput type="date" value={p.paid_on} onChange={(e) => setPart(p.key, { paid_on: e.target.value })} />
                      </label>
                      <label className="bk-cell">
                        <span>Mode / account</span>
                        <SearchSelect value={p.mode} onChange={(v) => setPart(p.key, { mode: v })} options={PAY_MODES.map((m) => ({ value: m, label: m }))} allowCustom />
                      </label>
                      <label className="bk-cell">
                        <span>Comment</span>
                        <TextInput placeholder="UTR, who paid…" value={p.note} onChange={(e) => setPart(p.key, { note: e.target.value })} />
                      </label>
                    </div>
                  ) : (
                    <label className="bk-cell">
                      <span>Comment</span>
                      <TextInput placeholder="e.g. after the course starts" value={p.note} onChange={(e) => setPart(p.key, { note: e.target.value })} />
                    </label>
                  )}
                </div>
              )
            })}
          </div>
        )}
        <div className="row-between">
          <Button variant="outline" size="sm" onClick={addPart}>
            <Plus size={14} /> Add payment part
          </Button>
          <span className="small muted">
            Planned {rs(partsSum)} of {rs(total)} · paid <b className="tone-success">{rs(partsPaid)}</b> · balance <b>{rs(Math.max(0, total - partsPaid))}</b>
            {total - partsSum > 0.01 && parts.length > 0 && <span className="tone-warning"> · {rs(total - partsSum)} not planned yet</span>}
          </span>
        </div>
      </FormSection>
      <FormSection title="Courses it gives" description="The plan’s courses to start with; change them for this student. Courses not on TagMango yet: type the name they’ll have there, and they’re given when TagMango creates them.">
        <Label>Courses</Label>
        <MultiSelect value={courses} onChange={setCourses} options={courseOpts} placeholder="None" noun="courses" />
        <Label>Coming later (not on TagMango yet)</Label>
        <NameChips value={upcoming} onChange={setUpcoming} />
      </FormSection>
      <FormSection title="Note">
        <TextArea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
      </FormSection>
      {planNew && onAddPlan && (
        <PlanDrawer
          plan={null}
          products={products}
          onClose={() => setPlanNew(false)}
          onSave={async (v) => {
            const id = await onAddPlan(v)
            setPlanNew(false)
            setPlanId(id)
          }}
        />
      )}
    </Drawer>
  )
}

/** names typed one by one (Enter or Add), shown as chips with a remove ✕ */
export function NameChips({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [t, setT] = useState('')
  const add = () => {
    const v = t.trim()
    if (v && !value.some((x) => x.toLowerCase() === v.toLowerCase())) onChange([...value, v])
    setT('')
  }
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
        <TextInput value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} placeholder="e.g. Inner Circle 2027 Retreat" />
        <Button variant="outline" size="sm" onClick={add} disabled={!t.trim()}>
          Add
        </Button>
      </div>
      {!!value.length && (
        <div className="row" style={{ gap: 6 }}>
          {value.map((v) => (
            <span key={v} className="badge badge-muted">
              {v}{' '}
              <button type="button" className="chip-x" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

/** a plan: name, length, the batch series and / or fixed courses it gives, the TagMango Editions that start it, price */
function PlanDrawer({ plan, products, onClose, onSave }: { plan: Plan | null; products: ProductRow[]; onClose: () => void; onSave: (v: Omit<Plan, 'id' | 'tenant_id'>) => Promise<void> }) {
  const [f, setF] = useState({
    name: plan?.name ?? '',
    months: String(plan?.months ?? 6),
    series_group: plan?.series_group ?? null,
    fixed_courses: plan?.fixed_courses ?? [],
    tm_products: plan?.tm_products ?? [],
    upcoming_courses: plan?.upcoming_courses ?? [],
    price: String(plan?.price ?? 0),
    is_active: plan?.is_active ?? true,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const courses = products.filter((p) => p.kind === 'product' || p.source === 'tagmango')
  const groups = [...new Set(courses.map((p) => p.course_group).filter(Boolean) as string[])].sort()
  const opts = courses.map((p) => ({ value: p.id, label: p.name }))
  async function save() {
    if (!f.name.trim()) return setError('Give the plan a name.')
    if (!f.series_group && !f.fixed_courses.length && !f.upcoming_courses.length) return setError('Pick a batch series or at least one course.')
    setBusy(true)
    setError(null)
    try {
      await onSave({ name: f.name, months: Number(f.months), series_group: f.series_group, fixed_courses: f.fixed_courses, tm_products: f.tm_products, upcoming_courses: f.upcoming_courses, price: Number(f.price) || 0, is_active: f.is_active })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Drawer
      open
      width={560}
      onClose={onClose}
      title={plan ? `Plan · ${plan.name}` : 'New plan'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Save plan'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Plan">
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="p-name" required>
              Name
            </Label>
            <TextInput id="p-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Inner Circle · 1 year" />
          </div>
          <div>
            <Label htmlFor="p-months" required>
              Length
            </Label>
            <SearchSelect
              id="p-months"
              value={f.months}
              onChange={(v) => setF({ ...f, months: v ?? '6' })}
              options={[
                { value: '6', label: '6 months' },
                { value: '12', label: '1 year' },
              ]}
            />
          </div>
          <div>
            <Label htmlFor="p-price">Price (₹)</Label>
            <TextInput id="p-price" type="number" min={0} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />
          </div>
          <div className="span-2">
            <label className="row small" style={{ gap: 6 }}>
              <input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> On sale (can be added)
            </label>
          </div>
        </div>
      </FormSection>
      <FormSection title="What it gives" description="A batch series gives one batch a month for the plan’s length (e.g. 6 months = 6 batches from the first one). Fixed courses are given once (Inner Circle, webinars…).">
        <Label htmlFor="p-series">Batch series</Label>
        <SearchSelect id="p-series" value={f.series_group} onChange={(v) => setF({ ...f, series_group: v })} options={groups.map((g) => ({ value: g, label: g }))} placeholder="None" />
        <Label htmlFor="p-fixed">Fixed courses</Label>
        <MultiSelect value={f.fixed_courses} onChange={(v) => setF({ ...f, fixed_courses: v })} options={opts} placeholder="None" noun="courses" />
        <Label>Coming later (not on TagMango yet)</Label>
        <NameChips value={f.upcoming_courses} onChange={(v) => setF({ ...f, upcoming_courses: v })} />
      </FormSection>
      <FormSection title="Sold on TagMango" description="Buying one of these TagMango courses (e.g. “6 Month Edition”) records a subscription on this plan by itself. “(Batches 29 to 34)” in the name gives its first batch.">
        <MultiSelect value={f.tm_products} onChange={(v) => setF({ ...f, tm_products: v })} options={opts} placeholder="None" noun="courses" />
      </FormSection>
    </Drawer>
  )
}
