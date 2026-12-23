import { Link } from 'react-router'
import { useKept } from '@/lib/useKept'
import { MultiSelect } from '@/components/MultiSelect'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, KeyRound, ShieldCheck, ListTree, Pencil, Plus, Rows3, Settings2, Target, Trash2, UserCheck, UserX, Users, Users2 } from 'lucide-react'
import { Avatar } from '@/components/Avatar'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Modal } from '@/components/Modal'
import { Checkbox, FormSection, Label, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, Empty, PageHead, SearchInput, StatCard } from '@/components/ui'
import { db } from '@/lib/supabase'
import { downloadNodePng } from '@/lib/nodePng'
import { addMember, getDefaultPassword, resetMemberPassword, setMemberStatus, updateMember } from '@/team/api'
import type { MemberRow } from '@/team/types'
import { ago } from '@/team/time'
import { useTenant } from '@/tenant/useTenant'
import { setFor } from './api'
import { KraSetupPage, RoleDrawer } from './KraSetupPage'
import { TeamDrawer } from './TeamsPage'
import { useWork, type WorkRole } from './useWork'
import { AccessGrid, BizPicker, bizSave, permsForBiz } from '@/access/AccessGrid'
import { activeType } from '@/business/activeType'
import type { Permissions } from '@/access/catalog'
import { useAuth } from '@/auth/useAuth'

/**
 * Team Members: everyone with their role (= designation: decides KRAs and access), teams and who they report to.
 * Shown as the organisation tree (by "reports to") or as a list. Owner and Admin / HR add and change people.
 */
export function TeamMembersPage() {
  const tenant = useTenant()
  const w = useWork()
  const [teamsOpen, setTeamsOpen] = useState(false)
  const [teamQ, setTeamQ] = useState('')
  const [savingPng, setSavingPng] = useState(false)
  const [listTab, setListTab] = useKept<'team' | 'role'>(`team-members.${tenant.id}.listTab`, 'team')
  const [view, setView] = useKept<'tree' | 'list'>(`team-members.${tenant.id}.view`, 'tree')
  const [q, setQ] = useKept(`team-members.${tenant.id}.q`, '')
  const [edit, setEdit] = useState<{ member: MemberRow | null; role?: string } | null>(null)
  const [kraRole, setKraRole] = useState<string | null>(null)
  const [roleForm, setRoleForm] = useState<{ role: WorkRole | null; parent?: string } | null>(null)
  const [confirm, setConfirm] = useState<{ kind: 'disable' | 'enable' | 'reset'; m: MemberRow } | null>(null)
  // a person chip dropped on another team: move there, or add there too
  const [personMove, setPersonMove] = useState<{ m: MemberRow; from: string; to: string } | null>(null)
  const [moving, setMoving] = useState(false)
  const [notice, setNotice] = useState<string>()
  const [error, setError] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  useEffect(() => {
    void getDefaultPassword(tenant.id).then(setPassword, () => setPassword(''))
  }, [tenant.id])
  const canManage = w.canManageTeam
  // the Owner's row: only support and the Owner can edit it
  const canEditPerson = (m: MemberRow) => canManage && ((w.roleOf(m.id)?.level ?? 9) > 1 || w.isOwner)

  const people = useMemo(() => (w.members ?? []).filter((m) => !m.is_support), [w.members])
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return people.filter((m) => !t || [m.name, m.email, m.phone, w.roleOf(m.id)?.name, ...w.teamsOf(m.id).map((x) => w.teamName.get(x))].some((v) => v?.toLowerCase().includes(t)))
  }, [people, q, w])
  const leads = people.filter((m) => w.isLeadPerson(m.id)).length

  async function dropPerson(mode: 'move' | 'add') {
    if (!personMove) return
    const { m, from, to } = personMove
    const fromT = w.teams.find((t) => t.id === from)
    const toT = w.teams.find((t) => t.id === to)
    if (!toT) return
    setMoving(true)
    setError(null)
    try {
      const now = new Date().toISOString()
      // in the new team as a member (tick Lead in their panel if needed)
      const { error: u } = await db()
        .from('work_team_members')
        .upsert({ tenant_id: tenant.id, team_id: to, member_id: m.id, is_lead: false, retired_at: null }, { onConflict: 'team_id,member_id' })
      if (u) throw u
      if (mode === 'move') {
        // out of the old team: kept as retired, like taking a team off in their panel
        const { error: r } = await db().from('work_team_members').update({ retired_at: now }).eq('member_id', m.id).eq('team_id', from).is('retired_at', null)
        if (r) throw r
        // it was their main team: the new team becomes their main team
        if (fromT?.role_id && fromT.role_id === m.role_id && toT.role_id) {
          const { error: t } = await db().from('tenant_members').update({ role_id: toT.role_id, designation: toT.name, is_team_lead: false }).eq('id', m.id)
          if (t) throw t
        }
      }
      await db().rpc('sync_team_access', { p_tenant: tenant.id })
      setNotice(mode === 'move' ? `${m.name} moved from ${fromT?.name ?? 'their team'} to ${toT.name}.` : `${m.name} added to ${toT.name} too.`)
      setPersonMove(null)
      w.reload()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setMoving(false)
    }
  }

  async function act() {
    if (!confirm) return
    const { kind, m } = confirm
    setConfirm(null)
    try {
      if (kind === 'reset') {
        await resetMemberPassword(tenant.id, m.id)
        setNotice(`${m.name}'s password is back to the default.`)
      } else {
        await setMemberStatus(m.id, kind === 'disable' ? 'disabled' : 'active')
        setNotice(kind === 'disable' ? `${m.name} can no longer log in.` : `${m.name} can log in again.`)
      }
      w.reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const roleBadge = (r: WorkRole | null) =>
    r ? <span className={`badge ${r.level <= 1 ? 'badge-ink' : r.is_admin ? 'badge-warning' : r.is_lead ? 'badge-brand' : 'badge-muted'}`}>{r.name}</span> : <span className="muted">No team</span>

  return (
    <>
      <PageHead
        title="Team Members"
        noExport={view === 'tree'}
        subtitle={
          w.roleTeams
            ? 'Everyone with their team and who they report to. The team decides their KRAs and what they can open; its lead leads it and the teams under it.'
            : "Everyone with their role, teams and who they report to. The role decides their KRAs and what they can see; a team-lead role leads all its person's teams."
        }
        actions={
          <>
            {view === 'tree' && (
              <Button
                variant="outline"
                disabled={savingPng}
                onClick={() => {
                  const el = document.querySelector<HTMLElement>('.oc-wrap .oc')
                  if (!el) return
                  setSavingPng(true)
                  downloadNodePng(el, `${tenant.app_name} organisation chart`, ['.oc-actions', '.oc-addrole', '.oc-icon'])
                    .catch((e: Error) => setError(e.message))
                    .finally(() => setSavingPng(false))
                }}
              >
                <Download size={15} /> {savingPng ? 'Saving…' : 'Download PNG'}
              </Button>
            )}
            {canManage && (
              <>
                <Button variant="outline" onClick={() => setRoleForm({ role: null })}>
                  <Plus size={16} /> Add team
                </Button>
                <Button onClick={() => setEdit({ member: null })}>
                  <Plus size={16} /> Add member
                </Button>
              </>
            )}
          </>
        }
      />
      {(error || w.error) && <div className="alert alert-error">{error || w.error}</div>}
      <Flash msg={notice} dep={notice} />
      <div className="stat-grid">
        <StatCard
          icon={Users}
          tone="brand"
          value={people.filter((m) => m.status === 'active').length}
          label="Team members"
          hint={`${w.roleTeams ? w.roles.filter((x) => x.level >= 2).length : w.teams.length} teams`}
        />
        <StatCard icon={UserCheck} tone="info" value={leads} label="Team leads" />
        {w.roleTeams ? (
          <StatCard icon={UserX} tone="warning" value={w.roles.filter((x) => x.level >= 2 && !people.some((m) => m.role_id === x.id)).length} label="Vacant teams" />
        ) : (
          <StatCard icon={UserX} tone="warning" value={people.filter((m) => !w.teamsOf(m.id).length && (w.roleOf(m.id)?.level ?? 9) > 1).length} label="Not in a team" />
        )}
        <StatCard icon={KeyRound} tone="success" value={people.filter((m) => !m.last_login).length} label="Never logged in" />
      </div>
      <section className="panel">
        <div className="panel-filters row-between">
          <div className="row" style={{ gap: 10 }}>
            {view === 'list' && listTab === 'role' ? (
              <SearchInput placeholder="Team name" value={teamQ} onChange={setTeamQ} width={300} />
            ) : (
              <SearchInput placeholder="Name, team, phone or email" value={q} onChange={setQ} width={300} />
            )}
            {view === 'list' && (
              <div className="seg seg-sm">
                <button type="button" className={listTab === 'team' ? 'is-active' : undefined} onClick={() => setListTab('team')}>
                  <Users size={15} /> Team
                </button>
                <button type="button" className={listTab === 'role' ? 'is-active' : undefined} onClick={() => setListTab('role')}>
                  <ShieldCheck size={15} /> Role &amp; access
                </button>
              </div>
            )}
          </div>
          <div className="row" style={{ gap: 10 }}>
            <div className="seg seg-sm">
              <button type="button" className={view === 'tree' ? 'is-active' : undefined} onClick={() => setView('tree')}>
                <ListTree size={15} /> Organisation chart
              </button>
              <button type="button" className={view === 'list' ? 'is-active' : undefined} onClick={() => setView('list')}>
                <Rows3 size={15} /> List
              </button>
            </div>
          </div>
        </div>
        {view === 'list' && listTab === 'role' ? (
          <TeamAccess w={w} q={teamQ} onKras={(name) => setKraRole(name)} onSaved={(m) => setNotice(m)} onError={(m) => setError(m)} />
        ) : !w.members ? (
          <div className="empty">Loading…</div>
        ) : !shown.length && (q || view === 'list') ? (
          <Empty icon={Users}>{q ? 'Nobody matches.' : 'No team members yet.'}</Empty>
        ) : view === 'tree' ? (
          <RoleChart
            w={w}
            people={shown}
            canManage={canManage}
            onPerson={(m) => canEditPerson(m) && setEdit({ member: m })}
            onAdd={(roleId) => setEdit({ member: null, role: roleId })}
            onKras={(name) => setKraRole(name)}
            onRole={(r) => setRoleForm({ role: r })}
            onSubRole={(parent) => setRoleForm({ role: null, parent })}
            onMove={async (roleId, parentId) => {
              const { error: e } = await db().from('roles').update({ parent_role_id: parentId }).eq('id', roleId)
              if (e) return setError(e.message)
              setNotice(`${w.roles.find((x) => x.id === roleId)?.name} now sits under ${w.roles.find((x) => x.id === parentId)?.name}.`)
              w.reload()
            }}
            onPersonDrop={w.roleTeams ? (m, from, to) => setPersonMove({ m, from, to }) : undefined}
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Team</th>
                  {!w.roleTeams && <th>Teams</th>}
                  <th>Reports to</th>
                  <th>Last login</th>
                  {canManage && <th />}
                </tr>
              </thead>
              <tbody>
                {shown.map((m) => (
                  <tr key={m.id} className={m.status === 'disabled' ? 'is-muted' : undefined}>
                    <td>
                      <b>{m.name}</b>
                      {!w.roleTeams && m.is_team_lead && (
                        <span className="badge badge-brand" style={{ marginLeft: 6 }}>
                          Lead
                        </span>
                      )}
                      <div className="muted small">{[m.phone, m.email].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td>
                      {w.roleTeams && w.teamsOf(m.id).length
                        ? w.teamsOf(m.id).map((t) => (
                            <span key={t} className={`badge ${w.leadsTeam(m.id, t) ? 'badge-brand' : 'badge-muted'}`} style={{ marginRight: 4 }}>
                              {w.teamName.get(t)}
                              {w.leadsTeam(m.id, t) ? ' · Lead' : ''}
                            </span>
                          ))
                        : roleBadge(w.roleOf(m.id))}
                    </td>
                    {!w.roleTeams && (
                      <td className="small">
                        {w
                          .teamsOf(m.id)
                          .map((t) => w.teamName.get(t))
                          .join(', ') || <span className="muted">—</span>}
                      </td>
                    )}
                    <td>{m.reports_to ? w.nameOf(m.reports_to) : <span className="muted">—</span>}</td>
                    <td className="small">{m.status === 'disabled' ? <span className="badge badge-muted">Disabled</span> : m.last_login ? ago(m.last_login) : <span className="muted">Never</span>}</td>
                    {canManage && !canEditPerson(m) && <td />}
                    {canEditPerson(m) && (
                      <td className="right nowrap">
                        <Button variant="ghost" size="sm" onClick={() => setEdit({ member: m })}>
                          <Pencil size={14} />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setConfirm({ kind: 'reset', m })} title="Reset password">
                          <KeyRound size={14} />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirm({ kind: m.status === 'disabled' ? 'enable' : 'disable', m })}
                          title={m.status === 'disabled' ? 'Let log in again' : 'Disable login'}
                        >
                          {m.status === 'disabled' ? <UserCheck size={14} /> : <UserX size={14} />}
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {edit && (
        <MemberDrawer
          member={edit.member}
          presetRole={edit.role}
          w={w}
          password={password}
          onClose={() => setEdit(null)}
          onSaved={(msg) => {
            setEdit(null)
            setNotice(msg)
            w.reload()
          }}
        />
      )}
      {teamsOpen && (
        <TeamsDrawer
          w={w}
          onClose={() => setTeamsOpen(false)}
          onSaved={(m) => {
            setNotice(m)
            w.reload()
          }}
        />
      )}
      {kraRole && (
        <Drawer open width={1040} onClose={() => setKraRole(null)} title={`${kraRole} · KRAs`}>
          <KraSetupPage only={kraRole} />
        </Drawer>
      )}
      {roleForm && (
        <RoleDrawer
          role={roleForm.role}
          parent={roleForm.parent}
          roles={w.roles}
          existing={w.roles.map((r) => r.name)}
          onClose={() => setRoleForm(null)}
          onSaved={(_n, msg) => {
            setRoleForm(null)
            setNotice(msg)
            w.reload()
          }}
        />
      )}
      {confirm && (
        <ConfirmModal
          open
          danger={confirm.kind === 'disable'}
          title={confirm.kind === 'reset' ? `Reset ${confirm.m.name}'s password?` : confirm.kind === 'disable' ? `Disable ${confirm.m.name}?` : `Let ${confirm.m.name} log in again?`}
          message={
            confirm.kind === 'reset'
              ? `It goes back to the workspace default${password ? ` (${password})` : ''}; they'll be asked to change it.`
              : confirm.kind === 'disable'
                ? 'They can no longer log in. Their tasks, scorecards and history stay.'
                : 'They can log in again with their password.'
          }
          confirmLabel={confirm.kind === 'reset' ? 'Reset password' : confirm.kind === 'disable' ? 'Disable' : 'Enable'}
          onConfirm={() => void act()}
          onCancel={() => setConfirm(null)}
        />
      )}
      {personMove && (
        <Modal open onClose={() => !moving && setPersonMove(null)}>
          <div className="modal-icon">
            <Users size={22} />
          </div>
          <h3>{personMove.m.name} → {w.teamName.get(personMove.to)}</h3>
          <p>
            Move them out of {w.teamName.get(personMove.from)} into {w.teamName.get(personMove.to)}, or keep them in {w.teamName.get(personMove.from)} and add them to{' '}
            {w.teamName.get(personMove.to)} as well. They join as a member; tick Lead in their panel if they should lead it.
          </p>
          <div className="modal-actions">
            <button type="button" className="btn btn-primary" disabled={moving} onClick={() => void dropPerson('move')}>
              Move to this team
            </button>
            <button type="button" className="btn btn-primary" disabled={moving} onClick={() => void dropPerson('add')}>
              Add in this team also
            </button>
            <button type="button" className="btn btn-outline" style={{ gridColumn: 2 }} disabled={moving} onClick={() => setPersonMove(null)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

function MemberDrawer({
  member,
  presetRole,
  w,
  password,
  onClose,
  onSaved,
}: {
  member: MemberRow | null
  presetRole?: string
  w: ReturnType<typeof useWork>
  password: string
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const tenant = useTenant()
  const [name, setName] = useState(member?.name ?? '')
  const [phone, setPhone] = useState(member?.phone ?? '')
  const [email, setEmail] = useState(member?.email ?? '')
  const [roleId, setRoleId] = useState(member?.role_id ?? presetRole ?? '')
  const [teams, setTeams] = useState<string[]>(member ? w.teamsOf(member.id) : [])
  const [reportsTo, setReportsTo] = useState<string | null>(member?.reports_to ?? null)
  // joining date is set in HR → Staff details; kept as it is when this panel saves
  const [joined] = useState(member?.joined_on ?? '')
  const [isLead, setIsLead] = useState(!!member?.is_team_lead)
  // the businesses they work in (top-bar switcher): all, or the ones picked; a new person starts with the first one
  const { businesses: allBiz, can: canDo } = useAuth()
  // Employee ID: the same as HR → Staff details (only people who can see staff details)
  const canEmp = canDo('hr', 'staff')
  const [empCode, setEmpCode] = useState('')
  const [empLoaded, setEmpLoaded] = useState('')
  useEffect(() => {
    if (!member || !canEmp) return
    void db()
      .from('hr_staff')
      .select('employee_code')
      .eq('member_id', member.id)
      .maybeSingle()
      .then(({ data }) => {
        const c = (data?.employee_code as string | null) ?? ''
        setEmpCode(c)
        setEmpLoaded(c)
      })
  }, [member, canEmp])
  const [bizIds, setBizIds] = useState<string[]>(() =>
    member
      ? member.all_businesses
        ? allBiz.map((b) => b.id)
        : (member.member_businesses ?? []).map((b) => b.business_id)
      : // an Owner starts with every business
        (w.roles.find((r) => r.id === presetRole)?.level === 1 ? allBiz : allBiz.slice(0, 1)).map((b) => b.id),
  )
  // the Owner (and support) aren't in a team: their role stays as it is, no team is asked for
  // (a workspace can have several Owners: "+ Owner" on the Owner card adds one)
  // a new person can also be made an Owner by picking Owner in the Team list (Owners and support only)
  const [ownerPick, setOwnerPick] = useState<string | null>(null)
  const newRole = ownerPick ?? presetRole
  const ownerRow = (w.roles.find((r) => r.id === (member ? member.role_id : newRole))?.level ?? 9) <= 1
  const ownerRoles = !member && w.isOwner ? w.roles.filter((r) => r.level === 1) : []
  // role = team: the teams they're in, member or lead in each; the first is their main team
  const teamOfRole = (rid: string) => w.teams.find((t) => t.role_id === rid)?.id ?? null
  const [rows, setRows] = useState<{ team: string | null; lead: boolean }[]>(() => {
    if (member) {
      const mine = w.links.filter((l) => l.member_id === member.id).map((l) => ({ team: l.team_id, lead: l.is_lead }))
      if (mine.length) return mine
      if ((w.roles.find((r) => r.id === member.role_id)?.level ?? 9) <= 1) return []
      return [{ team: teamOfRole(member.role_id), lead: !!member.is_team_lead }]
    }
    return [{ team: presetRole ? teamOfRole(presetRole) : null, lead: false }]
  })
  const roleOfTeam = (tid: string | null) => w.teams.find((t) => t.id === tid)?.role_id ?? ''
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Delete: the Owner, Admin / HR or a team given Team Members → Delete; not yourself, not the Owner
  const { membership, can } = useAuth()
  const [deleting, setDeleting] = useState(false)
  const canDeleteMember = !!member && (w.isOwner || w.inHr || can('team', 'delete')) && member.id !== membership?.id && (w.roleOf(member.id)?.level ?? 9) > 1
  async function removeMember() {
    if (!member) return
    setBusy(true)
    setError(null)
    try {
      // login off, out of every team; the member row, their tasks, scorecards and history stay
      const now = new Date().toISOString()
      const { error: a } = await db()
        .from('tenant_members')
        .update({ status: 'disabled', is_team_lead: false, removed_at: now, removed_by: membership?.id ?? null })
        .eq('id', member.id)
      if (a) throw a
      const { error: b } = await db().from('work_team_members').update({ retired_at: now }).eq('member_id', member.id).is('retired_at', null)
      if (b) throw b
      await db().rpc('sync_team_access', { p_tenant: tenant.id })
      setDeleting(false)
      onSaved(`${member.name} deleted. Their tasks and history are kept.`)
    } catch (e) {
      setDeleting(false)
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const roles = w.roles.filter((r) => r.level >= 1)
  const role = w.roles.find((r) => r.id === roleId) ?? null
  const others = (w.members ?? []).filter((m) => !m.is_support && m.id !== member?.id && m.status === 'active')

  async function save() {
    if (!name.trim()) return setError('Enter the name.')
    if (phone.replace(/\D/g, '').length < 10) return setError('Enter the mobile number.')
    const picked = rows.filter((x) => x.team)
    if (w.roleTeams && !picked.length && !ownerRow) return setError('Pick a team.')
    if (w.roleTeams && new Set(picked.map((x) => x.team)).size !== picked.length) return setError('A team is listed twice.')
    // the Owner keeps the Owner role, whatever teams they're in
    const mainRole = ownerRow ? (member?.role_id ?? newRole ?? '') : w.roleTeams ? roleOfTeam(picked[0].team) : roleId
    const mainName = w.roles.find((x) => x.id === mainRole)?.name ?? ''
    if (!mainRole) return setError('Pick a team.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter the email (they log in with it).')
    if (allBiz.length > 1 && !bizIds.length) return setError('Pick at least one business.')
    const everyBiz = allBiz.length <= 1 || allBiz.every((b) => bizIds.includes(b.id))
    setBusy(true)
    setError(null)
    try {
      const input = {
        full_name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        role_id: mainRole,
        reports_to: reportsTo,
        department: '',
        designation: w.roleTeams ? mainName : (role?.name ?? ''),
        joined_on: joined,
        all_businesses: everyBiz,
        businesses: everyBiz ? [] : bizIds.map((id) => ({ business_id: id, branch_id: null, sub_business_ids: null })),
      }
      let id = member?.id
      if (member) await updateMember(tenant.id, member, input)
      else id = (await addMember(tenant.id, input)).member_id
      // Employee ID (HR → Staff details)
      if (id && canEmp && empCode.trim() !== empLoaded) {
        const { error: ec } = await db()
          .from('hr_staff')
          .upsert({ member_id: id, tenant_id: tenant.id, employee_code: empCode.trim() || null, updated_at: new Date().toISOString() }, { onConflict: 'member_id' })
        if (ec) throw ec
      }
      // teams: the ticked ones; a lead leads them all
      if (id) {
        const { error: l } = await db()
          .from('tenant_members')
          .update({ is_team_lead: w.roleTeams ? !!picked[0]?.lead : isLead })
          .eq('id', id)
        if (l) throw l
        if (w.roleTeams) {
          // their teams, member or lead in each; a team taken off is kept as retired
          if (picked.length) {
            const { error: u } = await db()
              .from('work_team_members')
              .upsert(
                picked.map((x) => ({ tenant_id: tenant.id, team_id: x.team as string, member_id: id, is_lead: x.lead, retired_at: null })),
                { onConflict: 'team_id,member_id' },
              )
            if (u) throw u
          }
          const keep = picked.map((x) => x.team as string)
          let off = db().from('work_team_members').update({ retired_at: new Date().toISOString() }).eq('member_id', id).is('retired_at', null)
          if (keep.length) off = off.not('team_id', 'in', `(${keep.join(',')})`)
          const { error: o } = await off
          if (o) throw o
          // in more than one team: all their teams' access merged
          await db().rpc('sync_team_access', { p_tenant: tenant.id })
        }
        const { error: d } = w.roleTeams ? { error: null } : await db().from('work_team_members').delete().eq('member_id', id)
        if (d) throw d
        if (!w.roleTeams && teams.length) {
          const { error: i } = await db()
            .from('work_team_members')
            .insert(teams.map((t) => ({ tenant_id: tenant.id, team_id: t, member_id: id, is_lead: false })))
          if (i) throw i
        }
      }
      onSaved(member ? `${name.trim()} saved.` : `${name.trim()} added. They log in with ${email.trim()}${password ? ` and the default password ${password}` : ''}.`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      width={560}
      title={member ? member.name : 'Add team member'}
      footer={
        <>
          <div className="row" style={{ gap: 8 }}>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            {canDeleteMember && (
              <Button variant="ghost" disabled={busy} onClick={() => setDeleting(true)} style={{ color: 'var(--danger)' }}>
                <Trash2 size={14} /> Delete
              </Button>
            )}
          </div>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving…' : member ? 'Save' : 'Add member'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Person">
        <div className="form-grid">
          <div>
            <Label htmlFor="tm-name" required>
              Name
            </Label>
            <TextInput id="tm-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="tm-email" required>
              Email
            </Label>
            <TextInput id="tm-email" value={email} placeholder="name@company.com" onChange={(e) => setEmail(e.target.value)} />
          </div>
          {/* no Employee ID box (no Staff details right): mobile takes the row */}
          <div className={canEmp ? undefined : 'span-2'}>
            <Label htmlFor="tm-phone" required>
              Mobile
            </Label>
            <TextInput id="tm-phone" value={phone} placeholder="98765 43210" onChange={(e) => setPhone(e.target.value)} />
          </div>
          {canEmp && (
            <div>
              <Label htmlFor="tm-emp">Employee ID</Label>
              <TextInput id="tm-emp" value={empCode} placeholder="e.g. EMP-204" onChange={(e) => setEmpCode(e.target.value)} />
            </div>
          )}
          {allBiz.length > 1 && (
            <div>
              <Label htmlFor="tm-biz" required>
                Businesses
              </Label>
              <MultiSelect
                value={bizIds}
                onChange={setBizIds}
                noAll
                placeholder="Pick their businesses"
                noun="businesses"
                ariaLabel="Businesses"
                options={allBiz.map((b) => ({ value: b.id, label: b.name }))}
              />
            </div>
          )}
          <div className={allBiz.length > 1 ? undefined : 'span-2'}>
            <Label htmlFor="tm-rep">Reports to</Label>
            <SearchSelect
              id="tm-rep"
              value={reportsTo}
              onChange={(v) => setReportsTo(v ?? null)}
              placeholder="Nobody (top)"
              options={others.map((m) => ({ value: m.id, label: `${m.name}${w.roleOf(m.id) ? ` · ${w.roleOf(m.id)!.name}` : ''}` }))}
            />
          </div>
        </div>
        {member && email.trim().toLowerCase() !== (member.email ?? '').toLowerCase() && <p className="muted small">They'll log in with the new email from now on; their password stays the same.</p>}
        {!member &&
          (password ? (
            <p className="muted small">They log in with this email and the workspace's default password ({password}), then set their own.</p>
          ) : (
            <p className="alert alert-warning">
              No default password is set yet, so a new person can't log in. <Link to="/access-control" className="link">Set it here</Link> (below the team list), then add them.
            </p>
          ))}
      </FormSection>
      {ownerPick ? (
        <FormSection title="Teams" description="The Owner has full access to everything and isn't in a team.">
          <SearchSelect
            value={ownerPick}
            onChange={(v) => {
              if (v && ownerRoles.some((r) => r.id === v)) return setOwnerPick(v)
              setOwnerPick(null)
              setRows([{ team: v ?? null, lead: false }])
              setBizIds(allBiz.slice(0, 1).map((b) => b.id))
            }}
            placeholder="Pick a team"
            options={[...ownerRoles.map((r) => ({ value: r.id, label: r.name })), ...w.teams.map((t) => ({ value: t.id, label: t.name }))]}
          />
        </FormSection>
      ) : ownerRow ? null : w.roleTeams ? (
        <FormSection
          title="Teams"
          description="Member or lead in each. They get every team's KRAs (the “For lead” ones where they lead) and can open what any of their teams can. The first is their main team."
        >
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
              {rows.map((x, i) => (
                <tr key={i}>
                  <td>
                    <SearchSelect
                      value={x.team}
                      onChange={(v) => {
                        if (v && ownerRoles.some((r) => r.id === v)) {
                          setOwnerPick(v)
                          setRows([{ team: null, lead: false }])
                          setBizIds(allBiz.map((b) => b.id))
                          return
                        }
                        setRows(rows.map((y, j) => (j === i ? { ...y, team: v ?? null } : y)))
                      }}
                      placeholder="Pick a team"
                      options={[
                        ...(rows.length === 1 ? ownerRoles.map((r) => ({ value: r.id, label: r.name })) : []),
                        ...w.teams.filter((t) => t.id === x.team || !rows.some((y) => y.team === t.id)).map((t) => ({ value: t.id, label: t.name })),
                      ]}
                    />
                  </td>
                  <td className="center">
                    <input type="checkbox" aria-label="Lead" checked={x.lead} onChange={(e) => setRows(rows.map((y, j) => (j === i ? { ...y, lead: e.target.checked } : y)))} />
                  </td>
                  <td className="right">
                    {/* always shown: the last row is emptied instead of removed (a team is still needed to save) */}
                    <Button
                      variant="ghost"
                      size="sm"
                      title="Take off this team"
                      onClick={() => setRows(rows.length > 1 ? rows.filter((_, j) => j !== i) : [{ team: null, lead: false }])}
                    >
                      <Trash2 size={15} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => setRows([...rows, { team: null, lead: false }])}>
            <Plus size={14} /> Add more
          </button>
          <p className="muted small" style={{ marginTop: 8 }}>
            Lead: leads that team only — sees its people's tasks, verifies them and rates their scorecards.
          </p>
        </FormSection>
      ) : (
        <FormSection title="Team" description="Decides their KRAs, daily tasks, scorecard and what they can see.">
          <SearchSelect
            value={roleId || null}
            onChange={(v) => setRoleId(v ?? '')}
            placeholder="Pick a team"
            options={roles.map((r) => ({ value: r.id, label: `${r.name}${r.is_admin ? ' · Admin' : r.is_lead ? ' · Team lead' : ''}` }))}
          />
          <Checkbox
            id="tm-lead"
            checked={isLead}
            onChange={setIsLead}
            label="Is lead"
            description="Leads every team ticked below: sees their tasks, verifies them and rates their scorecards. Gets the role's “For lead” KRAs. Unticked: a normal member."
          />
        </FormSection>
      )}
      {!w.roleTeams && !ownerRow && (
        <FormSection title="Teams" description="One person can be in several teams.">
          <div className="kra-teamlist">
            {w.teams.map((t) => (
              <label key={t.id} className="kra-teamopt">
                <input type="checkbox" checked={teams.includes(t.id)} onChange={(e) => setTeams(e.target.checked ? [...teams, t.id] : teams.filter((x) => x !== t.id))} />
                <span>{t.name}</span>
              </label>
            ))}
          </div>
        </FormSection>
      )}
      <ConfirmModal
        open={deleting}
        icon={Trash2}
        danger
        busy={busy}
        title={member ? `Delete ${member.name}?` : 'Delete?'}
        message="They can no longer log in and are taken out of all their teams. Their tasks, scorecards and history stay in the CRM."
        confirmLabel="Delete"
        onConfirm={() => void removeMember()}
        onCancel={() => setDeleting(false)}
      />
    </Drawer>
  )
}

type RoleNode = { role: WorkRole; people: MemberRow[]; kids: RoleNode[] }

/**
 * The organisation as a chart of roles, top-down like the company org chart: each role card shows its people,
 * teams and KRAs. A role sits under the role its people report to (most of them); roles with no one yet are listed
 * below as open roles.
 */
function RoleChart({
  w,
  people,
  canManage,
  onPerson,
  onAdd,
  onKras,
  onRole,
  onSubRole,
  onMove,
  onPersonDrop,
}: {
  w: ReturnType<typeof useWork>
  people: MemberRow[]
  canManage: boolean
  onPerson: (m: MemberRow) => void
  onAdd: (roleId: string) => void
  onKras: (roleName: string) => void
  onRole: (r: WorkRole) => void
  onSubRole: (parentRoleId: string) => void
  onMove: (roleId: string, parentRoleId: string) => void
  /** a person chip dropped on another team's card (teams setup only) */
  onPersonDrop?: (m: MemberRow, fromTeam: string, toTeam: string) => void
}) {
  const roles = w.roles.filter((r) => r.level >= 1)
  // role = team: a team's people are everyone in it (some are in several teams)
  const teamOf = (r: WorkRole) => (w.roleTeams ? (w.teams.find((t) => t.role_id === r.id)?.id ?? null) : null)
  const ofRole = (r: WorkRole) => {
    const t = teamOf(r)
    return t ? people.filter((m) => w.links.some((l) => l.member_id === m.id && l.team_id === t)) : people.filter((m) => m.role_id === r.id)
  }
  const leadHere = (m: MemberRow, r: WorkRole) => {
    const t = teamOf(r)
    return t ? w.leadsTeam(m.id, t) : !!m.is_team_lead
  }
  // the Owner card always shows (Vacant until someone is added), so the first Owner can be added from it
  const used = roles.filter((r) => r.level === 1 || ofRole(r).length || (r.parent_role_id && roles.some((x) => x.id === r.parent_role_id)))
  const parentOf = new Map<string, string | null>()
  for (const r of used) {
    // set by hand (role settings / "+ Role" on a card) wins
    if (r.parent_role_id && used.some((x) => x.id === r.parent_role_id)) {
      parentOf.set(r.id, r.parent_role_id)
      continue
    }
    const votes = new Map<string, number>()
    for (const m of ofRole(r)) {
      const up = m.reports_to ? w.roleOf(m.reports_to) : null
      if (up && up.id !== r.id && used.some((x) => x.id === up.id)) votes.set(up.id, (votes.get(up.id) ?? 0) + 1)
    }
    parentOf.set(r.id, [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null)
  }
  // break loops: a role whose chain comes back to itself goes to the top
  for (const r of used) {
    const seen = new Set<string>([r.id])
    let p = parentOf.get(r.id) ?? null
    while (p) {
      if (seen.has(p)) {
        parentOf.set(r.id, null)
        break
      }
      seen.add(p)
      p = parentOf.get(p) ?? null
    }
  }
  const order = (a: WorkRole, b: WorkRole) => a.level - b.level || Number(b.is_admin) - Number(a.is_admin) || Number(b.is_lead) - Number(a.is_lead) || a.name.localeCompare(b.name)
  const build = (r: WorkRole): RoleNode => ({
    role: r,
    people: ofRole(r),
    kids: used
      .filter((x) => parentOf.get(x.id) === r.id)
      .sort(order)
      .map(build),
  })
  const top = used
    .filter((r) => !parentOf.get(r.id))
    .sort(order)
    .map(build)
  const open = roles.filter((r) => !used.includes(r) && r.level >= 2).sort(order)
  const kraCount = (r: WorkRole) => w.kras.filter((k) => k.kra_set_id === setFor(w.sets, r.name)?.id).length

  // drag a team card onto another to put it under that team (not onto itself or a team below it)
  // kept out of React state: a re-render while dragging would rebuild the cards and stop the drag
  const drag = useRef<string | null>(null)
  const below = (id: string, maybeChild: string) => {
    let p = parentOf.get(maybeChild) ?? null
    const seen = new Set<string>()
    while (p && !seen.has(p)) {
      if (p === id) return true
      seen.add(p)
      p = parentOf.get(p) ?? null
    }
    return false
  }
  // drag a person chip onto another team's card: move them there, or add them there too (asked on drop)
  const pdrag = useRef<{ m: MemberRow; from: string } | null>(null)
  const canPersonDrop = (target: WorkRole) => {
    const p = pdrag.current
    const to = teamOf(target)
    return !!p && !!to && to !== p.from && !w.links.some((l) => l.member_id === p.m.id && l.team_id === to)
  }
  const canDrop = (target: WorkRole) => {
    const id = drag.current
    return !!id && id !== target.id && !below(id, target.id) && parentOf.get(id) !== target.id
  }
  const Card = ({ r, list }: { r: WorkRole; list: MemberRow[] }) => {
    const teams = [...new Set(list.flatMap((m) => w.teamsOf(m.id)))].map((t) => w.teamName.get(t)).filter(Boolean)
    return (
      <div
        className={`oc-card${r.level <= 1 ? ' is-top' : r.is_admin ? ' is-admin' : r.is_lead || list.some((m) => leadHere(m, r)) ? ' is-lead' : ''}${list.length ? '' : ' is-open'}`}
        draggable={canManage && r.level >= 2}
        title={canManage && r.level >= 2 ? 'Drag onto another team to move it under that team' : undefined}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move'
          e.dataTransfer.setData('text/plain', r.id)
          drag.current = r.id
          const el = e.currentTarget
          window.setTimeout(() => el.classList.add('is-dragging'), 0)
        }}
        onDragEnd={(e) => {
          drag.current = null
          e.currentTarget.classList.remove('is-dragging')
          document.querySelectorAll('.oc-card.is-drop').forEach((x) => x.classList.remove('is-drop'))
        }}
        onDragOver={(e) => {
          if (pdrag.current) {
            if (!canPersonDrop(r)) return
            e.preventDefault()
            e.dataTransfer.dropEffect = 'move'
            e.currentTarget.classList.add('is-drop')
            return
          }
          if (!canDrop(r)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          e.currentTarget.classList.add('is-drop')
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.classList.remove('is-drop')
        }}
        onDrop={(e) => {
          e.preventDefault()
          e.currentTarget.classList.remove('is-drop')
          const pd = pdrag.current
          if (pd) {
            const to = teamOf(r)
            const okP = canPersonDrop(r)
            pdrag.current = null
            if (okP && to) onPersonDrop?.(pd.m, pd.from, to)
            return
          }
          const id = drag.current
          const ok = canDrop(r)
          drag.current = null
          if (id && ok) onMove(id, r.id)
        }}
      >
        <div className="oc-role">
          <b>{r.name}</b>
          {canManage && r.level >= 2 && (
            <button type="button" className="oc-icon" title="Team settings" onClick={() => onRole(r)}>
              <Settings2 size={13} />
            </button>
          )}
        </div>
        <div className="oc-tags">
          {r.is_admin && <span className="badge badge-warning">Admin / HR</span>}
          {r.is_lead && <span className="badge badge-brand">Team lead</span>}
          {!w.roleTeams && !!teams.length && <span className="muted small">{teams.join(', ')}</span>}
        </div>
        <div className="oc-people">
          {list.length ? (
            [...list]
              .sort((a, b) => Number(leadHere(b, r)) - Number(leadHere(a, r)))
              .map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`oc-person${m.status === 'disabled' ? ' is-off' : ''}`}
                  onClick={() => onPerson(m)}
                  title={[m.phone, m.email].filter(Boolean).join(' · ') + (canManage && onPersonDrop && teamOf(r) ? ' · drag onto another team to move or add them there' : '')}
                  draggable={canManage && !!onPersonDrop && !!teamOf(r)}
                  onDragStart={(e) => {
                    // the person, not the team card around it
                    e.stopPropagation()
                    const from = teamOf(r)
                    if (!from) return e.preventDefault()
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', m.id)
                    pdrag.current = { m, from }
                    const el = e.currentTarget
                    window.setTimeout(() => el.classList.add('is-dragging'), 0)
                  }}
                  onDragEnd={(e) => {
                    e.stopPropagation()
                    pdrag.current = null
                    e.currentTarget.classList.remove('is-dragging')
                    document.querySelectorAll('.oc-card.is-drop').forEach((x) => x.classList.remove('is-drop'))
                  }}
                >
                  <Avatar name={m.name} size={22} />
                  <span>{m.name}</span>
                  {leadHere(m, r) && <span className="badge badge-brand oc-lead">Lead</span>}
                </button>
              ))
          ) : (
            <span className="muted small">Vacant</span>
          )}
        </div>
        {/* the Owner card: Owners (and support) add another Owner */}
        {r.level === 1 && canManage && w.isOwner && (
          <div className="oc-actions">
            <button type="button" className="btn btn-ghost btn-sm oc-owner-add" onClick={() => onAdd(r.id)}>
              <Plus size={13} /> Owner
            </button>
          </div>
        )}
        {r.level >= 2 && (
          <div className="oc-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onKras(r.name)}>
              <Target size={13} /> View KRAs{kraCount(r) ? ` (${kraCount(r)})` : ''}
            </button>
            {canManage && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onAdd(r.id)}>
                <Plus size={13} /> Person
              </button>
            )}
          </div>
        )}
        {canManage && (
          <button type="button" className="oc-addrole" onClick={() => onSubRole(r.id)} title={`Add a team under ${r.name}`}>
            <Plus size={12} /> Team under this
          </button>
        )}
      </div>
    )
  }
  const Branch = ({ n }: { n: RoleNode }) => (
    <li>
      <Card r={n.role} list={n.people} />
      {!!n.kids.length && (
        <ul>
          {n.kids.map((k) => (
            <Branch key={k.role.id} n={k} />
          ))}
        </ul>
      )}
    </li>
  )
  return (
    <div
      className="oc-wrap"
      // drag on the empty space to move around the chart
      onMouseDown={(e) => {
        const wrap = e.currentTarget
        if (e.button !== 0 || (e.target as HTMLElement).closest('.oc-card, button, a, input')) return
        const x0 = e.clientX
        const y0 = e.clientY
        const l0 = wrap.scrollLeft
        const t0 = window.scrollY
        const main = wrap.closest('main') as HTMLElement | null
        const m0 = main?.scrollTop ?? 0
        wrap.classList.add('is-panning')
        const move = (ev: MouseEvent) => {
          wrap.scrollLeft = l0 - (ev.clientX - x0)
          if (main && main.scrollHeight > main.clientHeight) main.scrollTop = m0 - (ev.clientY - y0)
          else window.scrollTo(window.scrollX, t0 - (ev.clientY - y0))
        }
        const up = () => {
          wrap.classList.remove('is-panning')
          window.removeEventListener('mousemove', move)
          window.removeEventListener('mouseup', up)
        }
        window.addEventListener('mousemove', move)
        window.addEventListener('mouseup', up)
        e.preventDefault()
      }}
      ref={(el) => {
        if (el && !el.dataset.centred && el.scrollWidth > el.clientWidth) {
          el.dataset.centred = '1'
          el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
        }
      }}
    >
      <div className="oc">
        <ul>
          {top.map((n) => (
            <Branch key={n.role.id} n={n} />
          ))}
        </ul>
      </div>
      {!!open.length && (
        <div className="oc-open">
          <h4>Open teams · no one yet</h4>
          <div className="oc-open-list">
            {open.map((r) => (
              <Card key={r.id} r={r} list={[]} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** Teams (departments): add, rename, and delete an empty one. People are put in teams from their own drawer. */
function TeamsDrawer({ w, onClose, onSaved }: { w: ReturnType<typeof useWork>; onClose: () => void; onSaved: (m: string) => void }) {
  const tenant = useTenant()
  const [edit, setEdit] = useState<{ team: (typeof w.teams)[number] | null } | null>(null)
  const [del, setDel] = useState<(typeof w.teams)[number] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const people = (id: string) => w.links.filter((l) => l.team_id === id)
  async function remove(t: (typeof w.teams)[number]) {
    const { error: e } = await db().from('work_teams').delete().eq('id', t.id)
    setDel(null)
    if (e) return setError(e.message)
    onSaved(`${t.name} deleted.`)
  }
  return (
    <>
      <Drawer
        open
        onClose={onClose}
        width={560}
        title="Teams"
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            <div className="foot-end">
              {error && <p className="err-text">{error}</p>}
              <Button onClick={() => setEdit({ team: null })}>
                <Plus size={16} /> New team
              </Button>
            </div>
          </>
        }
      >
        <p className="muted small" style={{ marginTop: 0 }}>
          Departments. One person can be in more than one team; tick their teams in their own settings. The team lead is whoever in the team has a team-lead role.
        </p>
        {!w.teams.length ? (
          <Empty icon={Users2}>No teams yet.</Empty>
        ) : (
          <table className="table" data-nosort>
            <thead>
              <tr>
                <th>Team</th>
                <th>Lead</th>
                <th className="num">People</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {w.teams.map((t) => {
                const n = people(t.id).length
                const lead = w.leadOf(t.id)
                return (
                  <tr key={t.id}>
                    <td>
                      <b>{t.name}</b>
                    </td>
                    <td className="small">{lead ? w.nameOf(lead) : <span className="muted">—</span>}</td>
                    <td className="num">{n}</td>
                    <td className="row-actions">
                      <Button variant="ghost" size="sm" title="Rename" onClick={() => setEdit({ team: t })}>
                        <Pencil size={15} />
                      </Button>
                      <Button variant="ghost" size="sm" title={n ? 'Take its people out of it first' : 'Delete'} disabled={!!n} onClick={() => setDel(t)}>
                        <Trash2 size={15} />
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Drawer>
      {edit && (
        <TeamDrawer
          team={edit.team}
          tenantId={tenant.id}
          count={w.teams.length}
          onClose={() => setEdit(null)}
          onSaved={(m) => {
            setEdit(null)
            onSaved(m)
          }}
        />
      )}
      <ConfirmModal
        open={!!del}
        icon={Trash2}
        danger
        title={`Delete ${del?.name ?? ''}?`}
        message="Nobody is in this team. Tasks and requests that were tagged with it stay, without a team."
        confirmLabel="Delete"
        onCancel={() => setDel(null)}
        onConfirm={() => del && void remove(del)}
      />
    </>
  )
}

/** List → Role & access: the teams, with an access action that opens the team's access in a side panel */
function TeamAccess({ w, q, onKras, onSaved, onError }: { w: ReturnType<typeof useWork>; q: string; onKras: (teamName: string) => void; onSaved: (m: string) => void; onError: (m: string) => void }) {
  const { level, can } = useAuth()
  const [open, setOpen] = useState<WorkRole | null>(null)
  const list = w.roles.filter((r) => r.level >= 1 && r.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
  const peopleOf = (r: WorkRole) => {
    const t = w.teams.find((x) => x.role_id === r.id)?.id
    return (w.members ?? []).filter((m) => !m.is_support && (t ? w.links.some((l) => l.member_id === m.id && l.team_id === t) : m.role_id === r.id))
  }
  return (
    <>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Team</th>
              <th>Lead</th>
              <th className="num">People</th>
              <th className="num">KRAs</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {!list.length && (
              <tr>
                <td colSpan={5} className="muted center">
                  No team matches.
                </td>
              </tr>
            )}
            {list.map((r) => {
              const ppl = peopleOf(r)
              const t = w.teams.find((x) => x.role_id === r.id)?.id
              const leads = t ? ppl.filter((m) => w.leadsTeam(m.id, t)) : []
              const kras = w.kras.filter((k) => k.kra_set_id === setFor(w.sets, r.name)?.id).length
              const fixed = r.level <= 1
              const editable = !fixed && (w.flatLevels || r.level > level) && can('access', 'edit')
              return (
                <tr key={r.id}>
                  <td>
                    <b>{r.name}</b>
                    {r.is_admin && (
                      <span className="badge badge-warning" style={{ marginLeft: 6 }}>
                        Admin / HR
                      </span>
                    )}
                  </td>
                  <td className="small">{leads.length ? leads.map((m) => m.name).join(', ') : <span className="muted">—</span>}</td>
                  <td className="num">{ppl.length}</td>
                  <td className="num">{fixed ? <span className="muted">—</span> : kras}</td>
                  <td className="row-actions right">
                    {fixed ? (
                      <span className="badge badge-muted">Full access</span>
                    ) : (
                      <>
                        <Button variant="ghost" size="sm" title="KRAs" onClick={() => onKras(r.name)}>
                          <Target size={15} />
                        </Button>
                        <Button variant="ghost" size="sm" title={editable ? 'Access control' : 'See access'} onClick={() => setOpen(r)}>
                          <ShieldCheck size={15} />
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {open && (
        <AccessDrawer
          role={open}
          editable={(w.flatLevels ? open.level > 1 : open.level > level) && can('access', 'edit')}
          onClose={() => setOpen(null)}
          onSaved={(m) => {
            setOpen(null)
            onSaved(m)
          }}
          onError={onError}
        />
      )}
    </>
  )
}

/** a team's access: which modules it can open and what it can do there */
function AccessDrawer({ role, editable, onClose, onSaved, onError }: { role: WorkRole; editable: boolean; onClose: () => void; onSaved: (m: string) => void; onError: (m: string) => void }) {
  const tenant = useTenant()
  const [perms, setPerms] = useState<Permissions | null>(null)
  // its own set per business, and the edits per business
  const [bizPerms, setBizPerms] = useState<Record<string, Permissions> | null>(null)
  const [edits, setEdits] = useState<Record<string, Permissions>>({})
  const { businesses } = useAuth()
  const [bizId, setBizId] = useState<string | null>(businesses[0]?.id ?? null)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void db()
      .from('roles')
      .select('permissions, biz_permissions')
      .eq('id', role.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) return onError(error.message)
        setPerms(((data?.permissions as Permissions | undefined) ?? {}) as Permissions)
        setBizPerms((data?.biz_permissions as Record<string, Permissions> | null | undefined) ?? null)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role.id])
  const shown = perms ? (bizId && edits[bizId]) || edits[''] || permsForBiz(perms, bizPerms, bizId) : null
  async function save() {
    if (!perms) return
    setBusy(true)
    const { error } = await db().from('roles').update(bizSave(perms, bizPerms, edits, businesses.map((b) => b.id))).eq('id', role.id)
    if (error) {
      setBusy(false)
      return onError(error.message)
    }
    // people in more than one team: their merged access follows
    await db().rpc('sync_team_access', { p_tenant: tenant.id })
    setBusy(false)
    onSaved(`${role.name} · access saved.`)
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={620}
      title={`${role.name} · access`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {editable ? 'Cancel' : 'Close'}
          </Button>
          {editable && (
            <div className="foot-end">
              <Button disabled={busy || !dirty} onClick={() => void save()}>
                {busy ? 'Saving…' : 'Save access'}
              </Button>
            </div>
          )}
        </>
      }
    >
      <p className="muted small" style={{ marginTop: 0 }}>
        Which modules this team can open and what it can do there. Own = records they own · Team = theirs + people who report to them · All = everyone’s.
        {!editable && ' Only someone above this team can change it.'}
      </p>
      {!shown ? (
        <div className="muted small">Loading…</div>
      ) : (
        <>
          <BizPicker value={bizId} onChange={setBizId} />
          <AccessGrid
            key={bizId ?? 'one'}
            perms={shown}
            type={activeType(businesses.find((b) => b.id === bizId) ?? null, null)}
            editable={editable}
            onChange={(p) => {
              setEdits((e) => ({ ...e, [bizId ?? '']: p }))
              setDirty(true)
            }}
          />
        </>
      )}
    </Drawer>
  )
}
