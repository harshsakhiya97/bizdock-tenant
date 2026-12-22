import type { ReactNode } from 'react'
import { Hint, Label, TextInput } from '@/components/Field'

export const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export type ScheduleValue = {
  /** Once / Recurring */
  recurring: boolean
  /** the date (Once), or the date it starts on (Recurring) */
  date: string
  start: string
  end: string
  /** Recurring: the weekdays (0 = Sun) */
  days: number[]
  /** Recurring: the last day (an end date is always asked) */
  until: string
}

/**
 * When: the same section for a meeting (lead / internal) and a webinar.
 *   Happens: Once / Recurring
 *   Date (Starts on) · Start time · End time — one row
 *   Recurring: End date · then the weekdays (Sun … Sat); with maxSessions (a Zoom recurring meeting: 50), the end date
 *   can't go past the session that makes the most
 */

/** the session dates: every picked weekday from the start date to the end date */
export function sessionDays(start: string, days: number[], until: string): string[] {
  const out: string[] = []
  if (!start || !until || !days.length) return out
  const d = new Date(`${start}T00:00:00`)
  const end = new Date(`${until}T00:00:00`)
  while (d <= end && out.length < 1000) {
    if (days.includes(d.getDay())) out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
    d.setDate(d.getDate() + 1)
  }
  return out
}
/** the last day it can end on and still have at most `max` sessions */
export function lastAllowedDay(start: string, days: number[], max: number): string | undefined {
  if (!start || !days.length) return undefined
  return sessionDays(start, days, `${Number(start.slice(0, 4)) + 3}${start.slice(4)}`)[max - 1]
}
export function ScheduleFields({
  value,
  onChange,
  idPrefix,
  disabled,
  lockWhen,
  showHappens = true,
  minDate,
  minStart,
  hint,
  maxSessions,
}: {
  value: ScheduleValue
  onChange: (patch: Partial<ScheduleValue>) => void
  idPrefix: string
  disabled?: boolean
  /** a saved meeting: its date and times change through Reschedule, not here */
  lockWhen?: boolean
  /** a saved meeting can't switch between Once and Recurring */
  showHappens?: boolean
  minDate?: string
  minStart?: string
  /** under the section, e.g. how many sessions that makes */
  hint?: ReactNode
  /** the most sessions it can have (a Zoom recurring meeting: 50) */
  maxSessions?: number
}) {
  const v = value
  const off = disabled || lockWhen
  const dayOf = (iso: string) => (iso ? new Date(`${iso}T00:00:00`).getDay() : new Date().getDay())
  const count = v.recurring ? sessionDays(v.date, v.days, v.until).length : 0
  const maxDay = v.recurring && maxSessions ? lastAllowedDay(v.date, v.days, maxSessions) : undefined
  const tooMany = !!maxSessions && count > maxSessions
  // a start → end of less than a week: the weekdays in it are picked (they can still be changed)
  const daysIn = (from: string, to: string) => {
    if (!from || !to || to < from) return null
    const a = new Date(`${from}T00:00:00`)
    const b = new Date(`${to}T00:00:00`)
    if ((b.getTime() - a.getTime()) / 86_400_000 >= 6) return null
    const out: number[] = []
    for (const d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) out.push(d.getDay())
    return out.sort()
  }
  const setRange = (patch: { date?: string; until?: string }) => {
    const days = v.recurring ? daysIn(patch.date ?? v.date, patch.until ?? v.until) : null
    onChange(days ? { ...patch, days } : patch)
  }
  return (
    <div className="sched">
      {showHappens && (
        <div>
          <Label>Happens</Label>
          <div className="seg" role="radiogroup" aria-label="Happens">
            <button type="button" role="radio" aria-checked={!v.recurring} className={!v.recurring ? 'is-active' : ''} disabled={disabled} onClick={() => onChange({ recurring: false })}>
              Once
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={v.recurring}
              className={v.recurring ? 'is-active' : ''}
              disabled={disabled}
              onClick={() => onChange({ recurring: true, days: v.days.length ? v.days : [dayOf(v.date)] })}
            >
              Recurring
            </button>
          </div>
        </div>
      )}
      <div className="sched-row">
        <div>
          <Label htmlFor={`${idPrefix}-date`} required>
            {v.recurring ? 'Start date' : 'Date'}
          </Label>
          <TextInput id={`${idPrefix}-date`} type="date" min={minDate} value={v.date} disabled={off} onChange={(e) => setRange({ date: e.target.value })} />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-start`} required>
            Start time
          </Label>
          <TextInput id={`${idPrefix}-start`} type="time" step={900} min={minStart} value={v.start} disabled={off} onChange={(e) => onChange({ start: e.target.value })} />
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-end`} required>
            End time
          </Label>
          <TextInput id={`${idPrefix}-end`} type="time" step={900} value={v.end} disabled={off} onChange={(e) => onChange({ end: e.target.value })} />
        </div>
      </div>
      {v.recurring && (
        <>
          <div className="sched-row">
            <div>
              <Label htmlFor={`${idPrefix}-until`} required>
                End date
              </Label>
              <TextInput id={`${idPrefix}-until`} type="date" min={v.date || minDate} max={maxDay} value={v.until} disabled={off} onChange={(e) => setRange({ until: e.target.value })} />
            </div>
          </div>
          <div>
            <Label required>Every week on</Label>
            <div className="day-chips" role="group" aria-label="Weekdays">
              {WEEKDAY_NAMES.map((w, d) => {
                const on = v.days.includes(d)
                return (
                  <button
                    key={w}
                    type="button"
                    aria-pressed={on}
                    disabled={off}
                    className={on ? 'day-chip is-on' : 'day-chip'}
                    onClick={() => onChange({ days: on ? v.days.filter((x) => x !== d) : [...v.days, d].sort() })}
                  >
                    {w}
                  </button>
                )
              })}
            </div>
          </div>
        </>
      )}
      {v.recurring && v.until && v.days.length > 0 && (
        <p className={tooMany ? 'err-text' : 'small muted'} style={{ margin: 0 }}>
          {count} session{count === 1 ? '' : 's'}
          {maxSessions ? ` of ${maxSessions} at most` : ''}
          {tooMany && maxDay ? ` — Zoom allows ${maxSessions} sessions in one recurring meeting: pick an end date on or before ${new Date(`${maxDay}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.` : '.'}
        </p>
      )}
      {v.recurring && v.until && v.days.length > 0 && count > 0 && !tooMany && (
        <div className="sched-dates">
          {sessionDays(v.date, v.days, v.until).map((d) => (
            <span key={d} className="sched-date">
              {new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
          ))}
        </div>
      )}
      {hint && <Hint>{hint}</Hint>}
    </div>
  )
}
