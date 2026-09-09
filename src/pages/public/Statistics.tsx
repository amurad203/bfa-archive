import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Card, EmptyState, Spinner } from '@/components/ui'

interface Row {
  id: string
  name: string
  value: number
}

function Leaderboard({
  title,
  rows,
  unit,
  hrefBase,
}: {
  title: string
  rows: Row[]
  unit: string
  hrefBase?: string
}) {
  return (
    <Card>
      <h2 className="mb-3 font-bold text-zinc-700">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-xs text-zinc-400">لا بيانات بعد.</p>
      ) : (
        <ol className="flex flex-col gap-1 text-sm">
          {rows.map((r, i) => (
            <li key={r.id} className="flex items-center justify-between">
              <span className="text-zinc-800">
                <span className="ltr-nums ms-2 text-zinc-400">{i + 1}.</span>
                {hrefBase ? (
                  <Link
                    to={`${hrefBase}/${r.id}`}
                    className="hover:text-brand-700"
                  >
                    {r.name}
                  </Link>
                ) : (
                  r.name
                )}
              </span>
              <span className="ltr-nums font-bold text-brand-700">
                {r.value}
                <span className="ms-1 text-xs font-normal text-zinc-400">
                  {unit}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}

export function StatisticsCenter() {
  const { data, isLoading } = useQuery({
    queryKey: ['statistics'],
    queryFn: async () => {
      // Appearances/minutes from v_player_stats; goals counted from the goals
      // table directly so scorers tally even without a full lineup entered.
      const [statsRes, goalsRes, playersRes, coachStatsRes, coachesRes] =
        await Promise.all([
          supabase
            .from('v_player_stats')
            .select('player_id, appearances, minutes'),
          supabase
            .from('goals')
            .select('scorer_player_id')
            .eq('is_own_goal', false)
            .is('deleted_at', null)
            .not('scorer_player_id', 'is', null),
          supabase.from('players').select('id, name_ar'),
          supabase.from('v_coach_stats').select('coach_id, matches'),
          supabase.from('coaches').select('id, name_ar'),
        ])

      const playerNames = new Map(
        ((playersRes.data ?? []) as any[]).map((p) => [p.id, p.name_ar]),
      )
      const agg = new Map<
        string,
        { goals: number; apps: number; minutes: number }
      >()
      const ensure = (pid: string) => {
        let cur = agg.get(pid)
        if (!cur) {
          cur = { goals: 0, apps: 0, minutes: 0 }
          agg.set(pid, cur)
        }
        return cur
      }
      for (const s of (statsRes.data ?? []) as any[]) {
        const cur = ensure(s.player_id)
        cur.apps += s.appearances ?? 0
        cur.minutes += s.minutes ?? 0
      }
      for (const g of (goalsRes.data ?? []) as any[]) {
        ensure(g.scorer_player_id).goals += 1
      }
      const board = (
        pick: (v: { goals: number; apps: number; minutes: number }) => number,
      ): Row[] =>
        [...agg.entries()]
          .map(([id, v]) => ({
            id,
            name: playerNames.get(id) ?? '—',
            value: pick(v),
          }))
          .filter((r) => r.value > 0)
          .sort((a, b) => b.value - a.value)
          .slice(0, 20)

      const scorers = board((v) => v.goals)
      const apps = board((v) => v.apps)
      const minutes = board((v) => v.minutes)

      const coachNames = new Map(
        ((coachesRes.data ?? []) as any[]).map((c) => [c.id, c.name_ar]),
      )
      const coachMatches = new Map<string, number>()
      for (const cs of (coachStatsRes.data ?? []) as any[]) {
        coachMatches.set(
          cs.coach_id,
          (coachMatches.get(cs.coach_id) ?? 0) + (cs.matches ?? 0),
        )
      }
      const coaches: Row[] = [...coachMatches.entries()]
        .map(([id, value]) => ({ id, name: coachNames.get(id) ?? '—', value }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 20)

      return { scorers, apps, minutes, coaches }
    },
  })

  if (isLoading) return <Spinner />

  const empty =
    (data?.scorers.length ?? 0) === 0 &&
    (data?.apps.length ?? 0) === 0 &&
    (data?.minutes.length ?? 0) === 0 &&
    (data?.coaches.length ?? 0) === 0

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-bold text-zinc-800">مركز الإحصائيات</h1>

      {empty ? (
        <EmptyState
          title="لا إحصائيات بعد"
          hint="ستظهر القوائم تلقائيًا بعد توثيق المباريات والأهداف والتشكيلات"
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Leaderboard
            title="الهدّافون"
            rows={data!.scorers}
            unit="هدف"
            hrefBase="/players"
          />
          <Leaderboard
            title="الأكثر مشاركة"
            rows={data!.apps}
            unit="مباراة"
            hrefBase="/players"
          />
          <Leaderboard
            title="الأكثر دقائق لعب"
            rows={data!.minutes}
            unit="دقيقة"
            hrefBase="/players"
          />
          <Leaderboard
            title="المدربون الأكثر مباريات"
            rows={data!.coaches}
            unit="مباراة"
          />
          <Card>
            <h2 className="mb-3 font-bold text-zinc-700">المواجهات المباشرة</h2>
            <p className="mb-3 text-sm text-zinc-500">
              قارن سجل أي فريقين: الفوز، التعادل، والأهداف.
            </p>
            <Link
              to="/head-to-head"
              className="inline-block rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              فتح صفحة المواجهات
            </Link>
          </Card>
        </div>
      )}
    </div>
  )
}
