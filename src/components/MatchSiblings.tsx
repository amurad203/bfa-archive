// Moving between the matches of one round or group from the match editor
// (Phase 2 brief §1.5), to complete a round's details without going back to
// the match list each time. Siblings: same competition edition and same
// stage; without a stage, the same edition on the same day.
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'

interface Sib {
  id: string
  match_date: string
  stage: string | null
  home_score: number | null
  away_score: number | null
  status: string
  home: { name_ar: string } | null
  away: { name_ar: string } | null
}

export function MatchSiblings({ matchId }: { matchId: string }) {
  const navigate = useNavigate()
  const q = useQuery({
    queryKey: ['match-siblings', matchId],
    queryFn: async () => {
      const { data: m } = await supabase
        .from('matches')
        .select('competition_season_id, stage, match_date')
        .eq('id', matchId)
        .single()
      if (!m?.competition_season_id) return null
      let s = supabase
        .from('matches')
        .select(
          'id, match_date, stage, home_score, away_score, status, home:home_team_id(name_ar), away:away_team_id(name_ar)',
        )
        .eq('competition_season_id', m.competition_season_id)
        .is('deleted_at', null)
        .order('match_date')
        .order('id')
        .limit(60)
      s = m.stage ? s.eq('stage', m.stage) : s.eq('match_date', m.match_date)
      const { data } = await s
      return {
        label: m.stage ?? m.match_date,
        list: (data ?? []) as unknown as Sib[],
      }
    },
  })
  const d = q.data
  if (!d || d.list.length < 2) return null
  const i = d.list.findIndex((x) => x.id === matchId)
  const prev = i > 0 ? d.list[i - 1] : null
  const next = i >= 0 && i < d.list.length - 1 ? d.list[i + 1] : null
  const name = (x: Sib) =>
    `${x.home?.name_ar ?? '—'} ${x.home_score ?? '?'}–${x.away_score ?? '?'} ${x.away?.name_ar ?? '—'}`
  return (
    <nav
      aria-label="مباريات الجولة نفسها"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-ground px-3 py-2 text-xs"
    >
      <span className="text-ink-soft">
        {d.label}: المباراة <span className="ltr-nums">{i + 1}</span> من{' '}
        <span className="ltr-nums">{d.list.length}</span>
      </span>
      {prev ? (
        <Link
          to={`/admin/matches/${prev.id}/edit`}
          className="rounded px-2 py-1 text-brand-700 hover:bg-white"
        >
          → السابقة
        </Link>
      ) : (
        <span className="px-2 py-1 text-ink-soft/50">→ السابقة</span>
      )}
      {next ? (
        <Link
          to={`/admin/matches/${next.id}/edit`}
          className="rounded px-2 py-1 text-brand-700 hover:bg-white"
        >
          التالية ←
        </Link>
      ) : (
        <span className="px-2 py-1 text-ink-soft/50">التالية ←</span>
      )}
      <select
        value={matchId}
        onChange={(e) => navigate(`/admin/matches/${e.target.value}/edit`)}
        aria-label="الانتقال إلى مباراة من الجولة"
        className="min-h-8 max-w-full flex-1 rounded border border-line bg-white px-1 text-xs text-ink sm:max-w-xs"
      >
        {d.list.map((x) => (
          <option key={x.id} value={x.id}>
            {x.match_date} · {name(x)}
            {x.status === 'played' && x.home_score == null
              ? ' (بلا نتيجة)'
              : ''}
          </option>
        ))}
      </select>
    </nav>
  )
}
