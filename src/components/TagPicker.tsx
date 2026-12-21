import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Plus, Search, Tag, X } from 'lucide-react'
import { useTenant } from '@/tenant/useTenant'
import { cn } from '@/lib/cn'
import { listLeadTags } from '@/erp/reports'

/** pick lead tags: type to search the workspace's tags (with how many leads have each) or add a new one; several allowed */
export function TagPicker({ id, value, onChange, placeholder = 'Type or pick tags', compact }: { id?: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string; compact?: boolean }) {
  const tenant = useTenant()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [all, setAll] = useState<{ tag: string; n: number }[] | null>(null)
  const ref = useRef<HTMLDivElement>(null)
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
  const term = q.trim().replace(/,/g, ' ')
  const toggle = (t: string) => onChange(value.includes(t) ? value.filter((x) => x !== t) : [...value, t])
  const list = [...(all ?? []), ...value.filter((t) => !(all ?? []).some((x) => x.tag === t)).map((tag) => ({ tag, n: 0 }))]
  const shown = list.filter((x) => x.tag.toLowerCase().includes(term.toLowerCase()))
  const canAdd = !!term && !list.some((x) => x.tag.toLowerCase() === term.toLowerCase())
  const add = () => {
    if (canAdd) onChange([...value, term])
    else {
      const hit = list.find((x) => x.tag.toLowerCase() === term.toLowerCase())
      if (hit && !value.includes(hit.tag)) onChange([...value, hit.tag])
    }
    setQ('')
  }
  return (
    <div ref={ref} className={cn('ss bp rt', compact && 'rt-compact')}>
      <button type="button" id={id} className={cn('input input-sm ss-trigger', open && 'is-open', value.length > 0 && 'bp-set')} onClick={() => setOpen((o) => !o)}>
        <span className="rt-value">
          <Tag size={13} />
          <span className="rt-text" title={value.join(', ')}>{value.length ? (compact && value.length > 1 ? `${value.length} tags` : value.join(', ')) : placeholder}</span>
        </span>
        <ChevronDown size={15} />
      </button>
      {value.length > 0 && !compact && (
        <div className="row" style={{ gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
          {value.map((t) => (
            <span key={t} className="tag-chip tag-chip-sm">
              {t}
              <button type="button" className="link-btn" aria-label={`Remove ${t}`} onClick={() => toggle(t)} style={{ marginLeft: 4, display: 'inline-flex' }}>
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
      {open && (
        <div data-popover className="multi-menu ss-menu bp-menu">
          <div className="ss-search">
            <div className="input-wrap">
              <Search size={15} />
              <input
                autoFocus
                className="input input-sm"
                value={q}
                placeholder="Search or type a new tag, Enter to add"
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    if (term) add()
                  }
                }}
              />
            </div>
          </div>
          <ul className="ss-list">
            {canAdd && (
              <li>
                <button type="button" className="multi-opt" onClick={add}>
                  <span className="row" style={{ gap: 8 }}>
                    <Plus size={14} /> Add “{term}”
                  </span>
                </button>
              </li>
            )}
            {!all ? (
              <li className="ss-empty">Loading tags…</li>
            ) : shown.length === 0 && !canAdd ? (
              <li className="ss-empty">No tags yet. Type one to add it.</li>
            ) : (
              shown.map((x) => {
                const on = value.includes(x.tag)
                return (
                  <li key={x.tag}>
                    <button type="button" className={cn('multi-opt', on && 'is-on')} onClick={() => toggle(x.tag)}>
                      <span className="row" style={{ gap: 8, minWidth: 0 }}>
                        <input type="checkbox" readOnly checked={on} tabIndex={-1} />
                        <span className="cell-clip">{x.tag}</span>
                        {x.n > 0 && <span className="muted small">{x.n.toLocaleString('en-IN')}</span>}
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
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
