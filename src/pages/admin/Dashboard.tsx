import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Card, Spinner } from '@/components/ui'

const entities: Array<{ to: string; label: string; table: string }> = [
  { to: '/admin/teams', label: 'الأندية والمنتخبات', table: 'teams' },
  { to: '/admin/players', label: 'اللاعبون', table: 'players' },
  { to: '/admin/coaches', label: 'المدربون', table: 'coaches' },
  { to: '/admin/stadiums', label: 'الملاعب', table: 'stadiums' },
  { to: '/admin/competitions', label: 'البطولات', table: 'competitions' },
  { to: '/admin/matches', label: 'المباريات', table: 'matches' },
]

export function Dashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-counts'],
    queryFn: async () => {
      const entries = await Promise.all(
        entities.map(async (e) => {
          const { count } = await supabase
            .from(e.table)
            .select('*', { count: 'exact', head: true })
          return [e.table, count ?? 0] as const
        }),
      )
      return Object.fromEntries(entries) as Record<string, number>
    },
  })

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold text-zinc-800">لوحة التحكم</h1>
        <p className="text-sm text-zinc-500">نظرة عامة على محتوى الأرشيف</p>
      </div>

      {isLoading ? (
        <Spinner />
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          {entities.map((e) => (
            <Link key={e.to} to={e.to}>
              <Card className="transition-colors hover:border-brand-300">
                <p className="ltr-nums text-2xl font-extrabold text-brand-700">
                  {data?.[e.table] ?? 0}
                </p>
                <p className="mt-1 text-sm text-zinc-600">{e.label}</p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
