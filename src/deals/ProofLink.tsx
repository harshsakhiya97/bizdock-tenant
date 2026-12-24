import { useState } from 'react'
import { Image as ImageIcon } from 'lucide-react'
import { proofUrl } from '@/kra/api'

/** opens a payment's screenshot in a new tab */
export function ProofLink({ path }: { path: string | null }) {
  const [bad, setBad] = useState(false)
  if (!path) return null
  return (
    <button
      type="button"
      className="link-btn"
      onClick={async (e) => {
        e.stopPropagation()
        // opened first: a window opened after waiting is blocked by the browser
        const w = window.open('', '_blank')
        try {
          const url = await proofUrl(path)
          if (w) w.location.href = url
        } catch {
          w?.close()
          setBad(true)
        }
      }}
    >
      <ImageIcon size={13} /> {bad ? 'Not found' : 'Screenshot'}
    </button>
  )
}
