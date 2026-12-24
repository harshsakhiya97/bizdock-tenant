import { useState } from 'react'
import { Plus, Power, ShieldCheck, Table2, Target, Users, X } from 'lucide-react'
import { Act, Acts } from '@/components/Acts'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Hint, Label, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { Empty, PageHead, Tabs } from '@/components/ui'
import { db } from '@/lib/supabase'
import { cn } from '@/lib/cn'
import { useTenant } from '@/tenant/useTenant'
import { fmtDay, fmtDur, parseDur, pts, targetOn, todayIso, type VeSlab, type VeTarget, type VeType } from './api'
import { useVe } from './useVe'

type Ve = ReturnType<typeof useVe>
const TABS = ['Point tables', 'Video types', 'Targets', 'Editors']

/** Video Editing settings (leads): point tables by version, video types, targets by date, and which members are editors. */
export function VeSettingsPage() {
  const ve = useVe()
  const [tab, setTab] = useState(TABS[0])
  const [notice, setNotice] = useState<string>()
  const done = (m: string) => {
    setNotice(m)
    ve.reload()
  }
  if (ve.data && !ve.isLead)
    return (
      <>
        <PageHead title="Settings" noExport />
        <Empty icon={ShieldCheck}>Only the Video Editing team leads, the Owner and Admin / HR change the settings.</Empty>
      </>
    )
  return (
    <>
      <PageHead title="Video Editing settings" subtitle="Point tables, video types, targets and the editors. A change applies from its date; videos already done keep their points." noExport />
      {ve.error && <div className="alert alert-error">{ve.error}</div>}
      <Flash msg={notice} dep={notice} />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {!ve.data ? (
        <div className="empty">Loading…</div>
      ) : tab === 'Point tables' ? (
        <PointTables ve={ve} onDone={done} />
      ) : tab === 'Video types' ? (
        <Types ve={ve} onDone={done} />
      ) : tab === 'Targets' ? (
        <Targets ve={ve} onDone={done} />
      ) : (
        <Editors ve={ve} onDone={done} />
      )}
    </>
  )
}

// ---------- point tables ----------
function PointTables({ ve, onDone }: { ve: Ve; onDone: (m: string) => void }) {
  const d = ve.data!
  const [edit, setEdit] = useState<VeType | null>(null)
  const today = todayIso()
  return (
    <>
      {d.types.filter((t) => t.active).map((t) => {
        const own = d.slabs.filter((s) => s.type_id === t.id)
        const dates = [...new Set(own.map((s) => s.effective_from))].sort().reverse()
        const current = dates.find((x) => x <= today) ?? dates[dates.length - 1]
        return (
          <section key={t.id} className="panel" style={{ marginTop: 16 }}>
            <div className="panel-head">
              <h3>{t.name}</h3>
              <Button size="sm" onClick={() => setEdit(t)}>
                <Plus size={14} /> New version
              </Button>
            </div>
            {!dates.length ? (
              <div className="muted small ve-pad">No point table yet: add one with New version.</div>
            ) : (
              <div className="ve-pad" style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
                {dates.map((dt) => (
                  <div key={dt}>
                    <div className="small" style={{ marginBottom: 6 }}>
                      From <b>{fmtDay(dt)}</b> {dt === current ? <span className="badge badge-success">In force</span> : dt > today ? <span className="badge badge-info">Upcoming</span> : <span className="badge badge-muted">Earlier</span>}
                    </div>
                    <table className="table ve-slabs">
                      <thead>
                        <tr>
                          <th>Final length</th>
                          <th>Points</th>
                        </tr>
                      </thead>
                      <tbody>
                        {own
                          .filter((s) => s.effective_from === dt)
                          .sort((a, b) => a.up_to_sec - b.up_to_sec)
                          .map((s, i, arr) => (
                            <tr key={s.id}>
                              <td>
                                {i === 0 ? '0:00' : fmtDur(arr[i - 1].up_to_sec + 1)} – {fmtDur(s.up_to_sec)}
                                {i === arr.length - 1 ? ' and longer' : ''}
                              </td>
                              <td>{pts(s.points)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </section>
        )
      })}
      {edit && (
        <SlabDrawer
          type={edit}
          rows={(() => {
            const own = d.slabs.filter((s) => s.type_id === edit.id)
            const last = [...new Set(own.map((s) => s.effective_from))].sort().reverse()[0]
            return own.filter((s) => s.effective_from === last)
          })()}
          ve={ve}
          onClose={() => setEdit(null)}
          onSaved={(m) => {
            setEdit(null)
            onDone(m)
          }}
        />
      )}
    </>
  )
}

function SlabDrawer({ type, rows, ve, onClose, onSaved }: { type: VeType; rows: VeSlab[]; ve: Ve; onClose: () => void; onSaved: (m: string) => void }) {
  const tenant = useTenant()
  const [from, setFrom] = useState(todayIso())
  const [list, setList] = useState(rows.length ? rows.sort((a, b) => a.up_to_sec - b.up_to_sec).map((r) => ({ up: fmtDur(r.up_to_sec), pts: String(r.points) })) : [{ up: '', pts: '' }])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const setRow = (i: number, k: 'up' | 'pts', v: string) => setList((l) => l.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  async function save() {
    const parsed = list.filter((r) => r.up.trim() || r.pts.trim()).map((r) => ({ up: parseDur(r.up), pts: Number(r.pts) }))
    if (!parsed.length) return setError('Add at least one row.')
    if (parsed.some((r) => r.up == null || Number.isNaN(r.up) || r.up <= 0)) return setError('Write each "up to" length as minutes:seconds (e.g. 1:14 or 10:00).')
    if (parsed.some((r) => Number.isNaN(r.pts) || r.pts < 0)) return setError('Write the points for each row.')
    const ups = parsed.map((r) => r.up as number)
    if (ups.some((u, i) => i > 0 && u <= ups[i - 1])) return setError('Put the rows from the shortest length to the longest, each longer than the one before.')
    if (ve.data!.slabs.some((s) => s.type_id === type.id && s.effective_from === from)) return setError('A table already starts on that date. Pick another date.')
    setBusy(true)
    const { error: e } = await db()
      .from('ve_slabs')
      .insert(parsed.map((r) => ({ tenant_id: tenant.id, type_id: type.id, effective_from: from, up_to_sec: r.up, points: r.pts, created_by: ve.me })))
    setBusy(false)
    if (e) return setError(e.message)
    onSaved(`New point table for ${type.name} from ${fmtDay(from)}.`)
  }
  return (
    <Drawer
      open
      onClose={onClose}
      title={`New point table · ${type.name}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      {error && <div className="alert alert-error">{error}</div>}
      <FormSection>
        <div style={{ maxWidth: 200 }}>
          <Label htmlFor="sl-from" required>
            Applies from
          </Label>
          <TextInput id="sl-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <Hint>Videos done from this date use the new table. Videos done before keep their points (they’re not worked out again).</Hint>
        <table className="table ve-slabs">
          <thead>
            <tr>
              <th>Final length up to</th>
              <th>Points</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.map((r, i) => (
              <tr key={i}>
                <td>
                  <TextInput value={r.up} onChange={(e) => setRow(i, 'up', e.target.value)} placeholder="mm:ss" aria-label="Up to" />
                </td>
                <td>
                  <TextInput type="number" step="0.5" min="0" value={r.pts} onChange={(e) => setRow(i, 'pts', e.target.value)} aria-label="Points" />
                </td>
                <td>
                  {list.length > 1 && (
                    <Acts>
                      <Act icon={X} label="Remove this row" onClick={() => setList((l) => l.filter((_, j) => j !== i))} />
                    </Acts>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div>
          <Button variant="outline" size="sm" onClick={() => setList((l) => [...l, { up: '', pts: '' }])}>
            <Plus size={14} /> Add row
          </Button>
        </div>
        <Hint>Each row covers the lengths after the row above, up to its own length (10:00 counts in the row “up to 10:00”). Longer than the last row: the last row’s points.</Hint>
      </FormSection>
    </Drawer>
  )
}

// ---------- video types ----------
function Types({ ve, onDone }: { ve: Ve; onDone: (m: string) => void }) {
  const tenant = useTenant()
  const d = ve.data!
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function add() {
    if (!name.trim()) return setError('Write the name.')
    const { error: e } = await db()
      .from('ve_types')
      .insert({ tenant_id: tenant.id, name: name.trim(), sort_order: d.types.length + 1 })
    if (e) return setError(e.message.includes('duplicate') ? 'A video type with this name is there already.' : e.message)
    setAdding(false)
    setName('')
    onDone(`“${name.trim()}” added. Give it a point table in Point tables.`)
  }
  async function toggle(t: VeType) {
    const { error: e } = await db().from('ve_types').update({ active: !t.active }).eq('id', t.id)
    if (e) return setError(e.message)
    onDone(t.active ? `“${t.name}” turned off: it can’t be picked for new videos.` : `“${t.name}” turned on.`)
  }
  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <div className="panel-head">
        <h3>Video types</h3>
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus size={14} /> Add video type
        </Button>
      </div>
      {error && !adding && <div className="alert alert-error">{error}</div>}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Video type</th>
              <th>Point table</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {d.types.map((t) => (
              <tr key={t.id}>
                <td>
                  <b>{t.name}</b>
                </td>
                <td>{d.slabs.some((s) => s.type_id === t.id) ? `${new Set(d.slabs.filter((s) => s.type_id === t.id).map((s) => s.effective_from)).size} version(s)` : <span className="danger-text">None yet</span>}</td>
                <td>{t.active ? <span className="badge badge-success">On</span> : <span className="badge badge-muted">Off</span>}</td>
                <td>
                  <Acts>
                    <Act icon={Power} label={t.active ? 'Turn off' : 'Turn on'} onClick={() => void toggle(t)} />
                  </Acts>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {adding && (
        <Drawer
          open
          onClose={() => setAdding(false)}
          title="Add a video type"
          footer={
            <>
              <Button variant="outline" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button onClick={() => void add()}>Save</Button>
            </>
          }
        >
          {error && <div className="alert alert-error">{error}</div>}
          <FormSection>
            <div>
              <Label htmlFor="vt-name" required>
                Name
              </Label>
              <TextInput id="vt-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Podcast cut" />
            </div>
            <Hint>Then add its point table (Point tables → New version).</Hint>
          </FormSection>
        </Drawer>
      )}
    </section>
  )
}

// ---------- targets ----------
function Targets({ ve, onDone }: { ve: Ve; onDone: (m: string) => void }) {
  const tenant = useTenant()
  const d = ve.data!
  const today = todayIso()
  const cur = targetOn(d.targets, today)
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ from: today, daily: String(cur?.daily ?? 4), weekly: String(cur?.weekly ?? 20), mid: String(cur?.mid_month ?? 50), monthly: String(cur?.monthly ?? 100) })
  const [error, setError] = useState<string | null>(null)
  async function save() {
    const n = [f.daily, f.weekly, f.mid, f.monthly].map(Number)
    if (n.some((x) => Number.isNaN(x) || x < 0)) return setError('Write every target as a number.')
    const { error: e } = await db()
      .from('ve_targets')
      .upsert({ tenant_id: tenant.id, effective_from: f.from, daily: n[0], weekly: n[1], mid_month: n[2], monthly: n[3], created_by: ve.me }, { onConflict: 'tenant_id,effective_from' })
    if (e) return setError(e.message)
    setOpen(false)
    onDone(`Targets saved from ${fmtDay(f.from)}.`)
  }
  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <div className="panel-head">
        <h3>
          <Target size={16} /> Targets
        </h3>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus size={14} /> Change targets
        </Button>
      </div>
      <p className="muted small ve-note">Per editor. Weekends don’t count; holidays and approved leave lower an editor’s target for that day, week and month.</p>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>From</th>
              <th>Daily</th>
              <th>Weekly (Mon–Fri)</th>
              <th>Mid-month (1st–15th)</th>
              <th>Monthly</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {[...d.targets].reverse().map((t: VeTarget) => (
              <tr key={t.id}>
                <td>{fmtDay(t.effective_from)}</td>
                <td>{pts(t.daily)}</td>
                <td>{pts(t.weekly)}</td>
                <td>{pts(t.mid_month)}</td>
                <td>{pts(t.monthly)}</td>
                <td>{cur?.id === t.id ? <span className="badge badge-success">In force</span> : t.effective_from > today ? <span className="badge badge-info">Upcoming</span> : <span className="badge badge-muted">Earlier</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && (
        <Drawer
          open
          onClose={() => setOpen(false)}
          title="Change targets"
          footer={
            <>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button onClick={() => void save()}>Save</Button>
            </>
          }
        >
          {error && <div className="alert alert-error">{error}</div>}
          <FormSection>
            <div style={{ maxWidth: 200 }}>
              <Label htmlFor="tg-from" required>
                Applies from
              </Label>
              <TextInput id="tg-from" type="date" value={f.from} onChange={(e) => setF((x) => ({ ...x, from: e.target.value }))} />
            </div>
            <div className="form-grid">
              {(
                [
                  ['daily', 'Daily points'],
                  ['weekly', 'Weekly points'],
                  ['mid', 'Mid-month points (1st–15th)'],
                  ['monthly', 'Monthly points'],
                ] as const
              ).map(([k, l]) => (
                <div key={k}>
                  <Label htmlFor={`tg-${k}`}>{l}</Label>
                  <TextInput id={`tg-${k}`} type="number" step="0.5" min="0" value={f[k]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} />
                </div>
              ))}
            </div>
            <Hint>Earlier periods keep the targets they had.</Hint>
          </FormSection>
        </Drawer>
      )}
    </section>
  )
}

// ---------- editors ----------
function Editors({ ve, onDone }: { ve: Ve; onDone: (m: string) => void }) {
  const tenant = useTenant()
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const people = ve.people.filter((p) => p.in_team || p.tracked_before)
  async function setTracked(id: string, on: boolean, before: boolean) {
    const { error: e } = before
      ? await db().from('ve_editors').update({ active: on, updated_at: new Date().toISOString() }).eq('tenant_id', tenant.id).eq('member_id', id)
      : await db().from('ve_editors').insert({ tenant_id: tenant.id, member_id: id, active: on })
    if (e) return setError(e.message)
    onDone(on ? `${ve.nameOf(id)} is an editor now: their points are tracked.` : `${ve.nameOf(id)} is no longer tracked. Their videos and points stay.`)
  }
  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <div className="panel-head">
        <h3>
          <Users size={16} /> Editors
        </h3>
      </div>
      <p className="muted small ve-note">
        The Video Editing team (Team Members → Teams). Editors get videos and points; turning one off keeps all their videos and points. Leads see everyone’s numbers.
      </p>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Person</th>
              <th>Role in the team</th>
              <th>Editor (points tracked)</th>
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id}>
                <td>
                  <b>{p.name}</b>
                  {p.status !== 'active' && <span className="badge badge-muted"> inactive</span>}
                </td>
                <td>{p.lead ? <span className="badge badge-brand">Lead</span> : p.in_team ? 'Member' : <span className="muted">Not in the team now</span>}</td>
                <td>
                  <label className={cn('tgl', p.editor && 'is-on')}>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={p.editor}
                      disabled={adding === p.id}
                      onChange={(e) => {
                        setAdding(p.id)
                        void setTracked(p.id, e.target.checked, p.tracked_before).finally(() => setAdding(null))
                      }}
                      aria-label={`${p.name} is an editor`}
                    />
                    <span className="tgl-track" aria-hidden="true">
                      <span className="tgl-knob" />
                    </span>
                    {p.editor ? 'On' : 'Off'}
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!people.length && <Empty icon={Table2}>No one in the Video Editing team yet.</Empty>}
    </section>
  )
}

