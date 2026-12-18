import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { SearchOption } from './SearchSelect'

/**
 * A filter that takes several values: the trigger looks like SearchSelect, the list has a search box and a checkbox
 * per option. Nothing ticked = the placeholder ("All …"). The list opens over the page, like SearchSelect.
 */
export function MultiSelect({
  value,
  onChange,
  options,
  placeholder = 'All',
  searchPlaceholder = 'Search…',
  noun,
  className,
  style,
  ariaLabel,
  noAll,
}: {
  value: string[]
  onChange: (value: string[]) => void
  options: SearchOption[]
  /** shown when nothing is ticked, e.g. "All statuses" */
  placeholder?: string
  searchPlaceholder?: string
  /** for "3 statuses": the plural word */
  noun?: string
  className?: string
  style?: CSSProperties
  ariaLabel?: string
  /** a form field, not a filter: no "nothing ticked = all" row (the placeholder just says what to pick) */
  noAll?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<CSSProperties | null>(null)
  const close = useCallback(() => {
    setOpen(false)
    setQuery('')
  }, [])
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!ref.current?.contains(t) && !menuRef.current?.contains(t)) close()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open, close])
  const place = useCallback(() => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    if (r.bottom < 0 || r.top > window.innerHeight) return close()
    const below = window.innerHeight - r.bottom - 8
    const above = r.top - 8
    const up = below < 280 && above > below
    const room = Math.max(160, Math.min(360, up ? above : below))
    // wide enough for the longest name (up to 460px and the screen), never narrower than the field
    const longest = options.reduce((n, o) => Math.max(n, String(o.label ?? '').length), 0)
    const width = Math.min(Math.max(r.width, 240, longest * 7.6 + 72), 460, window.innerWidth - 16)
    const left = Math.min(r.left, window.innerWidth - width - 8)
    setPos({ position: 'fixed', left: Math.max(8, left), width, ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }), maxHeight: room })
  }, [close, options])
  useLayoutEffect(() => {
    if (!open) return setPos(null)
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open, place])

  const on = useMemo(() => new Set(value), [value])
  const picked = options.filter((o) => on.has(o.value))
  const label = !picked.length ? '' : picked.length === 1 ? picked[0].label : picked.length === 2 ? `${picked[0].label}, ${picked[1].label}` : `${picked.length} ${noun ?? 'selected'}`
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options
  }, [options, query])
  const toggle = (v: string) => onChange(on.has(v) ? value.filter((x) => x !== v) : [...value, v])

  return (
    <div ref={ref} className="ss" style={style?.width ? { width: style.width } : undefined}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        style={style}
        onClick={() => setOpen((o) => !o)}
        className={cn('input ss-trigger', className, open && 'is-open')}
      >
        <span className={cn('ss-value', !label && 'ss-placeholder')}>{label || placeholder}</span>
        <ChevronDown size={15} />
      </button>
      {open &&
        pos &&
        createPortal(
          <div ref={menuRef} data-popover className="multi-menu ss-menu ss-float" style={pos} onMouseDown={(e) => e.stopPropagation()}>
            <div className="ss-search">
              <div className="input-wrap">
                <Search size={15} />
                <input
                  autoFocus
                  className="input input-sm"
                  value={query}
                  placeholder={searchPlaceholder}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault()
                      e.stopPropagation()
                      close()
                    }
                  }}
                />
              </div>
            </div>
            <ul role="listbox" aria-multiselectable className="ss-list">
              {!noAll && <li>
                <button type="button" className={cn('multi-opt is-check', !value.length && 'is-on')} onClick={() => onChange([])}>
                  <span className="multi-box">{!value.length && <Check size={12} />}</span>
                  <span className="cell-clip">{placeholder}</span>
                </button>
              </li>}
              {shown.length === 0 ? (
                <li className="ss-empty">No matches</li>
              ) : (
                shown.map((o) => (
                  <li key={o.value} role="option" aria-selected={on.has(o.value)}>
                    <button type="button" className={cn('multi-opt is-check', on.has(o.value) && 'is-on')} onClick={() => toggle(o.value)}>
                      <span className="multi-box">{on.has(o.value) && <Check size={12} />}</span>
                      <span className="cell-clip">{o.label}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  )
}
