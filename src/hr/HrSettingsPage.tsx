import { useEffect, useState, type ChangeEvent } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/Button'
import { Flash } from '@/components/Flash'
import { Checkbox, FormSection, Hint, Label, TextArea, TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal, PageHead } from '@/components/ui'
import { useTenant } from '@/tenant/useTenant'
import { getSettings, saveSettings, type AttSettings } from '@/attendance/api'
import { WeekdayPicks } from '@/attendance/AttendancePage'
import { EXPERIENCE_LETTER_DEFAULT, getHrSettings, imageToDataUrl, LETTER_FIELDS, OFFER_LETTER_DEFAULT, PAY_STRUCTURE_DEFAULT, PER_DAY_LABEL, saveHrSettings, type HrSettings, type PayStructure } from './api'

/** HR settings: office timings, late marks, extra days, leave policy, per-day salary and the pay slip's details */
export function HrSettingsPage() {
  const tenant = useTenant()
  const { can } = useAuth()
  const canEdit = can('hr', 'settings')
  const [att, setAtt] = useState<AttSettings | null>(null)
  const [hr, setHr] = useState<HrSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})
  type Img = 'slip_logo' | 'slip_signature' | 'slip_stamp'
  const [clear, setClear] = useState<Img | null>(null)
  const IMG_LABEL: Record<Img, string> = { slip_logo: 'Logo', slip_signature: 'Signature', slip_stamp: 'Stamp' }

  useEffect(() => {
    Promise.all([getSettings(tenant.id), getHrSettings(tenant.id)])
      .then(([a, h]) => {
        setAtt(a)
        setHr(h)
      })
      .catch((e: Error) => setNotice({ error: e.message }))
  }, [tenant.id])

  if (!att || !hr) return notice.error ? <div className="alert alert-error">{notice.error}</div> : <div className="empty">Loading…</div>

  const setA = <K extends keyof AttSettings>(k: K, v: AttSettings[K]) => setAtt((s) => (s ? { ...s, [k]: v } : s))
  const setH = <K extends keyof HrSettings>(k: K, v: HrSettings[K]) => setHr((s) => (s ? { ...s, [k]: v } : s))

  async function pick(e: ChangeEvent<HTMLInputElement>, k: Img) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      setH(k, await imageToDataUrl(f, k === 'slip_logo' ? 600 : 500))
    } catch (err) {
      setNotice({ error: (err as Error).message })
    }
  }

  async function save() {
    if (!att || !hr) return
    if (att.checkin_end < att.checkin_start) return setNotice({ error: 'Late after must be after the check-in window opens.' })
    if (att.office_out <= att.checkin_end) return setNotice({ error: 'Office out must be after the check-in time.' })
    setBusy(true)
    setNotice({})
    try {
      await saveSettings(att)
      await saveHrSettings(hr)
      setNotice({ ok: 'HR settings saved.' })
    } catch (e) {
      setNotice({ error: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const lateRule = hr.late_marks_per_half_day == null ? 'count' : 'cut'
  const ps = hr.pay_structure
  const setPs = <K extends keyof PayStructure>(k: K, v: PayStructure[K]) => setH('pay_structure', { ...(ps ?? PAY_STRUCTURE_DEFAULT), [k]: v })
  const pct = (k: 'basic_pct' | 'hra_pct' | 'conveyance_pct' | 'pf_pct' | 'esic_pct' | 'pt') => ({
    type: 'number',
    min: 0,
    step: 'any',
    disabled: ro,
    value: ps?.[k] ?? '',
    onChange: (e: ChangeEvent<HTMLInputElement>) => setPs(k, Math.max(0, Number(e.target.value) || 0)),
  })
  // the split for ₹40,000, to check the %
  const ex = ps ? (() => {
    const b = Math.round((40000 * ps.basic_pct) / 100)
    const h = Math.round((b * ps.hra_pct) / 100)
    const c = Math.round((b * ps.conveyance_pct) / 100)
    const pf = Math.round((b * ps.pf_pct) / 100)
    const es = Math.round(((ps.esic_on === 'gross' ? 40000 : b) * ps.esic_pct) / 100)
    return `Gross ₹40,000 → Basic ₹${b.toLocaleString('en-IN')}, HRA ₹${h.toLocaleString('en-IN')}, Conveyance ₹${c.toLocaleString('en-IN')}, Bonus ₹${Math.max(0, 40000 - b - h - c).toLocaleString('en-IN')}; PF ₹${pf.toLocaleString('en-IN')}, ESIC ₹${es.toLocaleString('en-IN')}, PT ₹${(ps.pt || 0).toLocaleString('en-IN')} → net ₹${(40000 - pf - es - (ps.pt || 0)).toLocaleString('en-IN')} (before TDS).`
  })() : ''
  const ro = !canEdit

  return (
    <>
      <PageHead
        title="HR settings"
        subtitle="Office timings, late marks, extra days, leaves, salary and the pay slip."
        actions={
          canEdit && (
            <Button onClick={save} disabled={busy}>
              {busy ? 'Saving…' : 'Save settings'}
            </Button>
          )
        }
      />
      {notice.error && <div className="alert alert-error">{notice.error}</div>}
      <Flash msg={notice.ok} dep={notice} />

      <div className="hr-set">
        <div className="card card-pad">


          <FormSection title="Leaves & salary" description="Approved leave inside the paid limit is paid; more is cut from salary.">
            <div className="form-grid">
              <div>
                <Label htmlFor="hs-pl">Paid leaves per month</Label>
                <TextInput id="hs-pl" type="number" min={0} max={31} step="0.5" value={hr.paid_leaves_per_month} disabled={ro} onChange={(e) => setH('paid_leaves_per_month', Math.max(0, Number(e.target.value) || 0))} />
              </div>
              <div className="hr-check">
                <Checkbox id="hs-carry" checked={hr.carry_forward_leaves} onChange={(v) => !ro && setH('carry_forward_leaves', v)} label="Carry forward" description="Unused paid leaves move to the next month" />
              </div>
              <div className="span-2">
                <Label htmlFor="hs-perday">One day’s salary</Label>
                <SearchSelect
                  id="hs-perday"
                  value={hr.per_day_basis}
                  disabled={ro}
                  options={(Object.keys(PER_DAY_LABEL) as HrSettings['per_day_basis'][]).map((k) => ({ value: k, label: PER_DAY_LABEL[k] }))}
                  onChange={(v) => setH('per_day_basis', (v as HrSettings['per_day_basis']) ?? 'working_days')}
                />
                <Hint>Used for absent, half day and extra days. Working days skip the weekly off: November 2026 with Sundays off = 25, so ₹50,000 → ₹2,000 a day.</Hint>
              </div>
            </div>
          </FormSection>
        </div>

        <div className="card card-pad">
          <FormSection title="Late marks & extra days" description="What a late mark costs, and what working on a day off earns.">
            <div className="form-grid">
              <div>
                <Label htmlFor="hs-lrule">Rule</Label>
                <SearchSelect
                  id="hs-lrule"
                  value={lateRule}
                  disabled={ro}
                  options={[
                    { value: 'count', label: 'Only counted (no pay cut)' },
                    { value: 'cut', label: 'Every few late marks cut ½ day' },
                  ]}
                  onChange={(v) => setH('late_marks_per_half_day', v === 'cut' ? (hr.late_marks_per_half_day ?? 3) : null)}
                />
              </div>
              {lateRule === 'cut' && (
                <div>
                  <Label htmlFor="hs-lnum">Late marks for ½ day cut</Label>
                  <TextInput
                    id="hs-lnum"
                    type="number"
                    min={1}
                    max={31}
                    value={hr.late_marks_per_half_day ?? 3}
                    disabled={ro}
                    onChange={(e) => setH('late_marks_per_half_day', Math.max(1, Math.min(31, Number(e.target.value) || 1)))}
                  />
                  <Hint>e.g. 3: every 3 late marks in a month = ½ day’s salary cut.</Hint>
                </div>
              )}
              <div className="span-2">
                <Label htmlFor="hs-extra">Extra days (working on a weekly off or holiday)</Label>
                <SearchSelect
                  id="hs-extra"
                  value={hr.extra_day_pay}
                  disabled={ro}
                  options={[
                    { value: 'per_day', label: 'Paid one day’s salary' },
                    { value: 'none', label: 'Not paid (only counted)' },
                  ]}
                  onChange={(v) => setH('extra_day_pay', (v as HrSettings['extra_day_pay']) ?? 'per_day')}
                />
              </div>
            </div>
          </FormSection>
        </div>

        {/* left: office timings with the salary split under it; right: the pay slip */}
        <div className="hr-set-col">
          <div className="card card-pad">
            <FormSection title="Office timings" description="Everyone’s day. Weekly off can also be set per person on the Attendance page.">
              <div className="form-grid">
                <div>
                  <Label htmlFor="hs-in">Check-in from</Label>
                  <TextInput id="hs-in" type="time" value={att.checkin_start} disabled={ro} onChange={(e) => setA('checkin_start', e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="hs-late">Late mark after</Label>
                  <TextInput id="hs-late" type="time" value={att.checkin_end} disabled={ro} onChange={(e) => setA('checkin_end', e.target.value)} />
                  <Hint>Checking in after this is a late mark.</Hint>
                </div>
                <div>
                  <Label htmlFor="hs-out">Office out</Label>
                  <TextInput id="hs-out" type="time" value={att.office_out} disabled={ro} onChange={(e) => setA('office_out', e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="hs-half">Half day if worked under (hours)</Label>
                  <TextInput id="hs-half" type="number" min={1} max={12} step="0.5" value={att.half_day_hours} disabled={ro} onChange={(e) => setA('half_day_hours', Number(e.target.value))} />
                </div>
                <div>
                  <Label htmlFor="hs-tea">Tea break (min)</Label>
                  <TextInput id="hs-tea" type="number" min={0} value={att.tea_break_min} disabled={ro} onChange={(e) => setA('tea_break_min', Number(e.target.value))} />
                </div>
                <div>
                  <Label htmlFor="hs-lunch">Lunch break (min)</Label>
                  <TextInput id="hs-lunch" type="number" min={0} value={att.lunch_break_min} disabled={ro} onChange={(e) => setA('lunch_break_min', Number(e.target.value))} />
                </div>
                <div className="span-2">
                  <Label>Working days (the rest is the weekly off)</Label>
                  <div className={ro ? 'is-disabled' : undefined}>
                    <WeekdayPicks
                      value={[0, 1, 2, 3, 4, 5, 6].filter((d) => !att.weekly_off.includes(d))}
                      onChange={(work) => !ro && setA('weekly_off', [0, 1, 2, 3, 4, 5, 6].filter((d) => !work.includes(d)))}
                    />
                  </div>
                </div>
              </div>
            </FormSection>
          </div>

          <div className="card card-pad">
            <FormSection title="Salary split" description="Show the salary in parts on the slip: Basic, HRA, Conveyance and Statutory Bonus, with PF, ESIC and Professional Tax taken off. The staff member's amount is then their monthly gross.">
              <Checkbox id="ps-on" label="Split salaries into parts" checked={!!ps} onChange={(v) => !ro && setH('pay_structure', v ? (ps ?? PAY_STRUCTURE_DEFAULT) : null)} />
              {ps && (
                <>
                  <div className="form-grid" style={{ marginTop: 12 }}>
                    <div>
                      <Label htmlFor="ps-basic">Basic (% of gross)</Label>
                      <TextInput id="ps-basic" {...pct('basic_pct')} />
                    </div>
                    <div>
                      <Label htmlFor="ps-hra">HRA (% of basic)</Label>
                      <TextInput id="ps-hra" {...pct('hra_pct')} />
                    </div>
                    <div>
                      <Label htmlFor="ps-conv">Conveyance / Travel (% of basic)</Label>
                      <TextInput id="ps-conv" {...pct('conveyance_pct')} />
                    </div>
                    <div>
                      <Label>Statutory Bonus</Label>
                      <p className="muted small" style={{ margin: '10px 0 0' }}>What is left of the gross.</p>
                    </div>
                    <div>
                      <Label htmlFor="ps-pf">Employee PF (% of basic)</Label>
                      <TextInput id="ps-pf" {...pct('pf_pct')} />
                    </div>
                    <div>
                      <Label htmlFor="ps-pt">Professional Tax (₹ a month)</Label>
                      <TextInput id="ps-pt" {...pct('pt')} />
                    </div>
                    <div>
                      <Label htmlFor="ps-esic">Employee ESIC (%)</Label>
                      <TextInput id="ps-esic" {...pct('esic_pct')} />
                    </div>
                    <div>
                      <Label htmlFor="ps-esic-on">ESIC on</Label>
                      <SearchSelect
                        id="ps-esic-on"
                        value={ps.esic_on}
                        disabled={ro}
                        options={[
                          { value: 'basic', label: 'Basic' },
                          { value: 'gross', label: 'Gross' },
                        ]}
                        onChange={(v) => setPs('esic_on', v === 'gross' ? 'gross' : 'basic')}
                      />
                    </div>
                  </div>
                  <Hint>{ex} TDS is per person (Staff details). Absent days lower the gross first, then it is split. Salaries already saved keep their figures until Recalculate.</Hint>
                </>
              )}
            </FormSection>
          </div>
        </div>

        <div className="card card-pad">
          <FormSection title="Pay slip" description="Printed on every salary slip.">
            <div className="form-grid">
              <div className="span-2">
                <Label htmlFor="hs-co">Company name</Label>
                <TextInput id="hs-co" placeholder="e.g. MANIFEST ANYTHING" value={hr.slip_company ?? ''} disabled={ro} onChange={(e) => setH('slip_company', e.target.value || null)} />
              </div>
              <div>
                <Label htmlFor="hs-tag">Line under the name</Label>
                <TextInput id="hs-tag" placeholder="e.g. Private Limited" value={hr.slip_tagline ?? ''} disabled={ro} onChange={(e) => setH('slip_tagline', e.target.value || null)} />
              </div>
              <div>
                <Label htmlFor="hs-regd">Regd No.</Label>
                <TextInput id="hs-regd" placeholder="e.g. AAKCP-3792M" value={hr.slip_regd_no ?? ''} disabled={ro} onChange={(e) => setH('slip_regd_no', e.target.value || null)} />
              </div>
              <div className="span-2">
                <Label htmlFor="hs-mail">Email (at the foot)</Label>
                <TextInput id="hs-mail" type="email" placeholder="e.g. connect@manifestanything.co.in" value={hr.slip_email ?? ''} disabled={ro} onChange={(e) => setH('slip_email', e.target.value.trim() || null)} />
              </div>
              <div className="span-2">
                <Label htmlFor="hs-addr">Address</Label>
                <TextArea id="hs-addr" rows={3} value={hr.slip_address ?? ''} disabled={ro} onChange={(e) => setH('slip_address', e.target.value || null)} />
              </div>
              <div>
                <Label htmlFor="hs-sig-name">Signed by</Label>
                <TextInput id="hs-sig-name" placeholder="e.g. Dr. Amiett Kumar" value={hr.slip_signatory ?? ''} disabled={ro} onChange={(e) => setH('slip_signatory', e.target.value || null)} />
              </div>
              <div>
                <Label htmlFor="hs-sig-title">Title</Label>
                <TextInput id="hs-sig-title" value={hr.slip_signatory_title} disabled={ro} onChange={(e) => setH('slip_signatory_title', e.target.value)} />
              </div>
              {(['slip_logo', 'slip_signature', 'slip_stamp'] as const).map((k) => (
                <div key={k}>
                  <Label>{IMG_LABEL[k]}</Label>
                  <div className="hr-img">
                    {hr[k] ? <img src={hr[k] ?? ''} alt={IMG_LABEL[k]} /> : <span className="muted small">None yet</span>}
                  </div>
                  {canEdit && (
                    <div className="row" style={{ gap: 8, marginTop: 6 }}>
                      <label className="btn btn-outline btn-sm">
                        <ImagePlus size={14} /> {hr[k] ? 'Change' : 'Upload'}
                        <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void pick(e, k)} />
                      </label>
                      {hr[k] && (
                        <button type="button" className="btn btn-ghost btn-sm danger-text" onClick={() => setClear(k)}>
                          <Trash2 size={14} /> Remove
                        </button>
                      )}
                    </div>
                  )}
                  <Hint>{k === 'slip_logo' ? 'PNG or JPG, shown top left.' : k === 'slip_stamp' ? 'The company stamp, best as a PNG with a clear background. On slips and letters.' : 'A signature on a white or clear background.'}</Hint>
                </div>
              ))}
            </div>
          </FormSection>
        </div>

        <div className="card card-pad" style={{ gridColumn: '1 / -1' }}>
          <FormSection title="Letters" description="Offer letter and experience letter, printed from Staff details. Blank line = new paragraph; **text** = bold.">
            <Label htmlFor="hs-offer">Offer letter</Label>
            <TextArea id="hs-offer" rows={12} value={hr.offer_letter ?? OFFER_LETTER_DEFAULT} disabled={ro} onChange={(e) => setH('offer_letter', e.target.value)} />
            <Label htmlFor="hs-exp">Experience &amp; relieving letter</Label>
            <TextArea id="hs-exp" rows={10} value={hr.experience_letter ?? EXPERIENCE_LETTER_DEFAULT} disabled={ro} onChange={(e) => setH('experience_letter', e.target.value)} />
            <div className="hr-fields">
              {LETTER_FIELDS.map(([k, v]) => (
                <span key={k} className="small">
                  <code>{k}</code> {v}
                </span>
              ))}
            </div>
            <Hint>Write {'{He_She}'} / {'{His_Her}'} with capitals at the start of a sentence.</Hint>
          </FormSection>
        </div>
      </div>

      <ConfirmModal
        open={!!clear}
        icon={Trash2}
        danger
        title={clear ? `Remove the ${IMG_LABEL[clear].toLowerCase()}?` : ''}
        message="It goes from the pay slip and letters once you save the settings."
        confirmLabel="Remove"
        onCancel={() => setClear(null)}
        onConfirm={() => {
          if (clear) setH(clear, null)
          setClear(null)
        }}
      />
    </>
  )
}
