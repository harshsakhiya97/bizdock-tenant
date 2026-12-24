import { APPR, EDIT, FIELD_LABEL, fmtDay, fmtDur, PRIO, SUB, type VeChange } from './api'
import type { useVe } from './useVe'

type Ve = ReturnType<typeof useVe>

/** a history value in words (names, lengths, statuses) */
export function valueText(field: string, v: string | null, ve: Ve) {
  if (v == null || v === '') return '—'
  if (field === 'assigned_to') return ve.nameOf(v)
  if (field === 'type_id') return ve.typeName(v)
  if (field.endsWith('_sec')) return fmtDur(Number(v))
  if (field === 'editing_status') return EDIT[v as keyof typeof EDIT]?.label ?? v
  if (field === 'submission_status') return SUB[v as keyof typeof SUB]?.label ?? v
  if (field === 'approval_status') return APPR[v as keyof typeof APPR]?.label ?? v
  if (field === 'priority') return PRIO[v as keyof typeof PRIO]?.label ?? v
  if (field === 'deadline' || field === 'done_on') return fmtDay(v)
  if (field === 'points_manual') return v === 'true' ? 'Yes' : 'No'
  if (field === 'archived_at') return 'Deleted'
  return v
}

/** "Final length: 12:00 → 10:30" */
export function ChangeValue({ h, ve }: { h: VeChange; ve: Ve }) {
  return (
    <>
      <b>{FIELD_LABEL[h.field] ?? h.field}</b>: {valueText(h.field, h.old_value, ve)} → {valueText(h.field, h.new_value, ve)}
    </>
  )
}
