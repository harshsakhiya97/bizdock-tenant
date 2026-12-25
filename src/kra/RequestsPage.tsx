import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, FileCheck2, Hourglass, Plus, ReceiptIndianRupee, Undo2, XCircle } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { FormSection, Label, TextArea, TextInput } from '@/components/Field'
import { Flash } from '@/components/Flash'
import { SearchSelect } from '@/components/SearchSelect'
import { Empty, PageHead, Paged, StatCard, Tabs } from '@/components/ui'
import { money } from '@/leads/labels'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { fmtDay, loadRequests, REQUEST_KIND, type ApprovalRequest, type RequestKind } from './api'
import { useWork } from './useWork'

const STATUS: Record<ApprovalRequest['status'], string> = { pending: 'badge-warning', approved: 'badge-success', rejected: 'badge-danger' }
const KIND_BADGE: Record<RequestKind, string> = { purchase: 'badge-warning', refund: 'badge-danger', kra_change: 'badge-brand', other: 'badge-muted' }

/**
 * Requests: purchases above ₹1,500, every refund, KRA changes and other approvals.
 * Everyone sees their own (My requests). Owner, Admin / HR and those given "approve requests" see To approve.
 * Nobody approves their own request — it goes to the Owner. KRA changes: Owner only.
 */
export function RequestsPage() {
  const tenant = useTenant()
  const w = useWork()
  const [rows, setRows] = useState<ApprovalRequest[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string>()
  const [tab, setTab] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [deciding, setDeciding] = useState<{ r: ApprovalRequest; ok: boolean } | null>(null)

  const load = useCallback(() => {
    loadRequests(tenant.id)
      .then(setRows)
      .catch((e: Error) => {
        setError(e.message)
        setRows([])
      })
  }, [tenant.id])
  useEffect(load, [load])

  const tabs = [...(w.isOwner ? [] : ['My requests']), ...(w.canApprove ? ['To approve'] : [])]
  const current = tab ?? tabs[0] ?? 'My requests'
  const mine = useMemo(() => (rows ?? []).filter((r) => r.requested_by === w.me), [rows, w.me])
  const toApprove = useMemo(() => (rows ?? []).filter((r) => w.isOwner || r.requested_by !== w.me), [rows, w.isOwner, w.me])
  const list = current === 'To approve' ? toApprove : mine
  const pending = list.filter((r) => r.status === 'pending')
  const canDecide = (r: ApprovalRequest) => r.status === 'pending' && (w.isOwner || (r.kind !== 'kra_change' && r.requested_by !== w.me && w.canApprove))

  return (
    <>
      <PageHead
        title="Requests"
        subtitle="Purchases above ₹1,500, every refund and other approvals. Track what you sent; approvers decide here."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus size={16} /> New request
          </Button>
        }
      />
      {(error || w.error) && <div className="alert alert-error">{error || w.error}</div>}
      <Flash msg={notice} dep={notice} />
      {tabs.length > 1 && <Tabs tabs={tabs} value={current} onChange={setTab} />}
      <div className="stat-grid">
        <StatCard icon={Hourglass} tone="warning" value={pending.length} label={current === 'To approve' ? 'Waiting for you' : 'Pending'} />
        <StatCard icon={ReceiptIndianRupee} tone="info" value={pending.filter((r) => r.kind === 'purchase').length} label="Purchases pending" hint="above ₹1,500" />
        <StatCard icon={Undo2} tone="danger" value={pending.filter((r) => r.kind === 'refund').length} label="Refunds pending" hint="every refund" />
        <StatCard icon={FileCheck2} tone="success" value={list.filter((r) => r.status === 'approved').length} label="Approved" />
      </div>
      <section className="panel">
        {!rows ? (
          <div className="empty">Loading…</div>
        ) : !list.length ? (
          <Empty icon={FileCheck2}>{current === 'To approve' ? 'Nothing to approve.' : "You haven't sent any requests yet."}</Empty>
        ) : (
          <Paged rows={list} reset={[current]}>
            {(paged) => (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Sent</th>
                      <th>Type</th>
                      <th>Details</th>
                      <th className="num">Amount</th>
                      {current === 'To approve' && <th>Requested by</th>}
                      <th>Status</th>
                      <th>Decided</th>
                      {current === 'To approve' && <th />}
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((r) => (
                      <tr key={r.id}>
                        <td className="nowrap small">{fmtDay(r.created_at)}</td>
                        <td>
                          <span className={`badge ${KIND_BADGE[r.kind]}`}>{REQUEST_KIND[r.kind]}</span>
                        </td>
                        <td>
                          <b>{r.details}</b>
                          {r.proof_url && (
                            <div className="small">
                              <a href={r.proof_url} target="_blank" rel="noreferrer">
                                Quotation / proof
                              </a>
                            </div>
                          )}
                        </td>
                        <td className="num nowrap">{r.amount != null ? money(r.amount) : '—'}</td>
                        {current === 'To approve' && (
                          <td className="small">
                            {w.nameOf(r.requested_by)}
                            {r.team_id && <div className="muted">{w.teamName.get(r.team_id)}</div>}
                          </td>
                        )}
                        <td>
                          <span className={`badge ${STATUS[r.status]}`}>{r.status[0].toUpperCase() + r.status.slice(1)}</span>
                        </td>
                        <td className="small">
                          {r.decided_by ? (
                            <>
                              {w.nameOf(r.decided_by)}
                              {r.decided_note && <div className="muted">{r.decided_note}</div>}
                            </>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        {current === 'To approve' && (
                          <td className="right nowrap">
                            {canDecide(r) ? (
                              <>
                                <Button size="sm" variant="outline" onClick={() => setDeciding({ r, ok: false })}>
                                  Reject
                                </Button>{' '}
                                <Button size="sm" onClick={() => setDeciding({ r, ok: true })}>
                                  Approve
                                </Button>
                              </>
                            ) : r.status === 'pending' ? (
                              <span className="muted small">{r.kind === 'kra_change' ? 'Owner only' : 'Goes to Owner'}</span>
                            ) : null}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Paged>
        )}
        {current === 'To approve' && !w.isOwner && <p className="muted small" style={{ padding: '0 16px 14px' }}>Your own requests go to the Owner — see them under My requests.</p>}
      </section>
      {adding && (
        <RequestDrawer
          onClose={() => setAdding(false)}
          onSaved={(m) => {
            setAdding(false)
            setTab('My requests')
            setNotice(m)
            load()
          }}
        />
      )}
      {deciding && (
        <DecideDrawer
          req={deciding.r}
          ok={deciding.ok}
          name={w.nameOf(deciding.r.requested_by)}
          onClose={() => setDeciding(null)}
          onSaved={(m) => {
            setDeciding(null)
            setNotice(m)
            load()
          }}
        />
      )}
    </>
  )
}

export function RequestDrawer({ onClose, onSaved }: { onClose: () => void; onSaved: (m: string) => void }) {
  const tenant = useTenant()
  const { membership } = useAuth()
  const w = useWork()
  const [f, setF] = useState({ kind: 'purchase' as RequestKind, details: '', amount: '', proof: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((d) => ({ ...d, [k]: v }))
  async function save() {
    if (!f.details.trim()) return setError('Write what the request is for.')
    if (!membership?.id) return setError('Your membership was not found.')
    setBusy(true)
    const { error: e } = await db()
      .from('approval_requests')
      .insert({ tenant_id: tenant.id, kind: f.kind, details: f.details.trim(), amount: f.amount ? Number(f.amount) : null, proof_url: f.proof.trim() || null, requested_by: membership.id, team_id: w.homeTeam(membership.id) })
    setBusy(false)
    if (e) return setError(e.message)
    onSaved('Request sent · track it under My requests.')
  }
  return (
    <Drawer
      open
      onClose={onClose}
      title="New request"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={() => void save()} disabled={busy}>
              {busy ? 'Sending…' : 'Send request'}
            </Button>
          </div>
        </>
      }
    >
      <FormSection title="Request" description="Purchases above ₹1,500 and every refund need approval.">
        <div className="form-grid">
          <div className="span-2">
            <Label htmlFor="rq-k" required>
              Type
            </Label>
            <SearchSelect
              id="rq-k"
              value={f.kind}
              onChange={(v) => set('kind', (v ?? 'purchase') as RequestKind)}
              options={(['purchase', 'refund', 'other'] as RequestKind[]).map((k) => ({ value: k, label: REQUEST_KIND[k] }))}
            />
          </div>
          <div className="span-2">
            <Label htmlFor="rq-d" required>
              What for
            </Label>
            <TextArea id="rq-d" rows={2} value={f.details} placeholder={f.kind === 'refund' ? 'Customer name · course · reason' : 'e.g. Ring light for podcast shoots'} onChange={(e) => set('details', e.target.value)} />
          </div>
          <div>
            <Label htmlFor="rq-a">Amount (₹)</Label>
            <TextInput id="rq-a" type="number" min={0} value={f.amount} onChange={(e) => set('amount', e.target.value)} />
          </div>
          <div>
            <Label htmlFor="rq-p">Quotation / proof link</Label>
            <TextInput id="rq-p" value={f.proof} placeholder="https://…" onChange={(e) => set('proof', e.target.value)} />
          </div>
        </div>
      </FormSection>
    </Drawer>
  )
}

function DecideDrawer({ req, ok, name, onClose, onSaved }: { req: ApprovalRequest; ok: boolean; name: string; onClose: () => void; onSaved: (m: string) => void }) {
  const { membership } = useAuth()
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function save() {
    if (!ok && !note.trim()) return setError('Say why it is rejected.')
    const { error: e } = await db()
      .from('approval_requests')
      .update({ status: ok ? 'approved' : 'rejected', decided_by: membership?.id ?? null, decided_note: note.trim() || null, decided_at: new Date().toISOString() })
      .eq('id', req.id)
    if (e) return setError(e.message)
    onSaved(`${ok ? 'Approved' : 'Rejected'} · ${name} can see it in My requests.`)
  }
  return (
    <Drawer
      open
      onClose={onClose}
      title={ok ? 'Approve request' : 'Reject request'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button onClick={() => void save()}>
              {ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />} {ok ? 'Approve' : 'Reject'}
            </Button>
          </div>
        </>
      }
    >
      <div className="kra-taskhead">
        <b>{req.details}</b>
        <span>
          {REQUEST_KIND[req.kind]} · {req.amount != null ? money(req.amount) : 'no amount'} · from {name}
        </span>
      </div>
      <FormSection title={`Note for ${name}`}>
        <TextInput value={note} placeholder={ok ? 'Optional · e.g. Buy from the usual vendor' : 'Why is it rejected?'} onChange={(e) => setNote(e.target.value)} />
      </FormSection>
    </Drawer>
  )
}
