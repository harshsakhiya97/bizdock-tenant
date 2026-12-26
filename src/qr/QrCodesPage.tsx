import { useCallback, useEffect, useMemo, useState } from 'react'
import { FileUp, Plus, Printer, QrCode as QrIcon, Send, Trash2, Unlink } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { FormSection, Hint, Label, Select, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { ConfirmModal, Empty, PageHead, Paged, SearchInput, StatCard, Tabs } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import { Activity, BarChart3 } from 'lucide-react'
import {
  archiveQrs,
  getQrSettings,
  listQrAssignments,
  listQrCodes,
  listQrScans,
  qrBase,
  qrLink,
  qrScanStats,
  qrStatus,
  releaseQrs,
  saveQrSettings,
  type QrAssignment,
  type QrCode,
  type QrScanRow,
  type QrSettings,
  type QrStats,
  type QrStatus,
} from './api'
import { AssignDrawer } from './AssignDrawer'
import { downloadText } from './image'
import { AssignmentDrawer, CsvAssignDrawer, NewQrDrawer, PrintDrawer, QrDrawer } from './QrDrawers'
import { STATUS_BADGE, STATUS_DOT, STATUS_LABEL, timeLeft, when } from './util'

const TABS = ['QR codes', 'Assignments', 'Scans', 'Settings']

/**
 * QR Codes (Utility): dynamic QR codes. Each prints a permanent link <app>/q/<id>; permanent ones keep their own (changeable)
 * destination, reusable ones get a destination for a time window by an assignment and are free again after it.
 */
export function QrCodesPage() {
  const tenant = useTenant()
  const { can } = useAuth()
  const [tab, setTab] = useState(TABS[0])
  const [settings, setSettings] = useState<QrSettings | null>(null)
  const [codes, setCodes] = useState<QrCode[] | null>(null)
  const [assigns, setAssigns] = useState<QrAssignment[]>([])
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})
  const [now, setNow] = useState(Date.now())
  // drawers
  const [openQr, setOpenQr] = useState<string | null>(null)
  const [newKind, setNewKind] = useState<'permanent' | 'reusable' | null>(null)
  const [assign, setAssign] = useState<{ ids: string[]; preset?: { url?: string; name?: string; starts?: string | null; ends?: string | null } } | null>(null)
  const [openAssign, setOpenAssign] = useState<string | null>(null)
  const [csv, setCsv] = useState(false)
  const [print, setPrint] = useState<{ qr_id: string; link: string }[] | null>(null)
  const [ask, setAsk] = useState<null | 'delete' | 'release'>(null)
  const [busy, setBusy] = useState(false)
  // list filters + ticks
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [status, setStatus] = useState('')
  const [batch, setBatch] = useState('')
  const [source, setSource] = useState('')
  const [assignF, setAssignF] = useState('')
  const [ticked, setTicked] = useState<string[]>([])

  const load = useCallback(() => {
    void getQrSettings(tenant.id).then(setSettings, (e: Error) => setNotice({ error: e.message }))
    void listQrCodes(tenant.id).then(setCodes, (e: Error) => setNotice({ error: e.message }))
    void listQrAssignments(tenant.id).then(setAssigns, () => setAssigns([]))
  }, [tenant.id])
  useEffect(load, [load])
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(t)
  }, [])
  const byId = useMemo(() => new Map(assigns.map((a) => [a.id, a])), [assigns])
  const done = (msg: string) => {
    setNotice({ ok: msg })
    setAssign(null)
    setCsv(false)
    setNewKind(null)
    setOpenAssign(null)
    load()
  }

  const all = codes ?? []
  const statusOf = (c: QrCode): QrStatus => qrStatus(c, byId, now)
  const batches = useMemo(() => [...new Set(all.map((c) => c.batch_name).filter(Boolean) as string[])].sort(), [all])
  const sources = useMemo(() => [...new Set(all.map((c) => c.source).filter(Boolean) as string[])].sort(), [all])
  const liveAssigns = assigns.filter((a) => a.status === 'scheduled' || a.status === 'active')
  const rows = all.filter((c) => {
    if (type && c.qr_type !== type) return false
    if (status && statusOf(c) !== status) return false
    if (batch && c.batch_name !== batch) return false
    if (source && c.source !== source) return false
    if (assignF && c.assignment_id !== assignF) return false
    if (q) {
      const a = c.assignment_id ? byId.get(c.assignment_id) : undefined
      const hay = [c.qr_id, c.label, c.source, c.batch_name, c.destination_url, a?.destination_url, a?.name].join(' ').toLowerCase()
      if (!hay.includes(q.toLowerCase())) return false
    }
    return true
  })
  const counts = { free: 0, scheduled: 0, active: 0, permanent: 0 } as Record<QrStatus, number>
  for (const c of all) counts[statusOf(c)]++
  const tickedRows = all.filter((c) => ticked.includes(c.id))

  async function bulk(kind: 'delete' | 'release') {
    setBusy(true)
    try {
      const n = kind === 'delete' ? await archiveQrs(tenant.id, ticked) : await releaseQrs(tenant.id, { ids: ticked })
      setTicked([])
      done(`${n} QR code${n === 1 ? '' : 's'} ${kind === 'delete' ? 'deleted' : 'released'}.`)
    } catch (e) {
      setNotice({ error: (e as Error).message })
    }
    setBusy(false)
    setAsk(null)
  }
  const dest = (c: QrCode) => {
    if (c.qr_type === 'permanent') return c.destination_url
    const a = c.assignment_id ? byId.get(c.assignment_id) : undefined
    return statusOf(c) === 'free' ? null : a?.destination_url
  }

  return (
    <>
      <PageHead
        title="QR Codes"
        subtitle={`Each QR prints a link that never changes (${qrBase(settings).replace(/^https?:\/\//, '')}/q/…); you change where it goes.`}
        actions={
          can('qr_codes', 'add') && (
            <>
              <button type="button" className="btn btn-outline" onClick={() => setNewKind('reusable')}>
                <Plus size={16} /> Generate reusable
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setNewKind('permanent')}>
                <Plus size={16} /> New permanent QR
              </button>
            </>
          )
        }
      />
      {notice.error && <div className="alert alert-error">{notice.error}</div>}
      <Flash msg={notice.ok} dep={notice} ms={5000} />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />

      {tab === 'QR codes' && (
        <>
          <div className="stat-grid" style={{ margin: '12px 0' }}>
            <StatCard icon={QrIcon} value={all.length.toLocaleString('en-IN')} label="QR codes" tone="brand" />
            <StatCard icon={QrIcon} value={counts.free} label="🟢 Free" tone="success" onClick={() => setStatus('free')} />
            <StatCard icon={QrIcon} value={counts.scheduled} label="🟡 Scheduled" tone="warning" onClick={() => setStatus('scheduled')} />
            <StatCard icon={QrIcon} value={counts.active} label="🔴 Active" tone="danger" onClick={() => setStatus('active')} />
            <StatCard icon={QrIcon} value={counts.permanent} label="🔵 Permanent" tone="info" onClick={() => setStatus('permanent')} />
          </div>
          <div className="panel">
            <div className="panel-filters" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: 12, alignItems: 'center' }}>
              <SearchInput placeholder="QR, label, source, link" value={q} onChange={setQ} />
              <Select className="filter-select" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">All types</option>
                <option value="permanent">Permanent</option>
                <option value="reusable">Reusable</option>
              </Select>
              <Select className="filter-select" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">Any status</option>
                <option value="free">Free</option>
                <option value="scheduled">Scheduled</option>
                <option value="active">Active</option>
                <option value="permanent">Permanent</option>
              </Select>
              {batches.length > 0 && (
                <Select className="filter-select" value={batch} onChange={(e) => setBatch(e.target.value)}>
                  <option value="">All batches</option>
                  {batches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </Select>
              )}
              {sources.length > 0 && (
                <Select className="filter-select" value={source} onChange={(e) => setSource(e.target.value)}>
                  <option value="">All sources</option>
                  {sources.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </Select>
              )}
              {liveAssigns.length > 0 && (
                <Select className="filter-select" value={assignF} onChange={(e) => setAssignF(e.target.value)}>
                  <option value="">Any assignment</option>
                  {liveAssigns.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name || a.destination_url}
                    </option>
                  ))}
                </Select>
              )}
              <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                {can('qr_codes', 'edit') && (
                  <>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setCsv(true)}>
                      <FileUp size={14} /> CSV assign
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setAssign({ ids: ticked })}>
                      <Send size={14} /> Assign a link
                    </button>
                  </>
                )}
              </span>
            </div>
            {ticked.length > 0 && (
              <div className="bulk-bar">
                <b>{ticked.length} ticked</b>
                {can('qr_codes', 'edit') && (
                  <>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setAssign({ ids: ticked })}>
                      <Send size={14} /> Assign
                    </button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setAsk('release')}>
                      <Unlink size={14} /> Release
                    </button>
                  </>
                )}
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setPrint(tickedRows.map((c) => ({ qr_id: c.qr_id, link: qrLink(settings, c.qr_id) })))}>
                  <Printer size={14} /> Print sheet
                </button>
                {can('qr_codes', 'delete') && (
                  <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} onClick={() => setAsk('delete')}>
                    <Trash2 size={14} /> Delete
                  </button>
                )}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTicked([])}>
                  Clear
                </button>
              </div>
            )}
            {!codes ? (
              <div className="empty">Loading…</div>
            ) : !rows.length ? (
              <Empty icon={QrIcon}>{all.length ? 'No QR code matches these filters.' : 'No QR codes yet: make a permanent QR, or generate reusable ones.'}</Empty>
            ) : (
              <Paged rows={rows} reset={[q, type, status, batch, source, assignF]}>
                {(page) => (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th style={{ width: 32 }}>
                            <input
                              type="checkbox"
                              aria-label="Tick this page"
                              checked={page.every((c) => ticked.includes(c.id))}
                              onChange={(e) => setTicked((t) => (e.target.checked ? [...new Set([...t, ...page.map((c) => c.id)])] : t.filter((x) => !page.some((c) => c.id === x))))}
                            />
                          </th>
                          <th>QR</th>
                          <th>Type</th>
                          <th>Label / source</th>
                          <th>Status</th>
                          <th>Goes to</th>
                          <th>Window</th>
                          <th style={{ textAlign: 'right' }}>Scans</th>
                        </tr>
                      </thead>
                      <tbody>
                        {page.map((c) => {
                          const st = statusOf(c)
                          const a = c.assignment_id ? byId.get(c.assignment_id) : undefined
                          const d = dest(c)
                          return (
                            <tr key={c.id} className="is-clickable" onClick={() => setOpenQr(c.id)}>
                              <td onClick={(e) => e.stopPropagation()}>
                                <input type="checkbox" aria-label={`Tick ${c.qr_id}`} checked={ticked.includes(c.id)} onChange={(e) => setTicked((t) => (e.target.checked ? [...t, c.id] : t.filter((x) => x !== c.id)))} />
                              </td>
                              <td className="nowrap">
                                <b>{c.qr_id}</b>
                              </td>
                              <td>{c.qr_type === 'permanent' ? 'Permanent' : 'Reusable'}</td>
                              <td>
                                {c.label || <span className="muted">—</span>}
                                {(c.source || c.batch_name) && <div className="muted small">{[c.source, c.batch_name].filter(Boolean).join(' · ')}</div>}
                              </td>
                              <td className="nowrap">
                                <span className={`badge ${STATUS_BADGE[st]}`}>
                                  {STATUS_DOT[st]} {STATUS_LABEL[st]}
                                </span>
                              </td>
                              <td>{d ? <span className="qr-dest small" title={d}>{d}</span> : <span className="muted small">—</span>}</td>
                              <td className="nowrap small">
                                {st === 'scheduled' || st === 'active' ? (
                                  <>
                                    {when(a?.starts_at)} → {a?.ends_at ? when(a.ends_at) : 'no end'}
                                    <div className="muted">{timeLeft(a, now)}</div>
                                  </>
                                ) : c.qr_type === 'permanent' && c.ends_at ? (
                                  `till ${when(c.ends_at)}`
                                ) : (
                                  <span className="muted">—</span>
                                )}
                              </td>
                              <td style={{ textAlign: 'right' }}>{c.scan_count.toLocaleString('en-IN')}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Paged>
            )}
            {rows.length > 0 && ticked.length < rows.length && (
              <div style={{ padding: '8px 16px' }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTicked(rows.map((c) => c.id))}>
                  Tick all {rows.length.toLocaleString('en-IN')} matching
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {tab === 'Assignments' && <AssignmentsTab assigns={assigns} codes={all} now={now} onOpen={setOpenAssign} />}
      {tab === 'Scans' && <ScansTab />}
      {tab === 'Settings' && (
        <SettingsTab
          settings={settings}
          canEdit={can('qr_codes', 'edit')}
          onSaved={(s) => {
            setSettings(s)
            setNotice({ ok: 'Settings saved.' })
          }}
        />
      )}

      <QrDrawer
        qr={all.find((c) => c.id === openQr) ?? null}
        settings={settings}
        assignments={byId}
        onClose={() => setOpenQr(null)}
        onChanged={(m) => {
          setNotice({ ok: m })
          load()
        }}
        onAssign={(id) => {
          setOpenQr(null)
          setAssign({ ids: [id] })
        }}
      />
      <NewQrDrawer
        kind={newKind}
        settings={settings}
        onClose={() => setNewKind(null)}
        onDone={(m, ids) => {
          done(m)
          setTicked(ids)
          setTab('QR codes')
        }}
      />
      {assign && (
        <AssignDrawer
          open
          onClose={() => setAssign(null)}
          onDone={(m) => {
            setTicked([])
            done(m)
          }}
          codes={all}
          assignments={byId}
          settings={settings}
          ticked={assign.ids}
          preset={assign.preset}
        />
      )}
      <AssignmentDrawer
        a={assigns.find((a) => a.id === openAssign) ?? null}
        codes={all}
        onClose={() => setOpenAssign(null)}
        onChanged={done}
        onDuplicate={(a) => {
          setOpenAssign(null)
          const len = a.ends_at ? Date.parse(a.ends_at) - Date.parse(a.starts_at) : null
          setAssign({ ids: [], preset: { url: a.destination_url, name: a.name ? `${a.name} (copy)` : '', starts: null, ends: len ? new Date(Date.now() + len).toISOString() : null } })
        }}
      />
      <CsvAssignDrawer open={csv} codes={all} onClose={() => setCsv(false)} onDone={done} />
      <PrintDrawer items={print} onClose={() => setPrint(null)} />
      <ConfirmModal
        open={ask === 'delete'}
        danger
        title={`Delete ${ticked.length} QR code${ticked.length === 1 ? '' : 's'}?`}
        message="They stop working (scans show the not-active page) and leave the list. Their scans are kept."
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void bulk('delete')}
        onCancel={() => setAsk(null)}
      />
      <ConfirmModal
        open={ask === 'release'}
        title={`Release ${ticked.length} QR code${ticked.length === 1 ? '' : 's'}?`}
        message="They leave their assignments and are free at once."
        confirmLabel="Release"
        busy={busy}
        onConfirm={() => void bulk('release')}
        onCancel={() => setAsk(null)}
      />
    </>
  )
}

function AssignmentsTab({ assigns, codes, now, onOpen }: { assigns: QrAssignment[]; codes: QrCode[]; now: number; onOpen: (id: string) => void }) {
  const [show, setShow] = useState('live')
  const count = useMemo(() => {
    const m = new Map<string, number>()
    for (const c of codes) if (c.assignment_id) m.set(c.assignment_id, (m.get(c.assignment_id) ?? 0) + 1)
    return m
  }, [codes])
  const rows = assigns.filter((a) => (show === 'live' ? a.status === 'scheduled' || a.status === 'active' : show === 'all' ? true : a.status === show))
  const badge = { scheduled: 'badge-warning', active: 'badge-danger', ended: 'badge-muted', released: 'badge-muted' } as const
  return (
    <div className="panel" style={{ marginTop: 12 }}>
      <div style={{ padding: 12 }}>
        <Select className="filter-select" value={show} onChange={(e) => setShow(e.target.value)}>
          <option value="live">Scheduled + active</option>
          <option value="scheduled">Scheduled</option>
          <option value="active">Active</option>
          <option value="ended">Ended</option>
          <option value="released">Released</option>
          <option value="all">All</option>
        </Select>
      </div>
      {!rows.length ? (
        <Empty icon={Send}>No assignments here.</Empty>
      ) : (
        <Paged rows={rows} reset={show}>
          {(page) => (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Goes to</th>
                    <th>Window</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>QR codes</th>
                  </tr>
                </thead>
                <tbody>
                  {page.map((a) => (
                    <tr key={a.id} className="is-clickable" onClick={() => onOpen(a.id)}>
                      <td>
                        <b>{a.name || 'Assignment'}</b>
                        <div className="muted small">made {when(a.created_at)}</div>
                      </td>
                      <td>
                        <span className="qr-dest small" title={a.destination_url}>
                          {a.destination_url}
                        </span>
                      </td>
                      <td className="nowrap small">
                        {when(a.starts_at)} → {a.ends_at ? when(a.ends_at) : 'no end'}
                        {(a.status === 'scheduled' || a.status === 'active') && <div className="muted">{timeLeft(a, now)}</div>}
                      </td>
                      <td>
                        <span className={`badge ${badge[a.status]}`}>{a.status}</span>
                      </td>
                      <td style={{ textAlign: 'right' }}>{count.get(a.id) ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Paged>
      )}
    </div>
  )
}

function ScansTab() {
  const tenant = useTenant()
  const [days, setDays] = useState(7)
  const [stats, setStats] = useState<QrStats | null>(null)
  const [log, setLog] = useState<QrScanRow[]>([])
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setStats(null)
    void qrScanStats(tenant.id, days).then(setStats, (e: Error) => setError(e.message))
    void listQrScans(tenant.id, undefined, 200).then(setLog, () => setLog([]))
  }, [tenant.id, days])
  const bars = (list: { label: string; n: number }[]) => {
    const max = Math.max(1, ...list.map((x) => x.n))
    return (
      <div className="qr-bars">
        {list.length ? (
          list.map((x) => (
            <div key={x.label} className="qr-bar">
              <span className="nowrap" title={x.label} style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {x.label}
              </span>
              <i style={{ width: `${(x.n / max) * 100}%` }} />
              <b>{x.n}</b>
            </div>
          ))
        ) : (
          <span className="muted small">No scans.</span>
        )}
      </div>
    )
  }
  const exportCsv = () =>
    downloadText(
      `qr-scans-${new Date().toISOString().slice(0, 10)}.csv`,
      ['qr_id,scanned_at,active,destination,device', ...log.map((s) => [s.qr_id, s.scanned_at, s.was_active ? 'yes' : 'no', s.destination_at_scan ?? '', (s.user_agent ?? '').replace(/[",]/g, ' ')].map((v) => `"${v}"`).join(','))].join('\n'),
      'text/csv',
    )
  return (
    <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="seg seg-sm" role="group" style={{ width: 'fit-content' }}>
        {[1, 7, 30].map((d) => (
          <button key={d} type="button" className={days === d ? 'is-active' : undefined} onClick={() => setDays(d)}>
            {d === 1 ? 'Today' : `${d} days`}
          </button>
        ))}
      </div>
      <div className="stat-grid">
        <StatCard icon={Activity} value={stats ? stats.total.toLocaleString('en-IN') : '…'} label="Scans" tone="brand" />
        <StatCard icon={Activity} value={stats ? stats.active.toLocaleString('en-IN') : '…'} label="Went to a link" tone="success" />
        <StatCard icon={Activity} value={stats ? (stats.total - stats.active).toLocaleString('en-IN') : '…'} label="Not active" tone="warning" />
      </div>
      {stats && (
        <div className="form-grid">
          <section className="panel" style={{ padding: 14 }}>
            <h4 style={{ margin: '0 0 8px' }}>By day</h4>
            {bars(stats.by_day.map((x) => ({ label: new Date(`${x.day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), n: x.n })))}
          </section>
          <section className="panel" style={{ padding: 14 }}>
            <h4 style={{ margin: '0 0 8px' }}>By QR</h4>
            {bars(stats.by_qr.slice(0, 15).map((x) => ({ label: x.qr_id, n: x.n })))}
          </section>
          <section className="panel" style={{ padding: 14 }}>
            <h4 style={{ margin: '0 0 8px' }}>By source</h4>
            {bars(stats.by_source.slice(0, 15).map((x) => ({ label: x.source, n: x.n })))}
          </section>
          <section className="panel" style={{ padding: 14 }}>
            <h4 style={{ margin: '0 0 8px' }}>By assignment</h4>
            {bars(stats.by_assignment.slice(0, 15).map((x) => ({ label: x.name, n: x.n })))}
          </section>
        </div>
      )}
      <div className="panel">
        <div style={{ display: 'flex', padding: 12, alignItems: 'center' }}>
          <h4 style={{ margin: 0 }}>
            <BarChart3 size={15} /> Last scans
          </h4>
          <button type="button" className="btn btn-outline btn-sm" style={{ marginLeft: 'auto' }} disabled={!log.length} onClick={exportCsv}>
            Export CSV
          </button>
        </div>
        {log.length ? (
          <Paged rows={log}>
            {(page) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>QR</th>
                      <th>Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.map((s) => (
                      <tr key={s.id}>
                        <td className="nowrap small">{when(s.scanned_at)}</td>
                        <td>{s.qr_id}</td>
                        <td className="small">{s.was_active ? <span className="qr-dest">→ {s.destination_at_scan}</span> : <span className="muted">Not active</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Paged>
        ) : (
          <Empty icon={Activity}>No scans yet.</Empty>
        )}
      </div>
    </div>
  )
}

function SettingsTab({ settings, canEdit, onSaved }: { settings: QrSettings | null; canEdit: boolean; onSaved: (s: QrSettings) => void }) {
  const tenant = useTenant()
  const [f, setF] = useState<Partial<QrSettings>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (settings) setF(settings)
  }, [settings])
  if (!settings) return <div className="empty">Loading…</div>
  const set = (k: keyof QrSettings, v: string | number) => setF((x) => ({ ...x, [k]: v }))
  const own = `${window.location.origin}${import.meta.env.BASE_URL}`.replace(/\/+$/, '')
  async function save() {
    setBusy(true)
    setError(null)
    try {
      onSaved(await saveQrSettings(tenant.id, { ...f, default_minutes: Number(f.default_minutes) || 60 }))
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }
  return (
    <div className="panel" style={{ marginTop: 12, padding: 16, maxWidth: 720 }}>
      {error && <div className="alert alert-error">{error}</div>}
      <FormSection title="QR link" description="The address printed inside every QR. Keep it the same once QR codes are printed: printed QRs keep pointing here.">
        <div>
          <Label htmlFor="qs-base">Base address</Label>
          <TextInput id="qs-base" placeholder={own} value={f.base_url ?? ''} disabled={!canEdit} onChange={(e) => set('base_url', e.target.value)} />
          <Hint>Empty: this app's address ({own}). QR links look like {qrBase(f as QrSettings).replace(/^https?:\/\//, '')}/q/A0001.</Hint>
        </div>
        <div className="form-grid">
          <div>
            <Label htmlFor="qs-prefix">QR number prefix</Label>
            <TextInput id="qs-prefix" maxLength={4} value={f.id_prefix ?? ''} disabled={!canEdit} onChange={(e) => set('id_prefix', e.target.value.replace(/[^A-Za-z]/g, ''))} />
            <Hint>Next QR: {(f.id_prefix ?? '').toUpperCase()}{String(settings.next_number).padStart(4, '0')}</Hint>
          </div>
          <div>
            <Label htmlFor="qs-min">Default window (minutes)</Label>
            <TextInput id="qs-min" type="number" min={1} value={f.default_minutes ?? 60} disabled={!canEdit} onChange={(e) => set('default_minutes', e.target.value)} />
          </div>
        </div>
      </FormSection>
      <FormSection title="Not-active page" description="What people see when a QR has no link right now.">
        <div className="form-grid">
          <div>
            <Label htmlFor="qs-brand">Brand name</Label>
            <TextInput id="qs-brand" value={f.brand_name ?? ''} disabled={!canEdit} onChange={(e) => set('brand_name', e.target.value)} />
          </div>
          <div>
            <Label htmlFor="qs-color">Colour</Label>
            <TextInput id="qs-color" type="color" value={f.primary_color ?? '#1E4FD8'} disabled={!canEdit} onChange={(e) => set('primary_color', e.target.value)} />
          </div>
        </div>
        <div>
          <Label htmlFor="qs-logo">Logo link</Label>
          <TextInput id="qs-logo" placeholder="https://…/logo.png" value={f.logo_url ?? ''} disabled={!canEdit} onChange={(e) => set('logo_url', e.target.value)} />
        </div>
        <div>
          <Label htmlFor="qs-text">Message</Label>
          <TextInput id="qs-text" value={f.contact_text ?? ''} disabled={!canEdit} onChange={(e) => set('contact_text', e.target.value)} />
        </div>
        <div>
          <Label htmlFor="qs-fb">Fallback link (optional)</Label>
          <TextInput id="qs-fb" placeholder="e.g. https://wa.me/91…" value={f.fallback_url ?? ''} disabled={!canEdit} onChange={(e) => set('fallback_url', e.target.value)} />
          <Hint>Set: a not-active or unknown QR goes straight here instead of showing the page.</Hint>
        </div>
      </FormSection>
      {canEdit && (
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>
          Save settings
        </button>
      )}
    </div>
  )
}
