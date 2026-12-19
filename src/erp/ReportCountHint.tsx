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
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setC(null)
  }, [reportId])
  useEffect(() => {
    setError(false)
    if (!reportId) return
    setBusy(true)
    let live = true
    erpReportCount(tenant.id, reportId)
      .then(
        (r) => live && setC(r),
        () => live && setError(true),
      )
      .finally(() => live && setBusy(false))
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
          <Users size={14} /> <b>{n(c.total)}</b> people in this report{busy && <span className="muted"> · updating…</span>}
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

/** a searchable tag dropdown with tick boxes (Select all at the top); a new tag can be typed in. Saved once, on Done / closing. */
function ReportTags({ reportId, value, disabled, onSaved }: { reportId: string; value: string[]; disabled: boolean; onSaved: () => void }) {
  const tenant = useTenant()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [all, setAll] = useState<{ tag: string; n: number }[] | null>(null)
  const [saved, setSaved] = useState<string[]>(value)
  const [picked, setPicked] = useState<string[]>(value)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const draft = useRef(picked)
  draft.current = picked
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))
  useEffect(() => {
    setSaved(value)
    setPicked(value)
  }, [value])
  useEffect(() => {
    if (open && !all) listLeadTags(tenant.id).then(setAll, () => setAll([]))
  }, [open, all, tenant.id])
  async function close() {
    setOpen(false)
    setQ('')
    const next = draft.current
    if (same(next, saved)) return
    setSaving(true)
    setErr('')
    try {
      const v = await setReportTags(reportId, next)
      setSaved(v)
      setPicked(v)
      onSaved()
    } catch (e) {
      setErr((e as Error).message)
      setPicked(saved)
    }
    setSaving(false)
  }
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && void closeRef.current()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && void closeRef.current()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const toggle = (t: string) => setPicked((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]))
  const term = q.trim()
  const list = [...(all ?? []), ...picked.filter((t) => !(all ?? []).some((x) => x.tag === t)).map((tag) => ({ tag, n: 0 }))]
  const shown = list.filter((x) => x.tag.toLowerCase().includes(term.toLowerCase()))
  const canAdd = term && !list.some((x) => x.tag.toLowerCase() === term.toLowerCase())
  const allOn = shown.length > 0 && shown.every((x) => picked.includes(x.tag))
  const selectAll = () =>
    setPicked((p) => (allOn ? p.filter((t) => !shown.some((x) => x.tag === t)) : [...new Set([...p, ...shown.map((x) => x.tag)])]))
  return (
    <div>
      <span className="field-label">Lead tags in this report</span>
      <div ref={ref} className="ss bp rt">
        <button
          type="button"
          className={cn('input input-sm ss-trigger', open && 'is-open', picked.length > 0 && 'bp-set')}
          onClick={() => (open ? void close() : setOpen(true))}
          disabled={disabled || saving}
          aria-label="Lead tags in this report"
        >
          <span className="rt-value">
            <Tag size={13} />
            <span className="rt-text">{saving ? 'Saving…' : picked.length ? picked.join(', ') : 'No tags yet'}</span>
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
              {shown.length > 0 && (
                <li>
                  <button type="button" className={cn('multi-opt rt-all', allOn && 'is-on')} onClick={selectAll}>
                    <span className="row" style={{ gap: 8 }}>
                      <input type="checkbox" readOnly checked={allOn} tabIndex={-1} />
                      <b>{term ? 'Select all shown' : 'Select all'}</b>
                    </span>
                  </button>
                </li>
              )}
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
                      <button type="button" className={cn('multi-opt', on && 'is-on')} onClick={() => toggle(x.tag)}>
                        <span className="row" style={{ gap: 8, minWidth: 0 }}>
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
            <div className="bp-foot">
              <button type="button" className="link-btn" onClick={() => setPicked([])} disabled={!picked.length}>
                Clear
              </button>
              <span className="muted small">{picked.length} picked</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void close()}>
                Done
              </button>
            </div>
          </div>
        )}
      </div>
      <p className="field-hint">Tick the tags, then Done (saved once). Leads with any of these tags join this report by themselves (import them under Leads → Import with a Tags column).</p>
      {err && <p className="err-text">{err}</p>}
    </div>
  )
}
