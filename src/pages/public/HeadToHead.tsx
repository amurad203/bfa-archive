import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useTeams } from '@/lib/refData'
import { Combobox, type ComboOption } from '@/components/Combobox'
import { Card, EmptyState, Spinner } from '@/components/ui'
import { Score } from '@/components/Score'

interface H2HMatch {
  id: string
  match_date: string
  home_team_id: string
  away_team_id: string
  home_score: number | null
  away_score: number | null
  home: { name_ar: string } | null
  away: { name_ar: string } | null
  stadium: { name_ar: string } | null
}

export function HeadToHead() {
  const [params, setParams] = useSearchParams()
  const a = params.get('a')
  const b = params.get('b')
  const teams = useTeams()

  const teamOptions: ComboOption[] = useMemo(
    () => (teams.data ?? []).map((t) => ({ id: t.id, label: t.name_ar })),
    [teams.data],
  )
  const nameOf = (id: string | null) =>
    teamOptions.find((t) => t.id === id)?.label ?? ''

  const { data, isLoading } = useQuery({
    queryKey: ['h2h', a, b],
    enabled: !!a && !!b && a !== b,
    queryFn: async () => {
      const { data: matches } = await supabase
        .from('matches')
        .select(
          'id, match_date, home_team_id, away_team_id, home_score, away_score, home:home_team_id(name_ar, logo_url), away:away_team_id(name_ar, logo_url), stadium:stadium_id(name_ar)',
        )
        .or(
          `and(home_team_id.eq.${a},away_team_id.eq.${b}),and(home_team_id.eq.${b},away_team_id.eq.${a})`,
        )
        .eq('status', 'played')
        .not('home_score', 'is', null)
        .order('match_date', { ascending: false })
      return (matches ?? []) as unknown as H2HMatch[]
    },
  })

  // Aggregate from A's perspective.
  const summary = useMemo(() => {
    const s = { played: 0, aWins: 0, bWins: 0, draws: 0, aGoals: 0, bGoals: 0 }
    for (const m of data ?? []) {
      const aIsHome = m.home_team_id === a
      const aScore = (aIsHome ? m.home_score : m.away_score) ?? 0
      const bScore = (aIsHome ? m.away_score : m.home_score) ?? 0
      s.played++
      s.aGoals += aScore
      s.bGoals += bScore
      if (aScore > bScore) s.aWins++
      else if (aScore < bScore) s.bWins++
      else s.draws++
    }
    return s
  }, [data, a])

  function setTeam(which: 'a' | 'b', id: string | null) {
    const next = new URLSearchParams(params)
    if (id) next.set(which, id)
    else next.delete(which)
    setParams(next)
  }

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-bold text-zinc-800">المواجهات المباشرة</h1>

      {/* Team pickers */}
      <Card>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
          <Combobox
            options={teamOptions}
            value={a}
            onChange={(v) => setTeam('a', v)}
            placeholder="الفريق الأول…"
          />
          <span className="text-center text-sm text-zinc-400">×</span>
          <Combobox
            options={teamOptions}
            value={b}
            onChange={(v) => setTeam('b', v)}
            placeholder="الفريق الثاني…"
          />
        </div>
      </Card>

      {!a || !b ? (
        <EmptyState title="اختر فريقين لعرض سجل المواجهات بينهما" />
      ) : a === b ? (
        <EmptyState title="اختر فريقين مختلفين" />
      ) : isLoading ? (
        <Spinner />
      ) : (data ?? []).length === 0 ? (
        <EmptyState title="لا توجد مباريات موثّقة بين الفريقين بعد" />
      ) : (
        <>
          {/* Summary */}
          <Card>
            <div className="flex items-center justify-around text-center">
              <div>
                <p className="ltr-nums text-3xl font-extrabold text-brand-700">
                  {summary.aWins}
                </p>
                <p className="text-sm text-zinc-600">{nameOf(a)}</p>
              </div>
              <div>
                <p className="ltr-nums text-2xl font-bold text-zinc-500">
                  {summary.draws}
                </p>
                <p className="text-xs text-zinc-400">تعادل</p>
              </div>
              <div>
                <p className="ltr-nums text-3xl font-extrabold text-brand-700">
                  {summary.bWins}
                </p>
                <p className="text-sm text-zinc-600">{nameOf(b)}</p>
              </div>
            </div>
            <div className="mt-4 flex justify-center gap-8 border-t border-zinc-100 pt-3 text-center text-sm">
              <div>
                <p className="ltr-nums font-bold text-zinc-800">
                  {summary.played}
                </p>
                <p className="text-xs text-zinc-400">مباريات</p>
              </div>
              <div>
                <Score
                  home={summary.aGoals}
                  away={summary.bGoals}
                  className="font-bold text-zinc-800"
                />
                <p className="text-xs text-zinc-400">الأهداف</p>
              </div>
            </div>
          </Card>

          {/* All matches */}
          <ul className="divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 bg-white">
            {(data ?? []).map((m) => (
              <li key={m.id}>
                <Link
                  to={`/matches/${m.id}`}
                  className="flex min-h-12 items-center justify-between px-4 text-sm hover:bg-zinc-50"
                >
                  <span className="ltr-nums text-xs text-zinc-400">
                    {m.match_date}
                  </span>
                  <span className="text-zinc-800">
                    {m.home?.name_ar}
                    <Score
                      home={m.home_score}
                      away={m.away_score}
                      className="mx-2 font-bold text-brand-700"
                    />
                    {m.away?.name_ar}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
