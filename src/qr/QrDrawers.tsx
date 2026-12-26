import { useEffect, useState } from 'react'
import { Copy, Download, ExternalLink, Printer } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Drawer } from '@/components/Drawer'
import { Checkbox, FormSection, Hint, Label, Select, TextArea, TextInput } from '@/components/Field'
import { ConfirmModal } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import {
  archiveQrs,
  assignQrs,
  generateQrs,
  listQrScans,
  listQrUrlHistory,
  okUrl,
  qrLink,
  qrStatus,
  releaseQrs,
  updateQr,
  updateQrAssignment,
  type QrAssignment,
  type QrCode,
  type QrScanRow,
  type QrSettings,
  type QrUrlChange,
} from './api'
import { download, downloadText, printSheet, qrPng, qrSvg } from './image'
import { STATUS_BADGE, STATUS_LABEL, fromInput, timeLeft, toInput, when } from './util'

/** the QR picture, the link under it, and its downloads (PNG / SVG, with or without the link printed) */
export function QrPreview({ link, qrId }: { link: string; qrId: string }) {
  const [src, setSrc] = useState('')
  const [withText, setWithText] = useState(true)
  useEffect(() => {
    void qrPng(link, null, 360).then(setSrc)
  }, [link])
  const caption = withText ? link.replace(/^https?:\/\//, '') : null
  return (
    <div className="qr-preview">
      {src ? <img src={src} alt={`QR ${qrId}`} /> : <div className="qr-img-wait" />}
      <div className="qr-link">
        <a href={link} target="_blank" rel="noreferrer">
          {link.replace(/^https?:\/\//, '')} <ExternalLink size={12} />
        </a>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void navigator.clipboard.writeText(link)} title="Copy the link">
          <Copy size={13} />
        </button>
      </div>
      <Checkbox id={`qr-cap-${qrId}`} checked={withText} onChange={setWithText} label="Print the link under the QR" />
      <div className="qr-dl">
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void qrPng(link, caption, 1200).then((u) => download(`${qrId}.png`, u))}>
          <Download size={13} /> PNG
        </button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void qrSvg(link, caption).then((s) => downloadText(`${qrId}.svg`, s, 'image/svg+xml'))}>
          <Download size={13} /> SVG
        </button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void printSheet([{ qr_id: qrId, link }], '3x4', withText)}>
          <Printer size={13} /> PDF / print
        </button>
      </div>
      <Hint>Print it at least 2 cm wide so every phone can scan it.</Hint>
    </div>
  )
}

/** one QR: picture and downloads; permanent: its link (+ history) and tracking copies; reusable: its assignment */
export function QrDrawer({
  qr,
  settings,
  assignments,
  onClose,
  onChanged,
  onAssign,
}: {
  qr: QrCode | null
  settings: QrSettings | null
  assignments: Map<string, QrAssignment>
  onClose: () => void
  onChanged: (msg: string) => void
  onAssign: (id: string) => void
}) {
  const tenant = useTenant()
  const { can } = useAuth()
  const [label, setLabel] = useState('')
  const [source, setSource] = useState('')
  const [batch, setBatch] = useState('')
  const [url, setUrl] = useState('')
  const [endAt, setEndAt] = useState('')
  const [copies, setCopies] = useState('')
  const [history, setHistory] = useState<QrUrlChange[]>([])
  const [scans, setScans] = useState<QrScanRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState<null | 'delete' | 'release' | 'convert'>(null)
  useEffect(() => {
    if (!qr) return
    setLabel(qr.label ?? '')
    setSource(qr.source ?? '')
    setBatch(qr.batch_name ?? '')
    setUrl(qr.destination_url ?? '')
    setEndAt(toInput(qr.ends_at))
    setCopies('')
    setError(null)
    void listQrUrlHistory({ qrCodeId: qr.id }).then(setHistory, () => setHistory([]))
    void listQrScans(tenant.id, qr.id, 20).then(setScans, () => setScans([]))
  }, [qr, tenant.id])
  if (!qr) return <Drawer open={false} onClose={onClose} title="">{null}</Drawer>
  const link = qrLink(settings, qr.qr_id)
  const st = qrStatus(qr, assignments)
  const a = qr.assignment_id ? assignments.get(qr.assignment_id) : undefined
  const edit = can('qr_codes', 'edit')

  async function run(f: () => Promise<unknown>, msg: string) {
    setBusy(true)
    setError(null)
    try {
      await f()
      onChanged(msg)
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
    setAsk(null)
  }
  function save() {
    if (qr!.qr_type === 'permanent' && url.trim() && !okUrl(url)) return setError('The link must start with http:// or https://')
    void run(
      () =>
        updateQr(qr!.id, {
          label,
          source,
          batch_name: batch,
          ...(qr!.qr_type === 'permanent' ? { destination_url: url.trim(), ends_at: fromInput(endAt) ?? '' } : {}),
        }),
      `${qr!.qr_id} saved.`,
    )
  }
  const sources = copies
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)

  return (
    <Drawer
      open={!!qr}
      onClose={onClose}
      title={`QR ${qr.qr_id}`}
      footer={
        <>
          {can('qr_codes', 'delete') && (
            <button type="button" className="btn btn-ghost" style={{ marginRight: 'auto', color: 'var(--danger)' }} onClick={() => setAsk('delete')}>
              Delete
            </button>
          )}
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Close
          </button>
          {edit && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
              Save
            </button>
          )}
        </>
      }
    >
      {error && <div className="alert alert-error">{error}</div>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span className={`badge ${STATUS_BADGE[st]}`}>{STATUS_LABEL[st]}</span>
        <span className="muted small">
          {qr.scan_count.toLocaleString('en-IN')} scan{qr.scan_count === 1 ? '' : 's'}
          {qr.last_scanned_at ? ` · last ${when(qr.last_scanned_at)}` : ''}
        </span>
      </div>
      <QrPreview link={link} qrId={qr.qr_id} />

      {qr.qr_type === 'permanent' ? (
        <FormSection title="Where it goes" description="Change it any time: the printed QR stays the same.">
          <div>
            <Label htmlFor="qd-url">Destination link</Label>
            <TextInput id="qd-url" placeholder="https://…" value={url} disabled={!edit} onChange={(e) => setUrl(e.target.value)} />
            {qr.destination_url ? (
              <Hint>
                Live now:{' '}
                <a href={qr.destination_url} target="_blank" rel="noreferrer">
                  {qr.destination_url}
                </a>
              </Hint>
            ) : (
              <Hint>No link yet: scans show the "not active" page.</Hint>
            )}
          </div>
          <div>
            <Label htmlFor="qd-end">Stops working at (optional)</Label>
            <TextInput id="qd-end" type="datetime-local" value={endAt} disabled={!edit} onChange={(e) => setEndAt(e.target.value)} style={{ width: 240 }} />
          </div>
          {history.length > 0 && (
            <div>
              <span className="field-label">Link changes</span>
              <ul className="qr-hist">
                {history.map((h) => (
                  <li key={h.id}>
                    <span className="muted small">{when(h.changed_at)}</span> {h.old_url ?? '—'} → <b>{h.new_url ?? '—'}</b>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </FormSection>
      ) : (
        <FormSection title="Assignment">
          {a && st !== 'free' ? (
            <div className="check-box">
              <div>
                <b>{a.name || 'Assignment'}</b> · <span className={`badge ${STATUS_BADGE[st]}`}>{STATUS_LABEL[st]}</span>
              </div>
              <div className="small">
                <a href={a.destination_url} target="_blank" rel="noreferrer">
                  {a.destination_url}
                </a>
              </div>
              <div className="muted small">
                {when(a.starts_at)} → {a.ends_at ? when(a.ends_at) : 'no end'} · {timeLeft(a, Date.now())}
              </div>
              {edit && (
                <div>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setAsk('release')}>
                    Release this QR now
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="muted small">Free: scans show the "not active" page until it gets a link.</div>
          )}
          {edit && (
            <div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onAssign(qr.id)}>
                Assign a link
              </button>
            </div>
          )}
        </FormSection>
      )}

      <FormSection title="Details">
        <div className="form-grid">
          <div>
            <Label htmlFor="qd-label">Label</Label>
            <TextInput id="qd-label" value={label} disabled={!edit} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="qd-source">Source</Label>
            <TextInput id="qd-source" placeholder="e.g. College A" value={source} disabled={!edit} onChange={(e) => setSource(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="qd-batch">Batch</Label>
            <TextInput id="qd-batch" value={batch} disabled={!edit} onChange={(e) => setBatch(e.target.value)} />
          </div>
        </div>
        {edit && (
          <div>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAsk('convert')}>
              Make it {qr.qr_type === 'permanent' ? 'reusable' : 'permanent'}
            </button>
          </div>
        )}
      </FormSection>

      {qr.qr_type === 'permanent' && can('qr_codes', 'add') && (
        <FormSection title="Tracking copies" description="More permanent QR codes with the same link, one per source (e.g. College A, Branch 2), so each counts its own scans.">
          <TextArea rows={3} placeholder={'College A\nCollege B\nBranch 2'} value={copies} onChange={(e) => setCopies(e.target.value)} />
          <div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={!sources.length || busy}
              onClick={() =>
                void run(
                  () => generateQrs(tenant.id, { count: sources.length, type: 'permanent', sources, label: qr.label ?? undefined, destination: qr.destination_url ?? undefined, batch: qr.batch_name ?? undefined }),
                  `${sources.length} tracking cop${sources.length === 1 ? 'y' : 'ies'} made.`,
                )
              }
            >
              Make {sources.length || ''} cop{sources.length === 1 ? 'y' : 'ies'}
            </button>
          </div>
        </FormSection>
      )}

      {scans.length > 0 && (
        <FormSection title="Last scans">
          <ul className="qr-hist">
            {scans.map((s) => (
              <li key={s.id}>
                <span className="muted small">{when(s.scanned_at)}</span> {s.was_active ? `→ ${s.destination_at_scan}` : <span className="muted">not active</span>}
              </li>
            ))}
          </ul>
        </FormSection>
      )}

      <ConfirmModal
        open={ask === 'delete'}
        danger
        title={`Delete ${qr.qr_id}?`}
        message="It stops working (scans show the not-active page) and leaves the list. Its scans are kept."
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void run(() => archiveQrs(tenant.id, [qr.id]), `${qr.qr_id} deleted.`)}
        onCancel={() => setAsk(null)}
      />
      <ConfirmModal
        open={ask === 'release'}
        title={`Release ${qr.qr_id} now?`}
        message="It leaves its assignment and is free at once."
        confirmLabel="Release"
        busy={busy}
        onConfirm={() => void run(() => releaseQrs(tenant.id, { ids: [qr.id] }), `${qr.qr_id} released.`)}
        onCancel={() => setAsk(null)}
      />
      <ConfirmModal
        open={ask === 'convert'}
        title={`Make ${qr.qr_id} ${qr.qr_type === 'permanent' ? 'reusable' : 'permanent'}?`}
        message={
          qr.qr_type === 'permanent'
            ? 'Its own link is removed: it is free until an assignment gives it one.'
            : 'It leaves its assignment (if any) and gets its own link: set it after this.'
        }
        confirmLabel="Change"
        busy={busy}
        onConfirm={() => void run(() => updateQr(qr.id, { qr_type: qr.qr_type === 'permanent' ? 'reusable' : 'permanent' }), `${qr.qr_id} changed.`)}
        onCancel={() => setAsk(null)}
      />
    </Drawer>
  )
}

/** new QR codes: one permanent QR (with its link and optional tracking copies) or a batch of blank reusable ones */
export function NewQrDrawer({
  kind,
  settings,
  onClose,
  onDone,
}: {
  kind: 'permanent' | 'reusable' | null
  settings: QrSettings | null
  onClose: () => void
  onDone: (msg: string, ids: string[]) => void
}) {
  const tenant = useTenant()
  const [count, setCount] = useState('50')
  const [batch, setBatch] = useState('')
  const [label, setLabel] = useState('')
  const [url, setUrl] = useState('')
  const [sources, setSources] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setError(null)
  }, [kind])
  const srcs = sources
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
  const n = kind === 'permanent' ? Math.max(1, srcs.length) : Number(count) || 0
  const first = `${(settings?.id_prefix ?? 'A').toUpperCase()}${String(settings?.next_number ?? 1).padStart(4, '0')}`
  const last = `${(settings?.id_prefix ?? 'A').toUpperCase()}${String((settings?.next_number ?? 1) + Math.max(n, 1) - 1).padStart(4, '0')}`

  async function save() {
    if (kind === 'permanent' && url.trim() && !okUrl(url)) return setError('The link must start with http:// or https://')
    if (n < 1 || n > 2000) return setError('Make 1 to 2,000 QR codes at a time.')
    setBusy(true)
    setError(null)
    try {
      const r = await generateQrs(tenant.id, {
        count: n,
        type: kind!,
        batch,
        label,
        destination: kind === 'permanent' ? url.trim() : undefined,
        sources: kind === 'permanent' && srcs.length ? srcs : undefined,
      })
      onDone(`${r.made} QR code${r.made === 1 ? '' : 's'} made: ${r.from}${r.made > 1 ? ` – ${r.to}` : ''}.`, r.ids)
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }
  return (
    <Drawer
      open={!!kind}
      onClose={onClose}
      title={kind === 'permanent' ? 'New permanent QR' : 'Generate reusable QR codes'}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>
            {kind === 'permanent' ? 'Create' : `Generate ${n || ''}`}
          </button>
        </>
      }
    >
      {error && <div className="alert alert-error">{error}</div>}
      {kind === 'permanent' ? (
        <FormSection description="For brochures, flyers and banners: printed once, its link can be changed any time.">
          <div>
            <Label htmlFor="nq-label">Label</Label>
            <TextInput id="nq-label" placeholder="e.g. Admission brochure 2027" value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="nq-url">Destination link</Label>
            <TextInput id="nq-url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
            <Hint>Can be left empty and set later.</Hint>
          </div>
          <div>
            <Label htmlFor="nq-src">Sources (optional, one per line)</Label>
            <TextArea id="nq-src" rows={3} placeholder={'College A\nCollege B'} value={sources} onChange={(e) => setSources(e.target.value)} />
            <Hint>One QR per source, all with this link, each counting its own scans. Empty: one QR.</Hint>
          </div>
          <div>
            <Label htmlFor="nq-batch">Batch</Label>
            <TextInput id="nq-batch" value={batch} onChange={(e) => setBatch(e.target.value)} />
          </div>
        </FormSection>
      ) : (
        <FormSection description="Blank QR codes for event tables, guests and slots: free until you assign a link for a time window.">
          <div className="form-grid">
            <div>
              <Label htmlFor="nq-count" required>
                How many
              </Label>
              <TextInput id="nq-count" type="number" min={1} max={2000} value={count} onChange={(e) => setCount(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="nq-batch2">Batch name</Label>
              <TextInput id="nq-batch2" placeholder="e.g. Event tables Jan" value={batch} onChange={(e) => setBatch(e.target.value)} />
            </div>
          </div>
          <div>
            <Label htmlFor="nq-label2">Label</Label>
            <TextInput id="nq-label2" value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
        </FormSection>
      )}
      <div className="alert alert-info">
        Numbers: <b>{first}</b>
        {n > 1 ? (
          <>
            {' '}
            to <b>{last}</b>
          </>
        ) : null}{' '}
        · link {qrLink(settings, first).replace(/^https?:\/\//, '')}
      </div>
    </Drawer>
  )
}

/** one assignment: its link and window (all its QRs at once), extend, release, remove some QRs, duplicate */
export function AssignmentDrawer({
  a,
  codes,
  onClose,
  onChanged,
  onDuplicate,
}: {
  a: QrAssignment | null
  codes: QrCode[]
  onClose: () => void
  onChanged: (msg: string) => void
  onDuplicate: (a: QrAssignment) => void
}) {
  const tenant = useTenant()
  const { can } = useAuth()
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [remove, setRemove] = useState<string[]>([])
  const [history, setHistory] = useState<QrUrlChange[]>([])
  const [ask, setAsk] = useState<null | 'release' | 'remove'>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!a) return
    setName(a.name ?? '')
    setUrl(a.destination_url)
    setStart(toInput(a.starts_at))
    setEnd(toInput(a.ends_at))
    setRemove([])
    setError(null)
    void listQrUrlHistory({ assignmentId: a.id }).then(setHistory, () => setHistory([]))
  }, [a])
  if (!a) return <Drawer open={false} onClose={onClose} title="">{null}</Drawer>
  const mine = codes.filter((c) => c.assignment_id === a.id)
  const live = a.status === 'scheduled' || a.status === 'active'
  const edit = can('qr_codes', 'edit') && live

  async function run(f: () => Promise<unknown>, msg: string) {
    setBusy(true)
    setError(null)
    try {
      await f()
      onChanged(msg)
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
    setAsk(null)
  }
  const extend = (mins: number) => {
    const base = a.ends_at ? Math.max(Date.parse(a.ends_at), Date.now()) : Date.now()
    void run(() => updateQrAssignment(a.id, { ends_at: new Date(base + mins * 60000).toISOString() }), 'Extended.')
  }
  return (
    <Drawer
      open={!!a}
      onClose={onClose}
      title={a.name || 'Assignment'}
      footer={
        <>
          {can('qr_codes', 'edit') && (
            <button type="button" className="btn btn-outline" style={{ marginRight: 'auto' }} onClick={() => onDuplicate(a)}>
              Duplicate
            </button>
          )}
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Close
          </button>
          {edit && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => {
                if (!okUrl(url)) return setError('The link must start with http:// or https://')
                void run(() => updateQrAssignment(a.id, { name, destination_url: url.trim(), starts_at: fromInput(start) ?? '', ends_at: fromInput(end) ?? '' }), 'Assignment saved: all its QR codes use it now.')
              }}
            >
              Save
            </button>
          )}
        </>
      }
    >
      {error && <div className="alert alert-error">{error}</div>}
      {!live && <div className="alert alert-info">This assignment is {a.status} ({when(a.finished_at)}). Its QR codes are free again.</div>}
      <FormSection title="Link and time" description="A change here applies to all its QR codes at once.">
        <div>
          <Label htmlFor="as-name">Name</Label>
          <TextInput id="as-name" value={name} disabled={!edit} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="as-url">Destination link</Label>
          <TextInput id="as-url" value={url} disabled={!edit} onChange={(e) => setUrl(e.target.value)} />
        </div>
        <div className="form-grid">
          <div>
            <Label htmlFor="as-start">Start</Label>
            <TextInput id="as-start" type="datetime-local" value={start} disabled={!edit} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="as-end">End (empty = no end)</Label>
            <TextInput id="as-end" type="datetime-local" value={end} disabled={!edit} onChange={(e) => setEnd(e.target.value)} />
          </div>
        </div>
        {edit && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => extend(30)}>
              +30 min
            </button>
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => extend(60)}>
              +1 hour
            </button>
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => extend(1440)}>
              +1 day
            </button>
            <button type="button" className="btn btn-outline btn-sm" style={{ color: 'var(--danger)' }} onClick={() => setAsk('release')}>
              Release now
            </button>
          </div>
        )}
        {history.length > 0 && (
          <ul className="qr-hist">
            {history.map((h) => (
              <li key={h.id}>
                <span className="muted small">{when(h.changed_at)}</span> {h.old_url} → <b>{h.new_url}</b>
              </li>
            ))}
          </ul>
        )}
      </FormSection>
      <FormSection title={`QR codes (${mine.length})`}>
        {mine.length ? (
          <>
            <div className="check-list">
              {mine.map((c) => (
                <label key={c.id} className="check-inline">
                  {edit && <input type="checkbox" checked={remove.includes(c.id)} onChange={(e) => setRemove((r) => (e.target.checked ? [...r, c.id] : r.filter((x) => x !== c.id)))} />}
                  {c.qr_id}
                </label>
              ))}
            </div>
            {edit && remove.length > 0 && (
              <div>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setAsk('remove')}>
                  Remove {remove.length} from this assignment
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="muted small">No QR code in it now.</div>
        )}
      </FormSection>
      <ConfirmModal
        open={ask === 'release'}
        title="Release this assignment now?"
        message={`Its ${mine.length} QR codes become free at once and show the not-active page.`}
        confirmLabel="Release"
        busy={busy}
        onConfirm={() => void run(() => releaseQrs(tenant.id, { assignment: a.id }), 'Released.')}
        onCancel={() => setAsk(null)}
      />
      <ConfirmModal
        open={ask === 'remove'}
        title={`Remove ${remove.length} QR code${remove.length === 1 ? '' : 's'}?`}
        message="They leave this assignment and are free at once."
        confirmLabel="Remove"
        busy={busy}
        onConfirm={() => void run(() => releaseQrs(tenant.id, { ids: remove }), `${remove.length} removed.`)}
        onCancel={() => setAsk(null)}
      />
    </Drawer>
  )
}

/** CSV / paste: qr_id, link, start, end (one row per QR); rows with the same link and window become one assignment */
export function CsvAssignDrawer({
  open,
  codes,
  onClose,
  onDone,
}: {
  open: boolean
  codes: QrCode[]
  onClose: () => void
  onDone: (msg: string) => void
}) {
  const tenant = useTenant()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const byQr = new Map(codes.map((c) => [c.qr_id.toUpperCase(), c]))
  const rows = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.split(/[,\t]/).map((x) => x.trim()))
    .filter((p) => !/^qr/i.test(p[0] ?? '') || byQr.has((p[0] ?? '').toUpperCase()))
    .map((p) => {
      const c = byQr.get((p[0] ?? '').toUpperCase())
      const s = p[2] ? new Date(p[2]) : null
      const e = p[3] ? new Date(p[3]) : null
      const problem = !c
        ? 'No such QR'
        : c.qr_type !== 'reusable'
          ? 'Permanent QR'
          : !okUrl(p[1] ?? '')
            ? 'Bad link'
            : (s && isNaN(s.getTime())) || (e && isNaN(e.getTime()))
              ? 'Bad date'
              : null
      return { qr: p[0], id: c?.id, url: p[1] ?? '', starts: s && !isNaN(s.getTime()) ? s.toISOString() : null, ends: e && !isNaN(e.getTime()) ? e.toISOString() : null, problem }
    })
  const good = rows.filter((r) => !r.problem)
  async function apply() {
    setBusy(true)
    setError(null)
    const groups = new Map<string, typeof good>()
    for (const r of good) {
      const k = `${r.url}|${r.starts}|${r.ends}`
      groups.set(k, [...(groups.get(k) ?? []), r])
    }
    let n = 0
    try {
      for (const g of groups.values()) {
        const r = await assignQrs(tenant.id, { ids: g.map((x) => x.id!), url: g[0].url, starts: g[0].starts, ends: g[0].ends, name: 'CSV assign' })
        n += r.assigned
      }
      onDone(`${n} QR code${n === 1 ? '' : 's'} assigned from the list (${groups.size} assignment${groups.size === 1 ? '' : 's'}).`)
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Assign from a list (CSV)"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!good.length || busy} onClick={() => void apply()}>
            Assign {good.length || ''}
          </button>
        </>
      }
    >
      {error && <div className="alert alert-error">{error}</div>}
      <FormSection description="Paste rows: qr_id, link, start, end (start / end like 2027-01-10 14:00; empty start = now, empty end = no end). Busy QR codes are skipped.">
        <TextArea rows={8} placeholder={'A0001, https://example.com/a, 2027-01-10 14:00, 2027-01-10 16:00\nA0002, https://example.com/b'} value={text} onChange={(e) => setText(e.target.value)} />
        <label className="btn btn-outline btn-sm" style={{ width: 'fit-content' }}>
          Load a CSV file
          <input type="file" accept=".csv,text/csv" hidden onChange={(e) => void e.target.files?.[0]?.text().then(setText)} />
        </label>
      </FormSection>
      {rows.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>QR</th>
                <th>Link</th>
                <th>Start</th>
                <th>End</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 200).map((r, i) => (
                <tr key={i}>
                  <td>{r.qr}</td>
                  <td className="small">{r.url}</td>
                  <td className="small nowrap">{r.starts ? when(r.starts) : 'now'}</td>
                  <td className="small nowrap">{r.ends ? when(r.ends) : 'no end'}</td>
                  <td>{r.problem ? <span className="badge badge-danger">{r.problem}</span> : <span className="badge badge-success">OK</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 200 && <Hint>Showing the first 200 of {rows.length} rows.</Hint>}
    </Drawer>
  )
}

export function PrintDrawer({
  items,
  onClose,
}: {
  items: { qr_id: string; link: string }[] | null
  onClose: () => void
}) {
  const [grid, setGrid] = useState<'3x4' | '4x6' | '5x8'>('4x6')
  const [withLink, setWithLink] = useState(true)
  const [error, setError] = useState<string | null>(null)
  return (
    <Drawer
      open={!!items}
      onClose={onClose}
      title="Print sheet (A4)"
      width={480}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void printSheet(items ?? [], grid, withLink).then(onClose, (e: Error) => setError(e.message))}>
            <Printer size={15} /> Open print sheet
          </button>
        </>
      }
    >
      {error && <div className="alert alert-error">{error}</div>}
      <FormSection description={`${(items ?? []).length} QR codes on A4 pages with cut lines and the QR number under each. In the print window pick "Save as PDF" to get the PDF.`}>
        <div>
          <Label htmlFor="pr-grid">Grid per page</Label>
          <Select id="pr-grid" value={grid} onChange={(e) => setGrid(e.target.value as '3x4' | '4x6' | '5x8')}>
            <option value="3x4">3 × 4 (12 big, about 6 cm)</option>
            <option value="4x6">4 × 6 (24, about 4 cm)</option>
            <option value="5x8">5 × 8 (40 small, about 3 cm)</option>
          </Select>
        </div>
        <Checkbox id="pr-link" checked={withLink} onChange={setWithLink} label="Print the link under each QR" />
      </FormSection>
    </Drawer>
  )
}
