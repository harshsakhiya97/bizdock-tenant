import { useCallback, useEffect, useMemo, useState } from 'react'
import { FileText, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Flash } from '@/components/Flash'
import { FormSection, Hint, Label, TextInput } from '@/components/Field'
import { PageHead, Paged, SearchInput } from '@/components/ui'
import { SearchSelect } from '@/components/SearchSelect'
import { letterHref } from './LetterPage'
import { MultiSelect } from '@/components/MultiSelect'
import { FormPromptTabs } from '@/integrations/PromptBox'
import { useWork } from '@/kra/useWork'
import { addMember, getDefaultPassword } from '@/team/api'
import { db } from '@/lib/supabase'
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
  salutation: null,
  monthly_ctc: null,
  esic_ip: null,
  tds: null,
  relieving_date: null,
})

/** Staff details: each team member's employee ID, basic salary, UAN / PF and bank */
export function HrStaffPage() {
  const tenant = useTenant()
  const { can } = useAuth()
  const canEdit = can('hr', 'staff')
  const canAdd = canEdit && can('team', 'add')
  const [people, setPeople] = useState<Person[]>([])
  const [rows, setRows] = useState<HrStaff[]>([])
  const [att, setAtt] = useState<AttSettings | null>(null)
  const [hr, setHr] = useState<HrSettings | null>(null)
  const [q, setQ] = useState('')
  // a person's details, or { p: null } = add a new team member
  const [open, setOpen] = useState<{ p: Person | null } | null>(null)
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
      <PageHead
        title="Staff details"
        subtitle="Employee ID, basic salary, UAN / PF and bank details of each team member."
        actions={
          canAdd && (
            <Button onClick={() => setOpen({ p: null })}>
              <Plus size={16} /> Add team member
            </Button>
          )
        }
      />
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
                    <th className="right">{hr?.pay_structure ? 'Monthly gross' : 'Basic salary'}</th>
                    <th className="right">Per day ({monthName})</th>
                    <th>UAN</th>
                    <th>PF No</th>
                    <th>Bank</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {paged.map(({ p, r }) => (
                    <tr key={p.id} className={canEdit ? 'hr-row' : undefined} onClick={() => canEdit && setOpen({ p })}>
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
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Edit" aria-label="Edit" onClick={(e) => (e.stopPropagation(), setOpen({ p }))}>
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
          person={open.p}
          row={(open.p && rows.find((r) => r.member_id === open.p?.id)) || blank(tenant.id, open.p?.id ?? '')}
          split={!!hr?.pay_structure}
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

function StaffDrawer({ person, row, split, onClose, onSaved }: { person: Person | null; row: HrStaff; split: boolean; onClose: () => void; onSaved: (msg: string) => void }) {
  const tenant = useTenant()
  const { businesses: allBiz } = useAuth()
  const w = useWork()
  const [tab, setTab] = useState<'emp' | 'team'>('emp')
  const isNew = !person
  const member = person ? ((w.members ?? []).find((m) => m.id === person.id) ?? null) : null
  const canTeam = w.canManageTeam && (isNew ? w.roleTeams : !!member && !member.is_support)
  // a new team member: who they are (they log in with the email and the workspace's default password)
  const [who, setWho] = useState({ name: '', email: '', phone: '' })
  // Team tab: reports to, businesses, teams (same as Team Members → the person), loaded once the members are in
  const [team, setTeam] = useState<{ reportsTo: string | null; bizIds: string[]; rows: { team: string | null; lead: boolean }[] } | null>(() =>
    person ? null : { reportsTo: null, bizIds: allBiz.slice(0, 1).map((b) => b.id), rows: [{ team: null, lead: false }] },
  )
  const [teamTouched, setTeamTouched] = useState(false)
  useEffect(() => {
    if (team || !member) return
    const mine = w.links.filter((l) => l.member_id === member.id).map((l) => ({ team: l.team_id as string | null, lead: l.is_lead }))
    setTeam({
      reportsTo: member.reports_to ?? null,
      bizIds: member.all_businesses ? allBiz.map((b) => b.id) : (member.member_businesses ?? []).map((b) => b.business_id),
      rows: mine.length ? mine : [{ team: null, lead: false }],
    })
  }, [member, team, w.links, allBiz])
  const setT = (patch: Partial<NonNullable<typeof team>>) => {
    setTeam((t) => (t ? { ...t, ...patch } : t))
    setTeamTouched(true)
  }
  const others = (w.members ?? []).filter((m) => !m.is_support && m.id !== person?.id && m.status === 'active')
  // joining date lives on the team member (letters, slip); changed here by those who can manage the team
  const [joined, setJoined] = useState<string | null>(null)
  const joinedNow = joined ?? member?.joined_on?.slice(0, 10) ?? ''

  async function saveTeam(memberId: string) {
    if (!team) return
    const picked = team.rows.filter((x) => x.team)
    if (w.roleTeams && !picked.length) throw new Error('Pick a team.')
    if (new Set(picked.map((x) => x.team)).size !== picked.length) throw new Error('A team is listed twice.')
    if (allBiz.length > 1 && !team.bizIds.length) throw new Error('Pick at least one business.')
    const everyBiz = allBiz.length <= 1 || allBiz.every((b) => team.bizIds.includes(b.id))
    const main = w.roleTeams ? w.teams.find((t) => t.id === picked[0].team) : null
    const { error: m } = await db()
      .from('tenant_members')
      .update({
        reports_to: team.reportsTo,
        all_businesses: everyBiz,
        ...(main?.role_id ? { role_id: main.role_id, designation: main.name, is_team_lead: picked[0].lead } : {}),
      })
      .eq('id', memberId)
    if (m) throw m
    // business access, as Team Members saves it
    const { error: d } = await db().from('member_businesses').delete().eq('member_id', memberId)
    if (d) throw d
    if (!everyBiz && team.bizIds.length) {
      const { error: i } = await db()
        .from('member_businesses')
        .insert(team.bizIds.map((id) => ({ business_id: id, branch_id: null, sub_business_ids: null, member_id: memberId, tenant_id: tenant.id })))
      if (i) throw i
    }
    if (w.roleTeams) {
      // their teams, member or lead in each; a team taken off is kept as retired
      const { error: u } = await db()
        .from('work_team_members')
        .upsert(
          picked.map((x) => ({ tenant_id: tenant.id, team_id: x.team as string, member_id: memberId, is_lead: x.lead, retired_at: null })),
          { onConflict: 'team_id,member_id' },
        )
      if (u) throw u
      const { error: o } = await db()
        .from('work_team_members')
        .update({ retired_at: new Date().toISOString() })
        .eq('member_id', memberId)
        .is('retired_at', null)
        .not('team_id', 'in', `(${picked.map((x) => x.team).join(',')})`)
      if (o) throw o
      await db().rpc('sync_team_access', { p_tenant: tenant.id })
    }
  }
  const [f, setF] = useState(row)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof HrStaff>(k: K, v: HrStaff[K]) => setF((s) => ({ ...s, [k]: v }))
  const txt = (k: 'employee_code' | 'uan' | 'pf_no' | 'pan' | 'bank_name' | 'bank_account' | 'bank_ifsc' | 'esic_ip') => ({
    value: f[k] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(k, e.target.value.trim() ? e.target.value : null),
  })

  async function save() {
    if (f.basic_salary != null && (Number.isNaN(f.basic_salary) || f.basic_salary < 0)) return setError(split ? 'Enter a valid monthly gross.' : 'Enter a valid basic salary.')
    if ([f.monthly_ctc, f.tds].some((v) => v != null && (Number.isNaN(v) || v < 0))) return setError('Enter valid amounts.')
    if (f.bank_ifsc && !/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(f.bank_ifsc.trim())) return setError('IFSC looks wrong (e.g. HDFC0001234).')
    if (isNew) {
      if (!who.name.trim()) return setError('Enter the name.')
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(who.email.trim())) return setError('Enter the email (they log in with it).')
      if (who.phone.replace(/\D/g, '').length < 10) return setError('Enter the mobile number.')
      const picked = team?.rows.filter((x) => x.team) ?? []
      if (!picked.length) return setError('Pick their team (Team & reporting).')
      if (allBiz.length > 1 && !team?.bizIds.length) return setError('Pick at least one business (Team & reporting).')
    }
    setBusy(true)
    setError(null)
    try {
      let memberId = person?.id ?? ''
      if (isNew && team) {
        const main = w.teams.find((t) => t.id === team.rows.find((x) => x.team)?.team)
        if (!main?.role_id) throw new Error('Pick a team.')
        const everyBiz = allBiz.length <= 1 || allBiz.every((b) => team.bizIds.includes(b.id))
        memberId = (
          await addMember(tenant.id, {
            full_name: who.name.trim(),
            email: who.email.trim().toLowerCase(),
            phone: who.phone.trim(),
            role_id: main.role_id,
            reports_to: team.reportsTo,
            department: '',
            designation: main.name,
            joined_on: joined ?? '',
            all_businesses: everyBiz,
            businesses: everyBiz ? [] : team.bizIds.map((id) => ({ business_id: id, branch_id: null, sub_business_ids: null })),
          })
        ).member_id
      }
      await saveHrStaff({
        ...f,
        member_id: memberId,
        employee_code: f.employee_code?.trim() || null,
        uan: f.uan?.trim() || null,
        pf_no: f.pf_no?.trim() || null,
        pan: f.pan?.trim().toUpperCase() || null,
        esic_ip: f.esic_ip?.trim() || null,
        bank_name: f.bank_name?.trim() || null,
        bank_account: f.bank_account?.replace(/\s/g, '') || null,
        bank_ifsc: f.bank_ifsc?.trim().toUpperCase() || null,
      })
      if (canTeam && (teamTouched || isNew)) await saveTeam(memberId)
      if (canTeam && member && joined != null && joined !== (member.joined_on?.slice(0, 10) ?? '')) {
        const { error: j } = await db().from('tenant_members').update({ joined_on: joined || null }).eq('id', member.id)
        if (j) throw j
      }
      if (isNew) {
        const pw = await getDefaultPassword(tenant.id).catch(() => '')
        onSaved(`${who.name.trim()} added. They log in with ${who.email.trim().toLowerCase()}${pw ? ` and the default password ${pw}` : ''}.`)
      } else onSaved(`${person?.name ?? ''}’s details saved.`)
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
      title={person ? person.name : 'Add team member'}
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
      {canTeam && (
        <FormPromptTabs
          tabs={[
            ['emp', 'Employee details'],
            ['team', 'Team & reporting'],
          ]}
          value={tab}
          onChange={setTab}
        />
      )}
      {tab === 'team' && canTeam ? (
        !team ? (
          <div className="empty">Loading…</div>
        ) : (
          <>
            <FormSection title="Reporting">
              <div className="form-grid">
                <div className={allBiz.length > 1 ? undefined : 'span-2'}>
                  <Label htmlFor="st-rep">Reports to</Label>
                  <SearchSelect
                    id="st-rep"
                    value={team.reportsTo}
                    onChange={(v) => setT({ reportsTo: v ?? null })}
                    placeholder="Nobody (top)"
                    options={others.map((m) => ({ value: m.id, label: `${m.name}${w.roleOf(m.id) ? ` · ${w.roleOf(m.id)!.name}` : ''}` }))}
                  />
                </div>
                {allBiz.length > 1 && (
                  <div>
                    <Label htmlFor="st-biz" required>
                      Businesses
                    </Label>
                    <MultiSelect
                      value={team.bizIds}
                      onChange={(v) => setT({ bizIds: v })}
                      noAll
                      placeholder="Pick their businesses"
                      noun="businesses"
                      ariaLabel="Businesses"
                      options={allBiz.map((b) => ({ value: b.id, label: b.name }))}
                    />
                  </div>
                )}
              </div>
            </FormSection>
            {w.roleTeams && (
              <FormSection title="Teams" description="Member or lead in each. The first is their main team.">
                <table className="table tm-teams" data-nosort>
                  <thead>
                    <tr>
                      <th>Team</th>
                      <th className="center" style={{ width: 70 }}>
                        Lead
                      </th>
                      <th style={{ width: 44 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {team.rows.map((x, i) => (
                      <tr key={i}>
                        <td>
                          <SearchSelect
                            value={x.team}
                            onChange={(v) => setT({ rows: team.rows.map((y, j) => (j === i ? { ...y, team: v ?? null } : y)) })}
                            placeholder="Pick a team"
                            options={w.teams.filter((t) => t.id === x.team || !team.rows.some((y) => y.team === t.id)).map((t) => ({ value: t.id, label: t.name }))}
                          />
                        </td>
                        <td className="center">
                          <input type="checkbox" aria-label="Lead" checked={x.lead} onChange={(e) => setT({ rows: team.rows.map((y, j) => (j === i ? { ...y, lead: e.target.checked } : y)) })} />
                        </td>
                        <td className="right">
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Take off this team"
                            onClick={() => setT({ rows: team.rows.length > 1 ? team.rows.filter((_, j) => j !== i) : [{ team: null, lead: false }] })}
                          >
                            <Trash2 size={15} />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => setT({ rows: [...team.rows, { team: null, lead: false }] })}>
                  <Plus size={14} /> Add more
                </button>
                <Hint>Lead: leads that team only — sees its people's tasks, verifies them and rates their scorecards.</Hint>
              </FormSection>
            )}
          </>
        )
      ) : (
      <>
      {isNew && (
        <FormSection title="Person" description="They log in with this email and the workspace's default password, then set their own.">
          <div className="form-grid">
            <div>
              <Label htmlFor="np-name" required>
                Name
              </Label>
              <TextInput id="np-name" value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="np-email" required>
                Email
              </Label>
              <TextInput id="np-email" type="email" placeholder="name@company.com" value={who.email} onChange={(e) => setWho({ ...who, email: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="np-phone" required>
                Mobile
              </Label>
              <TextInput id="np-phone" placeholder="98765 43210" value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} />
            </div>
          </div>
        </FormSection>
      )}
      <FormSection title="Employment">
        <div className="form-grid">
          <div>
            <Label htmlFor="hr-code">Employee ID</Label>
            <TextInput id="hr-code" placeholder="e.g. EMP-204" {...txt('employee_code')} />
          </div>
          <div>
            <Label htmlFor="hr-basic">{split ? 'Monthly gross (₹)' : 'Basic salary (monthly ₹)'}</Label>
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
          <div>
            <Label htmlFor="hr-esic">ESIC IP No.</Label>
            <TextInput id="hr-esic" placeholder="NA if none" {...txt('esic_ip')} />
          </div>
          <div>
            <Label htmlFor="hr-ctc">Monthly CTC (₹)</Label>
            <TextInput id="hr-ctc" type="number" min={0} step="1" placeholder="e.g. 42500" value={f.monthly_ctc ?? ''} onChange={(e) => set('monthly_ctc', e.target.value === '' ? null : Number(e.target.value))} />
          </div>
          <div>
            <Label htmlFor="hr-tds">TDS (₹ a month)</Label>
            <TextInput id="hr-tds" type="number" min={0} step="1" placeholder="0" value={f.tds ?? ''} onChange={(e) => set('tds', e.target.value === '' ? null : Number(e.target.value))} />
          </div>
          <div>
            <Label htmlFor="hr-join">Joining date</Label>
            <TextInput id="hr-join" type="date" value={joinedNow} disabled={!canTeam} onChange={(e) => setJoined(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="hr-rel">Relieving date</Label>
            <TextInput id="hr-rel" type="date" value={f.relieving_date ?? ''} onChange={(e) => set('relieving_date', e.target.value || null)} />
          </div>
          <div>
            <Label htmlFor="hr-sal">Mr. / Ms.</Label>
            <SearchSelect
              id="hr-sal"
              value={f.salutation}
              placeholder="For the letters"
              options={['Mr.', 'Ms.', 'Mrs.'].map((v) => ({ value: v, label: v }))}
              onChange={(v) => set('salutation', v ?? null)}
            />
          </div>
        </div>
        <Hint>Designation and weekly off stay on the team member (Team Members) and the Attendance page.</Hint>
      </FormSection>
      {person && (
      <FormSection title="Letters" description="Printed with the details saved here and the wording in HR settings → Letters. Save first if you changed anything.">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Button variant="outline" onClick={() => window.open(letterHref(person.id, 'offer'), '_blank')}>
            <FileText size={15} /> Offer letter
          </Button>
          <Button variant="outline" disabled={!row.relieving_date} title={row.relieving_date ? undefined : 'Set and save the relieving date first'} onClick={() => window.open(letterHref(person.id, 'experience'), '_blank')}>
            <FileText size={15} /> Experience letter
          </Button>
        </div>
      </FormSection>
      )}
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
      </>
      )}
    </Drawer>
  )
}
