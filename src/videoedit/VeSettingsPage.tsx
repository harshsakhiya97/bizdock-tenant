import { useState, type ReactNode } from 'react'
import { Pencil, Plus, ShieldCheck, Target } from 'lucide-react'
import { Act, Acts } from '@/components/Acts'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Hint, Label, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { Empty, PageHead } from '@/components/ui'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { fmtDay, fmtDur, parseDur, pts, targetOn, todayIso, type VeSlab, type VeTarget, type VeType } from './api'
import { useVe } from './useVe'

type Ve = ReturnType<typeof useVe>
/** Video Editing settings (leads): point tables by version, video types, targets by date, and which members are editors. */
export function VeSettingsPage() {
  const ve = useVe()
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
      {ve.error && <div className="alert alert-error">{ve.error}</div>}
      <Flash msg={notice} dep={notice} />
      {!ve.data ? (
        <>
          <SettingsHead />
          <div className="empty">Loading…</div>
        </>
      ) : (
        <PointTables ve={ve} onDone={done} />
      )}
    </>
  )
}

const SettingsHead = ({ actions }: { actions?: ReactNode }) => (
  <PageHead
    title="Video Editing settings"
    subtitle="Point tables and targets. A change applies from its date; videos already done keep their points. The editors are the Video Editing team (Team Members → Teams)."
    actions={actions}
    noExport
  />
)

// ---------- point tables ----------
function PointTables({ ve, onDone }: { ve: Ve; onDone: (m: string) => void }) {
  const d = ve.data!
  const tenant = useTenant()
  const [rowEdit, setRowEdit] = useState<{ type: VeType; slab: VeSlab | null; rows: VeSlab[] } | null>(null)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const today = todayIso()
  async function addType() {
    if (!name.trim()) return setError('Write the name.')
    const { error: e } = await db()
      .from('ve_types')
      .insert({ tenant_id: tenant.id, name: name.trim(), sort_order: d.types.length + 1 })
    if (e) return setError(e.message.includes('duplicate') ? 'A video type with this name is there already.' : e.message)
    setAdding(false)
    setName('')
    setError(null)
    onDone(`“${name.trim()}” added. Give it a point table with New version.`)
  }
  return (
    <>
      <SettingsHead
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus size={16} /> Add video type
          </Button>
        }
      />
      <div className="ve-type-grid">
      <Targets ve={ve} onDone={onDone} />
      {d.types.filter((t) => t.active).map((t) => {
        const own = d.slabs.filter((s) => s.type_id === t.id)
        const dates = [...new Set(own.map((s) => s.effective_from))].sort().reverse()
        const current = dates.find((x) => x <= today) ?? dates[dates.length - 1]
        return (
          <section key={t.id} className="panel">
            <div className="panel-head">
              <h3>{t.name}</h3>
            </div>
            {!dates.length ? (
              <div className="ve-pad">
                <div className="muted small" style={{ marginBottom: 8 }}>No point table yet.</div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRowEdit({ type: t, slab: null, rows: [] })}>
                  <Plus size={14} /> Add a row
                </button>
              </div>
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
                          {dt === current && <th />}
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
                              {dt === current && (
                                <td className="right">
                                  <Acts>
                                    <Act icon={Pencil} label="Edit" onClick={() => setRowEdit({ type: t, slab: s, rows: arr })} />
                                  </Acts>
                                </td>
                              )}
                            </tr>
                          ))}
                      </tbody>
                    </table>
                    {dt === current && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ marginTop: 6 }}
                        onClick={() => setRowEdit({ type: t, slab: null, rows: own.filter((x) => x.effective_from === dt).sort((a, b) => a.up_to_sec - b.up_to_sec) })}
                      >
                        <Plus size={14} /> Add more
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )
      })}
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
              <Button onClick={() => void addType()}>Save</Button>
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
            <Hint>Then add its point table with New version on its card.</Hint>
          </FormSection>
        </Drawer>
      )}
      {rowEdit && (
        <SlabRowDrawer
          {...rowEdit}
          ve={ve}
          onClose={() => setRowEdit(null)}
          onSaved={(m) => {
            setRowEdit(null)
            onDone(m)
          }}
        />
      )}
    </>
  )
}

/** one row of the point table in force (edit), or a new row ("Add more"): its length and points. From the table's own
 *  date it's changed / added in place; from a later date a new version starts then (the other rows copied) */
function SlabRowDrawer({ type, slab, rows, ve, onClose, onSaved }: { type: VeType; slab: VeSlab | null; rows: VeSlab[]; ve: Ve; onClose: () => void; onSaved: (m: string) => void }) {
  const tenant = useTenant()
  const ef = slab?.effective_from ?? rows[0]?.effective_from ?? todayIso()
  // by default the table in force is changed in place; a later date starts a new version
  const [from, setFrom] = useState(rows.length ? ef : todayIso())
  const [up, setUp] = useState(slab ? fmtDur(slab.up_to_sec) : '')
  const [points, setPoints] = useState(slab ? String(slab.points) : '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const i = slab ? rows.findIndex((r) => r.id === slab.id) : -1
  async function save() {
    const sec = parseDur(up)
    const p = Number(points)
    if (sec == null || Number.isNaN(sec) || sec <= 0) return setError('Write the length as minutes:seconds (e.g. 1:14 or 10:00).')
    if (points === '' || Number.isNaN(p) || p < 0) return setError('Write the points.')
    if (slab && ((i > 0 && sec <= rows[i - 1].up_to_sec) || (i < rows.length - 1 && sec >= rows[i + 1].up_to_sec))) return setError('The length must stay between the rows above and below it.')
    if (!slab && rows.some((r) => r.up_to_sec === sec)) return setError('A row already ends at that length.')
    setBusy(true)
    const row = { tenant_id: tenant.id, type_id: type.id, effective_from: from, up_to_sec: sec, points: p, created_by: ve.me }
    let res
    if (rows.length && from === ef) {
      // the table in force, changed in place
      res = slab ? await db().from('ve_slabs').update({ up_to_sec: sec, points: p }).eq('id', slab.id) : await db().from('ve_slabs').insert(row)
    } else if (ve.data!.slabs.some((x) => x.type_id === type.id && x.effective_from === from)) {
      setBusy(false)
      return setError('A table already starts on that date. Pick another date.')
    } else {
      // a new version from that date: the other rows copied
      const others = rows.filter((r) => r.id !== slab?.id).map((r) => ({ ...row, up_to_sec: r.up_to_sec, points: r.points }))
      res = await db().from('ve_slabs').insert([...others, row])
    }
    setBusy(false)
    if (res.error) return setError(res.error.message)
    onSaved(rows.length && from === ef ? `${type.name}: ${slab ? 'row saved' : 'row added'}.` : `${type.name}: point table from ${fmtDay(from)}.`)
  }
  return (
    <Drawer
      open
      onClose={onClose}
      title={`${slab ? 'Edit points' : 'Add a row'} · ${type.name}`}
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
        <div className="form-grid">
          <div>
            <Label htmlFor="sr-up" required>
              Final length up to
            </Label>
            <TextInput id="sr-up" value={up} onChange={(e) => setUp(e.target.value)} placeholder="mm:ss" />
          </div>
          <div>
            <Label htmlFor="sr-pts" required>
              Points
            </Label>
            <TextInput id="sr-pts" type="number" step="0.5" min="0" value={points} onChange={(e) => setPoints(e.target.value)} />
          </div>
        </div>
        <div style={{ maxWidth: 200 }}>
          <Label htmlFor="sr-from" required>
            Applies from
          </Label>
          <TextInput id="sr-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <Hint>
          Videos already done keep their points.{rows.length ? ` From a date after ${fmtDay(ef)}, a new table starts then (the other rows stay the same).` : ''} The row covers the lengths after the row above it, up to
          this length.
        </Hint>
      </FormSection>
    </Drawer>
  )
}

type TKey = 'daily' | 'weekly' | 'mid_month' | 'monthly' | 'yearly'
const TROWS: [TKey, string][] = [
  ['daily', 'Daily'],
  ['weekly', 'Weekly (Mon–Fri)'],
  ['mid_month', 'Mid-month (1st–15th)'],
  ['monthly', 'Monthly'],
  ['yearly', 'Yearly'],
]

/** the targets per editor, each row edited on its own (pencil); a change from a later date starts a new version */
function Targets({ ve, onDone }: { ve: Ve; onDone: (m: string) => void }) {
  const tenant = useTenant()
  const d = ve.data!
  const today = todayIso()
  const cur = targetOn(d.targets, today)
  const [edit, setEdit] = useState<{ t: VeTarget; key: TKey; label: string } | null>(null)
  const [from, setFrom] = useState(today)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  function open(t: VeTarget, key: TKey, label: string) {
    setEdit({ t, key, label })
    setValue(String(t[key]))
    setFrom(today < t.effective_from ? t.effective_from : today)
    setError(null)
  }
  async function save() {
    if (!edit) return
    const n = Number(value)
    if (value === '' || Number.isNaN(n) || n < 0) return setError('Write the points as a number.')
    setBusy(true)
    // that date's version (or the one in force, copied) with this one target changed
    const base = d.targets.find((x) => x.effective_from === from) ?? edit.t
    const { error: e } = await db()
      .from('ve_targets')
      .upsert(
        { tenant_id: tenant.id, effective_from: from, daily: base.daily, weekly: base.weekly, mid_month: base.mid_month, monthly: base.monthly, yearly: base.yearly, [edit.key]: n, created_by: ve.me },
        { onConflict: 'tenant_id,effective_from' },
      )
    setBusy(false)
    if (e) return setError(e.message)
    setEdit(null)
    onDone(`${edit.label} target: ${pts(n)} points from ${fmtDay(from)}.`)
  }
  return (
    <section className="panel">
      <div className="panel-head">
        <h3>
          <Target size={16} /> Targets
        </h3>
      </div>
      <div className="ve-pad" style={{ display: 'grid', gap: 14 }}>
        {[...d.targets].reverse().map((t: VeTarget) => (
          <div key={t.id}>
            <div className="small" style={{ marginBottom: 6 }}>
              From <b>{fmtDay(t.effective_from)}</b>{' '}
              {cur?.id === t.id ? <span className="badge badge-success">In force</span> : t.effective_from > today ? <span className="badge badge-info">Upcoming</span> : <span className="badge badge-muted">Earlier</span>}
            </div>
            <table className="table ve-slabs">
              <thead>
                <tr>
                  <th>Target (per editor)</th>
                  <th>Points</th>
                  {cur?.id === t.id && <th />}
                </tr>
              </thead>
              <tbody>
                {TROWS.map(([k, l]) => (
                  <tr key={k}>
                    <td>{l}</td>
                    <td>{t[k] > 0 ? pts(t[k]) : <span className="muted">Not used</span>}</td>
                    {cur?.id === t.id && (
                      <td className="right">
                        <Acts>
                          <Act icon={Pencil} label="Edit" onClick={() => open(t, k, l)} />
                        </Acts>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        <p className="muted small" style={{ margin: 0 }}>Each target here is a column on the Dashboard; set one to 0 to take its column away. Weekends don’t count; holidays and approved leave lower an editor’s targets.</p>
      </div>
      {edit && (
        <Drawer
          open
          onClose={() => setEdit(null)}
          title={`Edit target · ${edit.label}`}
          footer={
            <>
              <Button variant="outline" onClick={() => setEdit(null)}>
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
              <Label htmlFor="tg-val" required>
                {edit.label} points (per editor)
              </Label>
              <TextInput id="tg-val" type="number" step="0.5" min="0" value={value} onChange={(e) => setValue(e.target.value)} />
            </div>
            <div style={{ maxWidth: 200 }}>
              <Label htmlFor="tg-from" required>
                Applies from
              </Label>
              <TextInput id="tg-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <Hint>Earlier periods keep the targets they had; the other targets stay as they are.</Hint>
          </FormSection>
        </Drawer>
      )}
    </section>
  )
}
