/** GST state codes (the first two digits of a GSTIN) */
export const GST_STATES: Record<string, string> = {
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman and Diu',
  '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
  '99': 'Centre Jurisdiction',
}

const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'

/**
 * What a GSTIN says: state code (digits 1–2), state, PAN (characters 3–12); checked by its format and its last
 * character (the check digit), so a typo is caught. Empty: null.
 */
export function gstInfo(raw: string): { ok: true; gstin: string; stateCode: string; state: string; pan: string } | { ok: false; error: string } | null {
  const g = raw.replace(/\s+/g, '').toUpperCase()
  if (!g) return null
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return { ok: false, error: 'A GSTIN has 15 characters, like 27AAKCP3792M1ZN.' }
  const stateCode = g.slice(0, 2)
  const state = GST_STATES[stateCode]
  if (!state) return { ok: false, error: `${stateCode} isn’t a GST state code.` }
  let sum = 0
  for (let i = 0; i < 14; i++) {
    const p = CHARS.indexOf(g[i]) * (i % 2 ? 2 : 1)
    sum += Math.floor(p / 36) + (p % 36)
  }
  if (CHARS[(36 - (sum % 36)) % 36] !== g[14]) return { ok: false, error: 'This GSTIN doesn’t look right: check it for a typo.' }
  return { ok: true, gstin: g, stateCode, state, pan: g.slice(2, 12) }
}
