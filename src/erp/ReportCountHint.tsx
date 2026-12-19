import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Plus, Search, Tag, Users } from 'lucide-react'
import { useTenant } from '@/tenant/useTenant'
import { cn } from '@/lib/cn'
import { erpReportCount, listLeadTags, setReportTags, type ReportCount } from './reports'

/**
 * "22,112 people in this report": hover it for how many students / enquiries (live from the ERP) and how many leads
 * per linked tag. Under it, the lead tags linked to the report: every lead with one of them (imported / pasted) is in it too.
 */
export function ReportCountHint({ reportId, canEdit = true }: { reportId: string; canEdit?: boolean }) {
  const tenant = useTenant()
  const [c, setC] = useState<ReportCount | null>(null)
  const [error, setError] = useState(false)
  const [round, setRound] = useState(0)
  useEffect(() => {
    setC(null)
    setError(false)
    if (!reportId) return
    let live = true
    erpReportCount(tenant.id, reportId).then(
      (r) => live && setC(r),
      () => live && setError(true),
    )
    return () => {
      live = false
    }
  }, [tenant.id, reportId, round])
  if (!reportId) return null
  if (error) return <p className="small muted">Couldn’t count this report just now.</p>
  if (!c) return <p className="small muted">Counting…</p>
  const n = (x: number) => x.toLocaleString('en-IN')
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="rc">
        <span className="rc-total" tabIndex={0}>
          <Users size={14} /> <b>{n(c.total)}</b> people in this report
          <span className="rc-pop" role="tooltip">
            {c.parts.map((x) => (
              <span key={x.label} className="rc-row">
                <span>{x.label}</span>
                <b>{n(x.n)}</b>
              </span>
            ))}
            {c.tags.length > 0 && <span className="rc-head">Leads by tag</span>}
            {c.tags.map((x) => (
              <span key={x.label} className="rc-row">
                <span className="cell-clip">{x.label}</span>
                <b>{n(x.n)}</b>
              </span>
            ))}
          </span>
        </span>
      </div>
      <ReportTags reportId={reportId} value={c.lead_tags ?? []} disabled={!canEdit} onSaved={() => setRound((x) => x + 1)} />
    </div>
  )
}

/** a searchable tag dropdown with tick boxes; a new tag can be typed in. Saves on each tick. */
function ReportTags({ reportId, value, disabled, onSaved }: { reportId: string; value: string[]; disabled: boolean; onSaved: () => void }) {
  const tenant = useTenant()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [all, setAll] = useState<{ tag: string; n: number }[] | null>(null)
  const [picked, setPicked] = useState<string[]>(value)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => setPicked(value), [value])
  useEffect(() => {
    if (open && !all) listLeadTags(tenant.id).then(setAll, () => setAll([]))
  }, [open, all, tenant.id])
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  async function save(next: string[]) {
    setPicked(next)
    setSaving(true)
    setErr('')
    try {
      setPicked(await setReportTags(reportId, next))
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setPicked(value)
    }
    setSaving(false)
  }
  const toggle = (t: string) => void save(picked.includes(t) ? picked.filter((x) => x !== t) : [...picked, t])
  const term = q.trim()
  const list = [...(all ?? []), ...picked.filter((t) => !(all ?? []).some((x) => x.tag === t)).map((tag) => ({ tag, n: 0 }))]
  const shown = list.filter((x) => x.tag.toLowerCase().includes(term.toLowerCase()))
  const canAdd = term && !list.some((x) => x.tag.toLowerCase() === term.toLowerCase())
  return (
    <div>
      <span className="field-label">Lead tags in this report</span>
      <div ref={ref} className="ss bp">
        <button type="button" className={cn('input input-sm ss-trigger', open && 'is-open', picked.length > 0 && 'bp-set')} onClick={() => setOpen((o) => !o)} disabled={disabled} aria-label="Lead tags in this report">
          <span className="ss-value">
            <Tag size={13} /> {picked.length ? picked.join(', ') : 'No tags yet'}
          </span>
          <ChevronDown size={15} />
        </button>
        {open && (
          <div data-popover className="multi-menu ss-menu bp-menu">
            <div className="ss-search">
              <div className="input-wrap">
                <Search size={15} />
                <input autoFocus className="input input-sm" value={q} placeholder="Search or type a new tag" onChange={(e) => setQ(e.target.value)} />
              </div>
            </div>
            <ul className="ss-list">
              {canAdd && (
                <li>
                  <button type="button" className="multi-opt" onClick={() => (toggle(term), setQ(''))}>
                    <span className="row" style={{ gap: 8 }}>
                      <Plus size={14} /> Add “{term}”
                    </span>
                  </button>
                </li>
              )}
              {!all ? (
                <li className="ss-empty">Loading tags…</li>
              ) : shown.length === 0 && !canAdd ? (
                <li className="ss-empty">No tags yet. Import leads with a Tags column.</li>
              ) : (
                shown.map((x) => {
                  const on = picked.includes(x.tag)
                  return (
                    <li key={x.tag}>
                      <button type="button" className={cn('multi-opt', on && 'is-on')} onClick={() => toggle(x.tag)} disabled={saving}>
                        <span className="row" style={{ gap: 8 }}>
                          <input type="checkbox" readOnly checked={on} tabIndex={-1} />
                          <span className="cell-clip">{x.tag}</span>
                          <span className="muted small">{x.n.toLocaleString('en-IN')}</span>
                        </span>
                        {on && <Check size={14} />}
                      </button>
                    </li>
                  )
                })
              )}
            </ul>
          </div>
        )}
      </div>
      <p className="field-hint">Leads with any of these tags join this report by themselves (import them under Leads → Import with a Tags column).</p>
      {err && <p className="err-text">{err}</p>}
    </div>
  )
}
