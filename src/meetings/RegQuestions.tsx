import { useState } from 'react'
import { Lock, Plus, Trash2, X } from 'lucide-react'
import { ConfirmModal } from '@/components/ui'
import { TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import type { RegQuestion } from './types'

const TYPES = [
  { value: 'short', label: 'Short text' },
  { value: 'single', label: 'Single choice' },
]

/** Zoom's own registration fields (its field_name → label); first name, last name and email are always asked */
export const ZOOM_REG_FIELDS: { value: string; label: string }[] = [
  { value: 'phone', label: 'Phone' },
  { value: 'city', label: 'City' },
  { value: 'state', label: 'State/Province' },
  { value: 'country', label: 'Country/Region' },
  { value: 'zip', label: 'Zip/Postal Code' },
  { value: 'address', label: 'Address' },
  { value: 'org', label: 'Organization' },
  { value: 'job_title', label: 'Job Title' },
  { value: 'industry', label: 'Industry' },
  { value: 'no_of_employees', label: 'Number of Employees' },
  { value: 'purchasing_time_frame', label: 'Purchasing Time Frame' },
  { value: 'role_in_purchase_process', label: 'Role in Purchase Process' },
  { value: 'comments', label: 'Questions & Comments' },
]
const OTHER = 'other'
/** ready-made questions of your own: picking one fills its title and options (then editable like Other) */
const PRESETS: { value: string; title: string; answers: string[] }[] = [
  { value: 'preset:branch', title: 'Branch', answers: ['Santacruz', 'Vile Parle', 'Andheri', 'Jogeshwari', 'Goregaon', 'Online'] },
]
const ALWAYS = ['First Name', 'Last Name', 'Email Address']

/** which question it is: a Zoom field, 'other' (your own), or '' (not picked yet) */
const kindOf = (q: RegQuestion) => q.field || (q.title.trim() ? OTHER : '')

/** Registration questions of a meeting: Zoom's own fields, or your own (short text / single choice); each can be required */
export function RegQuestions({
  value,
  onChange,
  disabled,
  alwaysPhone,
  optionalOnly,
}: {
  value: RegQuestion[]
  onChange: (v: RegQuestion[]) => void
  disabled?: boolean
  /** Phone is always asked (required) too, e.g. on a webinar date's form: shown locked, not offered again */
  alwaysPhone?: boolean
  /** your questions are never required (e.g. a webinar: the CRM also registers people without answers) */
  optionalOnly?: boolean
}) {
  const always = alwaysPhone ? [...ALWAYS, 'Phone'] : ALWAYS
  const [del, setDel] = useState<number | null>(null)
  const put = (i: number, q: Partial<RegQuestion>) => onChange(value.map((x, k) => (k === i ? { ...x, ...q } : x)))
  const used = new Set(value.map((q) => q.field).filter(Boolean))
  return (
    <div className="rq">
      {always.map((t) => (
        <div key={t} className="rq-row rq-fixed">
          <span className="rq-fixed-name">
            <Lock size={13} /> {t}
          </span>
          <span className="muted small">Always asked · Required</span>
        </div>
      ))}
      {value.map((q, i) => {
        const kind = kindOf(q)
        return (
          <div key={i} className="rq-item">
            <div className="rq-row">
              <SearchSelect
                value={kind || null}
                placeholder={`Question ${i + 1}`}
                searchPlaceholder="Search fields…"
                disabled={disabled}
                options={[
                  ...PRESETS.filter((p) => !value.some((x) => kindOf(x) === OTHER && x.title.trim().toLowerCase() === p.title.toLowerCase())).map((p) => ({ value: p.value, label: `${p.title} (${p.answers.length} options)` })),
                  ...ZOOM_REG_FIELDS.filter((f) => (f.value === q.field || !used.has(f.value)) && !(alwaysPhone && f.value === 'phone')),
                  { value: OTHER, label: 'Other (your own question)' },
                ]}
                onChange={(v) => {
                  if (!v) return
                  const preset = PRESETS.find((p) => p.value === v)
                  if (preset) return put(i, { field: OTHER, title: preset.title, type: 'single', answers: [...preset.answers] })
                  if (v === OTHER) put(i, { field: OTHER, title: q.field && q.field !== OTHER ? '' : q.title, type: 'short', answers: [] })
                  else put(i, { field: v, title: ZOOM_REG_FIELDS.find((f) => f.value === v)?.label ?? v, type: 'short', answers: [] })
                }}
              />
              {kind === OTHER ? (
                <div className="rq-type">
                  <SearchSelect
                    value={q.type}
                    options={TYPES}
                    disabled={disabled}
                    onChange={(v) => put(i, { type: (v as RegQuestion['type']) ?? 'short', answers: v === 'single' && q.answers.length < 2 ? [...q.answers, '', ''].slice(0, Math.max(2, q.answers.length)) : q.answers })}
                  />
                </div>
              ) : (
                <span />
              )}
              {optionalOnly ? (
                <span className="muted small">Optional</span>
              ) : (
                <label className="check-inline" title="They must answer it">
                  <input type="checkbox" checked={q.required} disabled={disabled} onChange={(e) => put(i, { required: e.target.checked })} /> Required
                </label>
              )}
              {!disabled && (
                <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" title="Remove question" aria-label="Remove question" onClick={() => setDel(i)}>
                  <Trash2 size={15} />
                </button>
              )}
            </div>
            {kind === OTHER && (
              <TextInput placeholder="Your question, e.g. Branch" value={q.title} disabled={disabled} onChange={(e) => put(i, { field: OTHER, title: e.target.value })} />
            )}
            {kind === OTHER && q.type === 'single' && (
              <div className="rq-opts">
                {q.answers.map((a, k) => (
                  <div key={k} className="rq-opt">
                    <span className="rq-dot" />
                    <TextInput placeholder={`Option ${k + 1}`} value={a} disabled={disabled} onChange={(e) => put(i, { answers: q.answers.map((x, j) => (j === k ? e.target.value : x)) })} />
                    {!disabled && (
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Remove option" aria-label="Remove option" onClick={() => put(i, { answers: q.answers.filter((_, j) => j !== k) })}>
                        <X size={14} />
                      </button>
                    )}
                  </div>
                ))}
                {!disabled && (
                  <button type="button" className="link-btn small" onClick={() => put(i, { answers: [...q.answers, ''] })}>
                    <Plus size={13} /> Add option
                  </button>
                )}
              </div>
            )}
          </div>
        )
      })}
      {!disabled && (
        <button type="button" className="link-btn small" onClick={() => onChange([...value, { field: '', title: '', type: 'short', required: !optionalOnly, answers: [] }])}>
          <Plus size={13} /> Add question
        </button>
      )}
      <ConfirmModal
        open={del !== null}
        icon={Trash2}
        danger
        title="Remove this question?"
        message={`“${(del !== null && value[del]?.title) || `Question ${(del ?? 0) + 1}`}” is taken off the registration form (on Zoom when you save).`}
        confirmLabel="Remove"
        onCancel={() => setDel(null)}
        onConfirm={() => {
          if (del !== null) onChange(value.filter((_, k) => k !== del))
          setDel(null)
        }}
      />
    </div>
  )
}
