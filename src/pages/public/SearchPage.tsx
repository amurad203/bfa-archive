import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'
import { Card, EmptyState, Spinner } from '@/components/ui'

interface Hit {
  id: string
  label: string
  sub?: string | null
  to: string
}
interface Group {
  title: string
  hits: Hit[]
}

async function searchTable(
  table: string,
  cols: string,
  term: string,
  toHit: (r: Record<string, unknown>) => Hit,
): Promise<Hit[]> {
  const { data, error } = await supabase
    .from(table)
    .select(cols)
    .ilike('name_ar_normalized', `%${term}%`)
    .limit(20)
  if (error) return []
  return (data as unknown as Record<string, unknown>[]).map(toHit)
}

export function SearchPage() {
  const [params] = useSearchParams()
  const q = params.get('q')?.trim() ?? ''
  const nq = normalizeAr(q)

  const { data, isLoading } = useQuery({
    queryKey: ['search', nq],
    enabled: nq.length > 0,
    queryFn: async (): Promise<Group[]> => {
      const [teams, players, coaches, stadiums, competitions] =
        await Promise.all([
          searchTable('teams', 'id, name_ar, name_en', nq, (r) => ({
            id: r.id as string,
            label: r.name_ar as string,
            sub: (r.name_en as string) ?? null,
            to: `/clubs/${r.id}`,
          })),
          searchTable('players', 'id, name_ar, name_en', nq, (r) => ({
            id: r.id as string,
            label: r.name_ar as string,
            sub: (r.name_en as string) ?? null,
            to: `/players/${r.id}`,
          })),
          searchTable('coaches', 'id, name_ar, name_en', nq, (r) => ({
            id: r.id as string,
            label: r.name_ar as string,
            sub: (r.name_en as string) ?? null,
            to: `/players/${r.id}`, // coaches have no public page yet
          })),
          searchTable('stadiums', 'id, name_ar, city', nq, (r) => ({
            id: r.id as string,
            label: r.name_ar as string,
            sub: (r.city as string) ?? null,
            to: '#',
          })),
          searchTable('competitions', 'id, name_ar', nq, (r) => ({
            id: r.id as string,
            label: r.name_ar as string,
            to: '#',
          })),
        ])
      const groups: Group[] = [
        { title: 'الأندية والمنتخبات', hits: teams },
        { title: 'اللاعبون', hits: players },
        { title: 'المدربون', hits: coaches },
        { title: 'الملاعب', hits: stadiums },
        { title: 'البطولات', hits: competitions },
      ]
      return groups.filter((g) => g.hits.length > 0)
    },
  })

  const total = (data ?? []).reduce((n, g) => n + g.hits.length, 0)

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-bold text-zinc-800">
        نتائج البحث{q ? `: «${q}»` : ''}
      </h1>

      {!nq ? (
        <EmptyState title="اكتب كلمة للبحث" />
      ) : isLoading ? (
        <Spinner />
      ) : total === 0 ? (
        <EmptyState title="لا توجد نتائج" hint="جرّب كلمة أخرى" />
      ) : (
        (data ?? []).map((g) => (
          <Card key={g.title}>
            <h2 className="mb-2 font-bold text-zinc-700">{g.title}</h2>
            <ul className="divide-y divide-zinc-100">
              {g.hits.map((h) => (
                <li key={h.id}>
                  <Link
                    to={h.to}
                    className="flex min-h-11 items-center gap-2 hover:text-brand-700"
                  >
                    <span className="text-sm text-zinc-800">{h.label}</span>
                    {h.sub && (
                      <span className="text-xs text-zinc-400">{h.sub}</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ))
      )}
    </div>
  )
}
