import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'
import { bahrainiFirst } from '@/lib/sort'
import { Button, EmptyState, Input, Spinner } from './ui'

export interface ListItem {
  id: string
  primary: string
  secondary?: string | null
  badge?: string | null
}

interface Props {
  title: string
  /** Supabase table to read. */
  table: string
  /** Columns to select. */
  select: string
  /** Order-by column. */
  orderBy: string
  addPath: string
  editPath: (id: string) => string
  /** Map a raw row to the display shape. */
  toItem: (row: Record<string, unknown>) => ListItem
  queryKey: string
  /** Column holding country code — enables Bahrain-first ordering. */
  countryField?: string
}

/** Reusable admin list: search + add + rows linking to an edit page. */
export function EntityListPage({
  title,
  table,
  select,
  orderBy,
  addPath,
  editPath,
  toItem,
  queryKey,
  countryField,
}: Props) {
  const [q, setQ] = useState('')

  const { data, isLoading } = useQuery({
    queryKey: [queryKey],
    queryFn: async () => {
      const { data, error } = await supabase
        .from(table)
        .select(select)
        .order(orderBy)
      if (error) throw error
      let rows = data as unknown as Record<string, unknown>[]
      if (countryField) {
        rows = bahrainiFirst(
          rows,
          (r) => r[countryField] as string | null,
          (r) => (r.name_ar as string) ?? '',
        )
      }
      return rows.map(toItem)
    },
  })

  const nq = normalizeAr(q)
  const items = (data ?? []).filter((it) => {
    if (!nq) return true
    return (
      normalizeAr(it.primary).includes(nq) ||
      (it.secondary?.toLowerCase().includes(q.toLowerCase()) ?? false)
    )
  })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-zinc-800">{title}</h1>
        <Link to={addPath}>
          <Button>+ إضافة</Button>
        </Link>
      </div>

      <Input
        placeholder="بحث…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {isLoading ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState title="لا توجد نتائج" />
      ) : (
        <ul className="divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 bg-white">
          {items.map((it) => (
            <li key={it.id}>
              <Link
                to={editPath(it.id)}
                className="flex min-h-14 items-center justify-between px-4 hover:bg-zinc-50"
              >
                <span>
                  <span className="font-medium text-zinc-800">
                    {it.primary}
                  </span>
                  {it.secondary && (
                    <span className="ms-2 text-xs text-zinc-400">
                      {it.secondary}
                    </span>
                  )}
                </span>
                {it.badge && (
                  <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">
                    {it.badge}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
