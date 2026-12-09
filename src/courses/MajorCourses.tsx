import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { GraduationCap, GripVertical, LayoutGrid, List, Pencil, RotateCcw, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { moveItem, useDragOrder } from '@/lib/useDragOrder'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import type { Range } from '@/components/DateRange'
import { Drawer } from '@/components/Drawer'
import { SearchSelect } from '@/components/SearchSelect'
import { listProducts } from '@/masters/api'
import { useTenant } from '@/tenant/useTenant'
import { itemHref, itemKey, itemStats, myCourseList, saveMyCourseList, type CourseItem, type ItemStat } from './api'

const n = (v: number) => Number(v ?? 0).toLocaleString('en-IN')
const rs = (v: number) => `₹${Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
const conv = (s: ItemStat) => (s.students + s.leads ? `${Math.round((s.students / (s.students + s.leads)) * 100)}%` : '—')

/** Dashboard: the courses this person follows (every major course by default) with students and leads in the chosen dates.
    They can add / remove / reorder their own list and compare it as cards or a table. */
export function MajorCourses({ range }: { range: Range }) {
  const tenant = useTenant()
  const { membership } = useAuth()
  const navigate = useNavigate()
  const me = membership?.id ?? null
  // undefined: loading; null: never set (the default list)
  const [items, setItems] = useState<CourseItem[] | null | undefined>(undefined)
  const [rows, setRows] = useState<ItemStat[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [view, setView] = useState<'cards' | 'table'>(() => {
    try {
      return localStorage.getItem('mc.view') === 'table' ? 'table' : 'cards'
    } catch {
      return 'cards'
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('mc.view', view)
    } catch {
      /* private mode */
    }
  }, [view])

  useEffect(() => {
    if (!me) return
    myCourseList(me).then(setItems, () => setItems(null))
  }, [me])
  useEffect(() => {
    if (items === undefined) return
    if (orderOnly.current) {
      orderOnly.current = false
      return
    }
    let live = true
    setRows(null)
    itemStats(tenant.id, items, range.from, range.to).then(
      (r) => live && setRows(r),
      (e: Error) => live && (setError(e.message), setRows([])),
    )
    return () => {
      live = false
    }
  }, [tenant.id, items, range.from, range.to])

  const q = { key: range.key, from: range.from, to: range.to }
  const asItem = (s: ItemStat): CourseItem => (s.kind === 'group' ? { group: s.key } : { course: s.key })
  const open = (s: ItemStat, tab?: 'leads') => navigate(itemHref(asItem(s), tab ? { ...q, tab } : q))
  const best = rows?.length ? Math.max(...rows.map((r) => r.students)) : 0
  // drag a card (or table row) to reorder: shown at once and saved as this person's list (no reload of the numbers)
  const orderOnly = useRef(false)
  const reorder = useDragOrder((from, to) => {
    if (!rows || !me) return
    const next = moveItem(rows, from, to)
    setRows(next)
    orderOnly.current = true
    const list = next.map(asItem)
    setItems(list)
    void saveMyCourseList(tenant.id, me, list).catch((e: Error) => setError(e.message))
  })

  return (
    <section className="od-card">
      <div className="row-between">
        <h3 className="od-card-title">
          <GraduationCap size={16} /> Courses
        </h3>
        <div className="row" style={{ gap: 8 }}>
          <span className="muted small">In the chosen dates · click for the people</span>
          <div className="seg" role="group" aria-label="View">
            <button type="button" className={view === 'cards' ? 'is-active' : undefined} onClick={() => setView('cards')} title="Cards">
              <LayoutGrid size={14} />
            </button>
            <button type="button" className={view === 'table' ? 'is-active' : undefined} onClick={() => setView('table')} title="Compare in a table">
              <List size={14} />
            </button>
          </div>
          <Button variant="outline" size="sm" onClick={() => setEditing(true)} disabled={!me}>
            <Pencil size={14} /> Edit list
          </Button>
        </div>
      </div>
      {error && <div className="alert alert-error small">{error}</div>}
      {!rows ? (
        <div className="muted small">Loading…</div>
      ) : !rows.length ? (
        <div className="muted small">No courses in your list. Use Edit list to add some.</div>
      ) : view === 'cards' ? (
        <div className="mc-grid">
          {rows.map((g, i) => (
            <div
              key={`${g.kind}:${g.key}`}
              className={cn('mc-card', reorder.dragging === i && 'is-dragging', reorder.over === i && reorder.dragging !== i && 'is-over')}
              {...reorder.rowProps(i)}
              title="Click for the people · drag to reorder"
              role="button" tabIndex={0} onClick={() => open(g)} onKeyDown={(e) => e.key === 'Enter' && open(g)}>
              <div className="mc-name" title={g.label}>
                {g.label}
              </div>
              <div className="mc-nums">
                <button type="button" className="mc-num" onClick={(e) => (e.stopPropagation(), open(g))}>
                  <b>{n(g.students)}</b>
                  <span>Students</span>
                </button>
                <button type="button" className="mc-num" onClick={(e) => (e.stopPropagation(), open(g, 'leads'))}>
                  <b>{n(g.leads)}</b>
                  <span>Failed payments</span>
                </button>
              </div>
              <div className="muted small">
                {rs(g.revenue)}
                {g.kind === 'group' && ` · ${g.courses} ${g.courses === 1 ? 'course' : 'courses'}`}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Course</th>
                <th className="num">Students</th>
                <th>Share</th>
                <th className="num">Failed payments</th>
                <th className="num" title="Students out of students + leads">Converted</th>
                <th className="num">Revenue</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((g, i) => (
                <tr
                  key={`${g.kind}:${g.key}`}
                  className={cn('is-clickable', reorder.dragging === i && 'is-dragging', reorder.over === i && reorder.dragging !== i && 'is-over')}
                  {...reorder.rowProps(i)}
                  onClick={() => open(g)}
                >
                  <td>
                    <b>{g.label}</b>
                    {g.kind === 'group' && <div className="muted small">{g.courses} courses</div>}
                  </td>
                  <td className="num">{n(g.students)}</td>
                  <td style={{ width: '22%' }}>
                    <div className="mc-bar">
                      <span style={{ width: `${best ? (g.students / best) * 100 : 0}%` }} />
                    </div>
                  </td>
                  <td className="num" onClick={(e) => (e.stopPropagation(), open(g, 'leads'))}>
                    <span className="mc-link">{n(g.leads)}</span>
                  </td>
                  <td className="num">{conv(g)}</td>
                  <td className="num">{rs(g.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && me && (
        <EditList
          tenantId={tenant.id}
          current={items ?? (rows ?? []).map(asItem)}
          labels={new Map((rows ?? []).map((r) => [itemKey(asItem(r)), r.label]))}
          onClose={() => setEditing(false)}
          onSave={async (next) => {
            await saveMyCourseList(tenant.id, me, next)
            setItems(next)
            setEditing(false)
          }}
        />
      )}
    </section>
  )
}

/** the right-side panel: add major courses or single courses, reorder, remove, or go back to the default */
function EditList({
  tenantId,
  current,
  labels,
  onClose,
  onSave,
}: {
  tenantId: string
  current: CourseItem[]
  labels: Map<string, string>
  onClose: () => void
  onSave: (items: CourseItem[] | null) => Promise<void>
}) {
  const [list, setList] = useState<CourseItem[]>(current)
  const [opts, setOpts] = useState<{ value: string; label: string; group: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    listProducts(tenantId).then(
      (ps) => {
        const courses = ps.filter((p) => p.kind === 'product' || p.source === 'tagmango')
        const groups = [...new Set(courses.map((p) => p.course_group).filter(Boolean) as string[])].sort()
        setOpts([
          ...groups.map((g) => ({ value: `g:${g}`, label: g, group: 'Major courses (all batches)' })),
          ...courses.map((p) => ({ value: `c:${p.id}`, label: p.name, group: 'Single courses' })),
        ])
      },
      (e: Error) => setError(e.message),
    )
  }, [tenantId])
  const name = useMemo(() => new Map([...labels, ...opts.map((o) => [o.value, o.label] as const)]), [labels, opts])
  const have = new Set(list.map(itemKey))
  const add = (v: string | null) => {
    if (!v || have.has(v)) return
    setList((l) => [...l, v.startsWith('g:') ? { group: v.slice(2) } : { course: v.slice(2) }])
  }
  const drag = useDragOrder((from, to) => setList((l) => moveItem(l, from, to)))
  async function save(next: CourseItem[] | null) {
    setBusy(true)
    setError(null)
    try {
      await onSave(next)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Drawer
      open
      width={520}
      onClose={onClose}
      title="My courses on the Dashboard"
      footer={
        <>
          <Button variant="outline" onClick={() => void save(null)} disabled={busy} title="Every major course, as everyone sees it at first">
            <RotateCcw size={14} /> Reset to default
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={() => void save(list)}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </>
      }
    >
      <p className="muted small" style={{ marginTop: 0 }}>
        Only you see this list. Add a major course (all its batches together) or a single course, drag them into the order you want, and compare them side by side.
      </p>
      <SearchSelect value={null} onChange={add} options={opts.filter((o) => !have.has(o.value))} placeholder="Add a course…" searchPlaceholder="Search courses" />
      <div className="stack" style={{ gap: 6, marginTop: 12 }}>
        {!list.length && <div className="muted small">Nothing in your list.</div>}
        {list.map((it, i) => (
          <div
            key={itemKey(it)}
            className={cn('mc-edit-row is-draggable', drag.dragging === i && 'is-dragging', drag.over === i && drag.dragging !== i && 'is-over')}
            {...drag.rowProps(i)}
            title="Drag to reorder"
          >
            <GripVertical size={15} className="mc-grip" aria-hidden />
            <span className={`badge ${'group' in it ? 'badge-brand' : 'badge-muted'}`}>{'group' in it ? 'Major' : 'Course'}</span>
            <span className="mc-edit-name">{name.get(itemKey(it)) ?? '…'}</span>
            <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setList((l) => l.filter((_, k) => k !== i))} aria-label="Remove from my list">
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </Drawer>
  )
}
