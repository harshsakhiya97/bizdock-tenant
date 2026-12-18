import { useEffect, useState } from 'react'
import { Label } from '@/components/Field'
import { SearchSelect } from '@/components/SearchSelect'
import { db } from '@/lib/supabase'
import { useTenant } from '@/tenant/useTenant'

/** a WhatsApp account of the workspace (System Connections → WhatsApp), without its keys */
export type WaAccount = { id: string; label: string | null; vendor: 'wati' | 'interakt' | string; business_number: string | null; is_default: boolean; is_enabled: boolean; status: string }

export const WA_VENDOR_LABEL: Record<string, string> = { wati: 'WATI', interakt: 'Interakt', hellorix: 'HelloRix' }

// fetched once per page visit (reset with reloadWaAccounts after a change in System Connections)
let cache: { tenant: string; list: WaAccount[] } | null = null
let pending: Promise<WaAccount[]> | null = null
const listeners = new Set<() => void>()

export async function listWaAccounts(tenantId: string): Promise<WaAccount[]> {
  const { data, error } = await db().rpc('wa_accounts', { p_tenant: tenantId })
  if (error) throw new Error(error.message)
  return (data ?? []) as WaAccount[]
}
/** forget the saved list (after connecting, removing or changing the default account) */
export function reloadWaAccounts() {
  cache = null
  pending = null
  listeners.forEach((f) => f())
}

/** the workspace's WhatsApp accounts, default first */
export function useWaAccounts(): WaAccount[] | null {
  const tenant = useTenant()
  const [list, setList] = useState<WaAccount[] | null>(cache?.tenant === tenant.id ? cache.list : null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const f = () => setTick((t) => t + 1)
    listeners.add(f)
    return () => {
      listeners.delete(f)
    }
  }, [])
  useEffect(() => {
    if (cache?.tenant === tenant.id) return setList(cache.list)
    let live = true
    pending ??= listWaAccounts(tenant.id)
    pending.then(
      (l) => {
        cache = { tenant: tenant.id, list: l }
        if (live) setList(l)
      },
      () => live && setList([]),
    )
    return () => {
      live = false
    }
  }, [tenant.id, tick])
  return list
}

/** "Pride WATI · +91 77770 87638" */
export const waAccountName = (a: WaAccount) => `${a.label || WA_VENDOR_LABEL[a.vendor] || 'WhatsApp'}${a.business_number && !(a.label ?? '').includes(a.business_number) ? ` · ${a.business_number}` : ''}`

/** the account to use: the one picked (if still connected), else the default */
export function pickWaAccount(list: WaAccount[] | null, id: string | null | undefined): WaAccount | null {
  if (!list?.length) return null
  return (id && list.find((a) => a.id === id)) || list.find((a) => a.is_default) || list[0]
}

/**
 * Searchable WhatsApp account dropdown. Empty value = the default account (shown picked).
 * `all`: adds "All accounts" (value '') for filters.
 */
export function WaAccountSelect({
  value,
  onChange,
  disabled,
  id = 'wa-account',
  label = 'WhatsApp account',
  all,
  hideSingle = false,
  compact = false,
}: {
  value: string | null | undefined
  onChange: (id: string) => void
  disabled?: boolean
  id?: string
  label?: string | null
  all?: boolean
  /** nothing shown when the workspace has only one account */
  hideSingle?: boolean
  compact?: boolean
}) {
  const list = useWaAccounts()
  if (!list || (hideSingle && list.length <= 1)) return null
  const current = all ? (value ? list.find((a) => a.id === value)?.id ?? '' : '') : (pickWaAccount(list, value)?.id ?? '')
  const select = (
    <SearchSelect
      id={id}
      value={current}
      onChange={(v) => onChange(v ?? '')}
      disabled={disabled || !list.length}
      placeholder={list.length ? 'Pick an account' : 'No WhatsApp account connected'}
      searchPlaceholder="Search accounts…"
      emptyText="No account matches"
      options={[
        ...(all ? [{ value: '', label: 'All accounts' }] : []),
        ...list.map((a) => ({
          value: a.id,
          // the saved name only (default) — like Zoom's account dropdown
          label: `${a.label || WA_VENDOR_LABEL[a.vendor] || 'WhatsApp'}${a.is_default ? ' (default)' : ''}${a.is_enabled ? '' : ' (paused)'}`,
        })),
      ]}
    />
  )
  if (compact || !label) return select
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      {select}
    </div>
  )
}
