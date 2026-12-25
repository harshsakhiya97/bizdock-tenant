import { useState } from 'react'
import { Pencil, X } from 'lucide-react'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { ConfirmModal } from '@/components/ui'
import { cancelLeave, type CalLeave } from '@/hr/api'

const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
const t12 = (t: string | null) => {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const days = (l: CalLeave) => (l.kind === 'half' ? 0.5 : Math.round((new Date(`${l.to_date}T00:00:00`).getTime() - new Date(`${l.from_date}T00:00:00`).getTime()) / 86400000) + 1)

/** Calendar → a leave: who, when, why and its status; the person changes or cancels it while HR hasn't decided it */
export function LeaveDrawer({
  leave,
  mine,
  onClose,
  onEdit,
  onCancelled,
}: {
  leave: CalLeave
  mine: boolean
  onClose: () => void
  onEdit: () => void
  onCancelled: (msg: string) => void
}) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const waiting = leave.status === 'requested'
  const canChange = mine && waiting

  async function doCancel() {
    setBusy(true)
    setError(null)
    try {
      await cancelLeave(leave.id)
      onCancelled('Leave request cancelled.')
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
      setConfirm(false)
    }
  }

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        width={460}
        title={mine ? 'My leave' : `${leave.member_name} · leave`}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            <div className="foot-end">
              {error && <p className="err-text">{error}</p>}
              {canChange && (
                <>
                  <Button variant="outline" className="danger-text" onClick={() => setConfirm(true)}>
                    <X size={15} /> Cancel request
                  </Button>
                  <Button onClick={onEdit}>
                    <Pencil size={15} /> Edit
                  </Button>
                </>
              )}
            </div>
          </>
        }
      >
        <div className="stack" style={{ gap: 14 }}>
          <div>
            <span className={`badge ${waiting ? 'badge-warning' : 'badge-success'}`}>{waiting ? 'Waiting for HR' : 'Approved'}</span>
          </div>
          <div>
            <div className="muted small">Dates</div>
            <b>{leave.from_date === leave.to_date ? fmt(leave.from_date) : `${fmt(leave.from_date)} – ${fmt(leave.to_date)}`}</b>
            <div className="muted small">
              {leave.kind === 'half' ? `Half day · ${t12(leave.start_time)} – ${t12(leave.end_time)}` : `${days(leave)} full day${days(leave) === 1 ? '' : 's'}`}
            </div>
          </div>
          <div>
            <div className="muted small">Reason</div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{leave.reason}</div>
          </div>
          {leave.comment && (
            <div>
              <div className="muted small">HR’s comment</div>
              <div style={{ whiteSpace: 'pre-wrap' }}>{leave.comment}</div>
            </div>
          )}
          <p className="muted small" style={{ margin: 0 }}>
            {waiting
              ? mine
                ? 'HR approves or rejects it in HR → Leave requests. You can change or cancel it until then.'
                : 'HR approves or rejects it in HR → Leave requests.'
              : 'Approved leave counts in attendance and salary.'}
          </p>
        </div>
      </Drawer>
      <ConfirmModal
        open={confirm}
        icon={X}
        danger
        busy={busy}
        title="Cancel this leave request?"
        message={`Your request for ${leave.from_date === leave.to_date ? fmt(leave.from_date) : `${fmt(leave.from_date)} – ${fmt(leave.to_date)}`} is withdrawn. It stays in Leave requests as Cancelled.`}
        confirmLabel="Cancel request"
        onCancel={() => setConfirm(false)}
        onConfirm={() => void doCancel()}
      />
    </>
  )
}
