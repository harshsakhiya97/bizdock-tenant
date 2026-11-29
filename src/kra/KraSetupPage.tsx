import { Fragment, useMemo, useState } from 'react'
import { History, Pencil, Plus, Target, Trash2, Users } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Label, TextArea, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, StatCard } from '@/components/ui'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { fmtDay, fmtMonth, nextMonthStart, RATED_BY, saveKraVersion, setFor, today, type Kra, type KraSet, type RatedBy } from './api'
import { useWork } from './useWork'

/**
 * KRA Setup: KRAs per designation with weights, daily/weekly tasks, monthly targets and who rates them.
 * Every change saves a new version from next month; months already scored keep their version.
 */
export function KraSetupPage() {
  const tenant = useTenant()
  const { membership } = useAuth()
  const w = useWork()
  const [cur, setCur] = useState<string | null>(null)
  const [notice, setNotice] = useState<string>()
  const [error, setError] = useState<string | null>(null)
  const [edit, setEdit] = useState<{ kra: Kra | null } | null>(null)
  const [history, setHistory] = useState(false)
  const [newDes, setNewDes] = useState(false)
  const canEdit = w.isOwner || w.inHr
  const designations = useMemo(() => [...new Set(w.sets.map((s) => s.designation))].sort(), [w.sets])
  const des = cur ?? designations[0] ?? null
  const set = setFor(w.sets, des) ?? w.sets.filter((s) => s.designation === des).sort((a, b) => a.version - b.version)[0] ?? null
  const upcoming = w.sets.filter((s) => s.designation === des && s.effective_from > today() && s.status === 'active').sort((a, b) => b.version - a.version)[0]
  const shownSet = upcoming ?? set
  const rows = shownSet ? w.kras.filter((k) => k.kra_set_id === shownSet.id).sort((a, b) => a.sort_order - b.sort_order) : []
  const total = rows.reduce((t, k) => t + Number(k.weight), 0)
  const people = (w.members ?? []).filter((m) => m.designation === des)

  async function saveChange(next: Kra[], note: string) {
    if (!shownSet) return
    setError(null)
    try {
      if (upcoming) {
        // already a version waiting for next month: change that one in place
        await db().from('kras').delete().eq('kra_set_id', upcoming.id)
        const { error: e } = await db()
          .from('kras')
          .insert(next.map((k, i) => ({ kra_set_id: upcoming.id, tenant_id: tenant.id, code: k.code, name: k.name, weight: k.weight, section: k.section, daily_task: k.daily_task, weekly_task: k.weekly_task, monthly_target: k.monthly_target, rated_by: k.rated_by, sort_order: i })))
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
      <PageHead
        title="KRA Setup"
        subtitle="KRAs for each designation: weight, the daily task it creates, the monthly target and who rates it. Score = rating ÷ 10 × weight, out of 100."
        actions={
          canEdit && (
            <Button variant="outline" onClick={() => setNewDes(true)}>
              <Plus size={16} /> New designation
            </Button>
          )
        }
      />
      {(error || w.error) && <div className="alert alert-error">{error || w.error}</div>}
      <Flash msg={notice} dep={notice} />
      <div className="stat-grid">
        <StatCard icon={Target} tone="brand" value={designations.length} label="Designations" />
        <StatCard icon={Target} tone="info" value={new Set(w.kras.map((k) => k.code)).size} label="KRAs" />
        <StatCard icon={Users} tone="warning" value={(w.members ?? []).filter((m) => m.designation && designations.includes(m.designation)).length} label="People with KRAs" />
      </div>
      {!w.members ? (
        <div className="empty">Loading…</div>
      ) : !designations.length ? (
        <Empty icon={Target}>No KRAs yet.</Empty>
      ) : (
        <div className="kra-split">
          <section className="panel kra-list">
            {designations.map((d) => (
              <button key={d} type="button" className={`kra-list-item${d === des ? ' is-on' : ''}`} onClick={() => setCur(d)}>
                <b>{d}</b>
                <span>
                  {w.kras.filter((k) => k.kra_set_id === setFor(w.sets, d)?.id).length} KRAs · {(w.members ?? []).filter((m) => m.designation === d).length} people
                </span>
              </button>
            ))}
          </section>
          <section className="panel">
            <div className="panel-head">
              <div>
                <h3>{des}</h3>
                <p className="muted small">{people.length ? people.map((p) => p.name).join(', ') : 'No one has this designation yet (set it in Teams).'}</p>
              </div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {shownSet && (
                  <span className={`badge ${upcoming ? 'badge-warning' : 'badge-success'}`}>
                    v{shownSet.version} · {upcoming ? 'from' : 'since'} {fmtDay(shownSet.effective_from)}
                  </span>
                )}
                <Button variant="outline" size="sm" onClick={() => setHistory(true)}>
                  <History size={14} /> History
                </Button>
                {canEdit && (
                  <Button size="sm" onClick={() => setEdit({ kra: null })}>
                    <Plus size={14} /> Add KRA
                  </Button>
                )}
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
                  {rows.map((k, i) => (
                    <Fragment key={k.id}>
                      {k.section && k.section !== rows[i - 1]?.section && (
                        <tr key={`s-${k.section}`} className="kra-sec">
                          <td colSpan={canEdit ? 8 : 7}>
                            {k.section === 'A' ? 'A. Team performance' : 'B. Individual performance'} · {rows.filter((r) => r.section === k.section).reduce((t, r) => t + Number(r.weight), 0)}%
                          </td>
                        </tr>
                      )}
                      <tr className={canEdit ? 'is-clickable' : undefined} onClick={() => canEdit && setEdit({ kra: k })}>
                        <td className="nowrap">
                          <b>{k.code}</b>
                        </td>
                        <td>{k.name}</td>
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
            <div className="kra-weight">
              <span>Total weight</span>
              <div className="kra-bar">
                <div style={{ width: `${Math.min(total, 100)}%`, background: total === 100 ? 'var(--success)' : 'var(--warning)' }} />
              </div>
              <b>{total}%</b>
              {total !== 100 && <span className="badge badge-warning">Should add up to 100%</span>}
            </div>
          </section>
        </div>
      )}

      {edit && shownSet && (
        <KraDrawer
          kra={edit.kra}
          all={rows}
          upcoming={!!upcoming}
          version={shownSet.version}
          onClose={() => setEdit(null)}
          onSave={(next, note) => void saveChange(next, note)}
        />
      )}
      {history && des && <HistoryDrawer designation={des} sets={w.sets} onClose={() => setHistory(false)} />}
      {newDes && (
        <NewDesignationDrawer
          existing={designations}
          onClose={() => setNewDes(false)}
          onSaved={(d) => {
            setNewDes(false)
            setCur(d)
            setNotice(`${d} added. Add its KRAs now.`)
            w.reload()
          }}
        />
      )}
    </>
  )
}

function KraDrawer({ kra, all, upcoming, version, onClose, onSave }: { kra: Kra | null; all: Kra[]; upcoming: boolean; version: number; onClose: () => void; onSave: (next: Kra[], note: string) => void }) {
  const [f, setF] = useState({
    code: kra?.code ?? '',
    name: kra?.name ?? '',
    weight: kra ? String(kra.weight) : '10',
    section: kra?.section ?? '',
    daily_task: kra?.daily_task ?? '',
    weekly_task: kra?.weekly_task ?? '',
    monthly_target: kra?.monthly_target ?? '',
    rated_by: (kra?.rated_by ?? 'team_lead') as RatedBy,
  })
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((d) => ({ ...d, [k]: v }))
  const others = all.filter((k) => k.id !== kra?.id).reduce((t, k) => t + Number(k.weight), 0)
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
              Total with this: {others + (Number(f.weight) || 0)}%
            </p>
          </div>
          <div className="span-2">
            <Label htmlFor="k-name" required>
              KRA name
            </Label>
            <TextInput id="k-name" value={f.name} onChange={(e) => set('name', e.target.value)} />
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

function NewDesignationDrawer({ existing, onClose, onSaved }: { existing: string[]; onClose: () => void; onSaved: (d: string) => void }) {
  const tenant = useTenant()
  const { membership } = useAuth()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function save() {
    const d = name.trim()
    if (!d) return setError('Enter the designation.')
    if (existing.includes(d)) return setError('This designation already exists.')
    const { error: e } = await db()
      .from('kra_sets')
      .insert({ tenant_id: tenant.id, designation: d, version: 1, effective_from: new Date().toLocaleDateString('en-CA').slice(0, 8) + '01', status: 'active', note: 'First version', created_by: membership?.id ?? null })
    if (e) return setError(e.message)
    onSaved(d)
  }
  return (
    <Drawer
      open
      onClose={onClose}
      title="New designation"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={() => void save()}>Create</Button>
          </div>
        </>
      }
    >
      <FormSection title="Designation">
        <Label htmlFor="nd" required>
          Name
        </Label>
        <TextInput id="nd" value={name} placeholder="e.g. Content Writer" onChange={(e) => setName(e.target.value)} />
      </FormSection>
    </Drawer>
  )
}
