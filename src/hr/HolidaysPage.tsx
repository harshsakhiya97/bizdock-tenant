import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Flash } from '@/components/Flash'
import { FormSection, Label, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, PageHead, SearchInput } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import { DateRangePicker, type Range } from '@/components/DateRange'
import { deleteHoliday, listHolidaysBetween, saveHoliday, type Holiday } from './api'

const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
const weekday = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' })
const t12 = (t: string | null) => {
  if (!t) return '—'
  const [h, m] = t.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

/** HR → Holidays: the company's holidays (full or half day); nobody is marked absent on them */
export function HolidaysPage() {
  const tenant = useTenant()
  const { can, membership } = useAuth()
  const canEdit = can('hr', 'holidays')
  // a date range (starts on this year); All dates = every holiday
  const thisYear = new Date().getFullYear()
  const [range, setRange] = useState<Range>({ key: 'custom', from: `${thisYear}-01-01`, to: `${thisYear}-12-31` })
  const [rows, setRows] = useState<Holiday[] | null>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Holiday | 'new' | null>(null)
  const [del, setDel] = useState<Holiday | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})

  const load = useCallback(() => {
    listHolidaysBetween(tenant.id, range.from, range.to)
      .then(setRows)
      .catch((e: Error) => setNotice({ error: e.message }))
  }, [tenant.id, range.from, range.to])
  useEffect(load, [load])

  const list = useMemo(() => (rows ?? []).filter((h) => !q.trim() || h.name.toLowerCase().includes(q.trim().toLowerCase())), [rows, q])
  const today = new Date().toISOString().slice(0, 10)

  async function remove() {
    if (!del) return
    setBusy(true)
    try {
      await deleteHoliday(del.id)
      setNotice({ ok: `${del.name} removed.` })
      setDel(null)
      load()
    } catch (e) {
      setNotice({ error: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHead
        title="Holidays"
        subtitle="Company holidays. Nobody is marked absent on them; working on one counts as an extra day."
        actions={
          canEdit && (
            <Button onClick={() => setOpen('new')}>
              <Plus size={15} /> Add holiday
            </Button>
          )
        }
      />
      {notice.error && <div className="alert alert-error">{notice.error}</div>}
      <Flash msg={notice.ok} dep={notice} />

      <div className="panel">
        <div className="panel-bar">
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <DateRangePicker value={range} onChange={setRange} allDates future />
            <SearchInput placeholder="Search holidays" value={q} onChange={setQ} width={220} />
          </div>
          <span className="muted small">{rows ? `${rows.length} holiday${rows.length === 1 ? '' : 's'}` : 'Loading…'}</span>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 56 }}>Sr</th>
                <th>Holiday</th>
                <th>Date</th>
                <th>Type</th>
                <th>Start</th>
                <th>End</th>
                {canEdit && <th className="right">Action</th>}
              </tr>
            </thead>
            <tbody>
              {list.map((h, i) => (
                <tr key={h.id} className={h.holiday_date < today ? 'is-past' : undefined}>
                  <td className="muted">{i + 1}</td>
                  <td>
                    <b>{h.name}</b>
                  </td>
                  <td className="nowrap">
                    {fmt(h.holiday_date)} <span className="muted small">· {weekday(h.holiday_date)}</span>
                  </td>
                  <td>
                    <span className={`badge ${h.kind === 'half' ? 'badge-purple' : 'badge-info'}`}>{h.kind === 'half' ? 'Half day' : 'Full day'}</span>
                  </td>
                  <td className="nowrap">{h.kind === 'half' ? t12(h.start_time) : '—'}</td>
                  <td className="nowrap">{h.kind === 'half' ? t12(h.end_time) : '—'}</td>
                  {canEdit && (
                    <td className="right nowrap">
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Edit" aria-label="Edit" onClick={() => setOpen(h)}>
                        <Pencil size={14} />
                      </button>
                      <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" title="Delete" aria-label="Delete" onClick={() => setDel(h)}>
                        <Trash2 size={14} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {rows && !list.length && (
                <tr>
                  <td colSpan={canEdit ? 7 : 6} className="muted center">
                    No holidays in these dates.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <HolidayDrawer
          tenantId={tenant.id}
          by={membership?.id}
          row={open === 'new' ? null : open}
          onClose={() => setOpen(null)}
          onSaved={(msg) => {
            setOpen(null)
            setNotice({ ok: msg })
            load()
          }}
        />
      )}
      <ConfirmModal
        open={!!del}
        icon={Trash2}
        danger
        busy={busy}
        title="Delete this holiday?"
        message={del ? `${del.name} (${fmt(del.holiday_date)}) is removed; that day becomes a normal working day.` : ''}
        confirmLabel="Delete"
        onCancel={() => setDel(null)}
        onConfirm={() => void remove()}
      />
    </>
  )
}

function HolidayDrawer({ tenantId, by, row, onClose, onSaved }: { tenantId: string; by?: string; row: Holiday | null; onClose: () => void; onSaved: (msg: string) => void }) {
  const [f, setF] = useState({ name: row?.name ?? '', date: row?.holiday_date ?? '', kind: row?.kind ?? 'full', start: row?.start_time?.slice(0, 5) ?? '10:00', end: row?.end_time?.slice(0, 5) ?? '14:00' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!f.name.trim()) return setError('Give the holiday a name.')
    if (!f.date) return setError('Pick the date.')
    if (f.kind === 'half' && (!f.start || !f.end || f.end <= f.start)) return setError('For a half day, the end time must be after the start.')
    setBusy(true)
    setError(null)
    try {
      await saveHoliday({ id: row?.id, tenant_id: tenantId, name: f.name, holiday_date: f.date, kind: f.kind as 'full' | 'half', start_time: f.start, end_time: f.end }, by)
      onSaved(row ? `${f.name.trim()} saved.` : `${f.name.trim()} added.`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      width={480}
      title={row ? 'Edit holiday' : 'Add holiday'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={save} disabled={busy}>
              {busy ? 'Saving…' : row ? 'Save' : 'Add holiday'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Holiday">
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="ho-name" required>
              Holiday name
            </Label>
            <TextInput id="ho-name" placeholder="e.g. Diwali" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="ho-date" required>
              Date
            </Label>
            <TextInput id="ho-date" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="ho-kind">Type</Label>
            <SearchSelect
              id="ho-kind"
              value={f.kind}
              options={[
                { value: 'full', label: 'Full day' },
                { value: 'half', label: 'Half day' },
              ]}
              onChange={(v) => setF({ ...f, kind: (v as 'full' | 'half') ?? 'full' })}
            />
          </div>
          {f.kind === 'half' && (
            <>
              <div>
                <Label htmlFor="ho-start">Off from</Label>
                <TextInput id="ho-start" type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="ho-end">Off till</Label>
                <TextInput id="ho-end" type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} />
              </div>
            </>
          )}
        </div>
      </FormSection>
    </Drawer>
  )
}
