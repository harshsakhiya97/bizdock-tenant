import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import css from './panel.css?inline'
import { setPortalRoot } from './portal.js'

/** The creator pages keep their own look: drawn in a shadow root, so their styles and the CRM's never mix. */
export function Shadow({ children }: { children: ReactNode }) {
  const [root, setRoot] = useState<ShadowRoot | null>(null)
  return (
    <div
      className="oi-host"
      ref={(el) => {
        if (el) setRoot(el.shadowRoot ?? el.attachShadow({ mode: 'open' }))
      }}
    >
      {root &&
        createPortal(
          <>
            <style>{css}</style>
            <div className="oi-in">{children}</div>
            <div className="oi-in" ref={setPortalRoot} />
          </>,
          root,
        )}
    </div>
  )
}
