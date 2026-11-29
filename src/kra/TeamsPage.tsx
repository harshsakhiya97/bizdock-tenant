import { useMemo, useState } from 'react'
import { Crown, Link2, Plus, Trash2, UserPlus, Users } from 'lucide-react'
import { Avatar } from '@/components/Avatar'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Checkbox, FormSection, Label, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, Empty, PageHead, StatCard } from '@/components/ui'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import type { WorkTeam } from './api'
import { useWork } from './useWork'

/** Teams (departments): a lead and members; one person can be in more than one team. */
export function TeamsPage() {
  const tenant = useTenant()
  const w = useWork()
  const [cur, setCur] = useState<string | null>(null)
  const [notice, setNotice] = useState<string>()
  const [error, setError] = useState<string | null>(null)
  const [teamDrawer, setTeamDrawer] = useState<{ team: WorkTeam | null } | null>(null)
  const [memberDrawer, setMemberDrawer] = useState<{ memberId: string | null } | null>(null)
  const [removing, setRemoving] = useState<{ team_id: string; member_id: string } | null>(null)
  const canEdit = w.isOwner || w.inHr
  const team = w.teams.find((t) => t.id === (cur ?? w.teams[0]?.id))
  const inTeam = useMemo(() => (team ? w.links.filter((l) => l.team_id === team.id) : []), [team, w.links])
  const people = (w.members ?? []).filter((m) => !m.is_support)

  async function setLead(memberId: string) {
    if (!team) return
    setError(null)
    const { error: e1 } = await db().from('work_team_members').update({ is_lead: false }).eq('team_id', team.id)
    const { error: e2 } = await db().from('work_team_members').update({ is_lead: true }).eq('team_id', team.id).eq('member_id', memberId)
    if (e1 || e2) return setError((e1 ?? e2)!.message)
    setNotice(`${w.nameOf(memberId)} is now the lead of ${team.name}.`)
    w.reload()
  }
  async function remove() {
    if (!removing) return
    const { error: e } = await db().from('work_team_members').delete().eq('team_id', removing.team_id).eq('member_id', removing.member_id)
    if (e) setError(e.message)
    else setNotice(`${w.nameOf(removing.member_id)} removed from ${w.teamName.get(removing.team_id)}.`)
    setRemoving(null)
    w.reload()
  }

  return (
    <>
      <PageHead
        title="Teams"
        subtitle="Departments with a team lead and members. One person can be in more than one team. Team leads see everything their members do."
        actions={
          canEdit && (
            <>
              <Button variant="outline" onClick={() => setTeamDrawer({ team: null })}>
                <Plus size={16} /> New team
              </Button>
              <Button onClick={() => setMemberDrawer({ memberId: null })}>
                <UserPlus size={16} /> Add to teams
              </Button>
            </>
          )
        }
      />
      {(error || w.error) && <div className="alert alert-error">{error || w.error}</div>}
      <Flash msg={notice} dep={notice} />
      <div className="stat-grid">
        <StatCard icon={Users} tone="brand" value={w.teams.length} label="Teams" />
        <StatCard icon={UserPlus} tone="info" value={new Set(w.links.map((l) => l.member_id)).size} label="People in teams" hint={`${people.length} in the workspace`} />
        <StatCard icon={Crown} tone="warning" value={w.links.filter((l) => l.is_lead).length} label="Team leads" />
      </div>
      {!w.members ? (
        <div className="empty">Loading…</div>
      ) : !w.teams.length ? (
        <Empty icon={Users}>No teams yet.</Empty>
      ) : (
        <div className="kra-split">
          <section className="panel kra-list">
            {w.teams.map((t) => {
              const n = w.links.filter((l) => l.team_id === t.id)
              const lead = n.find((l) => l.is_lead)
              return (
                <button key={t.id} type="button" className={`kra-list-item${team?.id === t.id ? ' is-on' : ''}`} onClick={() => setCur(t.id)}>
                  <b>
                    {t.name} {t.has_affiliates && <Link2 size={12} />}
                  </b>
                  <span>
                    {lead ? `Lead: ${w.nameOf(lead.member_id)}` : 'No lead yet'} · {n.length} {n.length === 1 ? 'member' : 'members'}
                  </span>
                </button>
              )
            })}
          </section>
          <section className="panel">
            {team && (
              <>
                <div className="panel-head">
                  <div>
                    <h3>{team.name}</h3>
                    <p className="muted small">{team.has_affiliates ? 'This team has affiliate links.' : 'Team'}</p>
                  </div>
                  {canEdit && (
                    <div className="row" style={{ gap: 8 }}>
                      <Button variant="outline" size="sm" onClick={() => setTeamDrawer({ team })}>
                        Edit team
                      </Button>
                      <Button size="sm" onClick={() => setMemberDrawer({ memberId: null })}>
                        <UserPlus size={14} /> Add member
                      </Button>
                    </div>
                  )}
                </div>
                {!inTeam.length ? (
                  <Empty icon={UserPlus}>No one in this team yet.</Empty>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Member</th>
                          <th>Role in team</th>
                          <th>Designation</th>
                          <th>All teams</th>
                          {canEdit && <th />}
                        </tr>
                      </thead>
                      <tbody>
                        {inTeam.map((l) => {
                          const m = people.find((p) => p.id === l.member_id)
                          return (
                            <tr key={l.member_id} className={canEdit ? 'is-clickable' : undefined} onClick={() => canEdit && setMemberDrawer({ memberId: l.member_id })}>
                              <td>
                                <div className="row" style={{ gap: 8 }}>
                                  <Avatar name={w.nameOf(l.member_id)} size={28} />
                                  <b>{w.nameOf(l.member_id)}</b>
                                </div>
                              </td>
                              <td>{l.is_lead ? <span className="badge badge-brand">Team lead</span> : <span className="badge badge-muted">Member</span>}</td>
                              <td className="small">{m?.designation || <span className="muted">—</span>}</td>
                              <td>
                                {w.teamsOf(l.member_id).map((t) => (
                                  <span key={t} className="badge badge-muted" style={{ marginRight: 4 }}>
                                    {w.teamName.get(t)}
                                  </span>
                                ))}
                              </td>
                              {canEdit && (
                                <td className="right nowrap">
                                  {!l.is_lead && (
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        void setLead(l.member_id)
                                      }}
                                    >
                                      <Crown size={14} /> Make lead
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-icon btn-sm danger-text"
                                    aria-label="Remove from team"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setRemoving({ team_id: team.id, member_id: l.member_id })
                                    }}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </td>
                              )}
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {teamDrawer && (
        <TeamDrawer
          team={teamDrawer.team}
          tenantId={tenant.id}
          count={w.teams.length}
          onClose={() => setTeamDrawer(null)}
          onSaved={(m) => {
            setTeamDrawer(null)
            setNotice(m)
            w.reload()
          }}
        />
      )}
      {memberDrawer && (
        <MemberTeamsDrawer
          memberId={memberDrawer.memberId}
          defaultTeam={team?.id ?? null}
          onClose={() => setMemberDrawer(null)}
          onSaved={(m) => {
            setMemberDrawer(null)
            setNotice(m)
            w.reload()
          }}
        />
      )}
      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        title="Remove from this team?"
        message={removing ? `${w.nameOf(removing.member_id)} will no longer be in ${w.teamName.get(removing.team_id)}. Their tasks and scorecards stay.` : ''}
        confirmLabel="Remove"
        onConfirm={() => void remove()}
        onCancel={() => setRemoving(null)}
      />
    </>
  )
}

function TeamDrawer({ team, tenantId, count, onClose, onSaved }: { team: WorkTeam | null; tenantId: string; count: number; onClose: () => void; onSaved: (m: string) => void }) {
  const [name, setName] = useState(team?.name ?? '')
  const [aff, setAff] = useState(team?.has_affiliates ?? false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function save() {
    if (!name.trim()) return setError('Enter the team name.')
    setBusy(true)
    const values = { name: name.trim(), has_affiliates: aff }
    const { error: e } = team ? await db().from('work_teams').update(values).eq('id', team.id) : await db().from('work_teams').insert({ ...values, tenant_id: tenantId, sort_order: count + 1 })
    setBusy(false)
    if (e) return setError(e.message.includes('unique') ? 'A team with this name already exists.' : e.message)
    onSaved(team ? 'Team saved.' : `${values.name} created.`)
  }
  return (
    <Drawer
      open
      onClose={onClose}
      title={team ? 'Edit team' : 'New team'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={() => void save()} disabled={busy}>
              {busy ? 'Saving…' : team ? 'Save' : 'Create team'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Team">
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="tm-name" required>
              Team name
            </Label>
            <TextInput id="tm-name" value={name} placeholder="e.g. Customer Support" onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="span-2">
            <Checkbox id="tm-aff" checked={aff} onChange={setAff} label="Has affiliate links (like Coaches)" />
          </div>
        </div>
      </FormSection>
    </Drawer>
  )
}

/** Pick a person, tick their teams and whether they lead each one. */
function MemberTeamsDrawer({ memberId, defaultTeam, onClose, onSaved }: { memberId: string | null; defaultTeam: string | null; onClose: () => void; onSaved: (m: string) => void }) {
  const tenant = useTenant()
  const w = useWork()
  const [who, setWho] = useState<string | null>(memberId)
  const current = who ? w.links.filter((l) => l.member_id === who) : []
  const [picked, setPicked] = useState<Record<string, 'member' | 'lead' | undefined> | null>(null)
  const state: Record<string, 'member' | 'lead' | undefined> =
    picked ?? Object.fromEntries((who ? current : defaultTeam ? [{ team_id: defaultTeam, is_lead: false }] : []).map((l) => [l.team_id, l.is_lead ? 'lead' : 'member']))
  const [designation, setDesignation] = useState<string | null>(null)
  const person = (w.members ?? []).find((m) => m.id === who)
  const desig = designation ?? person?.designation ?? null
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const designations = [...new Set(w.sets.map((s) => s.designation))].sort()

  async function save() {
    if (!who) return setError('Pick a team member.')
    const chosen = Object.entries(state).filter(([, v]) => v)
    if (!chosen.length) return setError('Tick at least one team.')
    setBusy(true)
    setError(null)
    // leads: clear any other lead first so each team has one
    for (const [team_id, v] of chosen) if (v === 'lead') await db().from('work_team_members').update({ is_lead: false }).eq('team_id', team_id).neq('member_id', who)
    const keep = chosen.map(([t]) => t)
    const drop = current.filter((l) => !keep.includes(l.team_id)).map((l) => l.team_id)
    if (drop.length) await db().from('work_team_members').delete().eq('member_id', who).in('team_id', drop)
    const { error: e } = await db()
      .from('work_team_members')
      .upsert(
        chosen.map(([team_id, v]) => ({ team_id, member_id: who, tenant_id: tenant.id, is_lead: v === 'lead' })),
        { onConflict: 'team_id,member_id' },
      )
    if (!e && desig !== (person?.designation ?? null)) await db().from('tenant_members').update({ designation: desig }).eq('id', who)
    setBusy(false)
    if (e) return setError(e.message)
    onSaved(`${w.nameOf(who)} · ${chosen.length} ${chosen.length === 1 ? 'team' : 'teams'} saved.`)
  }

  return (
    <Drawer
      open
      onClose={onClose}
      title={memberId ? `Teams · ${w.nameOf(memberId)}` : 'Add to teams'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={() => void save()} disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Person">
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="tm-who" required>
              Team member
            </Label>
            <SearchSelect
              id="tm-who"
              value={who}
              disabled={!!memberId}
              onChange={(v) => {
                setWho(v)
                setPicked(null)
                setDesignation(null)
              }}
              placeholder="Search a team member"
              options={(w.members ?? []).filter((m) => !m.is_support).map((m) => ({ value: m.id, label: m.name }))}
            />
            <p className="muted small" style={{ marginTop: 6 }}>
              New people are added in Team → Members first (login and role).
            </p>
          </div>
          <div className="span-2">
            <Label htmlFor="tm-des">Designation (decides their KRAs)</Label>
            <SearchSelect id="tm-des" value={desig} onChange={setDesignation} placeholder="Pick a designation" options={designations.map((d) => ({ value: d, label: d }))} />
          </div>
        </div>
      </FormSection>
      <FormSection title="Teams" description="Tick one or more teams, and whether they lead it">
        <div className="kra-teamlist">
          {w.teams.map((t) => {
            const v = state[t.id]
            return (
              <div key={t.id} className={`kra-teamopt${v ? ' is-on' : ''}`}>
                <Checkbox id={`tm-t-${t.id}`} checked={!!v} onChange={(on) => setPicked({ ...state, [t.id]: on ? 'member' : undefined })} label={t.name} />
                {v && (
                  <div style={{ width: 150 }}>
                    <SearchSelect
                      value={v}
                      onChange={(x) => setPicked({ ...state, [t.id]: (x ?? 'member') as 'member' | 'lead' })}
                      options={[
                        { value: 'member', label: 'Member' },
                        { value: 'lead', label: 'Team lead' },
                      ]}
                    />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </FormSection>
    </Drawer>
  )
}
