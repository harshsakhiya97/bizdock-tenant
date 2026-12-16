import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ChevronLeft, ChevronRight, Pencil, Printer, RefreshCw, Wallet } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Flash } from '@/components/Flash'
import { FormSection, Hint, Label, TextArea, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { PageHead, Paged, SearchInput } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import type { Person } from '@/attendance/api'
import { inr, insertSalaries, partsOf, PAYMENT_TYPES, statutoryOf, updateSalary, type HrStaff, type Salary } from './api'
import { computeSalary, monthLabel, netOf, shiftYm } from './calc'
import { salarySlipHref } from './SalarySlipPage'
import { useHrMonth, type HrMonth } from './useHrMonth'

const n = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))

/** HR → Salary: the month's salary per staff member (from attendance), status and pay slip */
export function SalaryPage() {
  const tenant = useTenant()
  const { membership } = useAuth()
  const [ym, setYm] = useState(new Date().toISOString().slice(0, 7))
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})
  const [edit, setEdit] = useState<{ s: Salary; p: Person } | null>(null)
  const [pay, setPay] = useState<{ s: Salary; p: Person } | null>(null)
  const { data, error, reload } = useHrMonth(tenant.id, ym, true)

  /** a staff member's saved salary, else what it would be now */
  const list = useMemo(() => {
    if (!data) return []
    const t = q.trim().toLowerCase()
    return data.people
      .filter((p) => !t || p.name.toLowerCase().includes(t))
      .map((p) => {
        const staff = data.staff.find((x) => x.member_id === p.id) ?? null
        const saved = data.salaries.find((x) => x.member_id === p.id) ?? null
        const preview = !saved && staff?.basic_salary != null ? draft(data, p, staff.basic_salary, ym, {}, staff) : null
        return { p, staff, saved, preview }
      })
  }, [data, q, ym])

  const missing = list.filter((x) => !x.saved && x.preview)
  const noBasic = list.filter((x) => !x.saved && !x.staff?.basic_salary && x.staff?.basic_salary !== 0)
  const totalNet = list.reduce((a, x) => a + (x.saved?.net ?? x.preview?.net ?? 0), 0)
  const paidCount = list.filter((x) => x.saved?.status === 'paid').length

  async function generate() {
    if (!data || !missing.length) return
    setBusy(true)
    setNotice({})
    try {
      await insertSalaries(
        missing.map((x) => ({ ...x.preview!, tenant_id: tenant.id, member_id: x.p.id, month: `${ym}-01`, remark: null, status: 'pending', payment_type: null, payment_remark: null, paid_at: null })),
        membership?.id,
      )
      setNotice({ ok: `${missing.length} salar${missing.length === 1 ? 'y' : 'ies'} saved for ${monthLabel(ym)}.` })
      reload()
    } catch (e) {
      setNotice({ error: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHead
        title="Salary"
        subtitle="Worked out from attendance, leave and your HR settings. Save the month, adjust, mark paid and print the slip."
        actions={
          missing.length > 0 && (
            <Button onClick={generate} disabled={busy}>
              <Wallet size={15} /> {busy ? 'Saving…' : `Save ${missing.length} salar${missing.length === 1 ? 'y' : 'ies'} for ${monthLabel(ym)}`}
            </Button>
          )
        }
      />
      {(error || notice.error) && <div className="alert alert-error">{error || notice.error}</div>}
      <Flash msg={notice.ok} dep={notice} />
      {noBasic.length > 0 && (
        <div className="alert alert-info">
          No basic salary yet for {noBasic.map((x) => x.p.name).join(', ')}. Set it in{' '}
          <Link className="link" to="/hr/staff">
            Staff details
          </Link>
          .
        </div>
      )}

      <div className="hr-cards">
        <div className="card hr-card">
          <span className="small muted">Month</span>
          <b>{monthLabel(ym)}</b>
        </div>
        <div className="card hr-card">
          <span className="small muted">Total net</span>
          <b>{inr(totalNet)}</b>
        </div>
        <div className="card hr-card">
          <span className="small muted">Saved</span>
          <b>
            {list.filter((x) => x.saved).length} / {list.filter((x) => x.saved || x.preview).length}
          </b>
        </div>
        <div className="card hr-card">
          <span className="small muted">Paid</span>
          <b>{paidCount}</b>
        </div>
      </div>

      <div className="panel">
        <div className="panel-bar">
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <div className="att-month">
              <button type="button" onClick={() => setYm(shiftYm(ym, -1))} aria-label="Previous month">
                <ChevronLeft size={16} />
              </button>
              <span>{monthLabel(ym)}</span>
              <button type="button" onClick={() => setYm(shiftYm(ym, 1))} aria-label="Next month">
                <ChevronRight size={16} />
              </button>
            </div>
            <SearchInput placeholder="Search staff" value={q} onChange={setQ} width={220} />
          </div>
          <span className="muted small">{data ? `${list.length} staff` : 'Loading…'}</span>
        </div>
        <Paged rows={list}>
          {(paged) => (
            <div className="table-wrap">
              <table className="table hr-sal-table">
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th className="right">Days</th>
                    <th className="right">Present</th>
                    <th className="right">Absent</th>
                    <th className="right">Half</th>
                    <th className="right">Late</th>
                    <th className="right">Extra</th>
                    <th className="right">Holidays</th>
                    <th className="right">Basic</th>
                    <th className="right">Per day</th>
                    <th className="right">Absent amt</th>
                    <th className="right">Extra amt</th>
                    <th className="right">Deduction</th>
                    <th className="right">Incentives</th>
                    <th className="right">Net</th>
                    <th>Status</th>
                    <th>Remark</th>
                    <th className="right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map(({ p, staff, saved, preview }) => {
                    const r = saved ?? (preview ? ({ ...preview } as Salary) : null)
                    return (
                      <tr key={p.id} className={!saved ? 'is-draft' : undefined}>
                        <td>
                          <b>{p.name}</b>
                          <div className="muted small">{staff?.employee_code || '—'}</div>
                        </td>
                        {r ? (
                          <>
                            <td className="right">{n(r.total_days)}</td>
                            <td className="right">{n(r.present)}</td>
                            <td className="right">{n(r.absent)}</td>
                            <td className="right">{n(r.half_days)}</td>
                            <td className="right">{n(r.late_marks)}</td>
                            <td className="right">{n(r.extra_days)}</td>
                            <td className="right">{n(r.holidays)}</td>
                            <td className="right">{inr(r.basic)}</td>
                            <td className="right">{inr(r.per_day)}</td>
                            <td className="right text-danger">{inr(r.absent_amt)}</td>
                            <td className="right">{inr(r.extra_amt)}</td>
                            <td className="right" title={r.statutory ? `Includes PF / ESIC / PT / TDS ${inr(r.statutory)}` : undefined}>{inr(r.deduction + (r.statutory || 0))}</td>
                            <td className="right">{inr(r.incentives)}</td>
                            <td className="right">
                              <b>{inr(r.net)}</b>
                            </td>
                            <td>
                              {saved ? (
                                <span className={`badge ${saved.status === 'paid' ? 'badge-success' : 'badge-warning'}`}>{saved.status === 'paid' ? 'Paid' : 'Pending'}</span>
                              ) : (
                                <span className="badge badge-muted">Not saved</span>
                              )}
                              {saved?.payment_type && <div className="muted small">{saved.payment_type}</div>}
                            </td>
                            <td className="small hr-reason">
                              {saved?.remark ?? '—'}
                              {saved?.payment_remark && <div className="muted">{saved.payment_remark}</div>}
                            </td>
                            <td className="right nowrap">
                              {saved && (
                                // one row, same height, even gaps
                                <div className="hr-sal-acts">
                                  <Button size="sm" variant="outline" className="btn-icon" title="Edit" aria-label="Edit" onClick={() => setEdit({ s: saved, p })}>
                                    <Pencil size={14} />
                                  </Button>
                                  <Button size="sm" variant="outline" onClick={() => setPay({ s: saved, p })}>
                                    Status
                                  </Button>
                                  <Button size="sm" variant="outline" onClick={() => window.open(salarySlipHref(saved.id), '_blank')}>
                                    <Printer size={14} /> Slip
                                  </Button>
                                </div>
                              )}
                            </td>
                          </>
                        ) : (
                          <td colSpan={17} className="muted small">
                            No basic salary —{' '}
                            <Link className="link" to="/hr/staff">
                              set it in Staff details
                            </Link>
                          </td>
                        )}
                      </tr>
                    )
                  })}
                  {data && !list.length && (
                    <tr>
                      <td colSpan={18} className="muted center">
                        No staff.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </Paged>
        <p className="muted small att-foot">
          Absent amount = (absent days + unpaid leave + ½ per half day{data?.hr.late_marks_per_half_day ? ` + ½ per ${data.hr.late_marks_per_half_day} late marks` : ''}) × per day. Rows marked “Not saved” are worked out live; save the month to edit, mark paid and print slips.
        </p>
      </div>

      {edit && data && (
        <EditDrawer
          s={edit.s}
          person={edit.p}
          data={data}
          ym={ym}
          onClose={() => setEdit(null)}
          onSaved={(msg) => {
            setEdit(null)
            setNotice({ ok: msg })
            reload()
          }}
        />
      )}
      {pay && (
        <StatusDrawer
          s={pay.s}
          name={pay.p.name}
          onClose={() => setPay(null)}
          onSaved={(msg) => {
            setPay(null)
            setNotice({ ok: msg })
            reload()
          }}
        />
      )}
    </>
  )
}

/** what a person's salary would be now */
function draft(data: HrMonth, p: Person, basic: number, ym: string, keep: { other_allowances?: number; incentives?: number; deduction?: number } = {}, staff: HrStaff | null = null) {
  const st = data.stats.get(p.id)
  if (!st) return null
  const prevLeft = data.prevSalaries.find((x) => x.member_id === p.id)?.leave_left ?? 0
  return computeSalary(ym, p, basic, st, data.att, data.hr, prevLeft, keep, staff)
}

function EditDrawer({ s, person, data, ym, onClose, onSaved }: { s: Salary; person: Person; data: HrMonth; ym: string; onClose: () => void; onSaved: (msg: string) => void }) {
  const [f, setF] = useState({ other_allowances: s.other_allowances, incentives: s.incentives, deduction: s.deduction, absent_amt: s.absent_amt, extra_amt: s.extra_amt, remark: s.remark ?? '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const staff: HrStaff | undefined = data.staff.find((x) => x.member_id === person.id)
  // split salaries: the parts follow the absent deduction
  const parts = data.hr.pay_structure ? partsOf(s.basic - f.absent_amt, data.hr.pay_structure, staff ?? null, s.basic) : null
  const statutory = statutoryOf(parts)
  const net = netOf({ basic: s.basic, absent_amt: f.absent_amt, extra_amt: f.extra_amt, other_allowances: f.other_allowances, incentives: f.incentives, deduction: f.deduction, statutory })
  const num = (k: 'other_allowances' | 'incentives' | 'deduction' | 'absent_amt' | 'extra_amt') => ({
    type: 'number',
    min: 0,
    step: '1',
    value: f[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Math.max(0, Number(e.target.value) || 0) }),
  })

  async function save(recalc = false) {
    setBusy(true)
    setError(null)
    try {
      if (recalc) {
        const basic = staff?.basic_salary ?? s.basic
        const d = draft(data, person, basic, ym, { other_allowances: f.other_allowances, incentives: f.incentives, deduction: f.deduction }, staff ?? null)
        if (!d) throw new Error('No attendance for this person.')
        await updateSalary(s.id, { ...d, remark: f.remark.trim() || null })
        onSaved(`${person.name}’s salary worked out again from attendance.`)
      } else {
        await updateSalary(s.id, { other_allowances: f.other_allowances, incentives: f.incentives, deduction: f.deduction, absent_amt: f.absent_amt, extra_amt: f.extra_amt, statutory, parts, net, remark: f.remark.trim() || null })
        onSaved(`${person.name}’s salary saved.`)
      }
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      width={520}
      title={`${person.name} · ${monthLabel(ym)}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            {s.status === 'pending' && (
              <Button variant="outline" onClick={() => void save(true)} disabled={busy} title="Take today’s attendance, leave and basic salary again (keeps allowances, incentives, deduction)">
                <RefreshCw size={14} /> Recalculate
              </Button>
            )}
            <Button onClick={() => void save()} disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </>
      }
    >
      <div className="mt-imported">
        <div>
          <b>{inr(s.basic)}</b> basic · {inr(s.per_day)} a day · {n(s.total_days)} working days
        </div>
        <div className="muted small">
          Present {n(s.present)} · absent {n(s.absent)} · half {n(s.half_days)} · late {n(s.late_marks)} · extra {n(s.extra_days)} · paid leave used {n(s.paid_leaves_used)}
        </div>
      </div>
      <FormSection title="Earnings">
        <div className="form-grid">
          <div>
            <Label htmlFor="se-other">Other allowances (₹)</Label>
            <TextInput id="se-other" {...num('other_allowances')} />
          </div>
          <div>
            <Label htmlFor="se-inc">Incentives (₹)</Label>
            <TextInput id="se-inc" {...num('incentives')} />
          </div>
          <div>
            <Label htmlFor="se-extra">Extra days amount (₹)</Label>
            <TextInput id="se-extra" {...num('extra_amt')} />
          </div>
        </div>
      </FormSection>
      <FormSection title="Deductions">
        <div className="form-grid">
          <div>
            <Label htmlFor="se-absent">Leave / absent deduction (₹)</Label>
            <TextInput id="se-absent" {...num('absent_amt')} />
          </div>
          <div>
            <Label htmlFor="se-ded">Other deduction (₹)</Label>
            <TextInput id="se-ded" {...num('deduction')} />
          </div>
          <div className="span-2">
            <Label htmlFor="se-remark">Remark</Label>
            <TextArea id="se-remark" rows={2} placeholder="e.g. 9–10 Diwali holiday" value={f.remark} onChange={(e) => setF({ ...f, remark: e.target.value })} />
          </div>
        </div>
      </FormSection>
      {parts && (
        <p className="muted small" style={{ margin: '0 0 8px' }}>
          PF {inr(parts.pf)} · ESIC {inr(parts.esic)} · PT {inr(parts.pt)} · TDS {inr(parts.tds)} taken off (HR settings → Salary split).
        </p>
      )}
      <div className="hr-net">
        <span>Net salary</span>
        <b>{inr(net)}</b>
      </div>
      <Hint>Recalculate takes the latest attendance, leave and basic salary (keeps allowances, incentives and deduction). Only while Pending.</Hint>
    </Drawer>
  )
}

function StatusDrawer({ s, name, onClose, onSaved }: { s: Salary; name: string; onClose: () => void; onSaved: (msg: string) => void }) {
  const [f, setF] = useState({ status: s.status, payment_type: s.payment_type ?? '', payment_remark: s.payment_remark ?? '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (f.status === 'paid' && !f.payment_type) return setError('Pick how it was paid.')
    setBusy(true)
    setError(null)
    try {
      await updateSalary(s.id, {
        status: f.status,
        payment_type: f.status === 'paid' ? f.payment_type : null,
        payment_remark: f.payment_remark.trim() || null,
        paid_at: f.status === 'paid' ? (s.paid_at ?? new Date().toISOString()) : null,
      })
      onSaved(f.status === 'paid' ? `${name}’s salary marked paid.` : `${name}’s salary marked pending.`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      width={460}
      title={`${name} · payment`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={save} disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </>
      }
    >
      <div className="hr-net">
        <span>Net salary</span>
        <b>{inr(s.net)}</b>
      </div>
      <FormSection title="Payment">
        <div className="form-grid">
          <div>
            <Label htmlFor="sp-status">Status</Label>
            <SearchSelect
              id="sp-status"
              value={f.status}
              options={[
                { value: 'pending', label: 'Pending' },
                { value: 'paid', label: 'Paid' },
              ]}
              onChange={(v) => setF({ ...f, status: (v as 'pending' | 'paid') ?? 'pending' })}
            />
          </div>
          <div>
            <Label htmlFor="sp-type" required={f.status === 'paid'}>
              Payment type
            </Label>
            <SearchSelect id="sp-type" value={f.payment_type || null} placeholder="Select" options={PAYMENT_TYPES.map((t) => ({ value: t, label: t }))} onChange={(v) => setF({ ...f, payment_type: v ?? '' })} />
          </div>
          <div className="span-2">
            <Label htmlFor="sp-remark">Payment remark</Label>
            <TextArea id="sp-remark" rows={2} placeholder="e.g. UTR / cheque no." value={f.payment_remark} onChange={(e) => setF({ ...f, payment_remark: e.target.value })} />
          </div>
        </div>
      </FormSection>
    </Drawer>
  )
}
