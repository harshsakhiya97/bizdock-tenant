import { useEffect, useState } from 'react'
import { Users } from 'lucide-react'
import { useTenant } from '@/tenant/useTenant'
import { erpReportCount, type ReportCount } from './reports'

/** "22,112 people in this report": hover it for how many students / enquiries and how many per branch (live from the ERP) */
export function ReportCountHint({ reportId }: { reportId: string }) {
  const tenant = useTenant()
  const [c, setC] = useState<ReportCount | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    setC(null)
    setError(false)
    if (!reportId) return
    let live = true
    erpReportCount(tenant.id, reportId).then(
      (r) => live && setC(r),
      () => live && setError(true),
    )
    return () => {
      live = false
    }
  }, [tenant.id, reportId])
  if (!reportId) return null
  if (error) return <p className="small muted">Couldn’t count this report just now.</p>
  if (!c) return <p className="small muted">Counting…</p>
  const n = (x: number) => x.toLocaleString('en-IN')
  return (
    <div className="rc">
      <span className="rc-total" tabIndex={0}>
        <Users size={14} /> <b>{n(c.total)}</b> people in this report
        <span className="rc-pop" role="tooltip">
          {c.parts.map((x) => (
            <span key={x.label} className="rc-row">
              <span>{x.label}</span>
              <b>{n(x.n)}</b>
            </span>
          ))}
          {c.branches.length > 0 && <span className="rc-head">By branch</span>}
          {c.branches.map((x) => (
            <span key={x.label} className="rc-row">
              <span className="cell-clip">{x.label}</span>
              <b>{n(x.n)}</b>
            </span>
          ))}
        </span>
      </span>
    </div>
  )
}
