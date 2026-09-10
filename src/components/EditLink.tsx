import { Link } from 'react-router-dom'
import { useAuth } from '@/lib/auth'

/**
 * Admin-only pencil pill that jumps to the entity's edit page. Renders
 * nothing for viewers, so it's safe to drop on any public detail page.
 */
export function EditLink({
  to,
  label = 'تعديل',
}: {
  to: string
  label?: string
}) {
  const { isEditor } = useAuth()
  if (!isEditor) return null
  return (
    <Link
      to={to}
      title={label}
      className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold text-white shadow-sm ring-1 ring-white/25 backdrop-blur hover:bg-white/30"
    >
      <span aria-hidden>✎</span>
      <span>{label}</span>
    </Link>
  )
}

/**
 * Variant for pages without a colored hero — uses solid brand colors so it
 * stays visible on a white card.
 */
export function EditLinkSolid({
  to,
  label = 'تعديل',
}: {
  to: string
  label?: string
}) {
  const { isEditor } = useAuth()
  if (!isEditor) return null
  return (
    <Link
      to={to}
      title={label}
      className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100"
    >
      <span aria-hidden>✎</span>
      <span>{label}</span>
    </Link>
  )
}
