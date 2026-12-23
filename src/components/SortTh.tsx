import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type ServerSort = { key: string; dir: 'asc' | 'desc' } | null

/** a header that sorts on the server (lists that load page by page); the table is `data-nosort` so the in-page sorter
 *  leaves it alone. First click: A→Z for text, high→low for numbers / newest for dates (`firstDir`); again: reversed. */
export function SortTh({
  k,
  sort,
  onSort,
  className,
  firstDir = 'asc',
  children,
}: {
  k: string
  sort: ServerSort
  onSort: (s: ServerSort) => void
  className?: string
  firstDir?: 'asc' | 'desc'
  children: ReactNode
}) {
  const on = sort?.key === k
  return (
    <th
      className={cn(className, 'sort-th', on && 'is-sorted')}
      data-dir={on ? sort!.dir : ''}
      aria-sort={on ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined}
      onClick={() => onSort({ key: k, dir: on ? (sort!.dir === 'asc' ? 'desc' : 'asc') : firstDir })}
    >
      {children}
    </th>
  )
}

/** "<key>_<asc|desc>" for the server, or null for its own order */
export const sortParam = (s: ServerSort) => (s ? `${s.key}_${s.dir}` : null)
