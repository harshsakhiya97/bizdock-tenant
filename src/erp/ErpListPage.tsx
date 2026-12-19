import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, FolderPlus, GraduationCap, ListX, RefreshCw, Trash2, UserCheck, UserSearch, Users } from 'lucide-react'
import { BT } from '@/auth/auth-context'
import { useBusiness } from '@/business/useBusiness'
import { activeType } from '@/business/activeType'
import { ConfirmModal, Empty, PageFoot, PageHead, SearchInput, StatCard } from '@/components/ui'
import { SearchSelect } from '@/components/SearchSelect'
import { Drawer } from '@/components/Drawer'
import { Flash } from '@/components/Flash'
import { Hint, Label, Select, TextInput } from '@/components/Field'
import { ALL_DATES, DateRangePicker, type Range } from '@/components/DateRange'
import { cn } from '@/lib/cn'
import { money } from '@/leads/labels'
import { useTenant } from '@/tenant/useTenant'
import { erpEnquiries, erpMeta, erpStudents, type EnquiryResult, type ErpMeta, type StudentResult } from './api'
import { ALL_BRANCHES, BranchPicker, branchArgs, type BranchPick } from './BranchPicker'
import { archiveErpReport, listErpReports, removeFromErpReport, saveErpReport, type ErpReport } from './reports'

type Kind = 'enquiries' | 'students'
/** the ERP joins several courses / branches with <br> */
const list = (v: string | null) => (v ?? '').split(/<br\s*\/?>/i).map((x) => x.trim()).filter(Boolean).join(', ')
/** the ERP's names for its enquiry types */
const TYPE_LABEL: Record<string, string> = { 'WALK-IN': 'Walk in', SEMINAR: 'Seminar', 'ON-CALL': 'On call', BOOKING: 'Booking', 'FB-LEADS': 'FB Leads', WHATSAPP: 'Whatsapp', 'CALL-ON-76300': '76300' }
const typeLabel = (t: string | null) => (t ? (TYPE_LABEL[t] ?? t) : '—')
const leadLabel = (t: string | null) => (t ? t.charAt(0) + t.slice(1).toLowerCase() : '—')
const when = (raw: string | null) => {
  if (!raw) return '—'
  const v = raw.slice(0, 19)
  const d = new Date(v.replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return v
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}
const tone = (s: string | null) => ((s ?? '').toUpperCase().includes('DIS') ? 'badge-danger' : 'badge-warning')
const num = (n: number | null | undefined) => Number(n ?? 0).toLocaleString('en-IN')
const monthName = new Date().toLocaleDateString('en-IN', { month: 'long' })

type F = { q: string; branch: BranchPick; status: string; type: string; lead: string; course: string; report: string; range: Range }
const EMPTY: F = { q: '', branch: ALL_BRANCHES, status: '', type: '', lead: '', course: '', report: '', range: ALL_DATES }

/** Enquiry / Student: live lists from Pride Computer Education's ERP (pridecomputer.com), read only, deleted records left out */
export function ErpListPage({ kind }: { kind: Kind }) {
  const tenant = useTenant()
  const { selected, sub } = useBusiness()
  const type = activeType(selected, sub)
  const allowed = !type || type === BT.DEFAULT
  const [meta, setMeta] = useState<ErpMeta | null>(null)
  const [f, setF] = useState<F>(EMPTY)
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [per, setPer] = useState(10)
  const [tick, setTick] = useState(0)
  const [enq, setEnq] = useState<EnquiryResult | null>(null)
  const [stu, setStu] = useState<StudentResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})
  // reports: the ticked people (ERP ids, across pages), the Add to report panel, the confirms
  const [reports, setReports] = useState<ErpReport[]>([])
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [busy, setBusy] = useState(false)
  const loadReports = useCallback(() => {
    listErpReports(tenant.id).then(setReports, () => setReports([]))
  }, [tenant.id])
  useEffect(loadReports, [loadReports])
  const mine = useMemo(() => reports.filter((x) => x.kind === kind), [reports, kind])
  const report = mine.find((x) => x.id === f.report) ?? null

  // typing: wait a moment before asking the ERP
  useEffect(() => {
    const t = setTimeout(() => setQ(f.q.trim()), 400)
    return () => clearTimeout(t)
  }, [f.q])
  useEffect(() => setPage(1), [q, f.branch, f.status, f.type, f.lead, f.course, f.report, f.range, per, kind])
  useEffect(() => {
    setF(EMPTY)
    setEnq(null)
    setStu(null)
    setPicked(new Set())
  }, [kind])
  useEffect(() => {
    if (!allowed) return
    erpMeta(tenant.id).then(setMeta, (e: Error) => setError(e.message))
  }, [tenant.id, allowed])
  useEffect(() => {
    if (!allowed) return
    let live = true
    setLoading(true)
    setError(null)
    const args = { q, ...branchArgs(f.branch), status: f.status, type: f.type, lead: f.lead, course: f.course, report_id: f.report || undefined, from: f.range.from, to: f.range.to, page, per }
    const done = () => live && setLoading(false)
    if (kind === 'enquiries') erpEnquiries(tenant.id, args).then((d) => live && setEnq(d), (e: Error) => live && setError(e.message)).finally(done)
    else erpStudents(tenant.id, args).then((d) => live && setStu(d), (e: Error) => live && setError(e.message)).finally(done)
    return () => {
      live = false
    }
  }, [tenant.id, kind, q, f.branch, f.status, f.type, f.lead, f.course, f.report, f.range, page, per, tick, allowed])

  const title = kind === 'enquiries' ? 'Enquiry' : 'Student'
  if (!allowed)
    return (
      <>
        <PageHead title={title} />
        <Empty icon={Users}>Enquiry and Student are for Pride Computer Education. Pick it (or All businesses) in the top bar.</Empty>
      </>
    )

  const set = (k: keyof F) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
  const filtered = JSON.stringify({ ...f, range: f.range.key }) !== JSON.stringify({ ...EMPTY, range: EMPTY.range.key })
  const data = kind === 'enquiries' ? enq : stu
  const pageIds = (data?.rows ?? []).map((r) => Number(r.id))
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => picked.has(id))
  const toggle = (id: number) =>
    setPicked((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const tickPage = () =>
    setPicked((s) => {
      const n = new Set(s)
      for (const id of pageIds) if (allOnPage) n.delete(id)
      else n.add(id)
      return n
    })
  const tickCell = (id: number) => (
    <td className="erp-tick" onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" checked={picked.has(id)} onChange={() => toggle(id)} aria-label="Select" />
    </td>
  )
  async function removePicked() {
    if (!report) return
    setBusy(true)
    try {
      await removeFromErpReport(report.id, [...picked])
      setNotice({ ok: `${picked.size} removed from “${report.name}”.` })
      setPicked(new Set())
      loadReports()
      setTick((t) => t + 1)
    } catch (e) {
      setNotice({ error: (e as Error).message })
    }
    setBusy(false)
    setRemoving(false)
  }
  async function archiveReport() {
    if (!report) return
    setBusy(true)
    try {
      await archiveErpReport(report.id)
      setNotice({ ok: `Report “${report.name}” deleted.` })
      setF((x) => ({ ...x, report: '' }))
      loadReports()
    } catch (e) {
      setNotice({ error: (e as Error).message })
    }
    setBusy(false)
    setArchiving(false)
  }
  return (
    <>
      <PageHead
        title={title}
        subtitle={kind === 'enquiries' ? 'Enquiries not converted yet, from the Pride Computer Education ERP (pridecomputer.com). Live and read only.' : 'Students who have joined, from the Pride Computer Education ERP (pridecomputer.com). Live and read only.'}
        actions={
          <button type="button" className="btn btn-outline" onClick={() => setTick((t) => t + 1)} disabled={loading}>
            <RefreshCw size={15} className={cn(loading && 'spin')} /> Refresh
          </button>
        }
      />
      {error && <div className="alert alert-error">{error}</div>}
      {notice.error && <div className="alert alert-error">{notice.error}</div>}
      <Flash msg={notice.ok} dep={notice} />

      <div className="stat-grid">
        {kind === 'enquiries' ? (
          <>
            <StatCard icon={UserSearch} tone="brand" value={num(enq?.month?.enquiries)} label="Total enquiry" hint={`${monthName}, not converted`} />
            <StatCard icon={UserCheck} tone="success" value={num(enq?.month?.admissions)} label="Total admission" hint={`${monthName}, students admitted`} />
            <StatCard icon={Users} tone="info" value={num(enq?.total)} label="In this list" hint="For these filters" />
          </>
        ) : (
          <>
            <StatCard icon={GraduationCap} tone="brand" value={num(stu?.total)} label="Students" hint="For these filters" />
            <StatCard icon={UserCheck} tone="success" value={num(stu?.month?.admissions)} label="Total admission" hint={`${monthName}, students admitted`} />
            <StatCard icon={AlertTriangle} tone="warning" value={money(Number(stu?.sums?.balance ?? 0))} label="Balance to collect" hint={`Paid ${money(Number(stu?.sums?.paid ?? 0))} of ${money(Number(stu?.sums?.payable ?? 0))}`} />
          </>
        )}
      </div>

      <div className="panel">
        <div className="panel-filters">
          <SearchInput placeholder="Name or phone" value={f.q} onChange={(v) => setF((x) => ({ ...x, q: v }))} width={210} />
          <SearchSelect
            className="input-sm filter-select"
            style={{ width: 230 }}
            value={f.report}
            onChange={(v) => setF((x) => ({ ...x, report: v ?? '' }))}
            ariaLabel="Report"
            options={[
              { value: '', label: kind === 'enquiries' ? 'All enquiries' : 'All students' },
              ...mine.map((x) => ({ value: x.id, label: x.is_default ? x.name : `${x.name} (${x.erp_ids.length})`, group: x.is_default ? 'Default reports (fill themselves)' : 'My reports' })),
            ]}
          />
          <BranchPicker value={f.branch} onChange={(v) => setF((x) => ({ ...x, branch: v }))} branches={meta?.branches ?? []} />
          {kind === 'enquiries' ? (
            <>
              <Select className="input input-sm filter-select" value={f.type} onChange={set('type')} aria-label="Type">
                <option value="">All types</option>
                {(meta?.types ?? []).map((t) => (
                  <option key={t} value={t}>
                    {typeLabel(t)}
                  </option>
                ))}
              </Select>
              <Select className="input input-sm filter-select" value={f.lead} onChange={set('lead')} aria-label="Enquiry or lead">
                <option value="">Enquiry & Lead</option>
                <option value="ENQUIRY">Enquiry</option>
                <option value="LEAD">Lead</option>
              </Select>
              <Select className="input input-sm filter-select" value={f.status} onChange={set('status')} aria-label="Status">
                <option value="">All statuses</option>
                {(meta?.statuses ?? []).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </>
          ) : (
            <>
              <Select className="input input-sm filter-select" value={f.course} onChange={set('course')} aria-label="Course">
                <option value="">All courses</option>
                {(meta?.courses ?? []).map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Select className="input input-sm filter-select" value={f.status} onChange={set('status')} aria-label="Fees">
                <option value="">Fees: all</option>
                <option value="due">Balance due</option>
                <option value="paid">Fully paid</option>
              </Select>
            </>
          )}
          <DateRangePicker value={f.range} onChange={(r) => setF((x) => ({ ...x, range: r }))} allDates />
          {filtered && (
            <button type="button" className="clear-btn" onClick={() => setF(EMPTY)}>
              Reset
            </button>
          )}
        </div>

        {picked.size > 0 && (
          <div className="bulk-bar">
            <b>{picked.size.toLocaleString('en-IN')} selected</b>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAdding(true)}>
              <FolderPlus size={14} /> Add to report
            </button>
            {report && !report.is_default && (
              <button type="button" className="btn btn-outline btn-sm danger-text" onClick={() => setRemoving(true)}>
                <ListX size={14} /> Remove from this report
              </button>
            )}
            <button type="button" className="clear-btn" onClick={() => setPicked(new Set())}>
              Clear selection
            </button>
          </div>
        )}
        {report && (
          <div className="row-between small" style={{ padding: '8px 16px', borderBottom: '1px solid var(--line)' }}>
            <span className="muted">
              Report <b>{report.name}</b>: {report.is_default ? 'fills itself from the ERP (people join and leave as their details change).' : `${report.erp_ids.length.toLocaleString('en-IN')} people ticked.`} Workflows “From a report” can message it.
            </span>
            {!report.is_default && (
              <button type="button" className="link-btn danger-text" onClick={() => setArchiving(true)}>
                <Trash2 size={13} /> Delete report
              </button>
            )}
          </div>
        )}

        {!data ? (
          <div className="empty">{error ? 'Couldn’t load the list.' : `Loading ${kind} from the ERP…`}</div>
        ) : data.rows.length === 0 ? (
          <Empty icon={Users}>No {kind} for these filters.</Empty>
        ) : (
          <>
            <div className="table-wrap">
              {kind === 'enquiries' && enq ? (
                <table className="table">
                  <thead>
                    <tr>
                      <th className="erp-tick">
                        <input type="checkbox" checked={allOnPage} onChange={tickPage} aria-label="Select this page" />
                      </th>
                      <th>Branch</th>
                      <th>Name</th>
                      <th>Course</th>
                      <th className="num">Amount</th>
                      <th>Enquired on</th>
                      <th>Last comment</th>
                      <th>Expected on</th>
                      <th>Contact no.</th>
                      <th>Source</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Enquiry / Lead</th>
                      <th>Taken by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enq.rows.map((r) => (
                      <tr key={r.id} className={cn(picked.has(r.id) && 'is-picked')}>
                        {tickCell(r.id)}
                        <td className="cell-clip">{r.branch || '—'}</td>
                        <td>
                          <b className="cell-clip">{r.name || '—'}</b>
                        </td>
                        <td className="cell-clip" title={list(r.course)}>
                          {list(r.course_short) || list(r.course) || '—'}
                        </td>
                        <td className="num">{money(r.amount)}</td>
                        <td className="nowrap">{when(r.enquired_at)}</td>
                        <td className="cell-clip" title={r.last_comment ?? ''}>
                          {r.last_comment || '—'}
                        </td>
                        <td className="nowrap">{when(r.next_call || r.expected_on)}</td>
                        <td className="nowrap">{r.phone || r.whatsapp || r.alternate_no || '—'}</td>
                        <td className="cell-clip">{r.source || '—'}</td>
                        <td className="nowrap">{typeLabel(r.enquiry_type)}</td>
                        <td>{r.status ? <span className={cn('badge', tone(r.status))}>{r.status}</span> : '—'}</td>
                        <td>{leadLabel(r.enquiry_lead)}</td>
                        <td className="cell-clip">{r.taken_by || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : stu ? (
                <table className="table">
                  <thead>
                    <tr>
                      <th className="erp-tick">
                        <input type="checkbox" checked={allOnPage} onChange={tickPage} aria-label="Select this page" />
                      </th>
                      <th>Branch</th>
                      <th>Student</th>
                      <th>Contact no.</th>
                      <th>WhatsApp no.</th>
                      <th>Alternate no.</th>
                      <th>Course</th>
                      <th>Last lecture</th>
                      <th>Date of joining</th>
                      <th className="num">Paid</th>
                      <th className="num">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stu.rows.map((r) => (
                      <tr key={r.id} className={cn(picked.has(r.id) && 'is-picked')}>
                        {tickCell(r.id)}
                        <td className="cell-clip">{list(r.branch) || '—'}</td>
                        <td>
                          <b className="cell-clip">{r.name || '—'}</b>
                        </td>
                        <td className="nowrap">{r.phone || '—'}</td>
                        <td className="nowrap">{r.whatsapp || '—'}</td>
                        <td className="nowrap">{r.alternate_no || '—'}</td>
                        <td className="cell-clip" title={list(r.course)}>
                          {list(r.course_short) || list(r.course) || '—'}
                        </td>
                        <td className="nowrap">{when(r.last_present_at)}</td>
                        <td className="nowrap">{when(r.joined_at)}</td>
                        <td className="num tone-success">{money(r.total_paid)}</td>
                        <td className="num">{Number(r.balance ?? 0) >= 1 ? <b className="tone-danger">{money(r.balance)}</b> : <span className="badge badge-success">Paid</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
            </div>
            <PageFoot total={data.total} page={page} perPage={per} onPage={setPage} onPerPage={setPer} sizes={[10, 25, 50, 100, 200]} />
          </>
        )}
      </div>

      {adding && (
        <AddToReport
          kind={kind}
          reports={mine.filter((x) => !x.is_default)}
          count={picked.size}
          onClose={() => setAdding(false)}
          onSave={async (id, name) => {
            const rid = await saveErpReport(tenant.id, id, name, kind, [...picked])
            setAdding(false)
            setPicked(new Set())
            loadReports()
            setNotice({ ok: `${picked.size} added to “${name || mine.find((x) => x.id === id)?.name}”.` })
            return rid
          }}
        />
      )}
      <ConfirmModal
        open={removing}
        icon={ListX}
        danger
        busy={busy}
        title={`Remove ${picked.size} from “${report?.name ?? ''}”?`}
        message="They stay in the ERP; only this report forgets them. A workflow on this report stops for them at its next check."
        confirmLabel="Remove"
        onConfirm={() => void removePicked()}
        onCancel={() => setRemoving(false)}
      />
      <ConfirmModal
        open={archiving}
        icon={Trash2}
        danger
        busy={busy}
        title={`Delete report “${report?.name ?? ''}”?`}
        message="It goes from the lists. Nobody in the ERP is touched. A workflow using it stops adding people."
        confirmLabel="Delete"
        onConfirm={() => void archiveReport()}
        onCancel={() => setArchiving(false)}
      />
    </>
  )
}

/** right-side panel: the ticked people into a new report, or into one of mine */
function AddToReport({
  kind,
  reports,
  count,
  onClose,
  onSave,
}: {
  kind: Kind
  reports: ErpReport[]
  count: number
  onClose: () => void
  onSave: (id: string | null, name: string) => Promise<string>
}) {
  const [target, setTarget] = useState<string>('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function go() {
    if (!target && !name.trim()) return setError('Give the new report a name.')
    setBusy(true)
    setError(null)
    try {
      await onSave(target || null, target ? '' : name.trim())
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width={460}
      title="Add to report"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <button type="button" className="btn btn-primary" onClick={() => void go()} disabled={busy}>
              {busy ? 'Saving…' : `Add ${count.toLocaleString('en-IN')}`}
            </button>
          </div>
        </>
      }
    >
      <div className="stack">
        <div>
          <Label htmlFor="ar-report">Report</Label>
          <SearchSelect
            id="ar-report"
            value={target}
            onChange={(v) => setTarget(v ?? '')}
            options={[{ value: '', label: '+ New report' }, ...reports.map((x) => ({ value: x.id, label: `${x.name} (${x.erp_ids.length})` }))]}
          />
        </div>
        {!target && (
          <div>
            <Label htmlFor="ar-name" required>
              New report name
            </Label>
            <TextInput id="ar-name" autoFocus placeholder={kind === 'students' ? 'e.g. Excel batch, Dec' : 'e.g. Seminar follow-up'} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        )}
        <Hint>
          Only the {kind === 'students' ? 'students' : 'enquiries'}’ ERP ids are kept; names, numbers and fees are always read live from the ERP. A workflow “From a report” can then message everyone in it.
        </Hint>
      </div>
    </Drawer>
  )
}

export const ErpEnquiryPage = () => <ErpListPage kind="enquiries" />
export const ErpStudentPage = () => <ErpListPage kind="students" />
