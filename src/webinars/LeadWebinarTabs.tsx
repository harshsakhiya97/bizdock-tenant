import { useEffect, useMemo, useState } from 'react'
import { SearchSelect } from '@/components/SearchSelect'
import { Printer, ShoppingBag, Trash2 } from 'lucide-react'
import { tmInvoiceHref } from '@/tagmango/TmInvoicePage'
import { db } from '@/lib/supabase'
import { ConfirmModal, Empty, Paged } from '@/components/ui'
import { money } from '@/leads/labels'
import { categoryLook, deletePurchase, listRegistrations, listZoomData, type Attendance, type Purchase, type Registration, type ZoomComment, pushToTagMango } from './api'

/** the time of a purchase: TagMango's order time, else when it was added here if that was the same day */
const timeOf = (p: Purchase) => {
  const at = p.purchased_at ?? (p.created_at && new Date(p.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) === p.purchase_date ? p.created_at : null)
  return at ? new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }) : ''
}
const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const clock = (t: string | null) => (t ? new Date(2000, 0, 1, ...(t.slice(0, 5).split(':').map(Number) as [number, number])).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '')
const at = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '—')

type MeetingReg = {
  id: string
  registered_at: string | null
  created_at: string
  answers: { title?: string; value?: string }[] | null
  join_url: string | null
  short_link: string | null
  meetings: { title: string | null; meeting_date: string; start_time: string | null; end_time: string | null } | null
}

/** Lead → Webinars: each webinar date they registered for, how long they attended, their category, Q&A / chat / polls. */
export function LeadWebinarsTab({ leadId }: { leadId: string }) {
  const [regs, setRegs] = useState<Registration[] | null>(null)
  const [zoom, setZoom] = useState<{ attendance: Attendance[]; comments: ZoomComment[] }>({ attendance: [], comments: [] })
  // sessions (Calendar meetings with Zoom registration) they registered for on Zoom's form, with their answers
  const [mregs, setMregs] = useState<MeetingReg[]>([])
  useEffect(() => {
    void db()
      .from('meeting_registrations')
      .select('id, registered_at, created_at, answers, join_url, short_link, meetings(title, meeting_date, start_time, end_time)')
      .eq('lead_id', leadId)
      .order('created_at', { ascending: false })
      .then(({ data }) => setMregs((data as unknown as MeetingReg[]) ?? []))
    void listRegistrations({ leadId }).then(setRegs, () => setRegs([]))
    void listZoomData({ leadId }).then(setZoom, () => undefined)
  }, [leadId])
  const byEvent = useMemo(() => {
    const m = new Map<string, { att: Attendance[]; com: ZoomComment[] }>()
    for (const a of zoom.attendance) m.set(a.event_id, { att: [...(m.get(a.event_id)?.att ?? []), a], com: m.get(a.event_id)?.com ?? [] })
    for (const c of zoom.comments) m.set(c.event_id, { att: m.get(c.event_id)?.att ?? [], com: [...(m.get(c.event_id)?.com ?? []), c] })
    return m
  }, [zoom])

  if (!regs) return <div className="muted small">Loading…</div>
  if (!regs.length && !mregs.length) return <Empty>Not registered for any webinar yet.</Empty>
  return (
    <div className="stack">
      {mregs.map((r) => {
        const m = r.meetings
        const ended = m ? Date.parse(`${m.meeting_date}T${(m.end_time ?? m.start_time ?? '23:59').slice(0, 5)}:00+05:30`) < Date.now() : false
        const answers = (r.answers ?? []).filter((a) => String(a.value ?? '').trim())
        return (
          <section key={r.id} className="card card-pad stack" style={{ gap: 8 }}>
            <div className="row-between">
              <div>
                <b>{m?.title || 'Session'}</b>
                <div className="muted small">
                  {m ? `${fmtDay(m.meeting_date)}${m.start_time ? `, ${clock(m.start_time)}` : ''}${m.end_time ? ` – ${clock(m.end_time)}` : ''}` : ''} · registered on Zoom {at(r.registered_at ?? r.created_at)}
                </div>
              </div>
              <span className="badge badge-muted">Zoom registration</span>
            </div>
            {!ended && (r.short_link || r.join_url) && (
              <div className="small">
                Coming up · joining link{' '}
                <a href={r.short_link || r.join_url || '#'} target="_blank" rel="noreferrer">
                  {r.short_link || r.join_url}
                </a>
              </div>
            )}
            {answers.length > 0 && (
              <div className="stack" style={{ gap: 2 }}>
                {answers.map((a, i) => (
                  <div key={i} className="small">
                    <span className="muted">{a.title}:</span> {a.value}
                  </div>
                ))}
              </div>
            )}
          </section>
        )
      })}
      {regs.map((r) => {
        const ev = r.events
        const z = byEvent.get(r.event_id)
        const mins = (z?.att ?? []).reduce((n, a) => n + (Number(a.minutes) || 0), 0)
        const ended = ev ? Date.parse(`${ev.event_date}T${(ev.end_time ?? ev.start_time).slice(0, 5)}:00+05:30`) < Date.now() : false
        const cat = categoryLook(r.category, r.category_name)
        return (
          <section key={r.id} className="card card-pad stack" style={{ gap: 8 }}>
            <div className="row-between">
              <div>
                <b>{ev?.title ?? 'Webinar'}</b>
                <div className="muted small">
                  {ev ? `${fmtDay(ev.event_date)}, ${clock(ev.start_time)} – ${clock(ev.end_time)}` : ''} · registered {at(r.created_at)}
                </div>
              </div>
              {cat && (
                <span className="stage-pill" style={{ ['--c' as string]: cat.color }}>
                  {cat.label}
                </span>
              )}
            </div>
            <div className="small">
              {!ended ? (
                <>
                  Coming up
                  {r.short_link || r.join_url ? (
                    <>
                      {' '}
                      · joining link{' '}
                      <a href={r.short_link || r.join_url || '#'} target="_blank" rel="noreferrer">
                        {r.short_link || r.join_url}
                      </a>
                    </>
                  ) : null}
                </>
              ) : z?.att.length ? (
                <>
                  Attended <b>{mins} min</b>
                  {z.att[0]?.join_time
                    ? ` · joined ${at(
                        z.att
                          .map((a) => a.join_time)
                          .filter(Boolean)
                          .sort()[0] ?? null,
                      )}`
                    : ''}
                  {z.att[0]?.leave_time
                    ? ` · left ${at(
                        z.att
                          .map((a) => a.leave_time)
                          .filter(Boolean)
                          .sort()
                          .at(-1) ?? null,
                      )}`
                    : ''}
                </>
              ) : (
                <span className="muted">Didn’t join (or Zoom’s data isn’t in yet)</span>
              )}
            </div>
            {(r.answers ?? []).filter((a) => String(a.value ?? '').trim()).length > 0 && (
              <div className="stack" style={{ gap: 2 }}>
                {(r.answers ?? [])
                  .filter((a) => String(a.value ?? '').trim())
                  .map((a, i) => (
                    <div key={i} className="small">
                      <span className="muted">{a.title}:</span> {a.value}
                    </div>
                  ))}
              </div>
            )}
            {(z?.com.length ?? 0) > 0 && (
              <div className="stack" style={{ gap: 4 }}>
                {z!.com.map((c, i) => (
                  <div key={i} className="small">
                    <span className="badge badge-muted">{c.kind === 'qa' ? 'Q&A' : c.kind === 'poll' ? 'Poll' : 'Chat'}</span> {c.body}
                    {c.answer && <span className="muted"> → {c.answer}</span>}
                  </div>
                ))}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}

type CourseKind = 'group' | 'single' | 'community'
const KIND_LABEL: Record<CourseKind | 'all', string> = { all: 'All', group: 'Group', single: 'Single', community: 'Community' }
/** group = editions covering several batches (6 Month / 1 Year) and the MAA renewal, community, else single (one batch, one season, a course) */
function courseKind(name: string): CourseKind {
  if (/community/i.test(name)) return 'community'
  if (/\bedition\b|\bbatches\b|\(MAA\): Renewal/i.test(name)) return 'group'
  return 'single'
}

/** Lead → Purchases: products they bought (entered by hand), paid in parts. */
export function PurchasesTab({
  purchases,
  canAdd,
  canAddNew = canAdd,
  onAdd,
  onOpen,
  onChanged,
}: {
  purchases: Purchase[] | null
  canAdd: boolean
  /** Add purchase (else as canAdd) */
  canAddNew?: boolean
  onAdd: () => void
  onOpen: (p: Purchase) => void
  onChanged: (msg: string) => void
}) {
  const [removing, setRemoving] = useState<Purchase | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [kind, setKind] = useState<CourseKind | 'all'>('all')
  const counts = useMemo(() => {
    const c: Record<CourseKind, number> = { group: 0, single: 0, community: 0 }
    for (const p of purchases ?? []) c[courseKind(p.name)]++
    return c
  }, [purchases])
  const shown = useMemo(() => (kind === 'all' ? (purchases ?? []) : (purchases ?? []).filter((p) => courseKind(p.name) === kind)), [purchases, kind])
  // revoked on TagMango: listed, but its amount is left out of the totals
  const live = shown.filter((p) => p.status === 'active' && !p.tm_revoked_at)
  // newest first, by date and time
  const sortedPurchases = useMemo(
    () => [...shown].sort((a, b) => b.purchase_date.localeCompare(a.purchase_date) || (b.purchased_at ?? b.created_at ?? '').localeCompare(a.purchased_at ?? a.created_at ?? '')),
    [shown],
  )
  const total = live.reduce((s, p) => s + Number(p.total_amount), 0)
  const paid = live.reduce((s, p) => s + Number(p.paid_amount), 0)
  return (
    <div className="stack">
      {error && <div className="alert alert-error small">{error}</div>}
      <div className="row-between">
        <span className="muted small">
          {live.length} purchase{live.length === 1 ? '' : 's'} · {money(total)} · paid {money(paid)} · balance {money(Math.max(0, total - paid))}
        </span>
        <div style={{ width: 220, marginLeft: 'auto', marginRight: 8 }}>
          <SearchSelect
            value={kind}
            onChange={(v) => setKind(((v as CourseKind | 'all') || 'all'))}
            options={(['all', 'group', 'single', 'community'] as const).map((k) => ({
              value: k,
              label: k === 'all' ? `All courses (${(purchases ?? []).length})` : `${KIND_LABEL[k]} (${counts[k]})`,
            }))}
            ariaLabel="Course type"
          />
        </div>
        {canAddNew && (
          <button type="button" className="btn btn-primary btn-sm" onClick={onAdd}>
            <ShoppingBag size={14} /> Add purchase
          </button>
        )}
      </div>
      {!purchases ? (
        <div className="muted small">Loading…</div>
      ) : !purchases.length ? (
        <div className="muted small">No purchases yet.</div>
      ) : (
        <Paged rows={sortedPurchases}>
          {(paged) => (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Date</th>
                    <th style={{ textAlign: 'right' }}>Total</th>
                    <th style={{ textAlign: 'right' }}>Paid</th>
                    <th style={{ textAlign: 'right' }}>Balance</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {paged.map((p) => (
                    <tr key={p.id} className="is-clickable" onClick={() => onOpen(p)}>
                      <td>
                        <b>{p.name}</b>
                        {p.pay_source === 'rigi' && (
                          <span className="badge badge-brand" style={{ marginLeft: 6 }} title="Bought on the old platform (Rigi), Feb 2024 – May 2025">
                            Rigi
                          </span>
                        )}
                        {!p.tm_revoked_at && p.status === 'active' && (
                          <span className="badge badge-success" style={{ marginLeft: 6 }}>
                            Active
                          </span>
                        )}
                        {p.tm_revoked_at && (
                          <span className="badge badge-danger" style={{ marginLeft: 6 }} title={`Access taken away on TagMango (seen ${new Date(p.tm_revoked_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}); the purchase and payment stay`}>
                            Revoked
                          </span>
                        )}
                        {p.notes &&
                          p.notes.split(/ · (?=Coupon \(100% off\))/).map((line, i) => (
                            <div key={i} className="muted small">
                              {line}
                            </div>
                          ))}
                        {p.currency && p.currency !== 'INR' && p.fx_total != null && (
                          <div className="muted small">
                            Paid {p.currency} {Number(p.fx_total).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            {p.fx_rate ? ` · ₹${Number(p.fx_rate).toLocaleString('en-IN', { maximumFractionDigits: 2 })} per ${p.currency}` : ' · converting to rupees…'}
                          </div>
                        )}
                        {(p.affiliate_link_id || p.utm_id) && (
                          <div className="small">
                            <span className="badge badge-brand">Through link {p.affiliate_links?.code ?? p.utm_id}</span>
                            {!!p.affiliate_links?.tags?.length && <span className="muted"> {p.affiliate_links.tags.join(', ')}</span>}
                          </div>
                        )}
                        {[p.utm_source, p.utm_medium, p.utm_campaign, p.utm_content, p.utm_term].some(Boolean) && (
                          <div className="muted small">UTMs: {[p.utm_source, p.utm_medium, p.utm_campaign, p.utm_content, p.utm_term].filter(Boolean).join(' · ')}</div>
                        )}
                        {p.tm_status && (
                          <div className="small" onClick={(e) => e.stopPropagation()}>
                            {p.tm_status === 'sent' ? (
                              <span className="badge badge-success">On TagMango</span>
                            ) : p.tm_status === 'sending' ? (
                              <span className="badge badge-muted">Sending to TagMango…</span>
                            ) : (
                              <>
                                <span className="badge badge-danger" title={p.tm_error ?? undefined}>
                                  Not on TagMango
                                </span>{' '}
                                <button
                                  type="button"
                                  className="link-btn"
                                  onClick={async () => {
                                    setError(null)
                                    const r = await pushToTagMango(p.id)
                                    if (r.ok) onChanged(`${p.name}: ${r.message}`)
                                    else setError(`${p.name}: ${r.message}`)
                                  }}
                                >
                                  Retry
                                </button>
                                {p.tm_error && <div className="muted small">{p.tm_error}</div>}
                              </>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="nowrap">
                        {fmtDay(p.purchase_date)}
                        {timeOf(p) && <div className="muted small">{timeOf(p)}</div>}
                      </td>
                      <td className="nowrap" style={{ textAlign: 'right' }}>
                        {money(p.total_amount)}
                      </td>
                      <td className="nowrap" style={{ textAlign: 'right' }}>
                        {money(p.paid_amount)}
                      </td>
                      <td className="nowrap" style={{ textAlign: 'right' }}>
                        {money(Math.max(0, Number(p.total_amount) - Number(p.paid_amount)))}
                      </td>
                      <td className="nowrap" style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                        {/* the invoice, ready to print / save as PDF (new tab) */}
                        <button type="button" className="btn btn-ghost btn-icon" title="Print invoice" aria-label="Print invoice" onClick={() => window.open(tmInvoiceHref(p.id), '_blank')}>
                          <Printer size={15} />
                        </button>
                        {canAdd && (
                          <button type="button" className="btn btn-ghost btn-icon danger-text" title="Delete" onClick={() => setRemoving(p)}>
                            <Trash2 size={15} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Paged>
      )}
      <ConfirmModal
        open={!!removing}
        icon={Trash2}
        danger
        title="Delete this purchase?"
        message={removing ? `“${removing.name}” and its payments are removed. If it was their only paid purchase, the lead is no longer a customer.` : ''}
        confirmLabel="Delete"
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          const p = removing
          setRemoving(null)
          if (!p) return
          try {
            await deletePurchase(p.id)
            onChanged(`${p.name} deleted.`)
          } catch (e) {
            setError((e as Error).message)
          }
        }}
      />
    </div>
  )
}
