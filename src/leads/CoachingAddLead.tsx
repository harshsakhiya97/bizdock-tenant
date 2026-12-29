import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/Button'
import { Hint, Label, TextArea, TextInput } from '@/components/Field'
import { Modal } from '@/components/Modal'
import { PhoneInput, fullPhone, phoneValid } from '@/components/PhoneInput'
import { SearchSelect } from '@/components/SearchSelect'
import { useAuth } from '@/auth/useAuth'
import { useBookingRefs } from '@/bookings/useBookingRefs'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { listWebinarDates, listWebinars, type WebinarDate } from '@/webinars/api'
import { createLead, updateLeads } from './api'
import { TEMPERATURES } from './labels'
import { useLeadStatuses } from './leadStatus'
import type { LeadInput, Option, Temperature } from './types'

/** the child's age groups, as the webinar sheets have them */
const AGE_GROUPS = ['0-5', '5-10', '10-15', '15+']

/** the age group of a date of birth (yyyy-mm-dd) */
function ageGroup(dob: string): string {
  if (!dob) return ''
  const b = new Date(`${dob}T00:00:00`)
  if (Number.isNaN(b.getTime())) return ''
  const t = new Date()
  let y = t.getFullYear() - b.getFullYear()
  if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) y--
  if (y < 0) return ''
  return y < 5 ? '0-5' : y < 10 ? '5-10' : y < 15 ? '10-15' : '15+'
}

const sessionText = (d: WebinarDate) => {
  const day = new Date(`${d.event_date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
  const [h, m] = d.start_time.slice(0, 5).split(':').map(Number)
  const time = new Date(2000, 0, 1, h, m).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toLowerCase()
  return `${d.title} · ${day}, ${time}`
}

/**
 * Add lead for a Coaching (webinar) business, as in the old CRM: name, phone, email, city, the child's age group
 * (or date of birth, which sets it), Lead Status, Category, Source, the product they are interested in, the webinar
 * to register them for, why they join, and notes. Save, or Save & Create Deal (opens Add purchase on the lead).
 */
export function CoachingAddLead({
  businessId,
  sources,
  onClose,
  onAdded,
  onDeal,
}: {
  businessId: string
  sources: Option[]
  onClose: () => void
  onAdded: (leadId: string, name: string) => void
  onDeal: (leadId: string, name: string) => void
}) {
  const tenant = useTenant()
  const { membership } = useAuth()
  const me = membership?.id
  const refs = useBookingRefs()
  const statuses = useLeadStatuses(tenant.id)
  const active = statuses.filter((s) => s.is_active)
  const [f, setF] = useState({
    first: '',
    last: '',
    phone: '',
    email: '',
    city: '',
    age: '',
    dob: '',
    status: '',
    temp: '',
    source: '',
    product: '',
    event: '',
    reason: '',
    notes: '',
  })
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }))
  const [dates, setDates] = useState<WebinarDate[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'save' | 'deal' | null>(null)

  // the coming webinar dates of this business
  useEffect(() => {
    let live = true
    void Promise.all([listWebinars(tenant.id), listWebinarDates(tenant.id)]).then(
      ([ws, ds]) => {
        if (!live) return
        const mine = new Set(ws.filter((w) => w.business_id === businessId && !w.is_batch).map((w) => w.id))
        const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)
        setDates(ds.filter((d) => mine.has(d.webinar_id) && d.event_date >= today))
      },
      () => live && setDates([]),
    )
    return () => {
      live = false
    }
  }, [tenant.id, businessId])

  // Lead Status: Inquiry (the first) unless one is picked
  const statusId = f.status || active[0]?.id || ''
  const autoAge = ageGroup(f.dob)
  const products = useMemo(() => refs.goods.filter((p) => p.business_id === businessId && p.is_active), [refs.goods, businessId])

  async function save(deal: boolean) {
    if (!f.first.trim()) return setError('First name is required.')
    if (f.phone.trim() && !phoneValid(f.phone)) return setError('Enter a valid 10-digit mobile number, or leave it empty.')
    if (f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) return setError('Enter a valid email, or leave it empty.')
    setBusy(deal ? 'deal' : 'save')
    setError(null)
    try {
      const input: LeadInput = {
        funnel_id: '',
        stage_id: '',
        first_name: f.first.trim(),
        last_name: f.last.trim(),
        phone: f.phone.trim() ? fullPhone(f.phone) : '',
        whatsapp: '',
        email: f.email.trim(),
        city: f.city.trim(),
        source_id: f.source,
        referred_by: '',
        temperature: (f.temp as Temperature) || '',
        estimated_amount: '',
        owner_id: me ?? '',
        tags: '',
        notes: f.notes.trim(),
        next_follow_up_at: '',
        purpose: '',
        required_on: '',
        required_hours: '',
        sub_business_id: '',
      }
      const id = await createLead(tenant.id, businessId, me, input)
      const product = products.find((p) => p.id === f.product)
      const extra: Record<string, string> = {}
      const age = f.age || autoAge
      if (age) extra.child_age_group = age
      if (f.dob) extra.child_dob = f.dob
      if (f.reason.trim()) extra.osp_reason = f.reason.trim()
      if (product) {
        extra.product_interest = product.name
        extra.product_interest_id = product.id
      }
      const patch: Record<string, unknown> = {}
      if (statusId) patch.lead_status_id = statusId
      if (Object.keys(extra).length) patch.extra = extra
      if (Object.keys(patch).length) await updateLeads([id], patch)
      // register them for the webinar picked (its registration workflow sends the Zoom link)
      if (f.event) {
        const { error: e } = await db().rpc('webinar_move_lead', { p_lead: id, p_event: f.event })
        if (e) throw new Error(`Lead added, but not registered for the webinar: ${e.message}`)
      }
      const name = [f.first.trim(), f.last.trim()].filter(Boolean).join(' ')
      if (deal) onDeal(id, name)
      else onAdded(id, name)
    } catch (e) {
      setError((e as Error).message)
      setBusy(null)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      width={680}
      title="New lead"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button variant="outline" onClick={() => void save(false)} disabled={!!busy}>
              {busy === 'save' ? 'Saving…' : 'Save'}
            </Button>
            <Button onClick={() => void save(true)} disabled={!!busy}>
              {busy === 'deal' ? 'Saving…' : 'Save & Create Deal'}
            </Button>
          </div>
        </>
      }
    >
      <div className="form-grid">
        <div>
          <Label htmlFor="cl-first" required>
            First name
          </Label>
          <TextInput id="cl-first" value={f.first} onChange={(e) => set('first', e.target.value)} autoFocus />
        </div>
        <div>
          <Label htmlFor="cl-last">Last name</Label>
          <TextInput id="cl-last" value={f.last} onChange={(e) => set('last', e.target.value)} />
        </div>
        <div>
          <Label htmlFor="cl-phone">Phone</Label>
          <PhoneInput id="cl-phone" value={f.phone} onChange={(v) => set('phone', v)} />
        </div>
        <div>
          <Label htmlFor="cl-email">Email</Label>
          <TextInput id="cl-email" type="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
        </div>
        <div>
          <Label htmlFor="cl-city">City</Label>
          <TextInput id="cl-city" value={f.city} onChange={(e) => set('city', e.target.value)} />
        </div>
        <div>
          <Label htmlFor="cl-age">Child age group</Label>
          <SearchSelect
            id="cl-age"
            value={f.age || autoAge}
            placeholder="—"
            options={[{ value: '', label: '—' }, ...AGE_GROUPS.map((a) => ({ value: a, label: a }))]}
            onChange={(v) => set('age', v ?? '')}
          />
        </div>
        <div className="span-2">
          <Label htmlFor="cl-dob">Child date of birth (optional)</Label>
          <TextInput id="cl-dob" type="date" value={f.dob} max={new Date().toISOString().slice(0, 10)} onChange={(e) => set('dob', e.target.value)} />
          <Hint>Auto age group: {autoAge || '—'}</Hint>
        </div>
      </div>
      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', marginTop: 14 }}>
        <div>
          <Label htmlFor="cl-status">Status</Label>
          <SearchSelect id="cl-status" value={statusId} placeholder="—" options={active.map((s) => ({ value: s.id, label: s.name }))} onChange={(v) => set('status', v ?? '')} />
        </div>
        <div>
          <Label htmlFor="cl-temp">Category</Label>
          <SearchSelect
            id="cl-temp"
            value={f.temp}
            placeholder="—"
            options={[{ value: '', label: '—' }, ...TEMPERATURES.map((t) => ({ value: t.value, label: t.label }))]}
            onChange={(v) => set('temp', v ?? '')}
          />
        </div>
        <div>
          <Label htmlFor="cl-source">Source</Label>
          <SearchSelect
            id="cl-source"
            value={f.source}
            placeholder="—"
            searchPlaceholder="Search sources…"
            options={[{ value: '', label: '—' }, ...sources.map((s) => ({ value: s.id, label: s.name }))]}
            onChange={(v) => set('source', v ?? '')}
          />
        </div>
      </div>
      <div className="form-grid" style={{ marginTop: 14 }}>
        <div>
          <Label htmlFor="cl-product">Product interest</Label>
          <SearchSelect
            id="cl-product"
            value={f.product}
            placeholder="—"
            searchPlaceholder="Search products…"
            options={[{ value: '', label: '—' }, ...products.map((p) => ({ value: p.id, label: p.name }))]}
            onChange={(v) => set('product', v ?? '')}
          />
        </div>
        <div>
          <Label htmlFor="cl-webinar">Webinar (register for)</Label>
          <SearchSelect
            id="cl-webinar"
            value={f.event}
            placeholder={dates.length ? '—' : 'No coming webinar'}
            searchPlaceholder="Search webinars…"
            options={[{ value: '', label: '—' }, ...dates.map((d) => ({ value: d.id, label: sessionText(d) }))]}
            onChange={(v) => set('event', v ?? '')}
          />
        </div>
        <div className="span-2">
          <Label htmlFor="cl-reason">Webinar join reason</Label>
          <TextInput id="cl-reason" placeholder={'e.g. "Want a stronger parent-child bond"'} value={f.reason} onChange={(e) => set('reason', e.target.value)} />
        </div>
        <div className="span-2">
          <Label htmlFor="cl-notes">Notes</Label>
          <TextArea id="cl-notes" rows={3} value={f.notes} onChange={(e) => set('notes', e.target.value)} />
        </div>
      </div>
    </Modal>
  )
}
