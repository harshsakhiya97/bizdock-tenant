import { useEffect, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { Checkbox, FormSection, Hint, Label } from '@/components/Field'
import { MultiSelect } from '@/components/MultiSelect'
import { parseCsv } from '@/lib/csv'
import { db } from '@/lib/supabase'
import { listProducts } from '@/masters/api'

export type Audience = 'anyone' | 'courses' | 'csv'
export type CsvPerson = { name: string; email: string; phone: string }
export type CsvPick = { fileName: string; rows: CsvPerson[]; addLeads: boolean }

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

/** a sample list to fill in: the heading row and two made-up people */
function downloadSample() {
  const text = 'Name,Email,Phone\nRahul Sharma,rahul.sharma@example.com,9876543210\nPriya Mehta,priya.mehta@example.com,9123456780\n'
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'webinar-participants-sample.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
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
  exclude = [],
  csv,
  onAudience,
  onCourses,
  onExclude,
  onCsv,
  regAddLeads = true,
  onRegAddLeads,
  noCsv,
  coursesOnly,
}: {
  tenantId: string
  webinarId: string | null
  canEdit: boolean
  audience: Audience
  courses: string[]
  /** Select courses: students who also have one of these are left out */
  exclude?: string[]
  csv: CsvPick | null
  onAudience: (v: Audience) => void
  onCourses: (v: string[]) => void
  onExclude?: (v: string[]) => void
  onCsv: (v: CsvPick | null) => void
  /** Only who registers: people who register on the Zoom form are added as leads (unticked: only registered on Zoom) */
  regAddLeads?: boolean
  onRegAddLeads?: (v: boolean) => void
  /** a batch: no Upload CSV */
  noCsv?: boolean
  /** a batch: only the students of some courses (no choice) */
  coursesOnly?: boolean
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
  // students of the picked courses now, without those who have a left-out course
  const [count, setCount] = useState<{ students: number; left_out: number; count: number } | null>(null)
  const key = courses.join(',')
  const exKey = exclude.join(',')
  useEffect(() => {
    setCount(null)
    if ((!coursesOnly && audience !== 'courses') || !key) return
    let live = true
    void db()
      .rpc('webinar_audience_count_ex', { p_tenant: tenantId, p_products: key.split(','), p_exclude: exKey ? exKey.split(',') : [] })
      .then(({ data }) => live && setCount((data as { students: number; left_out: number; count: number } | null) ?? null))
    return () => {
      live = false
    }
  }, [tenantId, audience, coursesOnly, key, exKey])
  const n = (v: number) => v.toLocaleString('en-IN')
  // a saved webinar's uploaded list
  const [saved, setSaved] = useState<{ people: number; leads: number } | null>(null)
  useEffect(() => {
    if (!webinarId) return
    void db()
      .rpc('webinar_audience_csv_count', { p_webinar: webinarId })
      .then(({ data }) => setSaved((data as { people: number; leads: number } | null) ?? null))
  }, [webinarId])
  const [err, setErr] = useState<string | null>(null)

  async function pick(file: File | undefined) {
    setErr(null)
    if (!file) return
    const rows = readPeople(await file.text())
    if (!rows.length) return setErr('No people found: the file needs a heading row with Name, Email and Phone.')
    onCsv({ fileName: file.name, rows, addLeads: csv?.addLeads ?? true })
  }

  return (
    <FormSection
      title="Participants"
      description={coursesOnly ? 'The customers of the courses picked, registered on every session automatically, each with their own Zoom link.' : 'People registered on each date automatically, each with their own Zoom link.'}
    >
      <div className="seg" role="radiogroup" aria-label="Participants" style={coursesOnly ? { display: 'none' } : undefined}>
        {(
          [
            ['anyone', 'Only who registers'],
            ['courses', 'Select courses'],
            ['csv', 'Upload CSV'],
          ] as const
        ).filter(([v]) => !noCsv || v !== 'csv').map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={audience === v} className={audience === v ? 'is-active' : undefined} disabled={!canEdit} onClick={() => onAudience(v)}>
            {l}
          </button>
        ))}
      </div>
      {!coursesOnly && audience === 'anyone' && (
        <>
          <Hint>No list added in advance: everyone who registers through its form or a workflow joins.</Hint>
          {onRegAddLeads && (
            <div className="check-box">
              <Checkbox
                id="wb-reg-leads"
                checked={regAddLeads}
                onChange={(v) => canEdit && onRegAddLeads(v)}
                label="Add them as leads"
                description="People who register on the webinar’s Zoom form and aren’t among your leads and customers (by email or phone) are added as leads, so they get the webinar's WhatsApp reminders. Unticked: they are only registered on Zoom."
              />
            </div>
          )}
        </>
      )}
      {(coursesOnly || audience === 'courses') && (
        <div>
          <MultiSelect value={courses} onChange={onCourses} placeholder="Pick the courses" noun="courses" ariaLabel="Courses" options={options.filter((c) => !exclude.includes(c.id)).map((c) => ({ value: c.id, label: c.name }))} />
          {onExclude && (
            <div style={{ marginTop: 10 }}>
              <Label>Leave out customers who have</Label>
              <MultiSelect value={exclude} onChange={(v) => canEdit && onExclude(v)} placeholder="No one left out" noun="courses" ariaLabel="Leave out customers who have" options={options.filter((c) => !courses.includes(c.id)).map((c) => ({ value: c.id, label: c.name }))} />
            </div>
          )}
          {key && (
            <p className="small" style={{ margin: '6px 0 0' }}>
              {count == null ? (
                'Counting customers…'
              ) : exKey ? (
                <>
                  <b>{n(count.count)}</b> {count.count === 1 ? 'student' : 'students'}: {n(count.students)} have these courses, {n(count.left_out)} of them also have a left-out course.
                </>
              ) : (
                <>
                  <b>{n(count.count)}</b> {count.count === 1 ? 'customer has' : 'customers have'} these courses.
                </>
              )}
            </p>
          )}
          <Hint>
            Everyone who has one of these courses{exKey ? ' and none of the left-out ones' : ''} is registered on {coursesOnly ? 'every session' : 'each date'} by themselves; new buyers are added as they come in.
          </Hint>
        </div>
      )}
      {!coursesOnly && audience === 'csv' && (
        <div className="stack" style={{ gap: 8 }}>
          <div>
            <Label htmlFor="wb-csv">People (CSV)</Label>
            <label className="btn btn-outline btn-sm" style={{ cursor: canEdit ? 'pointer' : 'default' }}>
              <Upload size={14} /> {csv ? 'Choose another file' : 'Upload CSV'}
              <input id="wb-csv" type="file" accept=".csv,text/csv" hidden disabled={!canEdit} onChange={(e) => void pick(e.target.files?.[0])} />
            </label>
            <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: 8 }} onClick={downloadSample}>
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
              description="People not found among your leads and customers (by email or phone) are added as leads, so they get the webinar's WhatsApp reminders. Unticked: they are only registered on Zoom."
            />
          </div>
        </div>
      )}
    </FormSection>
  )
}
