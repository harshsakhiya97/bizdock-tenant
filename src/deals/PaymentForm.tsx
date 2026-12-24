import { useState } from 'react'
import { Paperclip } from 'lucide-react'
import type { BookingRefs } from '@/bookings/useBookingRefs'
import { Button } from '@/components/Button'
import { Label, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { todayIso } from '@/creators/format'
import { uploadProof } from '@/kra/api'
import { money } from '@/leads/labels'
import { useTenant } from '@/tenant/useTenant'
import { addPayment, dealMoney, type Deal } from './api'

/** a payment entry with its screenshot, sent to the accountant */
export function PaymentForm({ deal, refs, onClose, onSaved }: { deal: Deal; refs: BookingRefs; onClose: () => void; onSaved: () => void }) {
  const tenant = useTenant()
  const m = dealMoney(deal)
  const wait = (k: 'deal' | 'gst') => m.pending.filter((p) => p.kind === k).reduce((n, p) => n + Number(p.amount), 0)
  const left = { deal: Math.max(0, m.due - wait('deal')), gst: Math.max(0, m.gstDue - wait('gst')) }
  const first: 'deal' | 'gst' = left.deal > 0 ? 'deal' : 'gst'
  const [f, setF] = useState({ kind: first, amount: left[first] ? String(left[first]) : '', paid_on: todayIso(), mode: '', reference: '' })
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    if (!(Number(f.amount) > 0)) return setError('Enter the amount.')
    if (!file) return setError('Add the payment screenshot.')
    setBusy(true)
    setError(null)
    try {
      const proof_path = await uploadProof(tenant.id, `deal-${deal.booking_id}`, file)
      await addPayment({ ...f, booking_id: deal.booking_id, proof_path })
      onSaved()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="check-box" style={{ marginTop: 12 }}>
      <div className="form-grid">
        <div>
          <Label htmlFor="dp-kind">For</Label>
          <SearchSelect
            id="dp-kind"
            value={f.kind}
            onChange={(v) => {
              const kind = v === 'gst' ? 'gst' : 'deal'
              setF((x) => ({ ...x, kind, amount: left[kind] ? String(left[kind]) : '' }))
            }}
            options={[
              { value: 'deal', label: `Deal amount · ${money(left.deal)} left` },
              { value: 'gst', label: `GST · ${money(left.gst)} left` },
            ]}
          />
        </div>
        <div>
          <Label htmlFor="dp-amt" required>
            Amount (₹)
          </Label>
          <TextInput id="dp-amt" type="number" min={0} step="0.01" value={f.amount} onChange={(e) => setF((x) => ({ ...x, amount: e.target.value }))} />
        </div>
        <div>
          <Label htmlFor="dp-date">Paid on</Label>
          <TextInput id="dp-date" type="date" max={todayIso()} value={f.paid_on} onChange={(e) => setF((x) => ({ ...x, paid_on: e.target.value }))} />
        </div>
        <div>
          <Label htmlFor="dp-mode">Payment mode</Label>
          <SearchSelect id="dp-mode" value={f.mode || null} onChange={(v) => setF((x) => ({ ...x, mode: v ?? '' }))} options={refs.modes.map((x) => ({ value: x.id, label: x.name }))} />
        </div>
        <div>
          <Label htmlFor="dp-ref">Reference (UTR)</Label>
          <TextInput id="dp-ref" value={f.reference} onChange={(e) => setF((x) => ({ ...x, reference: e.target.value }))} />
        </div>
        <div>
          <Label htmlFor="dp-file" required>
            Screenshot
          </Label>
          <label className="btn btn-outline" htmlFor="dp-file" style={{ width: '100%', justifyContent: 'flex-start', overflow: 'hidden' }}>
            <Paperclip size={14} /> <span className="cell-clip">{file?.name ?? 'Choose file'}</span>
          </label>
          <input id="dp-file" type="file" accept="image/*,application/pdf" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </div>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
        {error && <p className="err-text">{error}</p>}
        <Button size="sm" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button size="sm" onClick={() => void save()} disabled={busy}>
          {busy ? 'Sending…' : 'Send to accountant'}
        </Button>
      </div>
    </div>
  )
}
