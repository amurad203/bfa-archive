import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/lib/auth'
import { Spinner } from './ui'

/**
 * Gate for the whole site: any authenticated account may pass. Unauthenticated
 * visitors are sent to /login. (Admin routes add an editor-role check on top.)
 */
export function RequireSession() {
  const { session, loading } = useAuth()
  const location = useLocation()

  if (loading) return <Spinner label="جارٍ التحميل…" />
  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  return <Outlet />
}
