import { Fragment, useEffect, useMemo, useState } from 'react'
import { History, Pencil, Plus, Target, Trash2, Users } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Checkbox, FormSection, Label, TextArea, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, Empty, PageHead, StatCard } from '@/components/ui'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { fmtDay, fmtMonth, nextMonthStart, RATED_BY, saveKraVersion, setFor, today, type Kra, type KraSet, type RatedBy } from './api'
import { useWork, type WorkRole } from './useWork'
import { AccessGrid, BizPicker, bizSave, permsForBiz } from '@/access/AccessGrid'
import { activeType } from '@/business/activeType'
import type { Permissions } from '@/access/catalog'

/**
 * KRA Setup: KRAs per designation with weights, daily/weekly tasks, monthly targets and who rates them.
 * Every change saves a new version from next month; months already scored keep their version.
 */
/** `only`: just this role's KRAs (no list of roles, no page heading) — used in the role's side panel on Team Members */
export function KraSetupPage({ only }: { only?: string } = {}) {
  const tenant = useTenant()
  const { membership } = useAuth()
  const w = useWork()
  const [cur, setCur] = useState<string | null>(null)
  const [notice, setNotice] = useState<string>()
  const [error, setError] = useState<string | null>(null)
  const [edit, setEdit] = useState<{ kra: Kra | null } | null>(null)
  const [history, setHistory] = useState(false)
  const [newDes, setNewDes] = useState(false)
  const [roleEdit, setRoleEdit] = useState(false)
  const canEdit = w.canManageTeam
  // the workspace's roles (Owner and Tech Support have no KRAs), leads first; plus any older KRA list without a role
  const designations = useMemo(() => {
    const named = w.roles.filter((r) => r.level >= 2).sort((a, b) => Number(b.is_admin) - Number(a.is_admin) || Number(b.is_lead) - Number(a.is_lead) || a.name.localeCompare(b.name)).map((r) => r.name)
    return [...named, ...[...new Set(w.sets.filter((s) => s.status === 'active').map((s) => s.designation))].filter((d) => !named.includes(d) && !w.roles.some((r) => r.name === d)).sort()]
  }, [w.roles, w.sets])
  const des = only ?? cur ?? designations[0] ?? null
  const role = w.roles.find((r) => r.name === des) ?? null
  const set = setFor(w.sets, des) ?? w.sets.filter((s) => s.designation === des).sort((a, b) => a.version - b.version)[0] ?? null
  const upcoming = w.sets.filter((s) => s.designation === des && s.effective_from > today() && s.status === 'active').sort((a, b) => b.version - a.version)[0]
  const shownSet = upcoming ?? set
  // the role's people's KRAs first, then the lead's ("For lead")
  const rows = shownSet ? w.kras.filter((k) => k.kra_set_id === shownSet.id).sort((a, b) => Number(!!a.for_lead) - Number(!!b.for_lead) || a.sort_order - b.sort_order) : []
  // Member / Lead tabs: the team's people's KRAs, and the lead's ("For lead"). No lead KRAs yet: the lead gets the member ones.
  const [kraTab, setKraTab] = useState<'member' | 'lead'>('member')
  const memberRows = rows.filter((k) => !k.for_lead)
  const leadRows = rows.filter((k) => k.for_lead)
  const shownRows = kraTab === 'lead' ? leadRows : memberRows
  const shownTotal = shownRows.reduce((t, k) => t + Number(k.weight), 0)
  const people = (w.members ?? []).filter((m) => (role ? m.role_id === role.id : m.designation === des))

  // a role without KRAs yet: its first list (v1, from this month)
  async function startKras() {
    if (!des) return
    const { error: e } = await db()
      .from('kra_sets')
      .insert({ tenant_id: tenant.id, designation: des, role_id: role?.id ?? null, version: 1, effective_from: new Date().toLocaleDateString('en-CA').slice(0, 8) + '01', status: 'active', note: 'First version', created_by: membership?.id ?? null })
    if (e) setError(e.message)
    w.reload()
  }

  async function saveChange(next: Kra[], note: string) {
    if (!shownSet) return
    setError(null)
    try {
      if (upcoming) {
        // already a version waiting for next month: change that one in place
        await db().from('kras').delete().eq('kra_set_id', upcoming.id)
        const { error: e } = await db()
          .from('kras')
          .insert(next.map((k, i) => ({ kra_set_id: upcoming.id, tenant_id: tenant.id, code: k.code, name: k.name, weight: k.weight, section: k.section, daily_task: k.daily_task, weekly_task: k.weekly_task, monthly_target: k.monthly_target, rated_by: k.rated_by, sort_order: i, for_lead: !!k.for_lead })))
        if (e) throw e
        setNotice(`Saved to v${upcoming.version} · applies from ${fmtDay(upcoming.effective_from)}.`)
      } else {
        await saveKraVersion(tenant.id, shownSet, next, membership?.id, note)
        setNotice(`Saved as v${shownSet.version + 1} · applies from ${fmtDay(nextMonthStart())}. This month's scorecards are not changed.`)
      }
    } catch (e) {
      setError((e as Error).message)
    }
    setEdit(null)
    w.reload()
  }

  return (
    <>
      {!only && <PageHead
        title="Teams & KRAs"
        subtitle="Each role has its KRAs (weight, the daily task it creates, the monthly target, who rates it) and decides access. A team-lead role leads every team its person is in. Score = rating ÷ 10 × weight, out of 100."
        actions={
          canEdit && (
            <Button variant="outline" onClick={() => setNewDes(true)}>
              <Plus size={16} /> New team
            </Button>
          )
        }
      />}
      {(error || w.error) && <div className="alert alert-error">{error || w.error}</div>}
      <Flash msg={notice} dep={notice} />
      {!only && <div className="stat-grid">
        <StatCard icon={Target} tone="brand" value={designations.length} label="Teams" />
        <StatCard icon={Target} tone="info" value={new Set(w.kras.map((k) => k.code)).size} label="KRAs" />
        <StatCard icon={Users} tone="warning" value={(w.members ?? []).filter((m) => !m.is_support && w.roleOf(m.id)?.level !== 1 && w.roleOf(m.id)).length} label="People with a role" />
      </div>}
      {!w.members ? (
        <div className="empty">Loading…</div>
      ) : !designations.length ? (
        <Empty icon={Target}>No KRAs yet.</Empty>
      ) : (
        <div className={only ? undefined : 'kra-split'}>
          {!only && <section className="panel kra-list">
            {designations.map((d) => (
              <button key={d} type="button" className={`kra-list-item${d === des ? ' is-on' : ''}`} onClick={() => setCur(d)}>
                <b>
                  {d}
                  {w.roles.find((r) => r.name === d)?.is_admin && <span className="badge badge-warning" style={{ marginLeft: 6 }}>Admin</span>}
                  {w.roles.find((r) => r.name === d)?.is_lead && <span className="badge badge-brand" style={{ marginLeft: 6 }}>Lead</span>}
                </b>
                <span>
                  {w.kras.filter((k) => k.kra_set_id === setFor(w.sets, d)?.id).length} KRAs · {((n) => `${n} ${n === 1 ? 'person' : 'people'}`)((w.members ?? []).filter((m) => { const r = w.roles.find((x) => x.name === d); return r ? m.role_id === r.id : m.designation === d }).length)}
                </span>
              </button>
            ))}
          </section>}
          <section className="panel">
            <div className="panel-head">
              <div>
                <h3>{des}</h3>
                <p className="muted small">
                  {role?.is_admin ? 'Admin: sees every team, approves scorecards and requests. ' : role?.is_lead ? 'Team lead: leads every team its person is in. ' : ''}
                  {people.length ? people.map((p) => (p.is_team_lead ? `${p.name} (lead)` : p.name)).join(', ') : 'No one is in this team yet (Team Members).'}
                </p>
              </div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {shownSet && (
                  <span className={`badge ${upcoming ? 'badge-warning' : 'badge-success'}`}>
                    v{shownSet.version} · {upcoming ? 'from' : 'since'} {fmtDay(shownSet.effective_from)}
                  </span>
                )}
                {canEdit && role && (
                  <Button variant="outline" size="sm" onClick={() => setRoleEdit(true)}>
                    Team settings
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => setHistory(true)}>
                  <History size={14} /> History
                </Button>
                {canEdit && !shownSet && (
                  <Button size="sm" onClick={() => void startKras()}>
                    <Plus size={14} /> Start KRAs
                  </Button>
                )}
                {canEdit && shownSet && (
                  <Button size="sm" onClick={() => setEdit({ kra: null })}>
                    <Plus size={14} /> Add KRA
                  </Button>
                )}
              </div>
            </div>
            <div className="kra-tabs">
              <div className="seg seg-sm">
                <button type="button" className={kraTab === 'member' ? 'is-active' : undefined} onClick={() => setKraTab('member')}>
                  Member <span className="kra-tab-n">{memberRows.length}</span>
                </button>
                <button type="button" className={kraTab === 'lead' ? 'is-active' : undefined} onClick={() => setKraTab('lead')}>
                  Lead <span className="kra-tab-n">{leadRows.length}</span>
                </button>
              </div>
            </div>
            {upcoming && <div className="alert alert-info" style={{ margin: '0 16px 12px' }}>Showing the new version that starts {fmtMonth(upcoming.effective_from)}. Until then v{set?.version} is used.</div>}
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>KRA</th>
                    <th className="num">Weight</th>
                    <th>Daily task (auto-created)</th>
                    <th>Weekly</th>
                    <th>Monthly target</th>
                    <th>Rated by</th>
                    {canEdit && <th />}
                  </tr>
                </thead>
                <tbody>
                  {!shownRows.length && (
                    <tr>
                      <td colSpan={canEdit ? 8 : 7} className="muted center">
                        {kraTab === 'lead' ? 'No lead KRAs yet — the lead gets the member KRAs. Add KRA here to give the lead their own.' : 'No member KRAs yet.'}
                      </td>
                    </tr>
                  )}
                  {shownRows.map((k, i) => (
                    <Fragment key={k.id}>
                      {k.section && k.section !== shownRows[i - 1]?.section && (
                        <tr key={`s-${k.section}`} className="kra-sec">
                          <td colSpan={canEdit ? 8 : 7}>
                            {k.section === 'A' ? 'A. Team performance' : 'B. Individual performance'} · {shownRows.filter((r) => r.section === k.section).reduce((t, r) => t + Number(r.weight), 0)}%
                          </td>
                        </tr>
                      )}
                      <tr className={canEdit ? 'is-clickable' : undefined} onClick={() => canEdit && setEdit({ kra: k })}>
                        <td className="nowrap">
                          <b>{k.code}</b>
                        </td>
                        <td>
                          {k.name}
                        </td>
                        <td className="num">
                          <b>{Number(k.weight)}%</b>
                        </td>
                        <td className="small">{k.daily_task || <span className="muted">—</span>}</td>
                        <td className="small">{k.weekly_task || <span className="muted">—</span>}</td>
                        <td className="small">{k.monthly_target || <span className="muted">—</span>}</td>
                        <td>
                          <span className={`badge ${k.rated_by === 'auto' ? 'badge-success' : 'badge-muted'}`}>{RATED_BY[k.rated_by]}</span>
                        </td>
                        {canEdit && (
                          <td className="right">
                            <Pencil size={14} className="muted" />
                          </td>
                        )}
                      </tr>
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            {!!shownRows.length && (
              <div className="kra-weight">
                <span>Total weight · {kraTab === 'lead' ? 'Lead' : 'Member'}</span>
                <div className="kra-bar">
                  <div style={{ width: `${Math.min(shownTotal, 100)}%`, background: shownTotal === 100 ? 'var(--success)' : 'var(--warning)' }} />
                </div>
                <b>{shownTotal}%</b>
                {shownTotal !== 100 && <span className="badge badge-warning">Should add up to 100%</span>}
              </div>
            )}
          </section>
        </div>
      )}

      {edit && shownSet && (
        <KraDrawer
          kra={edit.kra}
          all={rows}
          defaultLead={kraTab === 'lead'}
          upcoming={!!upcoming}
          version={shownSet.version}
          onClose={() => setEdit(null)}
          onSave={(next, note) => void saveChange(next, note)}
        />
      )}
      {history && des && <HistoryDrawer designation={des} sets={w.sets} onClose={() => setHistory(false)} />}
      {(newDes || (roleEdit && role)) && (
        <RoleDrawer
          role={newDes ? null : role}
          roles={w.roles}
          existing={designations}
          onClose={() => {
            setNewDes(false)
            setRoleEdit(false)
          }}
          onSaved={(d, msg) => {
            setNewDes(false)
            setRoleEdit(false)
            setCur(d)
            setNotice(msg)
            w.reload()
          }}
        />
      )}
    </>
  )
}

const hasLeadKras = (all: Kra[]) => all.some((k) => k.for_lead)

function KraDrawer({ kra, all, defaultLead, upcoming, version, onClose, onSave }: { kra: Kra | null; all: Kra[]; defaultLead?: boolean; upcoming: boolean; version: number; onClose: () => void; onSave: (next: Kra[], note: string) => void }) {
  const [f, setF] = useState({
    code: kra?.code ?? '',
    name: kra?.name ?? '',
    weight: kra ? String(kra.weight) : '10',
    section: kra?.section ?? '',
    daily_task: kra?.daily_task ?? '',
    weekly_task: kra?.weekly_task ?? '',
    monthly_target: kra?.monthly_target ?? '',
    rated_by: (kra?.rated_by ?? 'team_lead') as RatedBy,
    for_lead: kra ? !!kra.for_lead : !!defaultLead,
  })
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((d) => ({ ...d, [k]: v }))
  const others = all.filter((k) => k.id !== kra?.id && !!k.for_lead === f.for_lead).reduce((t, k) => t + Number(k.weight), 0)
  function build(remove = false) {
    if (remove) return all.filter((k) => k.id !== kra?.id)
    const row: Kra = {
      id: kra?.id ?? 'new',
      kra_set_id: kra?.kra_set_id ?? '',
      code: f.code.trim(),
      name: f.name.trim(),
      weight: Number(f.weight),
      section: (f.section || null) as Kra['section'],
      daily_task: f.daily_task.trim() || null,
      weekly_task: f.weekly_task.trim() || null,
      monthly_target: f.monthly_target.trim() || null,
      rated_by: f.rated_by,
      sort_order: kra?.sort_order ?? all.length,
      for_lead: f.for_lead,
    }
    return kra ? all.map((k) => (k.id === kra.id ? row : k)) : [...all, row]
  }
  function save() {
    if (!f.code.trim() || !f.name.trim()) return setError('Enter the KRA ID and name.')
    if (!(Number(f.weight) >= 0)) return setError('Enter the weight.')
    onSave(build(), `${kra ? 'Edited' : 'Added'} ${f.code.trim()}`)
  }
  return (
    <Drawer
      open
      onClose={onClose}
      title={kra ? `Edit ${kra.code}` : 'Add KRA'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {kra && (
            <Button variant="outline" className="danger-text" onClick={() => onSave(build(true), `Removed ${kra.code}`)}>
              <Trash2 size={14} /> Remove
            </Button>
          )}
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={save}>{upcoming ? `Save to v${version}` : `Save as v${version + 1}`}</Button>
          </div>
        </>
      }
    >
      <p className="muted small" style={{ margin: '0 0 12px' }}>
        {upcoming ? 'This changes the version that starts next month.' : `Saves a new version (v${version + 1}) from ${fmtDay(nextMonthStart())}. Months already scored are not recalculated.`}
      </p>
      <FormSection title="KRA">
        <div className="form-grid">
          <div>
            <Label htmlFor="k-code" required>
              KRA ID
            </Label>
            <TextInput id="k-code" value={f.code} placeholder="e.g. CS-07" onChange={(e) => set('code', e.target.value)} />
          </div>
          <div>
            <Label htmlFor="k-w" required>
              Weight %
            </Label>
            <TextInput id="k-w" type="number" min={0} max={100} value={f.weight} onChange={(e) => set('weight', e.target.value)} />
            <p className="muted small" style={{ marginTop: 4 }}>
              Total {f.for_lead ? 'for the lead' : hasLeadKras(all) ? 'for members' : ''} with this: {others + (Number(f.weight) || 0)}%
            </p>
          </div>
          <div className="span-2">
            <Label htmlFor="k-name" required>
              KRA name
            </Label>
            <TextInput id="k-name" value={f.name} onChange={(e) => set('name', e.target.value)} />
          </div>
          <div className="span-2">
            <Checkbox id="k-lead" checked={f.for_lead} onChange={(v) => set('for_lead', v)} label="For lead" description="Only the team's lead gets this KRA (its tasks and scorecard). Unticked: everyone else in the team." />
          </div>
          <div>
            <Label htmlFor="k-rb">Rated by</Label>
            <SearchSelect id="k-rb" value={f.rated_by} onChange={(v) => set('rated_by', (v ?? 'team_lead') as RatedBy)} options={Object.entries(RATED_BY).map(([value, label]) => ({ value, label }))} />
          </div>
          <div>
            <Label htmlFor="k-sec">Part (team leads only)</Label>
            <SearchSelect
              id="k-sec"
              value={f.section || null}
              onChange={(v) => set('section', v ?? '')}
              placeholder="None"
              options={[
                { value: 'A', label: 'A · Team performance' },
                { value: 'B', label: 'B · Individual performance' },
              ]}
            />
          </div>
        </div>
      </FormSection>
      <FormSection title="Tasks and target" description="The daily task is created every working day for everyone with this designation; the weekly one on Mondays.">
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="k-d">Daily task</Label>
            <TextInput id="k-d" value={f.daily_task} placeholder="e.g. Add 2 approved guests to the guest bank" onChange={(e) => set('daily_task', e.target.value)} />
          </div>
          <div className="span-2">
            <Label htmlFor="k-wk">Weekly task</Label>
            <TextInput id="k-wk" value={f.weekly_task} onChange={(e) => set('weekly_task', e.target.value)} />
          </div>
          <div className="span-2">
            <Label htmlFor="k-m">Monthly target</Label>
            <TextArea id="k-m" rows={2} value={f.monthly_target} onChange={(e) => set('monthly_target', e.target.value)} />
          </div>
        </div>
      </FormSection>
    </Drawer>
  )
}

function HistoryDrawer({ designation, sets, onClose }: { designation: string; sets: KraSet[]; onClose: () => void }) {
  const list = sets.filter((s) => s.designation === designation).sort((a, b) => b.version - a.version)
  const current = setFor(sets, designation)
  return (
    <Drawer open onClose={onClose} title="Version history">
      <p className="muted small" style={{ marginTop: 0 }}>
        {designation}. Scorecards stay on the version that was in force that month.
      </p>
      {list.map((s) => (
        <div key={s.id} className="kra-ver">
          <span className={`badge ${s.id === current?.id ? 'badge-success' : s.effective_from > today() ? 'badge-warning' : 'badge-muted'}`}>v{s.version}</span>
          <div>
            <b>
              From {fmtDay(s.effective_from)} {s.id === current?.id ? '· current' : s.effective_from > today() ? '· upcoming' : ''}
            </b>
            <span>{s.note || '—'}</span>
          </div>
        </div>
      ))}
    </Drawer>
  )
}

/** New role / role settings: name, team lead, admin. A new role starts with its first (empty) KRA list and the
 *  access of a similar role (a lead role: an existing lead role's access; else a member role's). Renaming a role renames
 *  its KRA lists and its people's designation too. */
export function RoleDrawer({
  role,
  existing,
  parent: presetParent,
  roles = [],
  onClose,
  onSaved,
}: {
  role: WorkRole | null
  existing: string[]
  /** a new role under this one (organisation chart) */
  parent?: string | null
  /** the workspace's roles, to pick where this one sits in the organisation chart */
  roles?: WorkRole[]
  onClose: () => void
  onSaved: (name: string, msg: string) => void
}) {
  const tenant = useTenant()
  const { membership, level: myLevel, can } = useAuth()
  const [name, setName] = useState(role?.name ?? '')
  const lead = role?.is_lead ?? false
  const admin = role?.is_admin ?? false
  // Access: what this role sees and does in each module (was Access Control)
  // the role's access (all businesses together) and its own set per business; edits per business
  const [perms, setPerms] = useState<Permissions | null>(null)
  const [bizPerms, setBizPerms] = useState<Record<string, Permissions> | null>(null)
  const [edits, setEdits] = useState<Record<string, Permissions>>({})
  const { businesses } = useAuth()
  const [bizId, setBizId] = useState<string | null>(businesses[0]?.id ?? null)
  const bizType = activeType(businesses.find((b) => b.id === bizId) ?? null, null)
  const [permsTouched, setPermsTouched] = useState(false)
  const flat = !!tenant.extra_pages?.includes('flat-levels')
  const canAccess = can('access', 'edit') && (role ? (flat ? role.level > 1 : role.level > myLevel) : true)
  useEffect(() => {
    if (permsTouched) return
    let q = db().from('roles').select('permissions, biz_permissions').eq('tenant_id', tenant.id)
    // a new role starts with the access of a similar role
    q = role ? q.eq('id', role.id) : (admin ? q.eq('is_admin', true) : lead ? q.eq('is_lead', true) : q.eq('is_lead', false).eq('is_admin', false)).gte('level', 2)
    void q
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        setPerms(((data?.permissions as Permissions | undefined) ?? {}) as Permissions)
        setBizPerms((data?.biz_permissions as Record<string, Permissions> | null | undefined) ?? null)
      })
  }, [tenant.id, role, lead, admin, permsTouched])
  const shownPerms = perms ? (bizId && edits[bizId]) || edits[''] || permsForBiz(perms, bizPerms, bizId) : null
  const saved = () => (perms ? bizSave(perms, bizPerms, edits, businesses.map((b) => b.id)) : null)
  const [parent, setParent] = useState<string | null>(role ? (role.parent_role_id ?? null) : (presetParent ?? null))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Delete team: only when nobody active is in it; the team is hidden (archived), its KRAs, tasks and history stay
  const canDeleteTeam = !!role && role.level >= 2 && !role.is_admin
  const [deleting, setDeleting] = useState(false)
  async function askDelete() {
    if (!role) return
    setError(null)
    const team = await db().from('work_teams').select('id').eq('tenant_id', tenant.id).eq('role_id', role.id).maybeSingle()
    const [main, links] = await Promise.all([
      db().from('tenant_members').select('id', { count: 'exact', head: true }).eq('tenant_id', tenant.id).eq('role_id', role.id).eq('status', 'active').eq('is_support', false),
      team.data
        ? db().from('work_team_members').select('member_id, tenant_members!inner(status)').eq('team_id', team.data.id).is('retired_at', null).eq('tenant_members.status', 'active')
        : Promise.resolve({ data: [] as unknown[] }),
    ])
    const n = new Set([...((links.data ?? []) as { member_id: string }[]).map((x) => x.member_id)]).size
    if ((main.count ?? 0) || n) return setError(`${role.name} still has people. Move them to another team first (drag them in the chart).`)
    setDeleting(true)
  }
  async function deleteTeam() {
    if (!role) return
    setBusy(true)
    setError(null)
    try {
      const now = new Date()
      // the name is freed for a new team: the hidden one is renamed
      const gone = `${role.name} (deleted ${now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })})`
      // teams under it move up to where it sat
      const { error: k } = await db().from('roles').update({ parent_role_id: role.parent_role_id }).eq('tenant_id', tenant.id).eq('parent_role_id', role.id)
      if (k) throw k
      const { error: e } = await db().from('roles').update({ archived_at: now.toISOString(), name: gone, parent_role_id: null }).eq('id', role.id)
      if (e) throw e
      const { error: t } = await db().from('work_teams').update({ name: gone }).eq('tenant_id', tenant.id).eq('role_id', role.id)
      if (t) throw t
      setDeleting(false)
      onSaved(gone, `${role.name} deleted. Its KRAs, tasks and history are kept.`)
    } catch (e) {
      setDeleting(false)
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function save() {
    const d = name.trim()
    if (!d) return setError('Enter the team name.')
    if (d !== role?.name && existing.includes(d)) return setError('This team already exists.')
    setBusy(true)
    setError(null)
    try {
      if (role) {
        const { error: e } = await db()
          .from('roles')
          .update({ name: d, is_lead: lead && !admin, is_admin: admin, ...(roles.length ? { parent_role_id: parent } : {}), ...(permsTouched && perms && canAccess ? saved()! : {}) })
          .eq('id', role.id)
        if (e) throw e
        // people in more than one team: their merged access follows this team's change
        if (permsTouched) await db().rpc('sync_team_access', { p_tenant: tenant.id })
        if (d !== role.name) {
          await db().from('kra_sets').update({ designation: d }).eq('tenant_id', tenant.id).eq('designation', role.name)
          await db().from('tenant_members').update({ designation: d }).eq('tenant_id', tenant.id).eq('role_id', role.id)
          // role = team: its team takes the new name too
          await db().from('work_teams').update({ name: d }).eq('tenant_id', tenant.id).eq('role_id', role.id)
        }
        onSaved(d, `${d} saved.`)
      } else {
        // access like a similar role
        let likeQ = db().from('roles').select('permissions, level').eq('tenant_id', tenant.id).gte('level', 2)
        likeQ = admin ? likeQ.eq('is_admin', true) : lead ? likeQ.eq('is_lead', true) : likeQ.eq('is_lead', false).eq('is_admin', false)
        const { data: like } = await likeQ.limit(1).maybeSingle()
        const { data: made, error: e } = await db()
          .from('roles')
          .insert({ tenant_id: tenant.id, name: d, level: admin || lead ? 2 : 3, is_lead: lead && !admin, is_admin: admin, ...(permsTouched && perms ? saved()! : { permissions: like?.permissions || {} }), parent_role_id: parent })
          .select('id')
          .single()
        if (e) throw e
        // role = team (workspaces that use it): the new role gets its team
        const { count } = await db().from('work_teams').select('id', { count: 'exact', head: true }).eq('tenant_id', tenant.id).not('role_id', 'is', null)
        if (count) await db().from('work_teams').insert({ tenant_id: tenant.id, name: d, role_id: made.id, sort_order: 99 })
        await db()
          .from('kra_sets')
          .insert({ tenant_id: tenant.id, designation: d, role_id: made.id, version: 1, effective_from: new Date().toLocaleDateString('en-CA').slice(0, 8) + '01', status: 'active', note: 'First version', created_by: membership?.id ?? null })
        onSaved(d, `${d} added. Add its KRAs now; its access is in the team's settings.`)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
    <Drawer
      open
      onClose={onClose}
      title={role ? `${role.name} · settings` : 'New team'}
      footer={
        <>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            {canDeleteTeam && (
              <Button variant="ghost" className="danger-text" disabled={busy} onClick={() => void askDelete()}>
                <Trash2 size={14} /> Delete team
              </Button>
            )}
          </div>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button disabled={busy} onClick={() => void save()}>
              {role ? 'Save' : 'Create'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Team">
        <Label htmlFor="nd" required>
          Name
        </Label>
        <TextInput id="nd" value={name} placeholder="e.g. Content Writer" onChange={(e) => setName(e.target.value)} />
        {!!roles.length && (
          <>
            <Label htmlFor="nd-parent">Sits under (organisation chart)</Label>
            <SearchSelect
              id="nd-parent"
              value={parent}
              onChange={(v) => setParent(v ?? null)}
              placeholder="Worked out from who its people report to"
              options={roles.filter((r) => r.id !== role?.id && r.level >= 1).map((r) => ({ value: r.id, label: r.name }))}
            />
          </>
        )}
      </FormSection>
      {/* Admin / HR is the one HR role (set up once); every other role is a team lead or a normal member */}
      {admin ? (
        <FormSection title="Admin / HR">
          <p className="muted small">The HR team: sees every team, approves scorecards and requests. What it can open is under Access below.</p>
        </FormSection>
      ) : null}
      {/* who leads is a person: Team Members → a person → Is lead */}
      <FormSection
        title="Access"
        description={
          canAccess
            ? 'Which modules this team can open and what it can do there. Own = records they own · Team = theirs + people who report to them · All = everyone’s.'
            : 'Which modules this team can open. Only someone above this team can change it.'
        }
      >
        {role && role.level <= 1 ? (
          <div className="muted small">The Owner always has full access to everything.</div>
        ) : !shownPerms ? (
          <div className="muted small">Loading…</div>
        ) : (
          <>
            <BizPicker value={bizId} onChange={setBizId} />
            <AccessGrid
              key={bizId ?? 'one'}
              perms={shownPerms}
              type={bizType}
              editable={canAccess}
              onChange={(p) => {
                setEdits((e) => ({ ...e, [bizId ?? '']: p }))
                setPermsTouched(true)
              }}
            />
          </>
        )}
      </FormSection>
    </Drawer>
    <ConfirmModal
      open={deleting}
      icon={Trash2}
      danger
      busy={busy}
      title={`Delete ${role?.name ?? ''}?`}
      message="Nobody is in this team now. It goes off the chart and the team lists; its KRAs, tasks and the history of who was in it are kept. Teams under it move up a level."
      confirmLabel="Delete team"
      onCancel={() => setDeleting(false)}
      onConfirm={() => void deleteTeam()}
    />
    </>
  )
}
