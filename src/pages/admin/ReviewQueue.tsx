import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Card, EmptyState, Spinner } from '@/components/ui'
import { Score } from '@/components/Score'

interface MatchInfo {
  id: string
  match_date: string
  status: string
  home_score: number | null
  away_score: number | null
  verification_status: string
  home: string
  away: string
  goals: number
  unknownScorer: number
  unknownMinute: number
  hasLineup: boolean
  hasSource: boolean
}

export function ReviewQueue() {
  const { data, isLoading } = useQuery({
    queryKey: ['review-queue'],
    queryFn: async () => {
      const [matchesRes, goalsRes, appsRes, linksRes] = await Promise.all([
        supabase
          .from('matches')
          .select(
            'id, match_date, status, home_score, away_score, verification_status, home:home_team_id(name_ar, logo_url), away:away_team_id(name_ar, logo_url)',
          )
          .order('match_date', { ascending: false })
          .limit(500),
        supabase
          .from('goals')
          .select('match_id, scorer_player_id, minute')
          .is('deleted_at', null),
        supabase.from('appearances').select('match_id').is('deleted_at', null),
        supabase
          .from('source_links')
          .select('entity_id')
          .eq('entity_type', 'match'),
      ])

      const goalsByMatch = new Map<
        string,
        { count: number; unkScorer: number; unkMin: number }
      >()
      for (const g of (goalsRes.data ?? []) as any[]) {
        const e = goalsByMatch.get(g.match_id) ?? {
          count: 0,
          unkScorer: 0,
          unkMin: 0,
        }
        e.count++
        if (!g.scorer_player_id) e.unkScorer++
        if (g.minute == null) e.unkMin++
        goalsByMatch.set(g.match_id, e)
      }
      const lineupMatches = new Set(
        ((appsRes.data ?? []) as any[]).map((a) => a.match_id),
      )
      const sourcedMatches = new Set(
        ((linksRes.data ?? []) as any[]).map((l) => l.entity_id),
      )

      return ((matchesRes.data ?? []) as any[]).map((m): MatchInfo => {
        const g = goalsByMatch.get(m.id) ?? {
          count: 0,
          unkScorer: 0,
          unkMin: 0,
        }
        return {
          id: m.id,
          match_date: m.match_date,
          status: m.status,
          home_score: m.home_score,
          away_score: m.away_score,
          verification_status: m.verification_status,
          home: m.home?.name_ar ?? '—',
          away: m.away?.name_ar ?? '—',
          goals: g.count,
          unknownScorer: g.unkScorer,
          unknownMinute: g.unkMin,
          hasLineup: lineupMatches.has(m.id),
          hasSource: sourcedMatches.has(m.id),
        }
      })
    },
  })

  if (isLoading) return <Spinner />
  const matches = data ?? []

  const scoreMismatch = matches.filter(
    (m) =>
      m.status === 'played' &&
      m.home_score != null &&
      m.away_score != null &&
      m.home_score + m.away_score !== m.goals,
  )
  const conflicting = matches.filter(
    (m) => m.verification_status === 'conflicting',
  )
  const unknownScorers = matches.filter((m) => m.unknownScorer > 0)
  const unknownMinutes = matches.filter((m) => m.unknownMinute > 0)
  const missingLineups = matches.filter(
    (m) => m.status === 'played' && !m.hasLineup,
  )
  const noSources = matches.filter((m) => !m.hasSource)

  const sections = [
    { title: 'أهداف لا تطابق النتيجة', rows: scoreMismatch },
    { title: 'تعارض بين المصادر', rows: conflicting },
    { title: 'هدّافون غير معروفين', rows: unknownScorers },
    { title: 'دقائق غير معروفة', rows: unknownMinutes },
    { title: 'تشكيلات ناقصة', rows: missingLineups },
    { title: 'مباريات بلا مصادر', rows: noSources },
  ].filter((s) => s.rows.length > 0)

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-bold text-zinc-800">المراجعة</h1>
        <p className="text-sm text-zinc-500">
          سجلات تحتاج إلى استكمال أو تدقيق
        </p>
      </div>

      {sections.length === 0 ? (
        <EmptyState title="لا سجلات تحتاج مراجعة 🎉" />
      ) : (
        sections.map((s) => (
          <Card key={s.title}>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-bold text-zinc-700">{s.title}</h2>
              <span className="ltr-nums rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700">
                {s.rows.length}
              </span>
            </div>
            <ul className="divide-y divide-zinc-100">
              {s.rows.slice(0, 30).map((m) => (
                <li key={m.id}>
                  <Link
                    to={`/admin/matches/${m.id}/edit`}
                    className="flex min-h-11 items-center justify-between text-sm hover:text-brand-700"
                  >
                    <span className="ltr-nums text-xs text-zinc-400">
                      {m.match_date}
                    </span>
                    <span className="text-zinc-800">
                      {m.home}
                      {m.status === 'played' && (
                        <Score
                          home={m.home_score}
                          away={m.away_score}
                          className="mx-2 text-zinc-500"
                        />
                      )}
                      {m.status !== 'played' && (
                        <span className="mx-2 text-zinc-400">ضد</span>
                      )}
                      {m.away}
                    </span>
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
