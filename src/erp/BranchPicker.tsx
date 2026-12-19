import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { ErpBranch } from './api'

/** branches: only these (one or more), or all except these */
export type BranchPick = { mode: 'only' | 'except'; ids: number[] }
export const ALL_BRANCHES: BranchPick = { mode: 'only', ids: [] }
export const branchArgs = (b: BranchPick) => (b.mode === 'only' ? { branches: b.ids, exclude: [] } : { branches: [], exclude: b.ids })

export function branchLabel(b: BranchPick, list: ErpBranch[]) {
  if (!b.ids.length) return 'All branches'
  const names = b.ids.map((id) => list.find((x) => x.id === id)?.name ?? `#${id}`)
  const text = names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ')
  return b.mode === 'only' ? text : `All except ${text}`
}

/** a searchable branch dropdown with tick boxes: pick several, or exclude some */
export function BranchPicker({ value, onChange, branches }: { value: BranchPick; onChange: (v: BranchPick) => void; branches: ErpBranch[] }) {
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
  const shown = branches.filter((b) => b.name.toLowerCase().includes(q.trim().toLowerCase()))
  const toggle = (id: number) => onChange({ ...value, ids: value.ids.includes(id) ? value.ids.filter((x) => x !== id) : [...value.ids, id] })
  return (
    <div ref={ref} className="ss bp" style={{ width: 210 }}>
      <button type="button" className={cn('input input-sm ss-trigger', open && 'is-open', value.ids.length > 0 && 'bp-set')} onClick={() => setOpen((o) => !o)} aria-label="Branches">
        <span className="ss-value">{branchLabel(value, branches)}</span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div data-popover className="multi-menu ss-menu bp-menu">
          <div className="seg bp-mode" role="group" aria-label="Show">
            <button type="button" className={cn(value.mode === 'only' && 'is-active')} onClick={() => onChange({ ...value, mode: 'only' })}>
              Only these
            </button>
            <button type="button" className={cn(value.mode === 'except' && 'is-active')} onClick={() => onChange({ ...value, mode: 'except' })}>
              All except these
            </button>
          </div>
          <div className="ss-search">
            <div className="input-wrap">
              <Search size={15} />
              <input autoFocus className="input input-sm" value={q} placeholder="Search branches" onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <ul className="ss-list">
            {shown.length === 0 ? (
              <li className="ss-empty">No matches</li>
            ) : (
              shown.map((b) => {
                const on = value.ids.includes(b.id)
                return (
                  <li key={b.id}>
                    <button type="button" className={cn('multi-opt', on && 'is-on')} onClick={() => toggle(b.id)}>
                      <span className="row" style={{ gap: 8 }}>
                        <input type="checkbox" readOnly checked={on} tabIndex={-1} />
                        <span className="cell-clip">{b.name}</span>
                      </span>
                      {on && <Check size={14} />}
                    </button>
                  </li>
                )
              })
            )}
          </ul>
          <div className="bp-foot">
            <button type="button" className="link-btn" onClick={() => onChange({ mode: 'only', ids: [] })} disabled={!value.ids.length}>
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
