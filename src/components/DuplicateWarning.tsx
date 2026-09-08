import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'

/**
 * Warns (non-blocking) when an entity with a similar name already exists, so
 * the archivist doesn't create a duplicate (spec §46). Never auto-merges.
 * Only for tables with a `name_ar_normalized` column.
 */
export function DuplicateWarning({
  table,
  value,
  excludeId,
  linkBase,
}: {
  table: string
  value: string
  excludeId?: string
  /** If given, matches link to `${linkBase}/${id}`. */
  linkBase?: string
}) {
  const nq = normalizeAr(value)
  const { data } = useQuery({
    queryKey: ['dupe', table, nq],
    enabled: nq.length >= 2,
    staleTime: 30_000,
    queryFn: async () => {
      const { data } = await supabase
        .from(table)
        .select('id, name_ar')
        .ilike('name_ar_normalized', `%${nq}%`)
        .limit(6)
      return (data ?? []) as { id: string; name_ar: string }[]
    },
  })

  const matches = (data ?? []).filter((r) => r.id !== excludeId)
  if (matches.length === 0) return null

  return (
    <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
      <p className="mb-1 font-medium">قد يكون مسجّلًا مسبقًا:</p>
      <ul className="flex flex-wrap gap-x-3 gap-y-1">
        {matches.map((m) => (
          <li key={m.id}>
            {linkBase ? (
              <Link
                to={`${linkBase}/${m.id}`}
                target="_blank"
                className="underline hover:text-amber-900"
              >
                {m.name_ar}
              </Link>
            ) : (
              m.name_ar
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
