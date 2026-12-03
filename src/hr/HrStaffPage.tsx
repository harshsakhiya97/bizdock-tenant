import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pencil } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Flash } from '@/components/Flash'
import { FormSection, Hint, Label, TextInput } from '@/components/Field'
import { PageHead, Paged, SearchInput } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import { getSettings, listPeople, type AttSettings, type Person } from '@/attendance/api'
import { getHrSettings, inr, listHrStaff, perDaySalary, saveHrStaff, workingDaysIn, type HrSettings, type HrStaff } from './api'

const blank = (tenantId: string, memberId: string): HrStaff => ({
  member_id: memberId,
  tenant_id: tenantId,
  employee_code: null,
  basic_salary: null,
  uan: null,
  pf_no: null,
  pan: null,
  bank_name: null,
  bank_account: null,
  bank_ifsc: null,
})

/** Staff details: each team member's employee ID, basic salary, UAN / PF and bank */
export function HrStaffPage() {
  const tenant = useTenant()
  const { can } = useAuth()
  const canEdit = can('hr', 'staff')
  const [people, setPeople] = useState<Person[]>([])
  const [rows, setRows] = useState<HrStaff[]>([])
  const [att, setAtt] = useState<AttSettings | null>(null)
  const [hr, setHr] = useState<HrSettings | null>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Person | null>(null)
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})
  const ym = new Date().toISOString().slice(0, 7)

  const load = useCallback(() => {
    Promise.all([listPeople(tenant.id), listHrStaff(tenant.id), getSettings(tenant.id), getHrSettings(tenant.id)])
      .then(([p, r, a, h]) => {
        setPeople(p)
        setRows(r)
        setAtt(a)
        setHr(h)
      })
      .catch((e: Error) => setNotice({ error: e.message }))
  }, [tenant.id])
  useEffect(load, [load])

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return people
      .map((p) => ({ p, r: rows.find((x) => x.member_id === p.id) ?? null }))
      .filter(({ p, r }) => !t || p.name.toLowerCase().includes(t) || (r?.employee_code ?? '').toLowerCase().includes(t))
  }, [people, rows, q])

  const monthName = new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
  const total = rows.reduce((a, r) => a + (people.some((p) => p.id === r.member_id) ? (r.basic_salary ?? 0) : 0), 0)

  return (
    <>
      <PageHead title="Staff details" subtitle="Employee ID, basic salary, UAN / PF and bank details of each team member." />
      {notice.error && <div className="alert alert-error">{notice.error}</div>}
      <Flash msg={notice.ok} dep={notice} />

      <div className="panel">
        <div className="panel-bar">
          <SearchInput placeholder="Search name or employee ID" value={q} onChange={setQ} width={260} />
          <span className="muted small">
            {people.length} staff · monthly basic total {inr(total)}
            {att && hr && hr.per_day_basis === 'working_days' ? ` · ${workingDaysIn(ym, att.weekly_off)} working days in ${monthName}` : ''}
          </span>
        </div>
        <Paged rows={list}>
          {(paged) => (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Employee ID</th>
                    <th className="right">Basic salary</th>
                    <th className="right">Per day ({monthName})</th>
                    <th>UAN</th>
                    <th>PF No</th>
                    <th>Bank</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {paged.map(({ p, r }) => (
                    <tr key={p.id} className={canEdit ? 'hr-row' : undefined} onClick={() => canEdit && setOpen(p)}>
                      <td>
                        <b>{p.name}</b>
                      </td>
                      <td>{r?.employee_code || <span className="muted">—</span>}</td>
                      <td className="right">{inr(r?.basic_salary)}</td>
                      <td className="right muted">{r?.basic_salary != null && att && hr ? inr(perDaySalary(r.basic_salary, ym, p.weekly_off.length ? p.weekly_off : att.weekly_off, hr.per_day_basis)) : '—'}</td>
                      <td>{r?.uan || <span className="muted">—</span>}</td>
                      <td>{r?.pf_no || <span className="muted">—</span>}</td>
                      <td className="small">
                        {r?.bank_account ? (
                          <>
                            {r.bank_name ?? 'Bank'} · ••{r.bank_account.slice(-4)}
                          </>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="right">
                        {canEdit && (
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Edit" aria-label="Edit" onClick={(e) => (e.stopPropagation(), setOpen(p))}>
                            <Pencil size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!list.length && (
                    <tr>
                      <td colSpan={8} className="muted center">
                        No team members.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </Paged>
      </div>

      {open && (
        <StaffDrawer
          person={open}
          row={rows.find((r) => r.member_id === open.id) ?? blank(tenant.id, open.id)}
          onClose={() => setOpen(null)}
          onSaved={(msg) => {
            setOpen(null)
            setNotice({ ok: msg })
            load()
          }}
        />
      )}
    </>
  )
}

function StaffDrawer({ person, row, onClose, onSaved }: { person: Person; row: HrStaff; onClose: () => void; onSaved: (msg: string) => void }) {
  const [f, setF] = useState(row)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof HrStaff>(k: K, v: HrStaff[K]) => setF((s) => ({ ...s, [k]: v }))
  const txt = (k: 'employee_code' | 'uan' | 'pf_no' | 'pan' | 'bank_name' | 'bank_account' | 'bank_ifsc') => ({
    value: f[k] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(k, e.target.value.trim() ? e.target.value : null),
  })

  async function save() {
    if (f.basic_salary != null && (Number.isNaN(f.basic_salary) || f.basic_salary < 0)) return setError('Enter a valid basic salary.')
    if (f.bank_ifsc && !/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(f.bank_ifsc.trim())) return setError('IFSC looks wrong (e.g. HDFC0001234).')
    setBusy(true)
    setError(null)
    try {
      await saveHrStaff({
        ...f,
        employee_code: f.employee_code?.trim() || null,
        uan: f.uan?.trim() || null,
        pf_no: f.pf_no?.trim() || null,
        pan: f.pan?.trim().toUpperCase() || null,
        bank_name: f.bank_name?.trim() || null,
        bank_account: f.bank_account?.replace(/\s/g, '') || null,
        bank_ifsc: f.bank_ifsc?.trim().toUpperCase() || null,
      })
      onSaved(`${person.name}’s details saved.`)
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
      title={person.name}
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
      <FormSection title="Employment">
        <div className="form-grid">
          <div>
            <Label htmlFor="hr-code">Employee ID</Label>
            <TextInput id="hr-code" placeholder="e.g. PRIDE-204" {...txt('employee_code')} />
          </div>
          <div>
            <Label htmlFor="hr-basic">Basic salary (monthly ₹)</Label>
            <TextInput
              id="hr-basic"
              type="number"
              min={0}
              step="1"
              placeholder="e.g. 25000"
              value={f.basic_salary ?? ''}
              onChange={(e) => set('basic_salary', e.target.value === '' ? null : Number(e.target.value))}
            />
          </div>
          <div>
            <Label htmlFor="hr-uan">UAN</Label>
            <TextInput id="hr-uan" placeholder="NA if none" {...txt('uan')} />
          </div>
          <div>
            <Label htmlFor="hr-pf">PF No</Label>
            <TextInput id="hr-pf" placeholder="NA if none" {...txt('pf_no')} />
          </div>
          <div>
            <Label htmlFor="hr-pan">PAN</Label>
            <TextInput id="hr-pan" placeholder="ABCDE1234F" {...txt('pan')} />
          </div>
        </div>
        <Hint>Joining date, designation and weekly off stay on the team member (Access Control) and the Attendance page.</Hint>
      </FormSection>
      <FormSection title="Bank" description="Where the salary is paid.">
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="hr-bank">Bank name</Label>
            <TextInput id="hr-bank" placeholder="e.g. HDFC Bank" {...txt('bank_name')} />
          </div>
          <div>
            <Label htmlFor="hr-acc">Account number</Label>
            <TextInput id="hr-acc" inputMode="numeric" autoComplete="off" {...txt('bank_account')} />
          </div>
          <div>
            <Label htmlFor="hr-ifsc">IFSC</Label>
            <TextInput id="hr-ifsc" placeholder="HDFC0001234" {...txt('bank_ifsc')} />
          </div>
        </div>
      </FormSection>
    </Drawer>
  )
}
