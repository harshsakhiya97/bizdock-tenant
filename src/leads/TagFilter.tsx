import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Search, Tag } from 'lucide-react'
import { cn } from '@/lib/cn'

/** Leads filter: tick one or more tags (each with how many leads have it); a lead with any of them shows */
export function TagFilter({ value, onChange, counts }: { value: string[]; onChange: (v: string[]) => void; counts: { tag: string; n: number }[] }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const ref = useRef<HTMLDivElement>(null)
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
  const shown = counts.filter((x) => x.tag.toLowerCase().includes(q.trim().toLowerCase()))
  const toggle = (t: string) => onChange(value.includes(t) ? value.filter((x) => x !== t) : [...value, t])
  const label = !value.length ? 'Tags' : value.length === 1 ? value[0] : `${value.length} tags`
  return (
    <div ref={ref} className="ss bp" style={{ width: 170 }}>
      <button type="button" className={cn('input input-sm ss-trigger filter-select', open && 'is-open', value.length > 0 && 'bp-set')} onClick={() => setOpen((o) => !o)} aria-label="Tags">
        <span className="rt-value">
          <Tag size={13} />
          <span className="rt-text">{label}</span>
        </span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div data-popover className="multi-menu ss-menu bp-menu" style={{ width: 280 }}>
          <div className="ss-search">
            <div className="input-wrap">
              <Search size={15} />
              <input autoFocus className="input input-sm" value={q} placeholder="Search tags" onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <ul className="ss-list">
            {shown.length === 0 ? (
              <li className="ss-empty">{counts.length ? 'No matches' : 'No tags on these leads yet'}</li>
            ) : (
              shown.map((x) => {
                const on = value.includes(x.tag)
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
            <button type="button" className="link-btn" onClick={() => onChange([])} disabled={!value.length}>
              Clear
            </button>
            <span className="muted small">Leads with any ticked tag</span>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
