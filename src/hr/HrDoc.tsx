import type { ReactNode } from 'react'
import { Mail } from 'lucide-react'
import type { HrSettings } from './api'

/**
 * The page the pay slip and the letters are printed on (A4): logo and company name top left with a gold line,
 * maroon corners and the email at the foot. Logo, name, line under it and
 * email come from HR settings → Pay slip.
 */
export function HrDoc({ hr, children }: { hr: HrSettings; children: ReactNode }) {
  return (
    <article className="hrdoc">
      <span className="hrdoc-corner-top" aria-hidden />
      <span className="hrdoc-corner-foot" aria-hidden />
      <header className="hrdoc-head">
        <div className="hrdoc-brand">
          {hr.slip_logo && <img src={hr.slip_logo} alt="" />}
          {hr.slip_company && <b>{hr.slip_company}</b>}
          {hr.slip_tagline && <span>{hr.slip_tagline}</span>}
        </div>
        <span className="hrdoc-line" aria-hidden />
      </header>
      <div className="hrdoc-body">{children}</div>
      {hr.slip_email && (
        <footer className="hrdoc-foot">
          <Mail size={13} /> {hr.slip_email}
        </footer>
      )}
    </article>
  )
}

/** "For <company>", the signature with the stamp over it, then the lines under it */
export function HrSign({ hr, lines }: { hr: HrSettings; lines: ReactNode }) {
  return (
    <div className="hrdoc-sign">
      <div className="hrdoc-sign-imgs">
        {hr.slip_signature && <img className="hrdoc-sig" src={hr.slip_signature} alt="" />}
        {hr.slip_stamp && <img className="hrdoc-stamp" src={hr.slip_stamp} alt="" />}
        {!hr.slip_signature && !hr.slip_stamp && <div className="hrdoc-sign-space" />}
      </div>
      {lines}
    </div>
  )
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
/** 10th March 2026 */
export function longDate(d: string | null | undefined) {
  if (!d) return ''
  const [y, m, day] = d.slice(0, 10).split('-').map(Number)
  return `${ordinal(day)} ${MONTHS[m - 1]} ${y}`
}
/** 10th March'26 */
export function shortDate(d: string | null | undefined) {
  if (!d) return ''
  const [y, m, day] = d.slice(0, 10).split('-').map(Number)
  return `${ordinal(day)} ${MONTHS[m - 1]}'${String(y).slice(2)}`
}
/** 10th Mar'26 */
export function tinyDate(d: string | null | undefined) {
  if (!d) return ''
  const [y, m, day] = d.slice(0, 10).split('-').map(Number)
  return `${ordinal(day)} ${MONTHS[m - 1].slice(0, 3)}'${String(y).slice(2)}`
}
export const todayIso = () => new Date().toLocaleDateString('en-CA')
