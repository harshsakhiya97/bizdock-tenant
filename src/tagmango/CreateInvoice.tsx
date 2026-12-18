import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { UserPlus } from 'lucide-react'
import { useBookingRefs } from '@/bookings/useBookingRefs'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { Hint } from '@/components/Field'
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
  const navigate = useNavigate()
  const refs = useBookingRefs()
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Lead[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lead, setLead] = useState<Lead | null>(null)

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
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      <p className="muted small" style={{ marginTop: 0 }}>
        Who is it for? Pick the student, then the course, price, GST and payment.
      </p>
      <SearchInput placeholder="Student name, phone or email" value={q} onChange={setQ} width={500} />
      {error && <div className="alert alert-error" style={{ marginTop: 10 }}>{error}</div>}
      <div style={{ marginTop: 12 }}>
        {rows === null ? (
          <Hint>Type at least 2 letters (or 4 digits of the phone).</Hint>
        ) : !rows.length ? (
          <Empty icon={UserPlus}>
            No student or lead found. Add them first in Leads, then come back.{' '}
            <button type="button" className="link-btn" onClick={() => navigate('/leads')}>
              Open Leads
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
    </Drawer>
  )
}
