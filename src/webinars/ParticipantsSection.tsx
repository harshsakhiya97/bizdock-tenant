import { useEffect, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { Checkbox, FormSection, Hint, Label } from '@/components/Field'
import { MultiSelect } from '@/components/MultiSelect'
import { downloadCsv, parseCsv } from '@/lib/csv'
import { erpAudience, erpMeta, type ErpBranch } from '@/erp/api'
import { listErpReports, type ErpReport } from '@/erp/reports'
import { db } from '@/lib/supabase'
import { listProducts } from '@/masters/api'

export type Audience = 'anyone' | 'courses' | 'csv'
export type CsvPerson = { name: string; email: string; phone: string }
/** source 'pride': the people come from Pride Computer Education's ERP (Pride Student), not a file */
export type CsvPick = { fileName: string; rows: CsvPerson[]; addLeads: boolean; source?: 'pride' }

/** an uploaded CSV → people (columns found by their heading: name / first + last name, email, phone / mobile / whatsapp) */
export function readPeople(text: string): CsvPerson[] {
  const rows = parseCsv(text).filter((r) => r.some((c) => c.trim()))
  if (rows.length < 2) return []
  const head = rows[0].map((h) => h.trim().toLowerCase())
  const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h === n || h.includes(n)))
  const iName = col('full name', 'name')
  const iFirst = col('first name', 'first')
  const iLast = col('last name', 'last', 'surname')
  const iEmail = col('email', 'e-mail', 'mail')
  const iPhone = col('phone', 'mobile', 'whatsapp', 'number', 'contact')
  const at = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  return rows
    .slice(1)
    .map((r) => ({
      name: iFirst >= 0 && iFirst !== iName ? `${at(r, iFirst)} ${at(r, iLast)}`.trim() : at(r, iName),
      email: at(r, iEmail).toLowerCase(),
      phone: at(r, iPhone),
    }))
    .filter((p) => p.email || p.phone)
}

/**
 * Webinar → Participants: no one in particular (anyone who registers), the students of some courses (registered on each
 * date by themselves), or an uploaded list (name, email, phone), with "add as leads" for the people who aren't a lead /
 * student yet.
 */
export function ParticipantsSection({
  tenantId,
  webinarId,
  canEdit,
  audience,
  courses,
  csv,
  onAudience,
  onCourses,
  onCsv,
  regAddLeads = true,
  onRegAddLeads,
}: {
  tenantId: string
  webinarId: string | null
  canEdit: boolean
  audience: Audience
  courses: string[]
  csv: CsvPick | null
  onAudience: (v: Audience) => void
  onCourses: (v: string[]) => void
  onCsv: (v: CsvPick | null) => void
  /** Only who registers: people who register on the Zoom form are added as leads (unticked: only registered on Zoom) */
  regAddLeads?: boolean
  onRegAddLeads?: (v: boolean) => void
}) {
  const [options, setOptions] = useState<{ id: string; name: string }[]>([])
  useEffect(() => {
    listProducts(tenantId).then(
      (p) =>
        setOptions(
          p
            .filter((x) => x.kind === 'product')
            .sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.name.localeCompare(b.name))
            .map((x) => ({ id: x.id, name: x.name })),
        ),
      () => setOptions([]),
    )
  }, [tenantId])
  // students of the picked courses now
  const [count, setCount] = useState<number | null>(null)
  const key = courses.join(',')
  useEffect(() => {
    setCount(null)
    if (audience !== 'courses' || !key) return
    let live = true
    void db()
      .rpc('webinar_audience_count', { p_tenant: tenantId, p_products: key.split(',') })
      .then(({ data }) => live && setCount(typeof data === 'number' ? data : null))
    return () => {
      live = false
    }
  }, [tenantId, audience, key])
  // a saved webinar's uploaded list
  const [saved, setSaved] = useState<{ people: number; leads: number } | null>(null)
  useEffect(() => {
    if (!webinarId) return
    void db()
      .rpc('webinar_audience_csv_count', { p_webinar: webinarId })
      .then(({ data }) => setSaved((data as { people: number; leads: number } | null) ?? null))
  }, [webinarId])
  const [err, setErr] = useState<string | null>(null)
  // Pride Student: the ERP's Enquiry or Student list, of some courses (none = all)
  const [tab, setTab] = useState<'anyone' | 'courses' | 'pride' | 'csv'>(csv?.source === 'pride' ? 'pride' : audience)
  const [pKinds, setPKinds] = useState<string[]>(['students'])
  const [pCourses, setPCourses] = useState<string[]>([])
  const [pBranches, setPBranches] = useState<string[]>([])
  const [pReports, setPReports] = useState<string[]>([])
  const [erpCourses, setErpCourses] = useState<{ id: number; name: string }[]>([])
  const [erpBranches, setErpBranches] = useState<ErpBranch[]>([])
  const [reports, setReports] = useState<ErpReport[]>([])
  const [pTotal, setPTotal] = useState<number | null>(null)
  const [pLoading, setPLoading] = useState(false)
  const [pErr, setPErr] = useState<string | null>(null)
  useEffect(() => {
    if (tab !== 'pride' || erpCourses.length) return
    erpMeta(tenantId).then(
      (m) => {
        setErpCourses(m.courses)
        setErpBranches(m.branches)
      },
      (e: Error) => setPErr(e.message),
    )
    listErpReports(tenantId).then(setReports, () => setReports([]))
  }, [tab, tenantId, erpCourses.length])
  const pKey = `${pKinds.join(',')}|${pCourses.join(',')}|${pBranches.join(',')}|${pReports.join(',')}`
  useEffect(() => {
    if (tab !== 'pride') return
    let live = true
    setPLoading(true)
    setPErr(null)
    const t = window.setTimeout(() => {
      erpAudience(tenantId, { kinds: pKinds as ('students' | 'enquiries')[], courses: pCourses, branches: pBranches, reports: pReports }).then(
        (res) => {
          if (!live) return
          setPLoading(false)
          setPTotal(res.total)
          const label = pReports.length
            ? `Pride Computer Education · reports: ${reports.filter((x) => pReports.includes(x.id)).map((x) => x.name).join(', ')}`
            : `Pride Computer Education · ${pKinds.map((k) => (k === 'students' ? 'Students' : 'Enquiries')).join(' + ')}`
          onCsv({ fileName: label, rows: res.rows, addLeads: csv?.addLeads ?? true, source: 'pride' })
        },
        (e: Error) => {
          if (!live) return
          setPLoading(false)
          setPErr(e.message)
          onCsv(null)
        },
      )
    }, 400)
    return () => {
      live = false
      window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, tenantId, pKey])
  const pick2 = (v: 'anyone' | 'courses' | 'pride' | 'csv') => {
    setTab(v)
    setErr(null)
    if (v === 'pride' || v === 'csv') onCsv(null)
    onAudience(v === 'pride' ? 'csv' : v)
  }
  const sample = () =>
    downloadCsv('webinar participants - sample.csv', [
      ['Name', 'Email', 'Phone'],
      ['Rahul Sharma', 'rahul.sharma@example.com', '9876543210'],
      ['Priya Patel', 'priya.patel@example.com', '9123456789'],
    ])

  async function pick(file: File | undefined) {
    setErr(null)
    if (!file) return
    const rows = readPeople(await file.text())
    if (!rows.length) return setErr('No people found: the file needs a heading row with Name, Email and Phone.')
    onCsv({ fileName: file.name, rows, addLeads: csv?.addLeads ?? true })
  }

  return (
    <FormSection title="Participants" description="People registered on each date automatically, each with their own Zoom link.">
      <div className="seg" role="radiogroup" aria-label="Participants">
        {(
          [
            ['anyone', 'Only who registers'],
            ['pride', 'Pride Student'],
            ['csv', 'Upload CSV'],
          ] as const
        ).map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={tab === v} className={tab === v ? 'is-active' : undefined} disabled={!canEdit} onClick={() => pick2(v)}>
            {l}
          </button>
        ))}
      </div>
      {tab === 'anyone' && (
        <>
          <Hint>No list added in advance: everyone who registers through its form or a workflow joins.</Hint>
          {onRegAddLeads && (
            <div className="check-box">
              <Checkbox
                id="wb-reg-leads"
                checked={regAddLeads}
                onChange={(v) => canEdit && onRegAddLeads(v)}
                label="Add them as leads"
                description="People who register on the webinar’s Zoom form and aren’t among your leads and students (by email or phone) are added as leads, so they get the webinar's WhatsApp reminders. Unticked: they are only registered on Zoom."
              />
            </div>
          )}
        </>
      )}
      {tab === 'courses' && (
        <div>
          <MultiSelect value={courses} onChange={onCourses} placeholder="Pick the courses" noun="courses" ariaLabel="Courses" options={options.map((c) => ({ value: c.id, label: c.name }))} />
          {key && (
            <p className="small" style={{ margin: '6px 0 0' }}>
              {count == null ? 'Counting students…' : <><b>{count.toLocaleString('en-IN')}</b> {count === 1 ? 'student has' : 'students have'} these courses.</>}
            </p>
          )}
          <Hint>Everyone who has one of these courses is registered on each date by themselves; new buyers are added as they come in (about 50 people a minute).</Hint>
        </div>
      )}
      {tab === 'pride' && (
        <div className="stack" style={{ gap: 8 }}>
          <div className="form-grid">
            <div className="span-2">
              <Label>Reports (made for workflows)</Label>
              <MultiSelect value={pReports} onChange={setPReports} placeholder="No report: use the filters below" noun="reports" ariaLabel="Reports" noAll options={reports.map((x) => ({ value: x.id, label: x.name }))} />
              {pReports.length > 0 && <Hint>Everyone in the picked reports; the filters below don’t apply.</Hint>}
            </div>
            <div>
              <Label>Pride Computer Education</Label>
              <MultiSelect
                value={pKinds}
                onChange={(v) => setPKinds(v.length ? v : ['students'])}
                placeholder="Pick"
                noun="lists"
                ariaLabel="Enquiry or student"
                noAll
                options={[
                  { value: 'enquiries', label: 'Enquiry' },
                  { value: 'students', label: 'Student' },
                ]}
              />
            </div>
            <div>
              <Label>Branches</Label>
              <MultiSelect value={pBranches} onChange={setPBranches} placeholder="All branches" noun="branches" ariaLabel="Branches" options={erpBranches.map((b) => ({ value: String(b.id), label: b.name }))} />
            </div>
            <div className="span-2">
              <Label>Courses</Label>
              <MultiSelect value={pCourses} onChange={setPCourses} placeholder="All courses" noun="courses" ariaLabel="Courses" options={erpCourses.map((c) => ({ value: String(c.id), label: c.name }))} />
            </div>
          </div>
          {pErr ? (
            <p className="err-text">{pErr}</p>
          ) : (
            <p className="small" style={{ margin: 0 }}>
              {pLoading || !csv ? (
                'Counting…'
              ) : (
                <>
                  <b>{csv.rows.length.toLocaleString('en-IN')}</b> {csv.rows.length === 1 ? 'person' : 'people'} will be added
                  {pTotal != null && pTotal !== csv.rows.length && <span className="muted"> (of {pTotal.toLocaleString('en-IN')} in the list: each person once, at most 20,000)</span>}
                  {csv.rows.filter((p) => !p.email).length > 0 && <span className="muted"> · {csv.rows.filter((p) => !p.email).length} without an email (Zoom needs one; registered only if they are a lead with an email)</span>}
                </>
              )}
            </p>
          )}
          {saved && saved.people > 0 && (
            <p className="small muted" style={{ margin: 0 }}>
              Already on this webinar's list: {saved.people.toLocaleString('en-IN')} ({saved.leads.toLocaleString('en-IN')} leads). Saving adds these people to it.
            </p>
          )}
          <Hint>Read live from Pride Computer Education's ERP. Saved with the webinar: each person is registered on every date with their own Zoom link.</Hint>
          <div className="check-box">
            <Checkbox
              id="wb-pride-leads"
              checked={csv?.addLeads ?? true}
              onChange={(v) => canEdit && csv && onCsv({ ...csv, addLeads: v })}
              label="Add them as leads"
              description="People not found among your leads and students (by email or phone) are added as leads, so they get the webinar's WhatsApp reminders. Unticked: they are only registered on Zoom."
            />
          </div>
        </div>
      )}
      {tab === 'csv' && (
        <div className="stack" style={{ gap: 8 }}>
          <div>
            <Label htmlFor="wb-csv">People (CSV)</Label>
            <label className="btn btn-outline btn-sm" style={{ cursor: canEdit ? 'pointer' : 'default' }}>
              <Upload size={14} /> {csv ? 'Choose another file' : 'Upload CSV'}
              <input id="wb-csv" type="file" accept=".csv,text/csv" hidden disabled={!canEdit} onChange={(e) => void pick(e.target.files?.[0])} />
            </label>{' '}
            <button type="button" className="btn btn-ghost btn-sm" onClick={sample}>
              <Download size={14} /> Download sample CSV
            </button>
            {err && <p className="err-text">{err}</p>}
            {csv && (
              <p className="small" style={{ margin: '6px 0 0' }}>
                <b>{csv.rows.length.toLocaleString('en-IN')}</b> {csv.rows.length === 1 ? 'person' : 'people'} in {csv.fileName}
                {csv.rows.filter((p) => !p.email).length > 0 && <span className="muted"> · {csv.rows.filter((p) => !p.email).length} without an email (Zoom needs one; registered only if they are a lead with an email)</span>}
              </p>
            )}
            {saved && saved.people > 0 && (
              <p className="small muted" style={{ margin: '4px 0 0' }}>
                Already on this webinar's list: {saved.people.toLocaleString('en-IN')} ({saved.leads.toLocaleString('en-IN')} leads). A new file adds to it.
              </p>
            )}
            <Hint>Columns: Name, Email, Phone (a heading row first). Each person is registered on every date with their own Zoom link.</Hint>
          </div>
          <div className="check-box">
            <Checkbox
              id="wb-csv-leads"
              checked={csv?.addLeads ?? true}
              onChange={(v) => canEdit && csv && onCsv({ ...csv, addLeads: v })}
              label="Add them as leads"
              description="People not found among your leads and students (by email or phone) are added as leads, so they get the webinar's WhatsApp reminders. Unticked: they are only registered on Zoom."
            />
          </div>
        </div>
      )}
    </FormSection>
  )
}
