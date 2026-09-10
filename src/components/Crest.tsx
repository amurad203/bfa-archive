import { useQuery } from '@tanstack/react-query'
import { resolveImageUrl } from '@/lib/storage'

/**
 * Small circular club/team crest that gracefully falls back to a bordered
 * initial when there's no logo yet — so pages don't have random empty holes.
 * `value` is the stored path OR a pasted external URL OR null.
 */
export function Crest({
  value,
  name,
  size = 20,
  className = '',
}: {
  value?: string | null
  name?: string | null
  size?: number
  className?: string
}) {
  const { data: url } = useQuery({
    queryKey: ['img', value],
    enabled: !!value,
    staleTime: 50 * 60 * 1000,
    queryFn: () => resolveImageUrl(value),
  })

  const initial = (name ?? '').trim().charAt(0) || '—'
  const style = { width: size, height: size }

  if (url) {
    return (
      <img
        src={url}
        alt={name ?? ''}
        style={style}
        className={`shrink-0 rounded-full bg-white object-contain ring-1 ring-line ${className}`}
        loading="lazy"
      />
    )
  }
  return (
    <span
      style={style}
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-brand-50 text-[10px] font-bold text-brand-700 ring-1 ring-brand-100 ${className}`}
      aria-label={name ?? undefined}
    >
      {initial}
    </span>
  )
}
