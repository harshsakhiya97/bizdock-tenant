import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Layers } from 'lucide-react'
import type { Range } from '@/components/DateRange'
import { useBusiness } from '@/business/useBusiness'
import { listProducts } from '@/masters/api'
import { withRetry } from '@/lib/retry'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

const COLORS = ['#94a3b8', '#0ea5e9', '#8b5cf6', '#f59e0b', '#16a34a', '#ef4444', '#ec4899', '#14b8a6']
const n = (v: number) => Number(v ?? 0).toLocaleString('en-IN')
const rs = (v: number) => `₹${Number(v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`

type Level = { level: number; courses: string[]; total: number | null; inRange: number | null; paid: number | null }

/**
 * Dashboard → Students by level: for each course level (Masters → Courses → Level) the students whose highest course is
 * at that level — all of them, and those who bought in the chosen dates — with what they paid. Click a level for the
 * Students board.
 */
export function LevelStudents({ range }: { range: Range }) {
  const tenant = useTenant()
  const navigate = useNavigate()
  const { selected, sub } = useBusiness()
  const [levels, setLevels] = useState<Level[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    setLevels(null)
    setError(null)
    void (async () => {
      try {
        const products = (await listProducts(tenant.id)).filter((p) => p.kind === 'product')
        const m = new Map<number, string[]>()
        for (const p of products) m.set(p.level ?? 0, [...(m.get(p.level ?? 0) ?? []), p.name])
        if (!m.size) m.set(0, [])
        const base = { p_tenant: tenant.id, p_mode: 'students', p_offset: 0, p_limit: 1, p_business: selected?.id ?? null, p_sub: sub?.id ?? null }
        const count = async (level: number, dated: boolean) => {
          const { data, error: e } = await withRetry(() =>
            db().rpc('leads_page', { ...base, p_level: level, p_from: dated ? range.from || null : null, p_to: dated ? range.to || null : null }),
          )
          if (e) throw e
          const d = (data ?? {}) as { total?: number; stats?: { paid?: number } }
          return { total: Number(d.total ?? 0), paid: d.stats?.paid != null ? Number(d.stats.paid) : null }
        }
        const out = await Promise.all(
          [...m.keys()]
            .sort((a, b) => a - b)
            .map(async (level) => {
              const [all, dated] = await Promise.all([count(level, false), range.key === 'all' ? null : count(level, true)])
              return { level, courses: m.get(level) ?? [], total: all.total, inRange: dated ? dated.total : all.total, paid: (dated ?? all).paid }
            }),
        )
        if (live) setLevels(out)
      } catch (e) {
        if (live) setError((e as Error).message)
      }
    })()
    return () => {
      live = false
    }
  }, [tenant.id, selected?.id, sub?.id, range.key, range.from, range.to])

  const all = (levels ?? []).reduce((t, l) => t + (l.total ?? 0), 0)
  return (
    <section className="card card-pad db-section">
      <div className="db-head">
        <h3>
          Customers by level{' '}
          <span className="muted small">· each customer under the highest course level they’ve bought (set levels in Masters → Courses)</span>
        </h3>
      </div>
      {error ? (
        <div className="alert alert-error small">{error}</div>
      ) : !levels ? (
        <div className="empty">Loading levels…</div>
      ) : (
        <div className="db-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          {levels.map((l, i) => (
            <button
              key={l.level}
              type="button"
              className="db-card"
              style={{ textAlign: 'left', cursor: 'pointer', borderTop: `3px solid ${COLORS[i % COLORS.length]}` }}
              title={l.courses.length ? `Level ${l.level} courses:\n${l.courses.join('\n')}` : `No courses at level ${l.level} yet`}
              onClick={() => navigate('/customers')}
            >
              <span className="row" style={{ gap: 6, alignItems: 'center' }}>
                <Layers size={14} /> <b style={{ fontSize: 15 }}>Level {l.level}</b>
              </span>
              <b>{n(l.total ?? 0)}</b>
              <span>
                students{all ? ` · ${Math.round(((l.total ?? 0) / all) * 100)}%` : ''}
              </span>
              <small>
                {range.key === 'all' ? '' : `${n(l.inRange ?? 0)} in these dates · `}
                {l.courses.length} course{l.courses.length === 1 ? '' : 's'}
                {l.paid != null ? ` · ${rs(l.paid)} paid` : ''}
              </small>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
