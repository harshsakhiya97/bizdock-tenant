import { useEffect, useState } from 'react'
import { CalendarClock, CalendarPlus, History, MapPin, Pencil, Phone } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { SearchSelect } from '@/components/SearchSelect'
import { ScheduleModal } from '@/followups/ScheduleModal'
import { cn } from '@/lib/cn'
import { useTenant } from '@/tenant/useTenant'
import { leadWebinarTypes, useWebinarTypes } from '@/webinars/webinarTypes'
import { CategorySelect } from './CategorySelect'
import { WaTemplatePicker } from './WaTemplatePicker'
import { logActivity, updateLeads } from './api'
import { tempOf } from './labels'
import { LeadStatusSelect } from './leadStatus'
import type { MemberOption, Temperature } from './types'

/** a lead / customer as the list has it */
export type WorkRow = {
  id: string
  first_name: string
  last_name: string | null
  phone: string
  city: string | null
  source_id: string | null
  owner_id: string | null
  lead_status_id?: string | null
  temperature: string | null
  tags: string[] | null
  created_at: string
  first_date: string | null
  last_course: string | null
  next_follow_up_at: string | null
}

const when = (d: string | null) => {
  if (!d) return ''
  const x = new Date(d.length === 10 ? `${d}T00:00:00` : d)
  const today = new Date().toDateString() === x.toDateString()
  const day = today ? 'Today' : x.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '-')
  return d.length === 10 ? day : `${day}, ${x.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase()}`
}
const digits = (p: string) => p.replace(/\D/g, '')

/**
 * Leads / Customers as working rows: who they are (details) · Lead Status, Category and Owner changed in place ·
 * a note typed + Enter · edit, call, WhatsApp, history and schedule a follow-up.
 */
export function LeadWorkList({
  rows,
  students,
  members,
  srcName,
  noOwner,
  loading,
  onPatch,
  onNotice,
}: {
  rows: WorkRow[]
  students: boolean
  members: MemberOption[]
  srcName: (id: string | null) => string
  noOwner: boolean
  loading: boolean
  onPatch: (id: string, patch: Partial<WorkRow>) => void
  onNotice: (n: { ok?: string; error?: string }) => void
}) {
  const tenant = useTenant()
  const { membership, can } = useAuth()
  const me = membership?.id
  const navigate = useNavigate()
  const canEdit = can('leads', 'edit') || can('follow_ups', 'add')
  const canAssign = can('leads', 'assign')
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<string | null>(null)
  const [schedule, setSchedule] = useState<WorkRow | null>(null)
  // rows ticked for a bulk assign (cleared when the list changes)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [bulkOwner, setBulkOwner] = useState('')
  const [bulkBusy, setBulkBusy] = useState(false)
  // each row's webinar type (Parenting Webinar / Parenting Coach Webinar): its registrations, else its imported tags
  const wTypes = useWebinarTypes(tenant.id)
  const [rowTypes, setRowTypes] = useState<Record<string, string[]>>({})
  const rowKey = rows.map((r) => r.id).join(',')
  useEffect(() => {
    let live = true
    void leadWebinarTypes(rows, wTypes).then((m) => live && setRowTypes(m), () => live && setRowTypes({}))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowKey, wTypes])
  useEffect(() => setPicked(new Set()), [rowKey])
  const pickedIds = rows.filter((r) => picked.has(r.id)).map((r) => r.id)
  const allPicked = rows.length > 0 && pickedIds.length === rows.length
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const showPick = canAssign && !noOwner
  const base = students ? '/customers' : '/leads'
  const name = (r: WorkRow) => [r.first_name, r.last_name].filter(Boolean).join(' ')

  async function addNote(r: WorkRow) {
    const text = (notes[r.id] ?? '').trim()
    if (!text) return
    setSaving(r.id)
    try {
      await logActivity(tenant.id, me, [r.id], { kind: 'note', note: text })
      setNotes((n) => ({ ...n, [r.id]: '' }))
      onNotice({ ok: `Note added to ${name(r)}.` })
    } catch (e) {
      onNotice({ error: (e as Error).message })
    }
    setSaving(null)
  }

  async function assign(r: WorkRow, to: string | null) {
    if ((to ?? null) === r.owner_id) return
    try {
      await updateLeads([r.id], { owner_id: to })
      await logActivity(tenant.id, me, [r.id], { kind: 'assigned', note: to ? `Assigned to ${members.find((m) => m.id === to)?.name ?? 'a team member'}` : 'Unassigned' })
      onPatch(r.id, { owner_id: to })
    } catch (e) {
      onNotice({ error: (e as Error).message })
    }
  }

  async function bulkAssign() {
    if (!bulkOwner || !pickedIds.length) return
    const to = bulkOwner === 'none' ? null : bulkOwner
    const ids = pickedIds
    setBulkBusy(true)
    try {
      await updateLeads(ids, { owner_id: to })
      await logActivity(tenant.id, me, ids, { kind: 'assigned', note: to ? `Assigned to ${members.find((m) => m.id === to)?.name ?? 'a team member'}` : 'Unassigned' })
      for (const id of ids) onPatch(id, { owner_id: to })
      setPicked(new Set())
      setBulkOwner('')
      onNotice({ ok: `${ids.length} ${ids.length === 1 ? 'lead' : 'leads'} ${to ? `assigned to ${members.find((m) => m.id === to)?.name ?? 'a team member'}` : 'unassigned'}.` })
    } catch (e) {
      onNotice({ error: (e as Error).message })
    }
    setBulkBusy(false)
  }

  return (
    <>
      {showPick && (
        <div className="lw-pickbar">
          <label className="lw-pickall">
            <input type="checkbox" className="lw-check" aria-label="Select all" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)))} />
            <span>{pickedIds.length ? `${pickedIds.length} selected` : 'Select all'}</span>
          </label>
          {pickedIds.length > 0 && (
            <span className="bulk-group">
              <div style={{ minWidth: 200 }}>
                <SearchSelect
                  value={bulkOwner}
                  className="input-sm"
                  placeholder="Assign to…"
                  searchPlaceholder="Search team…"
                  options={[{ value: 'none', label: 'Unassigned' }, ...members.map((m) => ({ value: m.id, label: m.name }))]}
                  onChange={(v) => setBulkOwner(v ?? '')}
                />
              </div>
              <button type="button" className="btn btn-primary btn-sm" disabled={!bulkOwner || bulkBusy} onClick={() => void bulkAssign()}>
                {bulkBusy ? 'Assigning…' : 'Assign'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicked(new Set())}>
                Clear
              </button>
            </span>
          )}
        </div>
      )}
      <div className={cn('lw-list', loading && 'is-loading')}>
        {rows.map((r) => {
          const t = tempOf(r.temperature as Temperature | null)
          // a tag that only repeats the source (e.g. TagMango) isn't shown twice
          const src = (srcName(r.source_id) ?? '').trim().toLowerCase()
          const chips = [...(students && r.last_course ? [r.last_course] : []), ...(r.tags ?? []).filter((g) => !src || g.trim().toLowerCase() !== src)].slice(0, 3)
          const ownerName = members.find((m) => m.id === r.owner_id)?.name
          return (
            <div key={r.id} className={cn('lw-row', showPick && 'has-pick', picked.has(r.id) && 'is-picked')}>
              {showPick && <input type="checkbox" className="lw-check" aria-label={`Select ${name(r)}`} checked={picked.has(r.id)} onChange={() => toggle(r.id)} />}
              <div className="lw-who">
                <button type="button" className="lw-name" onClick={() => navigate(`${base}/${r.id}`)} title={name(r)}>
                  {name(r)}
                </button>
                <div className="lw-meta">
                  {t && <span className={cn('badge', t.tone)}>{t.label}</span>}
                  {srcName(r.source_id) && <span className="badge badge-muted">{srcName(r.source_id)}</span>}
                </div>
                <div className="lw-line">
                  <CalendarClock size={13} /> {when(students ? r.first_date : r.created_at)}
                </div>
                <div className="lw-line">
                  <Phone size={13} /> {r.phone}
                </div>
                {r.city && (
                  <div className="lw-line">
                    <MapPin size={13} /> {r.city}
                  </div>
                )}
                {!!(chips.length || rowTypes[r.id]?.length) && (
                  <div className="lw-chips">
                    {(rowTypes[r.id] ?? []).map((c) => (
                      <span key={`type:${c}`} className="lw-chip is-type" title={`Webinar type: ${c}`}>
                        {c}
                      </span>
                    ))}
                    {chips.map((c) => (
                      <span key={c} className="lw-chip" title={c}>
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="lw-controls">
                <LeadStatusSelect
                  tenantId={tenant.id}
                  lead={{ id: r.id, name: name(r), owner_id: r.owner_id }}
                  value={r.lead_status_id ?? null}
                  canEdit={canEdit}
                  variant="field"
                  onChanged={(x, msg) => {
                    onPatch(r.id, { lead_status_id: x.status, temperature: x.category, next_follow_up_at: x.due_at, ...(!r.owner_id && me ? { owner_id: me } : {}) })
                    onNotice({ ok: msg })
                  }}
                />
                <CategorySelect
                  tenantId={tenant.id}
                  memberId={me}
                  leadId={r.id}
                  value={r.temperature as Temperature | null}
                  canEdit={canEdit}
                  onChanged={(v) => onPatch(r.id, { temperature: v })}
                  variant="field"
                />
                {!noOwner &&
                  (canAssign ? (
                    <div className="lw-owner-wrap" title="Owner">
                      <SearchSelect
                        value={r.owner_id ?? ''}
                        className="input-sm"
                        placeholder="Unassigned"
                        searchPlaceholder="Search team…"
                        options={[{ value: '', label: 'Unassigned' }, ...members.map((m) => ({ value: m.id, label: m.name }))]}
                        onChange={(v) => void assign(r, v || null)}
                      />
                    </div>
                  ) : (
                    <span className={cn('lw-owner', !ownerName && 'muted')}>{ownerName ?? 'Unassigned'}</span>
                  ))}
                {canEdit && (
                  <input
                    className="input input-sm lw-note"
                    placeholder="Note + Enter"
                    value={notes[r.id] ?? ''}
                    disabled={saving === r.id}
                    onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                    onKeyDown={(e) => e.key === 'Enter' && void addNote(r)}
                  />
                )}
              </div>

              <div className="lw-actions">
                <button type="button" className="btn btn-ghost btn-icon" title="Open / edit" onClick={() => navigate(`${base}/${r.id}`)}>
                  <Pencil size={17} />
                </button>
                <a className="btn btn-ghost btn-icon" title="Call" href={`tel:${digits(r.phone).length === 10 ? `+91${digits(r.phone)}` : r.phone}`}>
                  <Phone size={17} />
                </a>
                <WaTemplatePicker tenantId={tenant.id} memberId={me} lead={r} />
                <button type="button" className="btn btn-ghost btn-icon" title="Follow-ups and history" onClick={() => navigate(`${base}/${r.id}?tab=followups`)}>
                  <History size={17} />
                </button>
                {canEdit && (
                  <button type="button" className="btn btn-ghost btn-icon" title={r.next_follow_up_at ? `Next follow-up ${when(r.next_follow_up_at)} · reschedule` : 'Schedule a follow-up'} onClick={() => setSchedule(r)}>
                    <CalendarPlus size={17} />
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {schedule && (
        <ScheduleModal
          title={`Follow-up · ${name(schedule)}`}
          lead={{ id: schedule.id, name: name(schedule), owner_id: schedule.owner_id, lead_status_id: schedule.lead_status_id ?? null }}
          members={members}
          onClose={() => setSchedule(null)}
          onSaved={(msg) => {
            // the first follow-up makes an unassigned lead the person's own
            if (!schedule.owner_id && me) onPatch(schedule.id, { owner_id: me })
            setSchedule(null)
            onNotice({ ok: msg })
          }}
        />
      )}
    </>
  )
}
