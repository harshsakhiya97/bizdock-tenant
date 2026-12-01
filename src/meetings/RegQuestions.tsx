import { useState } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { ConfirmModal } from '@/components/ui'
import { TextInput } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import type { RegQuestion } from './types'

const TYPES = [
  { value: 'short', label: 'Short text' },
  { value: 'single', label: 'Single choice' },
]

/** Registration questions of a meeting (Zoom: short text or single choice, each can be required) */
export function RegQuestions({ value, onChange, disabled }: { value: RegQuestion[]; onChange: (v: RegQuestion[]) => void; disabled?: boolean }) {
  const [del, setDel] = useState<number | null>(null)
  const put = (i: number, q: Partial<RegQuestion>) => onChange(value.map((x, k) => (k === i ? { ...x, ...q } : x)))
  return (
    <div className="rq">
      {value.map((q, i) => (
        <div key={i} className="rq-item">
          <div className="rq-row">
            <TextInput placeholder={`Question ${i + 1}, e.g. Branch`} value={q.title} disabled={disabled} onChange={(e) => put(i, { title: e.target.value })} />
            <div className="rq-type">
              <SearchSelect
                value={q.type}
                options={TYPES}
                disabled={disabled}
                onChange={(v) => put(i, { type: (v as RegQuestion['type']) ?? 'short', answers: v === 'single' && q.answers.length < 2 ? [...q.answers, '', ''].slice(0, Math.max(2, q.answers.length)) : q.answers })}
              />
            </div>
            <label className="check-inline" title="They must answer it">
              <input type="checkbox" checked={q.required} disabled={disabled} onChange={(e) => put(i, { required: e.target.checked })} /> Required
            </label>
            {!disabled && (
              <button type="button" className="btn btn-ghost btn-icon btn-sm danger-text" title="Remove question" aria-label="Remove question" onClick={() => setDel(i)}>
                <Trash2 size={15} />
              </button>
            )}
          </div>
          {q.type === 'single' && (
            <div className="rq-opts">
              {q.answers.map((a, k) => (
                <div key={k} className="rq-opt">
                  <span className="rq-dot" />
                  <TextInput placeholder={`Option ${k + 1}`} value={a} disabled={disabled} onChange={(e) => put(i, { answers: q.answers.map((x, j) => (j === k ? e.target.value : x)) })} />
                  {!disabled && q.answers.length > 2 && (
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
      ))}
      {!disabled && (
        <button type="button" className="link-btn small" onClick={() => onChange([...value, { title: '', type: 'short', required: true, answers: [] }])}>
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
