import { useQuery } from '@tanstack/react-query'
import { resolveImageUrl } from '@/lib/storage'

/** Displays a stored image (storage path or pasted URL). Hidden if none/unresolved. */
export function StoredImage({
  value,
  alt,
  className,
}: {
  value: string | null | undefined
  alt: string
  className?: string
}) {
  const { data: url } = useQuery({
    queryKey: ['img', value],
    enabled: !!value,
    staleTime: 50 * 60 * 1000, // under the 1h signed-url expiry
    queryFn: () => resolveImageUrl(value),
  })
  if (!url) return null
  return <img src={url} alt={alt} className={className} loading="lazy" />
}
