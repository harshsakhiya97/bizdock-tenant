import { useEffect, useState } from 'react'
import { ArrowLeftRight, Undo2 } from 'lucide-react'
import { SearchSelect } from '@/components/SearchSelect'
import { ConfirmModal } from '@/components/ui'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'
import { useAuth } from './useAuth'
import { APP_BASE } from '@/lib/base'

/** the support login to go back to, kept in this browser while switched (cleared on the way back) */
const BACK_KEY = 'bz.support.back'
/** as_user: the login switched to; the way back only shows for that login (a shared browser can't reach support) */
type Back = { access_token: string; refresh_token: string; name: string; tenant: string; as_user: string }
const readBack = (): Back | null => {
  try {
    const v = localStorage.getItem(BACK_KEY)
    return v ? (JSON.parse(v) as Back) : null
  } catch {
    return null
  }
}

async function call(body: Record<string, unknown>) {
  const { data, error } = await db().functions.invoke('support-switch', { body })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const b = ctx ? await ctx.json().catch(() => null) : null
    throw new Error(b?.error ?? error.message)
  }
  return data as Record<string, unknown>
}

/**
 * Header: support logs in as one of the workspace's users (exactly their menus, data and rights; everything done is
 * recorded as that user, and each switch is logged). While switched, a "Back to Support" button returns to the support login.
 */
export function SupportSwitch() {
  const tenant = useTenant()
  const { membership, profile, user } = useAuth()
  const [back, setBack] = useState<Back | null>(() => readBack())
  // a way back that isn't for this login (logged out, someone else logged in): forget it
  useEffect(() => {
    if (back && user && user.id !== back.as_user) {
      localStorage.removeItem(BACK_KEY)
      setBack(null)
    }
  }, [back, user])
  const [people, setPeople] = useState<{ id: string; name: string; email: string; role: string }[] | null>(null)
  const [pick, setPick] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isSupport = !!membership?.is_support
  const switched = !!back && !!user && user.id === back.as_user

  useEffect(() => {
    if (!isSupport) return
    call({ tenant_id: tenant.id, action: 'list' }).then(
      (d) => setPeople((d.members ?? []) as typeof people),
      (e: Error) => setError(e.message),
    )
  }, [isSupport, tenant.id])

  async function switchTo(id: string) {
    setBusy(true)
    setError(null)
    try {
      const { data: s } = await db().auth.getSession()
      if (!s.session) throw new Error('Please log in again.')
      const d = await call({ tenant_id: tenant.id, action: 'switch', member_id: id })
      localStorage.setItem(BACK_KEY, JSON.stringify({ access_token: s.session.access_token, refresh_token: s.session.refresh_token, name: profile?.full_name || 'Support', tenant: tenant.id, as_user: String(d.user_id) } satisfies Back))
      const { error: ve } = await db().auth.verifyOtp({ token_hash: String(d.token_hash), type: 'email' })
      if (ve) {
        localStorage.removeItem(BACK_KEY)
        throw ve
      }
      window.location.assign(`${APP_BASE}`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
      setPick(null)
    }
  }

  async function goBack() {
    if (!back) return
    setBusy(true)
    const { error: se } = await db().auth.setSession({ access_token: back.access_token, refresh_token: back.refresh_token })
    localStorage.removeItem(BACK_KEY)
    if (se) {
      // the support login has expired: log in again
      await db().auth.signOut()
    }
    window.location.assign(`${APP_BASE}`)
  }

  if (switched)
    return (
      <div className="support-as">
        <span className="small">
          Viewing as <b>{profile?.full_name || 'this user'}</b>
        </span>
        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void goBack()} title={`Back to ${back.name}`}>
          <Undo2 size={14} /> Back to Support
        </button>
      </div>
    )
  if (!isSupport) return null
  const target = people?.find((p) => p.id === pick) ?? null
  return (
    <div className="support-switch" title={error ?? 'Log in as another user of this workspace'}>
      <ArrowLeftRight size={15} className="muted" aria-hidden />
      <SearchSelect
        value={null}
        onChange={(v) => setPick(v || null)}
        options={(people ?? []).map((p) => ({ value: p.id, label: `${p.name}${p.role ? ` · ${p.role}` : ''}` }))}
        placeholder={people ? 'Switch user…' : error ? 'Switch user (error)' : 'Loading users…'}
      />
      {target && (
        <ConfirmModal
          open
          title={`Switch to ${target.name}?`}
          message={`You'll be logged in as ${target.name} (${target.email}) and see exactly what they see. Anything you do is saved as them. Use "Back to Support" in the header to return. The switch is logged.`}
          confirmLabel="Switch"
          busy={busy}
          onConfirm={() => void switchTo(target.id)}
          onCancel={() => setPick(null)}
        />
      )}
    </div>
  )
}
