import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import { useAuth } from '@/auth/useAuth'

/** HR & Payroll: only Tech Support and the Owner */
export function OwnerOnly({ children }: { children: ReactNode }) {
  const { level } = useAuth()
  return level <= 1 ? <>{children}</> : <Navigate to="/" replace />
}
