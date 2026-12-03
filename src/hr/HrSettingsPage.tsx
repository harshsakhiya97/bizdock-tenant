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
import { getHrSettings, imageToDataUrl, PER_DAY_LABEL, saveHrSettings, type HrSettings } from './api'

/** HR settings: office timings, late marks, extra days, leave policy, per-day salary and the pay slip's details */
export function HrSettingsPage() {
  const tenant = useTenant()
  const { can } = useAuth()
  const canEdit = can('hr', 'settings') || can('attendance', 'edit')
  const [att, setAtt] = useState<AttSettings | null>(null)
  const [hr, setHr] = useState<HrSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ ok?: string; error?: string }>({})
  const [clear, setClear] = useState<'slip_logo' | 'slip_signature' | null>(null)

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

  async function pick(e: ChangeEvent<HTMLInputElement>, k: 'slip_logo' | 'slip_signature') {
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
          <FormSection title="Pay slip" description="Printed on every salary slip.">
            <div className="form-grid">
              <div className="span-2">
                <Label htmlFor="hs-co">Company name</Label>
                <TextInput id="hs-co" placeholder="e.g. PRIDE COMPUTER EDUCATION" value={hr.slip_company ?? ''} disabled={ro} onChange={(e) => setH('slip_company', e.target.value || null)} />
              </div>
              <div>
                <Label htmlFor="hs-regd">Regd No.</Label>
                <TextInput id="hs-regd" placeholder="e.g. AAKCP-3792M" value={hr.slip_regd_no ?? ''} disabled={ro} onChange={(e) => setH('slip_regd_no', e.target.value || null)} />
              </div>
              <div />
              <div className="span-2">
                <Label htmlFor="hs-addr">Address</Label>
                <TextArea id="hs-addr" rows={3} value={hr.slip_address ?? ''} disabled={ro} onChange={(e) => setH('slip_address', e.target.value || null)} />
              </div>
              <div>
                <Label htmlFor="hs-sig-name">Signed by</Label>
                <TextInput id="hs-sig-name" placeholder="e.g. Viral Sakhiya" value={hr.slip_signatory ?? ''} disabled={ro} onChange={(e) => setH('slip_signatory', e.target.value || null)} />
              </div>
              <div>
                <Label htmlFor="hs-sig-title">Title</Label>
                <TextInput id="hs-sig-title" value={hr.slip_signatory_title} disabled={ro} onChange={(e) => setH('slip_signatory_title', e.target.value)} />
              </div>
              {(['slip_logo', 'slip_signature'] as const).map((k) => (
                <div key={k}>
                  <Label>{k === 'slip_logo' ? 'Logo' : 'Signature'}</Label>
                  <div className="hr-img">
                    {hr[k] ? <img src={hr[k] ?? ''} alt={k === 'slip_logo' ? 'Logo' : 'Signature'} /> : <span className="muted small">None yet</span>}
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
                  <Hint>{k === 'slip_logo' ? 'PNG or JPG, shown top left.' : 'A signature on a white or clear background.'}</Hint>
                </div>
              ))}
            </div>
          </FormSection>
        </div>
      </div>

      <ConfirmModal
        open={!!clear}
        icon={Trash2}
        danger
        title={clear === 'slip_logo' ? 'Remove the logo?' : 'Remove the signature?'}
        message="It goes from the pay slip once you save the settings."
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
