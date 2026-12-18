/** a date and time the way the lists show it: "2 Aug 2026" and, under it, "3:22 am" (India time) */
export function WhenCell({ at }: { at: string | null | undefined }) {
  if (!at) return <span className="muted">—</span>
  const d = new Date(at)
  return (
    <>
      {d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}
      <div className="muted small">{d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })}</div>
    </>
  )
}

/** a failed payment's amount in rupees; a dollar / euro try shows what was tried under it */
export function TryAmount({ inr, amount, currency }: { inr: number | null | undefined; amount: number | null | undefined; currency: string | null | undefined }) {
  if (amount == null && inr == null) return <span className="muted">—</span>
  const foreign = !!currency && currency.toUpperCase() !== 'INR'
  const rupees = inr ?? (foreign ? null : amount)
  return (
    <>
      {rupees != null ? `₹${Number(rupees).toLocaleString('en-IN', { maximumFractionDigits: 0 })}` : `${currency} ${amount}`}
      {foreign && rupees != null && <div className="muted small">{`${currency!.toUpperCase()} ${Number(amount).toLocaleString('en-IN')}`}</div>}
    </>
  )
}
