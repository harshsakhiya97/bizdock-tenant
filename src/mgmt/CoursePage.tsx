import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { SearchSelect } from '@/components/SearchSelect'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { ProductPage } from './ProductPage'

/** where a course report goes back to: the report the course was opened from */
const BACK: Record<string, { to: string; label: string }> = {
  adv: { to: '/mgmt/advanced-courses', label: 'Advanced courses' },
  other: { to: '/mgmt/other-courses', label: 'Other courses' },
  dm: { to: '/mgmt/dark-meditation', label: 'Dark Meditation' },
  as: { to: '/mgmt/aadhyaa-shakti', label: 'Aadhyaa Shakti' },
}

/** "← Back to …" above a report that is opened from another one */
export function ReportBack({ to, label }: { to: string; label: string }) {
  const nav = useNavigate()
  return (
    <div style={{ marginBottom: 10 }}>
      <button type="button" className="link-btn" onClick={() => nav(to)}>
        <ArrowLeft size={14} /> Back to {label}
      </button>
    </div>
  )
}

/** every course of the workspace, for the course picker (names, each once) */
function useCourseNames() {
  const tenant = useTenant()
  const [names, setNames] = useState<string[]>([])
  useEffect(() => {
    let live = true
    db()
      .from('products')
      .select('name')
      .eq('tenant_id', tenant.id)
      .order('name')
      .then(({ data }) => {
        if (!live) return
        const all = ((data ?? []) as { name: string | null }[]).map((p) => (p.name ?? '').trim()).filter(Boolean)
        setNames([...new Set(all)].sort((a, b) => a.localeCompare(b)))
      })
    return () => {
      live = false
    }
  }, [tenant.id])
  return names
}

/** Pick any course: opens its own report */
export function CoursePicker({ from, value }: { from?: string; value?: string | null }) {
  const nav = useNavigate()
  const names = useCourseNames()
  return (
    <SearchSelect
      value={value ?? null}
      placeholder="Open a course report"
      searchPlaceholder="Search a course…"
      options={names.map((n) => ({ value: n, label: n }))}
      style={{ minWidth: 260, maxWidth: 360 }}
      onChange={(v) => v && nav(courseLink(v, from))}
    />
  )
}

export const courseLink = (name: string, from?: string) => `/mgmt/course?name=${encodeURIComponent(name)}${from ? `&from=${from}` : ''}`

/** One course's report (any course, no code change for a new one): opened from a "Course by course" table or the course picker */
export function CoursePage() {
  const [sp] = useSearchParams()
  const name = sp.get('name') ?? ''
  const from = sp.get('from') ?? 'other'
  const back = BACK[from] ?? BACK.other
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 6 }}>
        <ReportBack to={back.to} label={back.label} />
        <CoursePicker from={from} value={name || null} />
      </div>
      {name ? <ProductPage key={name} name={name} title={name} /> : <p className="muted">Pick a course to see its report.</p>}
    </>
  )
}
