import { useEffect, useState } from 'react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Hint, Label, Select, TextArea, TextInput } from '@/components/Field'
import { Modal } from '@/components/Modal'
import { SearchSelect } from '@/components/SearchSelect'
import type { MemberOption } from '@/leads/types'
import { useTenant } from '@/tenant/useTenant'
import { scheduleFollowUp } from './api'
import { setLeadStatus, statusEndsFollowUps, statusOf, useLeadStatuses } from '@/leads/leadStatus'
import { listMemberOptions } from '@/leads/api'
import { MODES, tomorrowAt11 } from './labels'
import { db } from '@/lib/supabase'
import { logActivity } from '@/leads/api'
import { ENDS_FOLLOW_UPS, TEMPERATURES, dayFromToday } from '@/leads/labels'
import { setLeadCategory } from '@/leads/CategorySelect'
import { clearLeadFollowUps } from './api'
import type { Temperature } from '@/leads/types'
import type { FollowUpMode, ScheduleInput } from './types'

/** what was saved: the lead's status, category and next follow-up (null: none) */
export type ScheduleResult = { status: string | null; category: Temperature | null; due_at: string | null }

/** Add a follow-up (pick a lead) or reschedule one lead's follow-up (the "followup modal"). */
export function ScheduleModal({
  title,
  lead,
  leads,
  leadsLoading = false,
  members: membersIn,
  defaults,
  moveTo,
  onClose,
  onSaved,
}: {
  title: string
  /** fixed lead; when missing, a lead picker is shown */
  lead?: { id: string; name: string; owner_id: string | null; lead_status_id?: string | null }
  leads?: { id: string; name: string; owner_id: string | null; lead_status_id?: string | null }[]
  /** the leads are still coming in */
  leadsLoading?: boolean
  /** the team to assign to (loaded here when not given) */
  members?: MemberOption[]
  defaults?: Partial<ScheduleInput>
  /** opened by changing the Lead Status: that status is picked, and a comment is needed */
  moveTo?: string
  onClose: () => void
  onSaved: (msg: string, result?: ScheduleResult) => void
}) {
  const tenant = useTenant()
  const { membership, can } = useAuth()
  const me = membership?.id
  const [input, setInput] = useState<ScheduleInput>(() => ({
    lead_id: lead?.id ?? '',
    due_at: defaults?.due_at ?? (moveTo ? `${dayFromToday(3)}T11:00` : tomorrowAt11()),
    mode: defaults?.mode ?? 'call',
    purpose: defaults?.purpose ?? '',
    assigned_to: defaults?.assigned_to ?? lead?.owner_id ?? me ?? '',
  }))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const canAssign = can('leads', 'assign')
  // Lead Status: set while adding the follow-up (empty: as it is)
  const statuses = useLeadStatuses(tenant.id)
  const [status, setStatus] = useState<string | null>(moveTo ?? null)
  const [loaded, setLoaded] = useState<MemberOption[]>([])
  useEffect(() => {
    if (!membersIn) void listMemberOptions(tenant.id).then(setLoaded, () => setLoaded([]))
  }, [membersIn, tenant.id])
  const members = membersIn ?? loaded
  // what happened now (saved as a call in the lead's Follow-ups), before the next follow-up
  const [comment, setComment] = useState('')
  // the lead's category: shown as it is now, changed here when picked
  const [leadCat, setLeadCat] = useState<Temperature | null>(null)
  const [cat, setCat] = useState<Temperature | ''>('')
  useEffect(() => {
    if (!input.lead_id) return
    let live = true
    void db().from('leads').select('temperature').eq('id', input.lead_id).maybeSingle().then(({ data }) => {
      if (!live) return
      const t = ((data as { temperature?: string | null } | null)?.temperature ?? null) as Temperature | null
      setLeadCat(t)
      setCat(t ?? 'new')
    })
    return () => {
      live = false
    }
  }, [input.lead_id])
  // keeps the time picked, moves the day
  const setDay = (n: number) => setInput((d) => ({ ...d, due_at: `${dayFromToday(n)}T${(d.due_at.split('T')[1] || '11:00').slice(0, 5)}` }))
  const picked = lead ?? leads?.find((l) => l.id === input.lead_id)
  const curStatus = statusOf(statuses, picked?.lead_status_id)
  const newStatus = status && status !== curStatus?.id ? statuses.find((x) => x.id === status) ?? null : null
  // Not interested / Closed, or Won / Lost: no next follow-up
  const ends = (!!cat && ENDS_FOLLOW_UPS.includes(cat)) || (!!newStatus && statusEndsFollowUps(newStatus.name))

  async function save() {
    if (!input.lead_id) return setError('Pick a lead.')
    if (newStatus && !comment.trim()) return setError(`Write a comment for the move to ${newStatus.name}.`)
    if (!ends && !input.due_at) return setError('Pick a date and time.')
    setBusy(true)
    setError(null)
    try {
      const note = newStatus ? `Lead status: ${curStatus?.name ?? '—'} → ${newStatus.name} · ${comment.trim()}` : comment.trim()
      if (comment.trim()) {
        const now = new Date().toISOString()
        const { error: e } = await db().from('follow_ups').insert({
          tenant_id: tenant.id, lead_id: input.lead_id, due_at: now, mode: input.mode, status: 'done', result_note: note,
          completed_at: now, completed_by: me ?? null, assigned_to: me ?? null, created_by: me ?? null,
        })
        if (e) throw new Error(e.message)
        if (!newStatus) await logActivity(tenant.id, me, [input.lead_id], { kind: 'note', note: comment.trim() })
      }
      if (!ends) await scheduleFollowUp(tenant.id, me, input, true)
      if (cat && cat !== (leadCat ?? 'new')) await setLeadCategory(tenant.id, me, input.lead_id, cat)
      // Not interested / Closed: no more follow-ups
      if (ends) await clearLeadFollowUps(input.lead_id)
      if (newStatus) await setLeadStatus(tenant.id, input.lead_id, newStatus.id, me, newStatus.name, comment.trim(), curStatus?.name)
      onSaved(
        newStatus ? `Moved to ${newStatus.name}${ends ? '; no more follow-ups' : ''}.` : ends ? 'Saved; no more follow-ups for this lead.' : comment.trim() ? 'Comment saved and next follow-up scheduled.' : 'Follow-up scheduled.',
        { status: newStatus?.id ?? curStatus?.id ?? null, category: cat || null, due_at: ends ? null : input.due_at },
      )
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      width={560}
      title={lead && !title.includes(lead.name) ? `${title} · ${lead.name}` : title}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={save} disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </>
      }
    >
      {newStatus && (
        <p className="muted" style={{ marginTop: 0 }}>
          From <strong>{curStatus?.name ?? '—'}</strong> → <strong>{newStatus.name}</strong>. Saved as a call in the lead’s Follow-ups.
        </p>
      )}
      <div className="form-grid">
        {!lead && (
          <div className="span-2">
            <Label htmlFor="s-lead" required>
              Lead
            </Label>
            <SearchSelect
              id="s-lead"
              value={input.lead_id || null}
              onChange={(v) => {
                const l = leads?.find((x) => x.id === v)
                setInput((d) => ({ ...d, lead_id: v ?? '', assigned_to: l?.owner_id ?? d.assigned_to }))
              }}
              options={(leads ?? []).map((l) => ({ value: l.id, label: l.name }))}
              placeholder={leadsLoading ? 'Loading leads…' : 'Search leads'}
              searchPlaceholder="Name or phone"
            />
          </div>
        )}
        {/* Lead status · Category · Assigned to, in one row */}
        <div className="span-2 sm-three">
          {!!statuses.length && (
            <div>
              <Label htmlFor="s-status">Lead status</Label>
              <SearchSelect
                id="s-status"
                value={status ?? curStatus?.id ?? null}
                onChange={(v) => setStatus(v)}
                options={statuses.filter((x) => x.is_active || x.id === curStatus?.id).map((x) => ({ value: x.id, label: x.name }))}
                placeholder="Lead status"
                searchPlaceholder="Search status…"
              />
            </div>
          )}
          <div>
            <Label htmlFor="s-cat">Category</Label>
            <Select id="s-cat" value={cat} disabled={!input.lead_id} onChange={(e) => setCat(e.target.value as Temperature)}>
              {TEMPERATURES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="s-assign">Assigned to</Label>
            <Select
              id="s-assign"
              value={input.assigned_to}
              disabled={!canAssign}
              onChange={(e) => setInput((d) => ({ ...d, assigned_to: e.target.value }))}
            >
              <option value="">— me —</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="span-2">
          <Label htmlFor="s-comment" required={!!newStatus}>
            Comment
          </Label>
          <TextArea id="s-comment" rows={3} value={comment} maxLength={2000} placeholder="What was discussed, client response" onChange={(e) => setComment(e.target.value)} />
        </div>
        {ends ? (
          <div className="span-2 muted small">{newStatus && statusEndsFollowUps(newStatus.name) ? `${newStatus.name}: ` : ''}No next follow-up needed; any pending one is cancelled.</div>
        ) : (
          <>
            <div>
              <Label htmlFor="s-due" required>
                Next follow-up
              </Label>
              <TextInput id="s-due" type="datetime-local" value={input.due_at} onChange={(e) => setInput((d) => ({ ...d, due_at: e.target.value }))} />
              <div className="quick-links">
                <button type="button" onClick={() => setDay(1)}>Tomorrow</button>·
                <button type="button" onClick={() => setDay(3)}>+3 days</button>·
                <button type="button" onClick={() => setDay(7)}>+7 days</button>
              </div>
            </div>
            <div>
              <Label htmlFor="s-mode">Mode</Label>
              <Select id="s-mode" value={input.mode} onChange={(e) => setInput((d) => ({ ...d, mode: e.target.value as FollowUpMode }))}>
                {MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="span-2">
              <Hint>Any other pending follow-up on this lead is marked “rescheduled”, so the lead has one next step.</Hint>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
