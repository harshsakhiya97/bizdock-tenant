import { useEffect, useState } from 'react'
import { UserPlus } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { useBusiness } from '@/business/useBusiness'
import { useBookingRefs } from '@/bookings/useBookingRefs'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Hint, Label, TextInput } from '@/components/Field'
import { PhoneInput, fullPhone, phoneValid } from '@/components/PhoneInput'
import { SearchSelect } from '@/components/SearchSelect'
import { createLead } from '@/leads/api'
import { Empty, SearchInput } from '@/components/ui'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { PurchaseDrawer } from '@/webinars/PurchaseDrawer'

type Lead = { id: string; first_name: string | null; last_name: string | null; phone: string | null; email: string | null; business_id: string }
const nameOf = (l: Lead) => [l.first_name, l.last_name].filter(Boolean).join(' ').trim() || l.phone || l.email || 'Unnamed'

/**
 * Invoices → Create invoice: pick the student (a lead), then the same course purchase form as on the student's page
 * (course, price, GST, payments). Saving it makes the invoice; it shows in this list like the ones from TagMango.
 */
export function CreateInvoice({ onClose, onSaved }: { onClose: () => void; onSaved: (msg: string) => void }) {
  const tenant = useTenant()
  const refs = useBookingRefs()
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Lead[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lead, setLead] = useState<Lead | null>(null)
  const { membership, businesses } = useAuth()
  const { selected } = useBusiness()
  const [tab, setTab] = useState<'find' | 'new'>('find')
  const [nw, setNw] = useState({ name: '', phone: '', email: '', business_id: selected?.id ?? businesses[0]?.id ?? '' })
  const [same, setSame] = useState<Lead | null>(null)
  const [busy, setBusy] = useState(false)

  // a student who isn't in the CRM yet: added as a lead (the purchase makes them a student), then the invoice
  async function addNew() {
    setError(null)
    if (!nw.name.trim()) return setError('Name is required.')
    if (!phoneValid(nw.phone)) return setError('Enter a valid 10-digit mobile number.')
    if (nw.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nw.email.trim())) return setError('The email doesn’t look right.')
    if (!nw.business_id) return setError('Pick the business.')
    setBusy(true)
    try {
      const phone = fullPhone(nw.phone)
      const digits = phone.replace(/\D/g, '').slice(-10)
      const { data: had } = await db()
        .from('leads')
        .select('id, first_name, last_name, phone, email, business_id')
        .eq('tenant_id', tenant.id)
        .ilike('phone', `%${digits}`)
        .limit(1)
      if (had?.length && (!same || same.id !== (had[0] as Lead).id)) {
        setSame(had[0] as Lead)
        setBusy(false)
        return
      }
      const first = nw.name.trim().split(/\s+/)[0]
      const id = await createLead(tenant.id, nw.business_id, membership?.id, {
        funnel_id: '',
        stage_id: '',
        first_name: first,
        last_name: nw.name.trim().slice(first.length).trim(),
        phone,
        whatsapp: '',
        email: nw.email.trim(),
        city: '',
        source_id: '',
        referred_by: '',
        temperature: '',
        estimated_amount: '',
        owner_id: tenant.extra_pages?.includes('no-lead-owner') ? '' : (membership?.id ?? ''),
        tags: '',
        notes: 'Added from Invoices → Create invoice',
        next_follow_up_at: '',
        purpose: '',
        required_on: '',
        required_hours: '',
        sub_business_id: '',
      })
      setLead({ id, first_name: first, last_name: nw.name.trim().slice(first.length).trim(), phone, email: nw.email.trim() || null, business_id: nw.business_id })
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  useEffect(() => {
    const s = q.trim()
    if (s.length < 2) {
      setRows(null)
      return
    }
    let live = true
    const t = window.setTimeout(() => {
      const like = `%${s.replace(/[%_,()]/g, ' ')}%`
      const digits = s.replace(/\D/g, '')
      const ors = [`first_name.ilike.${like}`, `last_name.ilike.${like}`, `email.ilike.${like}`, ...(digits.length >= 4 ? [`phone.ilike.%${digits}%`] : [])]
      void db()
        .from('leads')
        .select('id, first_name, last_name, phone, email, business_id')
        .eq('tenant_id', tenant.id)
        .or(ors.join(','))
        .order('created_at', { ascending: false })
        .limit(25)
        .then(({ data, error: e }) => {
          if (!live) return
          if (e) setError(e.message)
          else {
            setError(null)
            setRows((data ?? []) as Lead[])
          }
        })
    }, 300)
    return () => {
      live = false
      window.clearTimeout(t)
    }
  }, [q, tenant.id])

  if (lead)
    return (
      <PurchaseDrawer
        purchase={null}
        lead={{ id: lead.id, name: nameOf(lead), business_id: lead.business_id }}
        refs={refs}
        onClose={onClose}
        onSaved={onSaved}
      />
    )

  return (
    <Drawer
      open
      width={560}
      onClose={onClose}
      title="Create invoice"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {tab === 'new' && (
            <div className="foot-end">
              <Button onClick={() => void addNew()} disabled={busy}>
                {busy ? 'Adding…' : same ? 'Add as a new student anyway' : 'Next: invoice details'}
              </Button>
            </div>
          )}
        </>
      }
    >
      <div className="seg" role="tablist" aria-label="Student" style={{ marginBottom: 12 }}>
        <button type="button" role="tab" aria-selected={tab === 'find'} className={tab === 'find' ? 'is-active' : undefined} onClick={() => { setTab('find'); setError(null) }}>
          Existing student
        </button>
        <button type="button" role="tab" aria-selected={tab === 'new'} className={tab === 'new' ? 'is-active' : undefined} onClick={() => { setTab('new'); setError(null) }}>
          New / outside student
        </button>
      </div>
      {error && <div className="alert alert-error" style={{ marginBottom: 10 }}>{error}</div>}
      {tab === 'new' ? (
        <div className="stack">
          <p className="muted small" style={{ marginTop: 0 }}>
            Not in the CRM yet: their details, then the course, price, GST and payment. They’re saved as a student with this invoice.
          </p>
          <div className="form-grid">
            <div className="span-2">
              <Label htmlFor="ci-name" required>
                Name
              </Label>
              <TextInput id="ci-name" value={nw.name} onChange={(e) => setNw({ ...nw, name: e.target.value })} autoFocus />
            </div>
            <div>
              <Label htmlFor="ci-phone" required>
                Phone
              </Label>
              <PhoneInput id="ci-phone" value={nw.phone} onChange={(v) => { setSame(null); setNw({ ...nw, phone: v }) }} />
            </div>
            <div>
              <Label htmlFor="ci-email">Email</Label>
              <TextInput id="ci-email" type="email" value={nw.email} onChange={(e) => setNw({ ...nw, email: e.target.value })} />
            </div>
            {businesses.length > 1 && (
              <div className="span-2">
                <Label htmlFor="ci-biz" required>
                  Business
                </Label>
                <SearchSelect id="ci-biz" value={nw.business_id || null} onChange={(v) => setNw({ ...nw, business_id: v ?? '' })} options={businesses.map((b) => ({ value: b.id, label: b.name }))} />
              </div>
            )}
          </div>
          {same && (
            <div className="alert" style={{ marginTop: 4 }}>
              This phone is already in the CRM: <b>{nameOf(same)}</b> ({same.phone}).{' '}
              <button type="button" className="link-btn" onClick={() => setLead(same)}>
                Use this student
              </button>{' '}
              or click “Add as a new student anyway”.
            </div>
          )}
        </div>
      ) : (
      <>
      <p className="muted small" style={{ marginTop: 0 }}>
        Who is it for? Pick the student, then the course, price, GST and payment.
      </p>
      <SearchInput placeholder="Student name, phone or email" value={q} onChange={setQ} width={500} />
      <div style={{ marginTop: 12 }}>
        {rows === null ? (
          <Hint>Type at least 2 letters (or 4 digits of the phone).</Hint>
        ) : !rows.length ? (
          <Empty icon={UserPlus}>
            No student or lead found.{' '}
            <button type="button" className="link-btn" onClick={() => setTab('new')}>
              Add them as a new student
            </button>
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <tbody>
                {rows.map((l) => (
                  <tr key={l.id} style={{ cursor: 'pointer' }} onClick={() => setLead(l)}>
                    <td>
                      <b>{nameOf(l)}</b>
                      <div className="muted small">{[l.phone, l.email].filter(Boolean).join(' · ') || '—'}</div>
                    </td>
                    <td className="right">
                      <Button size="sm" variant="outline">
                        Pick
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </>
      )}
    </Drawer>
  )
}
