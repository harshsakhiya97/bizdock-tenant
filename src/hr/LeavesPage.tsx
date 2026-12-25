import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, Plus, X } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Flash } from '@/components/Flash'
import { FormSection, Hint, Label, TextArea, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, PageHead, Paged } from '@/components/ui'
import { listMemberOptions } from '@/leads/api'
import type { MemberOption } from '@/leads/types'
import { useTenant } from '@/tenant/useTenant'
import { cancelLeave, decideLeave, editLeave, LEAVE_STATUS, listLeaves, requestLeave, type Leave, type LeaveStatus } from './api'
import { DateRangePicker, defaultRange, type Range } from '@/components/DateRange'

const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
const fmtAt = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const t12 = (t: string | null) => {
  if (!t) return '—'
  const [h, m] = t.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const days = (l: Leave) => (l.kind === 'half' ? 0.5 : Math.round((new Date(`${l.to_date}T00:00:00`).getTime() - new Date(`${l.from_date}T00:00:00`).getTime()) / 86400000) + 1)

/** HR → Leave requests: everyone asks for leave here; HR approves or rejects with a comment */
export function LeavesPage() {
  const tenant = useTenant()
  const { can, membership } = useAuth()
  const isHr = can('hr', 'leaves')
  const me = membership?.id ?? ''
  // any dates (this month to start); All dates = every request
  const [range, setRange] = useState<Range>(defaultRange)
  const [rows, setRows] = useState<Leave[] | null>(null)
  const [members, setMembers] = useState<MemberOption[]>([])
  const [who, setWho] = useState<string | null>(null)
  const [status, setStatus] = useState<LeaveStatus | null>(null)
  const [asking, setAsking] = useState(false)
  const [editing, setEditing] = useState<Leave | null>(null)
  const [deciding, setDeciding] = useState<{ l: Leave; to: 'approved' | 'rejected' } | null>(null)
  const [cancelling, setCancelling] = useState<Leave | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})

  const load = useCallback(() => {
    listLeaves(tenant.id, range.from || '1900-01-01', range.to || '2999-12-31')
      .then(setRows)
      .catch((e: Error) => setNotice({ error: e.message }))
  }, [tenant.id, range.from, range.to])
  useEffect(load, [load])
  useEffect(() => {
    void listMemberOptions(tenant.id).then(setMembers)
  }, [tenant.id])

  const nameOf = (id: string | null) => (id && members.find((m) => m.id === id)?.name) || '—'
  const list = useMemo(() => (rows ?? []).filter((l) => (!who || l.member_id === who) && (!status || l.status === status)), [rows, who, status])
  const pending = (rows ?? []).filter((l) => l.status === 'requested').length

  async function doCancel() {
    if (!cancelling) return
    setBusy(true)
    try {
      await cancelLeave(cancelling.id)
      setNotice({ ok: 'Leave request cancelled.' })
      setCancelling(null)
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
        title="Leave requests"
        subtitle={isHr ? 'Everyone’s leave requests: approve or reject with a comment. Approved leave counts in attendance and salary.' : 'Ask for leave; HR approves or rejects it.'}
        actions={
          <Button onClick={() => setAsking(true)}>
            <Plus size={15} /> Request leave
          </Button>
        }
      />
      {notice.error && <div className="alert alert-error">{notice.error}</div>}
      <Flash msg={notice.ok} dep={notice} />

      <div className="panel">
        <div className="panel-bar">
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <DateRangePicker value={range} onChange={setRange} allDates future />
            {isHr && (
              <div style={{ width: 200 }}>
                <SearchSelect value={who} placeholder="All staff" searchPlaceholder="Search staff…" options={[{ value: '', label: 'All staff' }, ...members.map((m) => ({ value: m.id, label: m.name }))]} onChange={(v) => setWho(v || null)} />
              </div>
            )}
            <div style={{ width: 160 }}>
              <SearchSelect
                value={status}
                placeholder="All statuses"
                options={[{ value: '', label: 'All statuses' }, ...(Object.keys(LEAVE_STATUS) as LeaveStatus[]).map((k) => ({ value: k, label: LEAVE_STATUS[k].label }))]}
                onChange={(v) => setStatus((v as LeaveStatus) || null)}
              />
            </div>
          </div>
          <span className="muted small">{rows ? `${rows.length} request${rows.length === 1 ? '' : 's'}${pending ? ` · ${pending} waiting` : ''}` : 'Loading…'}</span>
        </div>
        <Paged rows={list}>
          {(paged) => (
            <div className="table-wrap">
              <table className="table hr-leave-table">
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th>Requested on</th>
                    <th>Leave</th>
                    <th>Type</th>
                    <th>Reason</th>
                    <th>Comment</th>
                    <th>Status</th>
                    <th className="right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((l) => (
                    <tr key={l.id}>
                      <td>
                        <b>{nameOf(l.member_id)}</b>
                      </td>
                      <td className="nowrap small">{fmtAt(l.created_at)}</td>
                      <td className="nowrap">
                        {l.from_date === l.to_date ? fmt(l.from_date) : `${fmt(l.from_date)} – ${fmt(l.to_date)}`}
                        <div className="muted small">
                          {days(l)} day{days(l) === 1 ? '' : 's'}
                          {l.kind === 'half' ? ` · ${t12(l.start_time)} – ${t12(l.end_time)}` : ''}
                        </div>
                      </td>
                      <td>{l.kind === 'half' ? 'Half day' : 'Full day'}</td>
                      <td className="hr-reason">{l.reason}</td>
                      <td className="hr-reason muted">
                        {l.comment ?? '—'}
                        {l.decided_by && <div className="small">by {nameOf(l.decided_by)}</div>}
                      </td>
                      <td>
                        <span className={`badge ${LEAVE_STATUS[l.status].tone}`}>{LEAVE_STATUS[l.status].label}</span>
                      </td>
                      <td className="right nowrap">
                        {isHr && l.status !== 'cancelled' && (
                          <>
                            {l.status !== 'approved' && (
                              <Button size="sm" variant="outline" onClick={() => setDeciding({ l, to: 'approved' })}>
                                <Check size={14} /> Approve
                              </Button>
                            )}{' '}
                            {l.status !== 'rejected' && (
                              <Button size="sm" variant="outline" className="danger-text" onClick={() => setDeciding({ l, to: 'rejected' })}>
                                <X size={14} /> Reject
                              </Button>
                            )}
                          </>
                        )}
                        {l.member_id === me && l.status === 'requested' && (
                          <>
                            {' '}
                            <Button size="sm" variant="outline" onClick={() => setEditing(l)}>
                              Edit
                            </Button>{' '}
                            <Button size="sm" variant="outline" onClick={() => setCancelling(l)}>
                              Cancel
                            </Button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                  {rows && !list.length && (
                    <tr>
                      <td colSpan={8} className="muted center">
                        No leave requests in these dates.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </Paged>
      </div>

      {(asking || editing) && (
        <RequestDrawer
          tenantId={tenant.id}
          leave={editing}
          onClose={() => {
            setAsking(false)
            setEditing(null)
          }}
          onSaved={(msg) => {
            setAsking(false)
            setEditing(null)
            setNotice({ ok: msg })
            load()
          }}
        />
      )}
      {deciding && (
        <DecideDrawer
          leave={deciding.l}
          to={deciding.to}
          name={nameOf(deciding.l.member_id)}
          onClose={() => setDeciding(null)}
          onSaved={(msg) => {
            setDeciding(null)
            setNotice({ ok: msg })
            load()
          }}
        />
      )}
      <ConfirmModal
        open={!!cancelling}
        icon={X}
        danger
        busy={busy}
        title="Cancel this leave request?"
        message={cancelling ? `Your request for ${fmt(cancelling.from_date)}${cancelling.to_date !== cancelling.from_date ? ` – ${fmt(cancelling.to_date)}` : ''} is withdrawn.` : ''}
        confirmLabel="Cancel request"
        onCancel={() => setCancelling(null)}
        onConfirm={() => void doCancel()}
      />
    </>
  )
}

type LeaveFields = Pick<Leave, 'id' | 'from_date' | 'to_date' | 'kind' | 'start_time' | 'end_time' | 'reason'>

/** ask for leave (HR approves or rejects it), or change my own request while it waits; also opened from the calendar */
export function RequestDrawer({
  tenantId,
  leave,
  defaultDate,
  onClose,
  onSaved,
}: {
  tenantId: string
  /** my waiting request, to change it */
  leave?: LeaveFields | null
  /** a new request starts on this date (the calendar's day) */
  defaultDate?: string
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  const start = defaultDate || tomorrow
  const [f, setF] = useState(
    leave
      ? { from: leave.from_date, to: leave.to_date, kind: leave.kind, start: leave.start_time?.slice(0, 5) || '10:00', end: leave.end_time?.slice(0, 5) || '14:00', reason: leave.reason }
      : { from: start, to: start, kind: 'full' as 'full' | 'half', start: '10:00', end: '14:00', reason: '' },
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!f.from) return setError('Pick the date.')
    if (f.kind === 'full' && (!f.to || f.to < f.from)) return setError('The end date can’t be before the start.')
    if (f.kind === 'half' && (!f.start || !f.end || f.end <= f.start)) return setError('The end time must be after the start.')
    if (!f.reason.trim()) return setError('Write the reason.')
    setBusy(true)
    setError(null)
    try {
      if (leave) {
        await editLeave(leave.id, f)
        onSaved('Leave request changed. HR will approve or reject it.')
      } else {
        await requestLeave(tenantId, f)
        onSaved('Leave requested. HR will approve or reject it.')
      }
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
      title={leave ? 'Change leave request' : 'Request leave'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={save} disabled={busy}>
              {busy ? 'Saving…' : leave ? 'Save changes' : 'Send request'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Leave">
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="lv-kind">Type</Label>
            <SearchSelect
              id="lv-kind"
              value={f.kind}
              options={[
                { value: 'full', label: 'Full day(s)' },
                { value: 'half', label: 'Half day' },
              ]}
              onChange={(v) => setF({ ...f, kind: (v as 'full' | 'half') ?? 'full' })}
            />
          </div>
          <div>
            <Label htmlFor="lv-from" required>
              {f.kind === 'half' ? 'Date' : 'From'}
            </Label>
            <TextInput id="lv-from" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value, to: f.to < e.target.value ? e.target.value : f.to })} />
          </div>
          {f.kind === 'full' ? (
            <div>
              <Label htmlFor="lv-to" required>
                To
              </Label>
              <TextInput id="lv-to" type="date" min={f.from} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
            </div>
          ) : (
            <div />
          )}
          {f.kind === 'half' && (
            <>
              <div>
                <Label htmlFor="lv-start">From time</Label>
                <TextInput id="lv-start" type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="lv-end">To time</Label>
                <TextInput id="lv-end" type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} />
              </div>
            </>
          )}
          <div className="span-2">
            <Label htmlFor="lv-reason" required>
              Reason
            </Label>
            <TextArea id="lv-reason" rows={4} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
            <Hint>Approved leave within the paid-leave limit isn’t cut from salary.</Hint>
          </div>
        </div>
      </FormSection>
    </Drawer>
  )
}

function DecideDrawer({ leave, to, name, onClose, onSaved }: { leave: Leave; to: 'approved' | 'rejected'; name: string; onClose: () => void; onSaved: (msg: string) => void }) {
  const [status, setStatus] = useState<'approved' | 'rejected'>(to)
  const [comment, setComment] = useState(leave.comment ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await decideLeave(leave.id, status, comment)
      onSaved(`${name}’s leave ${status}.`)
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
      title={`${name} · leave`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={save} disabled={busy} className={status === 'rejected' ? 'btn-danger' : undefined}>
              {busy ? 'Saving…' : status === 'approved' ? 'Approve' : 'Reject'}
            </Button>
          </div>
        </>
      }
    >
      <div className="mt-imported">
        <div>
          <b>{leave.from_date === leave.to_date ? fmt(leave.from_date) : `${fmt(leave.from_date)} – ${fmt(leave.to_date)}`}</b> · {days(leave)} day{days(leave) === 1 ? '' : 's'}
          {leave.kind === 'half' ? ` · half day ${t12(leave.start_time)} – ${t12(leave.end_time)}` : ''}
        </div>
        <div className="muted small">{leave.reason}</div>
      </div>
      <FormSection title="Decision">
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="ld-status">Status</Label>
            <SearchSelect
              id="ld-status"
              value={status}
              options={[
                { value: 'approved', label: 'Approve' },
                { value: 'rejected', label: 'Reject' },
              ]}
              onChange={(v) => setStatus((v as 'approved' | 'rejected') ?? 'approved')}
            />
          </div>
          <div className="span-2">
            <Label htmlFor="ld-comment">Comment</Label>
            <TextArea id="ld-comment" rows={3} placeholder="Optional, shown to the staff member" value={comment} onChange={(e) => setComment(e.target.value)} />
          </div>
        </div>
      </FormSection>
    </Drawer>
  )
}
