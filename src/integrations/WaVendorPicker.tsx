import { ChevronRight, MessageCircle, PhoneCall, Zap } from 'lucide-react'
import { Modal } from '@/components/Modal'
import type { WhatsAppVendor } from './providers'

/** WhatsApp → Connect / Add account: pick the provider, then its keys open in the side panel (same look as Email's picker) */
export function WaVendorPicker({ onPick, onClose }: { onPick: (v: WhatsAppVendor) => void; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} width={460} title="Connect a WhatsApp account">
      <div className="mail-choices">
        <button type="button" className="mail-choice" onClick={() => onPick('wati')}>
          <span className="mail-choice-icon" style={{ color: '#25d366' }}>
            <MessageCircle size={20} />
          </span>
          <span className="mail-choice-text">
            <b>WATI</b>
            <span className="muted small">With the API endpoint and access token from WATI → API Docs.</span>
          </span>
          <ChevronRight size={18} className="muted" />
        </button>
        <button type="button" className="mail-choice" onClick={() => onPick('interakt')}>
          <span className="mail-choice-icon" style={{ color: '#1f6feb' }}>
            <Zap size={20} />
          </span>
          <span className="mail-choice-text">
            <b>Interakt</b>
            <span className="muted small">With the secret key from Interakt → Settings → Developer Setting.</span>
          </span>
          <ChevronRight size={18} className="muted" />
        </button>
        <button type="button" className="mail-choice" onClick={() => onPick('hellorix')}>
          <span className="mail-choice-icon" style={{ color: '#7c3aed' }}>
            <PhoneCall size={20} />
          </span>
          <span className="mail-choice-text">
            <b>HelloRix</b>
            <span className="muted small">With an API key from HelloRix → Settings → API keys. Sends approved templates; templates are made in HelloRix.</span>
          </span>
          <ChevronRight size={18} className="muted" />
        </button>
      </div>
    </Modal>
  )
}
