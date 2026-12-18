import { supportOrTicked } from './staff'
import type { ReactNode } from 'react'
import { Lock } from 'lucide-react'
import { Empty } from '@/components/ui'
import { useAuth } from './useAuth'

/** Shows the page only if the user has this permission (View by default) and, with `area`, can see that area (not None). */
export function RequirePermission({
  module,
  area,
  action = 'view',
  orModule,
  orAction = 'view',
  supportFirst,
  children,
}: {
  module?: string
  /** visibility area (leads, sales, …) that must not be None */
  area?: string
  action?: string
  /** also allowed with this permission */
  orModule?: string
  orAction?: string
  /** only support, or someone with this module's View ticked (Drive, Email: the Owner too needs the tick) */
  supportFirst?: boolean
  children: ReactNode
}) {
  const { can, scope, membership } = useAuth()
  const areaOk = !area || scope(area) !== 'none'
  const permOk = supportFirst ? !!module && supportOrTicked(membership, module) : !module || can(module, action) || Boolean(orModule && can(orModule, orAction))
  if (!areaOk || !permOk) {
    return (
      <div className="card">
        <Empty icon={Lock}>
          <b>No access</b>
          <div>Your role doesn&apos;t include this section. Ask your admin for access.</div>
        </Empty>
      </div>
    )
  }
  return children
}
