import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Button, Card, Spinner } from '@/components/ui'
import { Score } from '@/components/Score'

export function Dashboard() {
  const [hasDraft, setHasDraft] = useState(false)
  useEffect(() => {
    try {
      setHasDraft(!!localStorage.getItem('match_draft_local'))
    } catch {
      /* ignore */
    }
  }, [])

  const { data, isLoading } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: async () => {
      const [total, review, conflict, players, sources, recent] =
        await Promise.all([
          supabase.from('matches').select('*', { count: 'exact', head: true }),
          supabase
            .from('matches')
            .select('*', { count: 'exact', head: true })
            .eq('verification_status', 'under_review'),
          supabase
            .from('matches')
            .select('*', { count: 'exact', head: true })
            .eq('verification_status', 'conflicting'),
          supabase.from('players').select('*', { count: 'exact', head: true }),
          supabase.from('sources').select('*', { count: 'exact', head: true }),
          supabase
            .from('matches')
            .select(
              'id, match_date, home_score, away_score, status, updated_at, home:home_team_id(name_ar, logo_url), away:away_team_id(name_ar, logo_url)',
            )
            .order('updated_at', { ascending: false })
            .limit(6),
        ])
      return {
        total: total.count ?? 0,
        review: review.count ?? 0,
        conflict: conflict.count ?? 0,
        players: players.count ?? 0,
        sources: sources.count ?? 0,
        recent: (recent.data ?? []) as any[],
      }
    },
  })

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold text-zinc-800">لوحة التحكم</h1>
        <p className="text-sm text-zinc-500">مركز العمل اليومي للأرشفة</p>
      </div>

      {/* Quick actions */}
      <div className="flex flex-wrap gap-2">
        <Link to="/admin/matches/new">
          <Button>+ إضافة مباراة</Button>
        </Link>
        <Link to="/admin/players/new">
          <Button variant="secondary">+ إضافة لاعب</Button>
        </Link>
        <Link to="/admin/sources/new">
          <Button variant="secondary">+ إضافة مصدر</Button>
        </Link>
      </div>

      {/* Continue draft */}
      {hasDraft && (
        <div className="flex flex-col gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between">
          <span>لديك مسودة مباراة غير محفوظة.</span>
          <Link to="/admin/matches/new">
            <Button variant="secondary">متابعة الإدخال</Button>
          </Link>
        </div>
      )}

      {isLoading ? (
        <Spinner />
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard
              to="/admin/matches"
              label="المباريات"
              value={data!.total}
            />
            <StatCard
              to="/admin/review"
              label="قيد المراجعة"
              value={data!.review}
              tone={data!.review ? 'amber' : undefined}
            />
            <StatCard
              to="/admin/review"
              label="تعارض بين المصادر"
              value={data!.conflict}
              tone={data!.conflict ? 'orange' : undefined}
            />
            <StatCard
              to="/admin/sources"
              label="المصادر"
              value={data!.sources}
            />
          </div>

          {/* Recently edited */}
          <Card>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-bold text-zinc-700">آخر ما تم تعديله</h2>
              <Link
                to="/admin/matches"
                className="text-xs text-brand-700 hover:underline"
              >
                كل المباريات
              </Link>
            </div>
            {data!.recent.length === 0 ? (
              <p className="text-xs text-zinc-400">لا مباريات بعد.</p>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {data!.recent.map((m) => (
                  <li key={m.id}>
                    <Link
                      to={`/admin/matches/${m.id}/edit`}
                      className="flex min-h-11 items-center justify-between text-sm hover:text-brand-700"
                    >
                      <span className="ltr-nums text-xs text-zinc-400">
                        {m.match_date}
                      </span>
                      <span className="text-zinc-800">
                        {m.home?.name_ar}
                        {m.status === 'played' && (
                          <Score
                            home={m.home_score}
                            away={m.away_score}
                            className="mx-2 font-bold text-brand-700"
                          />
                        )}
                        {m.status !== 'played' && (
                          <span className="mx-2 text-zinc-400">ضد</span>
                        )}
                        {m.away?.name_ar}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  )
}

function StatCard({
  to,
  label,
  value,
  tone,
}: {
  to: string
  label: string
  value: number
  tone?: 'amber' | 'orange'
}) {
  const valueColor =
    tone === 'amber'
      ? 'text-amber-600'
      : tone === 'orange'
        ? 'text-orange-600'
        : 'text-brand-700'
  return (
    <Link to={to}>
      <Card className="transition-colors hover:border-brand-300">
        <p className={`ltr-nums text-2xl font-extrabold ${valueColor}`}>
          {value}
        </p>
        <p className="mt-1 text-sm text-zinc-600">{label}</p>
      </Card>
    </Link>
  )
}
