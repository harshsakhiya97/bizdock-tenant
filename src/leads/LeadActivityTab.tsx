import { useEffect, useState } from 'react'
import { TrendingDown } from 'lucide-react'
import { Empty } from '@/components/ui'
import { tempOf } from './labels'
import type { MemberOption, Temperature } from './types'
import { cn } from '@/lib/cn'
import { db } from '@/lib/supabase'

/** an automatic category change (lead_auto_category_log) */
type AutoChange = { id: string; from_temp: Temperature; to_temp: Temperature; rule: string; limit_value: number | null; last_contact_at: string | null; owner_id: string | null; created_at: string }
/** a category change in the lead's activity (older records, before the full history started) */
type CatChange = { id: string; note: string | null; member_id: string | null; created_at: string }
/** every category change, recorded by the database (lead_category_history) */
type Hist = { id: string; from_temp: Temperature | null; to_temp: Temperature | null; source: 'created' | 'manual' | 'system' | 'auto'; member_id: string | null; reason: string | null; created_at: string }
const HOW: Record<Hist['source'], { label: string; tone: string }> = {
  created: { label: 'Lead came in', tone: 'badge-brand' },
  manual: { label: 'Manual', tone: 'badge-info' },
  system: { label: 'Automatic rule', tone: 'badge-muted' },
  auto: { label: 'Auto downgrade', tone: 'badge-warning' },
}

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const badge = (t: Temperature) => {
  const x = tempOf(t)
  return <span className={cn('badge', x?.tone)}>{x?.label ?? t}</span>
}
const ruleText = (c: AutoChange) =>
  c.rule === 'cold_to_not_interested' ? `No reply (WhatsApp / connected call) for ${c.limit_value ?? '?'} days` : `No follow-up done for ${c.limit_value ?? '?'} hours`

/**
 * Lead → Activity: the Auto category downgrades (when, Hot → Warm …, why, the last contact, the owner then) and every
 * category change on the lead (by hand, on a call, or automatic) with the date and time.
 */
export function LeadActivityTab({ leadId, members }: { leadId: string; members: MemberOption[] }) {
  const [auto, setAuto] = useState<AutoChange[] | null>(null)
  const [cats, setCats] = useState<CatChange[] | null>(null)
  const [hist, setHist] = useState<Hist[] | null>(null)
  const name = (id: string | null) => (id ? (members.find((m) => m.id === id)?.name ?? '—') : null)

  useEffect(() => {
    void db()
      .from('lead_auto_category_log')
      .select('id, from_temp, to_temp, rule, limit_value, last_contact_at, owner_id, created_at')
      .eq('lead_id', leadId)
      .order('created_at', { ascending: false })
      .then(({ data }) => setAuto((data ?? []) as AutoChange[]))
    void db()
      .from('lead_category_history')
      .select('id, from_temp, to_temp, source, member_id, reason, created_at')
      .eq('lead_id', leadId)
      .order('created_at', { ascending: false })
      .then(({ data }) => setHist((data ?? []) as Hist[]))
    void db()
      .from('lead_activities')
      .select('id, note, member_id, created_at')
      .eq('lead_id', leadId)
      .eq('kind', 'temperature')
      .order('created_at', { ascending: false })
      .then(({ data }) => setCats((data ?? []) as CatChange[]))
  }, [leadId])

  return (
    <div className="stack">
      <section className="stack" style={{ gap: 8 }}>
        <h3 className="lead-sec-title">
          <TrendingDown size={17} /> Auto category downgrade
        </h3>
        {!auto ? (
          <div className="muted small">Loading…</div>
        ) : !auto.length ? (
          <Empty icon={TrendingDown}>No automatic category change on this lead. When a lead isn’t followed up in time, its category goes down by itself (Masters → Follow-up outcomes → Auto category) and it shows here.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table table-compact">
              <thead>
                <tr>
                  <th>Date & time</th>
                  <th>Change</th>
                  <th>Why</th>
                  <th>Last follow-up / reply before it</th>
                  <th>Owner then</th>
                </tr>
              </thead>
              <tbody>
                {auto.map((c) => (
                  <tr key={c.id}>
                    <td className="nowrap">{when(c.created_at)}</td>
                    <td>
                      <span className="row" style={{ gap: 6 }}>
                        {badge(c.from_temp)} → {badge(c.to_temp)}
                      </span>
                    </td>
                    <td>{ruleText(c)}</td>
                    <td className="nowrap">{c.last_contact_at ? when(c.last_contact_at) : '—'}</td>
                    <td>{name(c.owner_id) ?? 'Unassigned'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="stack" style={{ gap: 8 }}>
        <h3 className="lead-sec-title">Category history</h3>
        <div className="muted small">Every change of this lead’s category from the start — by hand, by an automatic rule (first call, stage, payment, workflow, AI call) or by the Auto downgrade — newest first.</div>
        {!hist || !cats ? (
          <div className="muted small">Loading…</div>
        ) : (
          (() => {
            // older records (before the full history started on this lead): the lead's activity notes
            const first = hist.length ? hist[hist.length - 1].created_at : null
            const older = cats.filter((c) => !first || c.created_at < first)
            if (!hist.length && !older.length) return <div className="muted small">No category change recorded yet.</div>
            return (
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th>Date & time</th>
                      <th>Change</th>
                      <th>How</th>
                      <th>By</th>
                      <th>Why</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hist.map((h) => (
                      <tr key={h.id}>
                        <td className="nowrap">{when(h.created_at)}</td>
                        <td>
                          <span className="row" style={{ gap: 6 }}>
                            {h.from_temp ? badge(h.from_temp) : null}
                            {h.from_temp ? '→' : null}
                            {h.to_temp ? badge(h.to_temp) : <span className="muted">No category</span>}
                          </span>
                        </td>
                        <td>
                          <span className={cn('badge', HOW[h.source].tone)}>{HOW[h.source].label}</span>
                        </td>
                        <td>{name(h.member_id) ?? <span className="muted">System</span>}</td>
                        <td className="small">{h.reason ?? '—'}</td>
                      </tr>
                    ))}
                    {older.map((c) => {
                      const isAuto = (c.note ?? '').startsWith('Auto downgrade')
                      return (
                        <tr key={c.id} className="muted">
                          <td className="nowrap">{when(c.created_at)}</td>
                          <td>{c.note ?? '—'}</td>
                          <td>
                            <span className="badge badge-muted">{isAuto ? 'Auto downgrade' : 'Earlier record'}</span>
                          </td>
                          <td>{isAuto ? 'System' : (name(c.member_id) ?? 'System')}</td>
                          <td className="small">—</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )
          })()
        )}
      </section>
    </div>
  )
}
