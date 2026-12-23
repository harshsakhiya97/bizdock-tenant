import { useContext } from 'react'
import { TenantContext } from './tenant-context'

/**
 * Is a menu page turned off for this workspace (tenants.hidden_pages)? '/whatsapp' also turns off what is under it.
 * Used inside other pages too, so a feature that is off leaves no buttons, tabs or columns behind.
 */
export function usePageOff() {
  const hidden = useContext(TenantContext)?.hidden_pages ?? []
  return (page: string) => hidden.some((p) => page === p || page.startsWith(`${p}/`))
}
