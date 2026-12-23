import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { Printer } from 'lucide-react'
import { db } from '@/lib/supabase'
import { APP_BASE } from '@/lib/base'
import { useTenant } from '@/tenant/useTenant'
import { EXPERIENCE_LETTER_DEFAULT, getHrSettings, OFFER_LETTER_DEFAULT, type HrSettings, type HrStaff } from './api'
import { HrDoc, HrSign, longDate, shortDate, todayIso } from './HrDoc'

export type LetterKind = 'offer' | 'experience'
export const letterHref = (memberId: string, kind: LetterKind) => `${APP_BASE}hr/letter/${memberId}/${kind}`

type Who = { id: string; name: string; designation: string | null; department: string | null; joined_on: string | null }

/** the fill-ins of a letter for one person */
function fillIns(hr: HrSettings, staff: HrStaff | null, who: Who): Record<string, string> {
  const she = staff?.salutation === 'Mr.' ? false : staff?.salutation ? true : null
  const pick = (he: string, sh: string, either: string) => (she == null ? either : she ? sh : he)
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
  const ctc = staff?.monthly_ctc ?? null
  const v: Record<string, string> = {
    salutation: staff?.salutation ?? '',
    name: who.name,
    designation: who.designation ?? '',
    department: who.department ?? '',
    employee_id: staff?.employee_code ?? '',
    joining_date: longDate(who.joined_on),
    joining_date_short: shortDate(who.joined_on),
    relieving_date: longDate(staff?.relieving_date),
    relieving_date_short: shortDate(staff?.relieving_date),
    ctc_lpa: ctc != null ? ((ctc * 12) / 100000).toFixed(2) : '',
    ctc_monthly: ctc != null ? `₹${ctc.toLocaleString('en-IN')}` : '',
    company: hr.slip_company ?? '',
    date: longDate(todayIso()),
    date_short: shortDate(todayIso()),
    he_she: pick('he', 'she', 'they'),
    him_her: pick('him', 'her', 'them'),
    his_her: pick('his', 'her', 'their'),
  }
  v.He_She = cap(v.he_she)
  v.His_Her = cap(v.his_her)
  v.Him_Her = cap(v.him_her)
  return v
}

/** a line with **bold** parts */
function inline(t: string, key: string): ReactNode[] {
  return t.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') && p.endsWith('**') && p.length > 4 ? <b key={`${key}-${i}`}>{p.slice(2, -2)}</b> : <Fragment key={`${key}-${i}`}>{p}</Fragment>))
}

/** Offer letter / experience letter of a team member as a printable page (new tab): Print → Save as PDF. */
export function LetterPage() {
  const { memberId = '', kind = 'offer' } = useParams()
  const tenant = useTenant()
  const [d, setD] = useState<{ hr: HrSettings; staff: HrStaff | null; who: Who } | null | undefined>(undefined)

  useEffect(() => {
    ;(async () => {
      const [hr, staff, dir] = await Promise.all([
        getHrSettings(tenant.id),
        db().from('hr_staff').select('*').eq('member_id', memberId).maybeSingle(),
        db().rpc('work_directory', { p_tenant: tenant.id }),
      ])
      const who = ((dir.data ?? []) as Who[]).find((m) => m.id === memberId)
      if (!who) return setD(null)
      const st = staff.data as HrStaff | null
      setD({ hr, staff: st ? { ...st, monthly_ctc: st.monthly_ctc == null ? null : Number(st.monthly_ctc) } : null, who })
    })().catch(() => setD(null))
  }, [tenant.id, memberId])

  const offer = kind !== 'experience'
  useEffect(() => {
    if (d) document.title = `${offer ? 'Offer letter' : 'Experience letter'} · ${d.who.name}`
  }, [d, offer])

  if (d === undefined) return <div className="empty">Loading…</div>
  if (!d) return <div className="empty">This letter isn’t available.</div>

  const { hr, staff, who } = d
  const vals = fillIns(hr, staff, who)
  const text = ((offer ? hr.offer_letter : hr.experience_letter) || (offer ? OFFER_LETTER_DEFAULT : EXPERIENCE_LETTER_DEFAULT)).replace(/\{(\w+)\}/g, (m, k: string) => (k in vals ? vals[k] : m))
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)

  return (
    <div className="tinv-wrap">
      <div className="inv-actions">
        <button type="button" className="btn btn-outline" onClick={() => (window.history.length > 1 ? window.history.back() : window.close())}>
          ← Back
        </button>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
          <Printer size={15} /> Print / Save PDF
        </button>
      </div>
      <HrDoc hr={hr}>
        {!offer && <p className="hrdoc-date">Date: {vals.date_short}</p>}
        <h1 className="hrdoc-title">{offer ? 'OFFER LETTER' : 'EXPERIENCE & RELIEVING LETTER'}</h1>
        <div className="hrdoc-text">
          {paras.map((p, i) => (
            <p key={i}>
              {p.split('\n').map((line, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  {inline(line, `${i}-${j}`)}
                </Fragment>
              ))}
            </p>
          ))}
        </div>
        <p className="hrdoc-for">
          <b>For {[hr.slip_company, hr.slip_tagline].filter(Boolean).join(' ') || 'the company'}</b>
        </p>
        <HrSign
          hr={hr}
          lines={
            <p className="hrdoc-signer">
              Authorized Signatory
              <br />
              HR &amp; Administration Department
            </p>
          }
        />
      </HrDoc>
    </div>
  )
}
