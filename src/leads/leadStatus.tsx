import { useEffect, useState, type CSSProperties } from 'react'
import { SearchSelect } from '@/components/SearchSelect'
import { ScheduleModal, type ScheduleResult } from '@/followups/ScheduleModal'
import { db } from '@/lib/supabase'

/** Lead Status (Masters → Lead statuses): one list for every business; a lead without one counts as the first (Inquiry) */
export type LeadStatus = { id: string; name: string; color: string; is_active: boolean; sort_order: number }

const cache = new Map<string, Promise<LeadStatus[]>>()
export function listLeadStatuses(tenantId: string, fresh = false): Promise<LeadStatus[]> {
  if (fresh || !cache.has(tenantId))
    cache.set(
      tenantId,
      Promise.resolve(
        db()
          .from('lead_statuses')
          .select('id, name, color, is_active, sort_order')
          .eq('tenant_id', tenantId)
          .order('sort_order')
          .order('name')
          .then(({ data }) => (data ?? []) as LeadStatus[]),
      ),
    )
  return cache.get(tenantId)!
}

/** the workspace's statuses (empty: the workspace has none, so nothing about them shows) */
export function useLeadStatuses(tenantId: string) {
  const [list, setList] = useState<LeadStatus[]>([])
  useEffect(() => {
    let live = true
    void listLeadStatuses(tenantId).then((l) => live && setList(l), () => live && setList([]))
    return () => {
      live = false
    }
  }, [tenantId])
  return list
}

/** a lead's status: its own, else the first active one (Inquiry) */
export const statusOf = (list: LeadStatus[], id: string | null | undefined) => list.find((s) => s.id === id) ?? list.find((s) => s.is_active) ?? null

/** sets a lead's status, with a line in its activity */
export async function setLeadStatus(tenantId: string, leadId: string, statusId: string, memberId: string | undefined, name: string, comment?: string, fromName?: string) {
  const { error } = await db().from('leads').update({ lead_status_id: statusId }).eq('id', leadId)
  if (error) throw new Error(error.message)
  const head = fromName ? `Lead status: ${fromName} → ${name}` : `Lead status: ${name}`
  const note = comment?.trim() ? `${head}\n${comment.trim()}` : head
  await db().from('lead_activities').insert({ tenant_id: tenantId, lead_id: leadId, kind: 'note', note, member_id: memberId ?? null })
}

/** Won / Lost: the deal is over, so no next follow-up (any pending one is cancelled) */
export const statusEndsFollowUps = (name: string) => /^(won|lost)$/i.test(name.trim())

/** the coloured status pill */
export function StatusPill({ s }: { s: LeadStatus | null }) {
  if (!s) return <span className="muted">—</span>
  return (
    <span className="stage-pill" style={{ ['--c' as string]: s.color }}>
      {s.name}
    </span>
  )
}

/** the lead page's status picker (searchable); saves at once */
export function LeadStatusSelect({
  tenantId,
  lead,
  value,
  canEdit,
  onChanged,
  variant = 'chip',
}: {
  tenantId: string
  /** the lead (its name for the pop-up's title, its owner for "Assigned to") */
  lead: { id: string; name: string; owner_id: string | null }
  value: string | null
  canEdit: boolean
  /** saved: the new status, category and next follow-up */
  onChanged: (r: ScheduleResult, msg: string) => void
  /** chip: a small coloured pill (lead page header); field: a regular dropdown box (Leads list rows) */
  variant?: 'chip' | 'field'
}) {
  const list = useLeadStatuses(tenantId)
  const [pending, setPending] = useState<string | null>(null)
  if (!list.length) return null
  const cur = statusOf(list, value)
  if (!canEdit) return <StatusPill s={cur} />
  return (
    <div className={variant === 'chip' ? 'status-select-wrap' : 'status-field-wrap'} title="Lead status">
      <SearchSelect
        value={cur?.id ?? null}
        className={variant === 'chip' ? 'input-sm status-select' : 'input-sm'}
        style={variant === 'chip' && cur?.color ? ({ ['--c' as string]: cur.color } as CSSProperties) : undefined}
        placeholder="Lead status"
        searchPlaceholder="Search status…"
        options={list.filter((s) => s.is_active || s.id === cur?.id).map((s) => ({ value: s.id, label: s.name }))}
        onChange={(v) => {
          if (!v || v === cur?.id) return
          setPending(v)
        }}
      />
      {pending && (
        // the "followup modal", with the new status picked and a comment needed
        <ScheduleModal
          title="Follow-up"
          lead={{ ...lead, lead_status_id: cur?.id ?? null }}
          moveTo={pending}
          onClose={() => setPending(null)}
          onSaved={(msg, r) => {
            setPending(null)
            if (r) onChanged(r, msg)
          }}
        />
      )}
    </div>
  )
}
