import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/Button'
import { Drawer } from '@/components/Drawer'
import { SearchInput } from '@/components/ui'
import type { MemberOption } from '@/leads/types'

/**
 * A business connection's "Who can use it" (e.g. a shared Drive or the support@ mailbox): tick the team members;
 * none ticked = everyone who has access to its page.
 */
export function MembersDrawer({
  open,
  title,
  members,
  value,
  onClose,
  onSave,
}: {
  open: boolean
  title: string
  members: MemberOption[]
  value: string[]
  onClose: () => void
  onSave: (ids: string[]) => Promise<void>
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set(value))
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (open) {
      setPicked(new Set(value))
      setQ('')
      setError('')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const shown = useMemo(() => members.filter((m) => m.name.toLowerCase().includes(q.trim().toLowerCase())), [members, q])
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={title}
      width={480}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <div className="foot-end">
            {error && <p className="err-text">{error}</p>}
            <Button
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                setError('')
                try {
                  await onSave([...picked])
                  onClose()
                } catch (e) {
                  setError((e as Error).message)
                } finally {
                  setBusy(false)
                }
              }}
            >
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </>
      }
    >
      <div className="stack">
        <p className="muted small">
          {picked.size ? `Only these ${picked.size} team member${picked.size === 1 ? '' : 's'} can use it.` : 'Nobody ticked: everyone who has access to its page can use it.'}
        </p>
        <SearchInput placeholder="Search team members" value={q} onChange={setQ} width={420} />
        <div className="row-between">
          <span className="muted small">
            {picked.size} of {members.length} ticked
          </span>
          <span className="row" style={{ gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setPicked((p) => new Set([...p, ...shown.map((m) => m.id)]))}>
              Select all{q.trim() ? ' shown' : ''}
            </button>
            <button type="button" className="btn btn-outline btn-sm" disabled={!picked.size} onClick={() => setPicked(new Set())}>
              Clear
            </button>
          </span>
        </div>
        <div className="member-pick">
          {shown.map((m) => (
            <label key={m.id} className="member-pick-row">
              <input type="checkbox" checked={picked.has(m.id)} onChange={() => toggle(m.id)} />
              <span>{m.name}</span>
            </label>
          ))}
          {!shown.length && <div className="muted small" style={{ padding: 10 }}>No team member matches.</div>}
        </div>
      </div>
    </Drawer>
  )
}
