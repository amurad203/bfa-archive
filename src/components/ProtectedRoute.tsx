import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/lib/auth'
import { Spinner } from './ui'

/** Gate admin routes behind an authenticated editor/admin session. */
export function ProtectedRoute() {
  const { session, loading, isEditor } = useAuth()
  const location = useLocation()

  if (loading) return <Spinner label="جارٍ التحميل…" />

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (!isEditor) {
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <h1 className="text-lg font-bold text-zinc-800">
          لا تملك صلاحية الوصول
        </h1>
        <p className="mt-2 text-sm text-zinc-600">
          هذا الحساب لا يملك دور محرّر. تواصل مع المشرف لترقية الصلاحية.
        </p>
      </div>
    )
  }

  return <Outlet />
}
