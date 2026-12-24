import { useMemo, useState, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { ALL_DATES, DateRangePicker, type Range } from './DateRange'
import { Modal } from './Modal'
import { MultiSelect } from './MultiSelect'
import { Empty, Paged, SearchInput } from './ui'

/** one column of a stat's records */
export type StatCol<T> = { label: string; num?: boolean; render: (r: T) => ReactNode }

/** a stat card's records: what the number counts, in a modal (20 a page) */
export type StatShow<T> = {
  title: string
  rows: T[]
  cols: StatCol<T>[]
  foot?: ReactNode
  /** under the list, with the rows the search and filters leave (e.g. Export CSV of those) */
  footFor?: (rows: T[]) => ReactNode
  /** shown above the list */
  head?: ReactNode
  /** the list is still coming: a spinner, not "Nothing here" */
  loading?: boolean
  /** a search box: the text of a row it looks in (name, phone, email…) */
  search?: (r: T) => string
  /** a date-range filter on this date of a row (YYYY-MM-DD) */
  date?: (r: T) => string | null
  /** multi-select filters (each shown only when it has more than one choice) */
  filters?: StatFilter<T>[]
}
/** a multi-select filter of a stat's records: a row's value, and the word for "3 …" */
export type StatFilter<T> = { key: string; label: string; noun: string; value: (r: T) => string }

export function StatRecords<T>({
  show,
  onClose,
  rowKey,
  onRow,
  keepOpen,
}: {
  show: StatShow<T> | null
  onClose: () => void
  rowKey: (r: T) => string
  /** click a row (e.g. open the lead) */
  onRow?: (r: T) => void
  /** clicking a row leaves the popup open (e.g. the lead opens in a new tab) */
  keepOpen?: boolean
}) {
  if (!show) return null
  return <StatRecordsModal show={show} onClose={onClose} rowKey={rowKey} onRow={onRow} keepOpen={keepOpen} />
}

function StatRecordsModal<T>({ show, onClose, rowKey, onRow, keepOpen }: { show: StatShow<T>; onClose: () => void; rowKey: (r: T) => string; onRow?: (r: T) => void; keepOpen?: boolean }) {
  const [q, setQ] = useState('')
  const [range, setRange] = useState<Range>(ALL_DATES)
  const [picked, setPicked] = useState<Record<string, string[]>>({})
  // a new list (another number, another tab): start with no search and no filters
  const [forTitle, setForTitle] = useState(show.title)
  if (forTitle !== show.title) {
    setForTitle(show.title)
    setQ('')
    setRange(ALL_DATES)
    setPicked({})
  }
  // each filter's choices from the list itself (a filter with one choice only is left out)
  const filters = useMemo(
    () =>
      (show.filters ?? [])
        .map((f) => {
          const vals = [...new Set(show.rows.map((r) => f.value(r)).filter(Boolean))].sort((a, b) => a.localeCompare(b))
          return { ...f, options: vals.map((v) => ({ value: v, label: v })) }
        })
        .filter((f) => f.options.length > 1),
    [show.filters, show.rows],
  )
  const hasDates = !!show.date && show.rows.some((r) => !!show.date?.(r))
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    const digits = t.replace(/\D/g, '')
    return show.rows.filter((r) => {
      if (t && show.search) {
        const hay = show.search(r).toLowerCase()
        if (!hay.includes(t) && !(digits.length >= 3 && hay.replace(/\D/g, '').includes(digits))) return false
      }
      if (hasDates && range.key !== 'all') {
        const d = show.date?.(r)
        if (!d || (range.from && d < range.from) || (range.to && d > range.to)) return false
      }
      for (const f of filters) {
        const on = picked[f.key] ?? []
        if (on.length && !on.includes(f.value(r))) return false
      }
      return true
    })
  }, [show, q, range, picked, filters, hasDates])
  const filtering = rows.length !== show.rows.length
  const hasBar = !show.loading && show.rows.length > 0 && (!!show.search || hasDates || filters.length > 0)
  return (
    <Modal
      open
      onClose={onClose}
      width={900}
      title={show.loading ? show.title : `${show.title} · ${filtering ? `${rows.length} of ${show.rows.length}` : show.rows.length}`}
    >
      {show.head && <div style={{ marginBottom: 12 }}>{show.head}</div>}
      {hasBar && (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {show.search && <SearchInput placeholder="Search name, phone or email" value={q} onChange={setQ} width={260} />}
          {hasDates && <DateRangePicker value={range} onChange={setRange} allDates />}
          {filters.map((f) => (
            <MultiSelect
              key={f.key}
              value={picked[f.key] ?? []}
              onChange={(v) => setPicked((x) => ({ ...x, [f.key]: v }))}
              options={f.options}
              placeholder={`All ${f.noun}`}
              noun={f.noun}
              ariaLabel={f.label}
              style={{ minWidth: 170 }}
            />
          ))}
        </div>
      )}
      {show.loading ? (
        <div className="muted" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '40px 0' }}>
          <Loader2 size={18} className="spin" /> Loading the list…
        </div>
      ) : !show.rows.length ? (
        <Empty>Nothing here.</Empty>
      ) : !rows.length ? (
        <Empty>No one matches the search or filters.</Empty>
      ) : (
        <Paged rows={rows} reset={[show.title, q, range.key, range.from, range.to, JSON.stringify(picked)]}>
          {(paged) => (
            <div className="table-wrap" style={{ maxHeight: '62vh', overflow: 'auto' }}>
              <table className="table table-compact">
                <thead>
                  <tr>
                    {show.cols.map((c) => (
                      <th key={c.label} className={c.num ? 'num' : undefined}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {paged.map((r) => (
                    <tr
                      key={rowKey(r)}
                      className={onRow ? 'is-clickable' : undefined}
                      onClick={
                        onRow
                          ? () => {
                              if (!keepOpen) onClose()
                              onRow(r)
                            }
                          : undefined
                      }
                    >
                      {show.cols.map((c) => (
                        <td key={c.label} className={c.num ? 'num nowrap' : undefined}>
                          {c.render(r)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Paged>
      )}
      {(show.foot || show.footFor) && (
        <div className="muted small" style={{ marginTop: 8 }}>
          {show.foot}
          {show.footFor?.(rows)}
        </div>
      )}
    </Modal>
  )
}
