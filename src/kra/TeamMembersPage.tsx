import { useEffect, useMemo, useState } from 'react'
import { KeyRound, ListTree, Pencil, Plus, Rows3, UserCheck, UserX, Users } from 'lucide-react'
import { Avatar } from '@/components/Avatar'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Label, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, Empty, PageHead, SearchInput, StatCard } from '@/components/ui'
import { db } from '@/lib/supabase'
import { addMember, getDefaultPassword, resetMemberPassword, setMemberStatus, updateMember } from '@/team/api'
import type { MemberRow } from '@/team/types'
import { ago } from '@/team/time'
import { useTenant } from '@/tenant/useTenant'
import { useWork, type WorkRole } from './useWork'

/**
 * Team Members: everyone with their role (= designation: decides KRAs and access), teams and who they report to.
 * Shown as the organisation tree (by "reports to") or as a list. Owner and Admin / HR add and change people.
 */
export function TeamMembersPage() {
  const tenant = useTenant()
  const w = useWork()
  const [view, setView] = useState<'tree' | 'list'>('tree')
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<{ member: MemberRow | null } | null>(null)
  const [confirm, setConfirm] = useState<{ kind: 'disable' | 'enable' | 'reset'; m: MemberRow } | null>(null)
  const [notice, setNotice] = useState<string>()
  const [error, setError] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  useEffect(() => {
    void getDefaultPassword(tenant.id).then(setPassword, () => setPassword(''))
  }, [tenant.id])
  const canManage = w.isOwner || w.inHr

  const people = useMemo(() => (w.members ?? []).filter((m) => !m.is_support), [w.members])
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return people.filter((m) => !t || [m.name, m.email, m.phone, w.roleOf(m.id)?.name, ...w.teamsOf(m.id).map((x) => w.teamName.get(x))].some((v) => v?.toLowerCase().includes(t)))
  }, [people, q, w])
  const leads = people.filter((m) => w.roleOf(m.id)?.is_lead).length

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
    r ? (
      <span className={`badge ${r.level <= 1 ? 'badge-ink' : r.is_admin ? 'badge-warning' : r.is_lead ? 'badge-brand' : 'badge-muted'}`}>{r.name}</span>
    ) : (
      <span className="muted">No role</span>
    )

  // the organisation tree: people under whoever they report to
  const kids = (id: string | null) => shown.filter((m) => (m.reports_to ?? null) === id && m.id !== id)
  const roots = shown.filter((m) => !m.reports_to || !shown.some((x) => x.id === m.reports_to))
  const Node = ({ m, depth }: { m: MemberRow; depth: number }) => {
    const r = w.roleOf(m.id)
    const under = kids(m.id)
    return (
      <div className="tm-node" style={{ marginLeft: depth ? 22 : 0 }}>
        <div className={`tm-card${m.status === 'disabled' ? ' is-off' : ''}`} onClick={() => canManage && setEdit({ member: m })} role={canManage ? 'button' : undefined}>
          <Avatar name={m.name} size={32} />
          <div className="tm-meta">
            <b>{m.name}</b>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {roleBadge(r)}
              {w.teamsOf(m.id).map((t) => (
                <span key={t} className="small muted">
                  {w.teamName.get(t)}
                </span>
              ))}
            </div>
          </div>
          {!!under.length && <span className="badge badge-muted">{under.length}</span>}
        </div>
        {under.map((c) => (
          <Node key={c.id} m={c} depth={depth + 1} />
        ))}
      </div>
    )
  }

  return (
    <>
      <PageHead
        title="Team Members"
        subtitle="Everyone with their role, teams and who they report to. The role decides their KRAs and what they can see; a team-lead role leads all its person's teams."
        actions={
          canManage && (
            <Button onClick={() => setEdit({ member: null })}>
              <Plus size={16} /> Add member
            </Button>
          )
        }
      />
      {(error || w.error) && <div className="alert alert-error">{error || w.error}</div>}
      <Flash msg={notice} dep={notice} />
      <div className="stat-grid">
        <StatCard icon={Users} tone="brand" value={people.filter((m) => m.status === 'active').length} label="Team members" hint={`${w.teams.length} teams`} />
        <StatCard icon={UserCheck} tone="info" value={leads} label="Team leads" />
        <StatCard icon={UserX} tone="warning" value={people.filter((m) => !w.teamsOf(m.id).length && (w.roleOf(m.id)?.level ?? 9) > 1).length} label="Not in a team" />
        <StatCard icon={KeyRound} tone="success" value={people.filter((m) => !m.last_login).length} label="Never logged in" />
      </div>
      <section className="panel">
        <div className="panel-filters row-between">
          <SearchInput placeholder="Name, role, team, phone or email" value={q} onChange={setQ} width={300} />
          <div className="seg seg-sm">
            <button type="button" className={view === 'tree' ? 'is-active' : undefined} onClick={() => setView('tree')}>
              <ListTree size={15} /> Organisation
            </button>
            <button type="button" className={view === 'list' ? 'is-active' : undefined} onClick={() => setView('list')}>
              <Rows3 size={15} /> List
            </button>
          </div>
        </div>
        {!w.members ? (
          <div className="empty">Loading…</div>
        ) : !shown.length ? (
          <Empty icon={Users}>{q ? 'Nobody matches.' : 'No team members yet.'}</Empty>
        ) : view === 'tree' ? (
          <div className="tm-tree">
            {roots.map((m) => (
              <Node key={m.id} m={m} depth={0} />
            ))}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Role</th>
                  <th>Teams</th>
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
                      <div className="muted small">{[m.phone, m.email].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td>{roleBadge(w.roleOf(m.id))}</td>
                    <td className="small">{w.teamsOf(m.id).map((t) => w.teamName.get(t)).join(', ') || <span className="muted">—</span>}</td>
                    <td>{m.reports_to ? w.nameOf(m.reports_to) : <span className="muted">—</span>}</td>
                    <td className="small">{m.status === 'disabled' ? <span className="badge badge-muted">Disabled</span> : m.last_login ? ago(m.last_login) : <span className="muted">Never</span>}</td>
                    {canManage && (
                      <td className="right nowrap">
                        <Button variant="ghost" size="sm" onClick={() => setEdit({ member: m })}>
                          <Pencil size={14} />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setConfirm({ kind: 'reset', m })} title="Reset password">
                          <KeyRound size={14} />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setConfirm({ kind: m.status === 'disabled' ? 'enable' : 'disable', m })} title={m.status === 'disabled' ? 'Let log in again' : 'Disable login'}>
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
      {confirm && (
        <ConfirmModal
          open
          danger={confirm.kind === 'disable'}
          title={confirm.kind === 'reset' ? `Reset ${confirm.m.name}'s password?` : confirm.kind === 'disable' ? `Disable ${confirm.m.name}?` : `Let ${confirm.m.name} log in again?`}
          message={confirm.kind === 'reset' ? `It goes back to the workspace default${password ? ` (${password})` : ''}; they'll be asked to change it.` : confirm.kind === 'disable' ? 'They can no longer log in. Their tasks, scorecards and history stay.' : 'They can log in again with their password.'}
          confirmLabel={confirm.kind === 'reset' ? 'Reset password' : confirm.kind === 'disable' ? 'Disable' : 'Enable'}
          onConfirm={() => void act()}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  )
}

function MemberDrawer({ member, w, password, onClose, onSaved }: { member: MemberRow | null; w: ReturnType<typeof useWork>; password: string; onClose: () => void; onSaved: (msg: string) => void }) {
  const tenant = useTenant()
  const [name, setName] = useState(member?.name ?? '')
  const [phone, setPhone] = useState(member?.phone ?? '')
  const [email, setEmail] = useState(member?.email ?? '')
  const [roleId, setRoleId] = useState(member?.role_id ?? '')
  const [teams, setTeams] = useState<string[]>(member ? w.teamsOf(member.id) : [])
  const [reportsTo, setReportsTo] = useState<string | null>(member?.reports_to ?? null)
  const [joined, setJoined] = useState(member?.joined_on ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const roles = w.roles.filter((r) => r.level >= 1)
  const role = w.roles.find((r) => r.id === roleId) ?? null
  const others = (w.members ?? []).filter((m) => !m.is_support && m.id !== member?.id && m.status === 'active')

  async function save() {
    if (!name.trim()) return setError('Enter the name.')
    if (!roleId) return setError('Pick a role.')
    if (!member && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter an email (it is their login).')
    setBusy(true)
    setError(null)
    try {
      const input = {
        full_name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        role_id: roleId,
        reports_to: reportsTo,
        department: '',
        designation: role?.name ?? '',
        joined_on: joined,
        all_businesses: true,
        businesses: [],
      }
      let id = member?.id
      if (member) await updateMember(tenant.id, member, input)
      else id = (await addMember(tenant.id, input)).member_id
      // teams: the ticked ones; a lead role leads them all
      if (id) {
        const { error: d } = await db().from('work_team_members').delete().eq('member_id', id)
        if (d) throw d
        if (teams.length) {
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
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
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
        <Label htmlFor="tm-name" required>
          Name
        </Label>
        <TextInput id="tm-name" value={name} onChange={(e) => setName(e.target.value)} />
        <Label htmlFor="tm-phone">Mobile</Label>
        <TextInput id="tm-phone" value={phone} placeholder="98765 43210" onChange={(e) => setPhone(e.target.value)} />
        <Label htmlFor="tm-email" required={!member}>
          Email (login)
        </Label>
        <TextInput id="tm-email" value={email} disabled={!!member} placeholder="name@company.com" onChange={(e) => setEmail(e.target.value)} />
        {!member && <p className="muted small">They log in with this email and the workspace's default password{password ? ` (${password})` : ''}, then set their own.</p>}
      </FormSection>
      <FormSection title="Role" description="Decides their KRAs, daily tasks, scorecard and what they can see.">
        <SearchSelect
          value={roleId || null}
          onChange={(v) => setRoleId(v ?? '')}
          placeholder="Pick a role"
          options={roles.map((r) => ({ value: r.id, label: `${r.name}${r.is_admin ? ' · Admin' : r.is_lead ? ' · Team lead' : ''}` }))}
        />
        {role?.is_lead && <p className="muted small">A team lead: leads every team ticked below.</p>}
      </FormSection>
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
      <FormSection title="Reports to">
        <SearchSelect value={reportsTo} onChange={(v) => setReportsTo(v ?? null)} placeholder="Nobody (top)" options={others.map((m) => ({ value: m.id, label: `${m.name}${w.roleOf(m.id) ? ` · ${w.roleOf(m.id)!.name}` : ''}` }))} />
        <Label htmlFor="tm-joined">Joined on</Label>
        <TextInput id="tm-joined" type="date" value={joined} onChange={(e) => setJoined(e.target.value)} />
      </FormSection>
    </Drawer>
  )
}
