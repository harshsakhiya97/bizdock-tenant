import { useEffect, useState } from 'react'
import { Upload } from 'lucide-react'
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
  noRegistration = false,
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
  /** "Need registration?" off: no Zoom registration, so only everyone with the link or the students of some courses (no CSV) */
  noRegistration?: boolean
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
      description={
        noRegistration
          ? 'Who the webinar is for. Nobody is registered on Zoom: everyone joins with the same link.'
          : 'People registered on each date automatically, each with their own Zoom link.'
      }
    >
      <div className="seg" role="radiogroup" aria-label="Participants">
        {(noRegistration
          ? ([
              ['anyone', 'Everyone with the link'],
              ['courses', 'Select courses'],
            ] as const)
          : ([
              ['anyone', 'Only who registers'],
              ['courses', 'Select courses'],
              ['csv', 'Upload CSV'],
            ] as const)
        ).map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={audience === v} className={audience === v ? 'is-active' : undefined} disabled={!canEdit} onClick={() => onAudience(v)}>
            {l}
          </button>
        ))}
      </div>
      {audience === 'anyone' && noRegistration && <Hint>No list: whoever has the link can join.</Hint>}
      {audience === 'anyone' && !noRegistration && (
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
      {audience === 'courses' && (
        <div>
          <MultiSelect value={courses} onChange={onCourses} placeholder="Pick the courses" noun="courses" ariaLabel="Courses" options={options.map((c) => ({ value: c.id, label: c.name }))} />
          {key && (
            <p className="small" style={{ margin: '6px 0 0' }}>
              {count == null ? 'Counting students…' : <><b>{count.toLocaleString('en-IN')}</b> {count === 1 ? 'student has' : 'students have'} these courses.</>}
            </p>
          )}
          {noRegistration ? (
            <Hint>
              Everyone who has one of these courses gets the webinar’s WhatsApp reminders with its link (reminder workflow sent as bulk); new buyers are included as they come in. Nobody is registered on Zoom.
            </Hint>
          ) : (
            <Hint>Everyone who has one of these courses is registered on each date by themselves; new buyers are added as they come in (about 50 people a minute).</Hint>
          )}
        </div>
      )}
      {audience === 'csv' && !noRegistration && (
        <div className="stack" style={{ gap: 8 }}>
          <div>
            <Label htmlFor="wb-csv">People (CSV)</Label>
            <label className="btn btn-outline btn-sm" style={{ cursor: canEdit ? 'pointer' : 'default' }}>
              <Upload size={14} /> {csv ? 'Choose another file' : 'Upload CSV'}
              <input id="wb-csv" type="file" accept=".csv,text/csv" hidden disabled={!canEdit} onChange={(e) => void pick(e.target.files?.[0])} />
            </label>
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
