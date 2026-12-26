import { useMemo, useState } from 'react'
import { Drawer } from '@/components/Drawer'
import { Checkbox, FormSection, Hint, Label, Select, TextInput } from '@/components/Field'
import { ConfirmModal } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import { assignQrs, okUrl, qrStatus, type QrAssignment, type QrCode, type QrSettings } from './api'
import { fromInput, toInput } from './util'

type Pick = 'ticked' | 'next' | 'range' | 'batch'
const NEXT = ['1', '10', '50', '100', '250', '500', 'all', 'custom']

/**
 * Bulk assign: pick reusable QRs (the ticked ones, the next N free, a range of ids or a batch), one link, a start and an
 * end. Busy QRs are skipped, or taken over when "Take them over" is ticked.
 */
export function AssignDrawer({
  open,
  onClose,
  onDone,
  codes,
  assignments,
  settings,
  ticked,
  preset,
}: {
  open: boolean
  onClose: () => void
  onDone: (msg: string) => void
  codes: QrCode[]
  assignments: Map<string, QrAssignment>
  settings: QrSettings | null
  ticked: string[]
  /** Duplicate: the link, name and window of an assignment */
  preset?: { url?: string; name?: string; starts?: string | null; ends?: string | null }
}) {
  const tenant = useTenant()
  const reusable = useMemo(() => codes.filter((c) => c.qr_type === 'reusable'), [codes])
  const [pick, setPick] = useState<Pick>(ticked.length ? 'ticked' : 'next')
  const [next, setNext] = useState('10')
  const [custom, setCustom] = useState('20')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [batch, setBatch] = useState('')
  const [url, setUrl] = useState(preset?.url ?? '')
  const [name, setName] = useState(preset?.name ?? '')
  const [startMode, setStartMode] = useState<'now' | 'custom'>(preset?.starts && Date.parse(preset.starts) > Date.now() ? 'custom' : 'now')
  const [startAt, setStartAt] = useState(toInput(preset?.starts ?? null))
  const mins = settings?.default_minutes ?? 60
  const [endMode, setEndMode] = useState<string>(preset ? (preset.ends ? 'custom' : 'none') : 'default')
  const [endAt, setEndAt] = useState(toInput(preset?.ends ?? null))
  const [override, setOverride] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const batches = useMemo(() => [...new Set(reusable.map((c) => c.batch_name).filter(Boolean) as string[])].sort(), [reusable])
  const isFree = (c: QrCode) => qrStatus(c, assignments) === 'free'
  const picked: QrCode[] = useMemo(() => {
    if (pick === 'ticked') return reusable.filter((c) => ticked.includes(c.id))
    if (pick === 'batch') return reusable.filter((c) => batch && c.batch_name === batch)
    if (pick === 'range') {
      const a = from.trim().toUpperCase()
      const b = to.trim().toUpperCase()
      if (!a || !b) return []
      return reusable.filter((c) => c.qr_id.localeCompare(a, undefined, { numeric: true }) >= 0 && c.qr_id.localeCompare(b, undefined, { numeric: true }) <= 0)
    }
    const free = reusable.filter(isFree)
    const n = next === 'all' ? free.length : next === 'custom' ? Number(custom) || 0 : Number(next)
    return free.slice(0, n)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick, reusable, ticked, batch, from, to, next, custom, assignments])
  const busyCount = picked.filter((c) => !isFree(c)).length
  const freeCount = picked.length - busyCount
  const wanted = pick === 'next' ? (next === 'all' ? null : next === 'custom' ? Number(custom) || 0 : Number(next)) : null

  const startIso = startMode === 'now' ? null : fromInput(startAt)
  const base = startIso ? Date.parse(startIso) : Date.now()
  const endIso = (() => {
    if (endMode === 'none') return null
    if (endMode === 'custom') return fromInput(endAt)
    if (endMode === 'today') {
      const d = new Date(base)
      d.setHours(23, 59, 0, 0)
      return d.toISOString()
    }
    const m = endMode === 'default' ? mins : Number(endMode)
    return new Date(base + m * 60000).toISOString()
  })()

  function check() {
    if (!picked.length) return 'Pick the QR codes first.'
    if (!okUrl(url)) return 'The link must start with http:// or https://'
    if (startMode === 'custom' && !startIso) return 'Pick the start time.'
    if (endMode === 'custom' && !endIso) return 'Pick the end time.'
    if (endIso && Date.parse(endIso) <= base) return 'The end must be after the start.'
    if (endIso && Date.parse(endIso) <= Date.now()) return 'The end time has already passed.'
    if (!freeCount && !override) return 'All these QR codes are busy: tick "Take them over" or pick others.'
    return null
  }
  async function save() {
    setBusy(true)
    try {
      const r = await assignQrs(tenant.id, { ids: picked.map((c) => c.id), url: url.trim(), starts: startIso, ends: endIso, name, override })
      onDone(`${r.assigned} QR code${r.assigned === 1 ? '' : 's'} assigned${r.taken ? ` (${r.taken} taken over)` : ''}${r.skipped ? ` · ${r.skipped} skipped (busy or permanent)` : ''}.`)
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
    setConfirm(false)
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Assign a link"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => {
              const p = check()
              setError(p)
              if (!p) setConfirm(true)
            }}
          >
            Assign
          </button>
        </>
      }
    >
      {error && <div className="alert alert-error">{error}</div>}
      <FormSection title="Which QR codes" description="Reusable QR codes only (permanent ones keep their own link).">
        <div className="seg seg-sm" role="group">
          {(ticked.length ? (['ticked', 'next', 'range', 'batch'] as Pick[]) : (['next', 'range', 'batch'] as Pick[])).map((p) => (
            <button key={p} type="button" className={pick === p ? 'is-active' : undefined} onClick={() => setPick(p)}>
              {{ ticked: `Ticked (${ticked.length})`, next: 'Next free', range: 'Range', batch: 'Batch' }[p]}
            </button>
          ))}
        </div>
        {pick === 'next' && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <Select value={next} onChange={(e) => setNext(e.target.value)} style={{ width: 160 }}>
              {NEXT.map((n) => (
                <option key={n} value={n}>
                  {n === 'all' ? 'All free' : n === 'custom' ? 'Custom' : `Next ${n} free`}
                </option>
              ))}
            </Select>
            {next === 'custom' && <TextInput type="number" min={1} value={custom} onChange={(e) => setCustom(e.target.value)} style={{ width: 110 }} />}
          </div>
        )}
        {pick === 'range' && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <TextInput placeholder={`${settings?.id_prefix ?? 'A'}0001`} value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 120 }} />
            to
            <TextInput placeholder={`${settings?.id_prefix ?? 'A'}0050`} value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 120 }} />
          </div>
        )}
        {pick === 'batch' && (
          <Select value={batch} onChange={(e) => setBatch(e.target.value)}>
            <option value="">— Pick a batch —</option>
            {batches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>
        )}
        <div className={busyCount ? 'alert alert-warning' : 'alert alert-info'} style={{ margin: 0 }}>
          <b>{picked.length.toLocaleString('en-IN')}</b> QR code{picked.length === 1 ? '' : 's'} selected
          {picked.length ? `: ${picked[0].qr_id}${picked.length > 1 ? ` … ${picked[picked.length - 1].qr_id}` : ''}` : ''} · {freeCount} free
          {busyCount ? ` · ${busyCount} busy (scheduled or active)` : ''}
          {wanted !== null && picked.length < wanted ? ` · only ${picked.length} free QR codes are left: generate more.` : ''}
        </div>
        {busyCount > 0 && (
          <Checkbox id="qa-over" checked={override} onChange={setOverride} label="Take them over" description="The busy ones leave their current assignment and get this link. Unticked: they're skipped." />
        )}
      </FormSection>

      <FormSection title="Link">
        <div>
          <Label htmlFor="qa-url" required>
            Destination link
          </Label>
          <TextInput id="qa-url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="qa-name">Assignment name</Label>
          <TextInput id="qa-name" placeholder="e.g. College A seminar tables" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      </FormSection>

      <FormSection title="When" description="India time. When it ends, these QR codes become free again by themselves.">
        <div>
          <span className="field-label">Start</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="seg seg-sm" role="group">
              <button type="button" className={startMode === 'now' ? 'is-active' : undefined} onClick={() => setStartMode('now')}>
                Start now
              </button>
              <button type="button" className={startMode === 'custom' ? 'is-active' : undefined} onClick={() => setStartMode('custom')}>
                Pick a time
              </button>
            </div>
            {startMode === 'custom' && <TextInput type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} style={{ width: 220 }} />}
          </div>
        </div>
        <div>
          <span className="field-label">End</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <Select value={endMode} onChange={(e) => setEndMode(e.target.value)} style={{ width: 220 }}>
              <option value="default">{mins} minutes after the start</option>
              <option value="60">1 hour after the start</option>
              <option value="120">2 hours after the start</option>
              <option value="today">Same day, 11:59 PM</option>
              <option value="custom">Pick a time</option>
              <option value="none">No end date</option>
            </Select>
            {endMode === 'custom' && <TextInput type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} style={{ width: 220 }} />}
          </div>
          {endIso && <Hint>Ends {new Date(endIso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</Hint>}
        </div>
      </FormSection>

      <ConfirmModal
        open={confirm}
        title={`Assign ${override ? picked.length : freeCount} QR code${(override ? picked.length : freeCount) === 1 ? '' : 's'}?`}
        message={`They open ${url.trim()} from ${startIso ? new Date(startIso).toLocaleString('en-IN') : 'now'}${endIso ? ` until ${new Date(endIso).toLocaleString('en-IN')}` : ', with no end'}.${busyCount && !override ? ` ${busyCount} busy QR codes are skipped.` : ''}`}
        confirmLabel="Assign"
        busy={busy}
        onConfirm={() => void save()}
        onCancel={() => setConfirm(false)}
      />
    </Drawer>
  )
}
