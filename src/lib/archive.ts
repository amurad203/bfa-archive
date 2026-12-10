// Whole-archive data for the encyclopedia pages (admin brief Phase 3): every
// match with its events, plus the records kept outside matches (champions,
// final tables, competition rules). Cached, since several pages share it.
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { fetchAll } from './stats'
import {
  assembleEvents,
  loadAllEventRows,
  type EventData,
  type HMatch,
} from './h2h'

export interface ArchiveStanding {
  competition_season_id: string
  team_id: string
  position: number | null
  played: number | null
  wins: number | null
  draws: number | null
  losses: number | null
  goals_for: number | null
  goals_against: number | null
  points: number | null
  points_adjustment: number
  adjustment_reason: string | null
  movement: string | null
  team: { id: string; name_ar: string; logo_url: string | null } | null
}
export interface ArchiveEdition {
  id: string
  champion_team_id: string | null
  runner_up_team_id: string | null
  competition: {
    id: string
    name_ar: string
    competition_type: string
    tier: number | null
    scope: string
  } | null
  season: { label: string } | null
}
export interface ArchiveRules {
  competition_season_id: string
  points_win: number | null
  points_draw: number | null
  points_loss: number | null
}
export interface Archive extends EventData {
  standings: ArchiveStanding[]
  editions: ArchiveEdition[]
  rules: ArchiveRules[]
}

// Matches for the whole archive without repeating each team, edition, coach
// and stadium in every row: plain ids are fetched once, the (small) lookup
// tables once, and the rows rebuilt in the exact shape EVENT_MATCH_COLS gives.
const MATCH_PLAIN = `id, match_date, kickoff_time, status, stage, deleted_at,
  home_team_id, away_team_id, home_score, away_score, home_pens, away_pens,
  decided_by, score_is_awarded, attendance, is_neutral_venue, stadium_id,
  home_coach_id, away_coach_id, season_id, competition_season_id,
  decision_method, ended_minute, tie_id, referee_name`
type Row = Record<string, unknown> & { id: string }
async function loadMatchesCompact(): Promise<HMatch[]> {
  const byId = (rows: Row[]) => new Map(rows.map((r) => [r.id, r]))
  const [rows, teams, seasons, editions, coaches, stadiums, ties] =
    await Promise.all([
      fetchAll<Row>(() =>
        supabase.from('matches').select(MATCH_PLAIN).is('deleted_at', null),
      ),
      fetchAll<Row>(() =>
        supabase.from('teams').select('id, name_ar, logo_url, team_type'),
      ).then(byId),
      fetchAll<Row>(() => supabase.from('seasons').select('id, label')).then(
        byId,
      ),
      fetchAll<Row>(() =>
        supabase
          .from('competition_seasons')
          .select(
            'id, champion_team_id, runner_up_team_id, competition:competition_id(id, name_ar, logo_url, competition_type, scope, tier), season:season_id(label)',
          ),
      ).then(byId),
      fetchAll<Row>(() =>
        supabase
          .from('coaches')
          .select(
            'id, name_ar, photo_url, country:nationality_country_code(name_ar, flag_emoji)',
          ),
      ).then(byId),
      fetchAll<Row>(() =>
        supabase
          .from('stadiums')
          .select(
            'id, name_ar, city, country_code, country:country_code(name_ar, flag_emoji)',
          ),
      ).then(byId),
      fetchAll<Row>(() =>
        supabase.from('ties').select('id, aggregate_winner_team_id'),
      )
        .then(byId)
        .catch(() => new Map<string, Row>()),
    ])
  const get = (m: Map<string, Row>, id: unknown) =>
    (id ? m.get(id as string) : null) ?? null
  return rows.map((r) => {
    const season = get(seasons, r.season_id)
    const cs = get(editions, r.competition_season_id)
    const tie = get(ties, r.tie_id)
    return {
      ...r,
      home: get(teams, r.home_team_id),
      away: get(teams, r.away_team_id),
      season: season ? { label: season.label } : null,
      cs,
      home_coach: get(coaches, r.home_coach_id),
      away_coach: get(coaches, r.away_coach_id),
      stadium: get(stadiums, r.stadium_id),
      tie: tie
        ? { aggregate_winner_team_id: tie.aggregate_winner_team_id }
        : null,
      champ: cs ? { champion_team_id: cs.champion_team_id } : null,
    } as unknown as HMatch
  })
}

export async function loadArchive(): Promise<Archive> {
  // Event tables are read whole, alongside the matches query, rather than
  // after it with every match id in the request.
  const eventRows = loadAllEventRows()
  const [matches, standings, editions, rules] = await Promise.all([
    loadMatchesCompact(),
    fetchAll<ArchiveStanding>(() =>
      supabase
        .from('standings')
        .select(
          'competition_season_id, team_id, position, played, wins, draws, losses, goals_for, goals_against, points, points_adjustment, adjustment_reason, movement, team:team_id(id, name_ar, logo_url)',
        ),
    ),
    fetchAll<ArchiveEdition>(() =>
      supabase
        .from('competition_seasons')
        .select(
          'id, champion_team_id, runner_up_team_id, competition:competition_id(id, name_ar, competition_type, tier, scope), season:season_id(label)',
        ),
    ),
    fetchAll<ArchiveRules>(() =>
      supabase
        .from('competition_rules')
        .select('competition_season_id, points_win, points_draw, points_loss'),
    ).catch(() => [] as ArchiveRules[]),
  ])
  return {
    ...assembleEvents(matches, await eventRows),
    standings,
    editions,
    rules,
  }
}

export function useArchive() {
  return useQuery({
    queryKey: ['archive-all'],
    queryFn: loadArchive,
    staleTime: 10 * 60_000,
  })
}
