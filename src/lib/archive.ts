// Whole-archive data for the encyclopedia pages (admin brief Phase 3): every
// match with its events, plus the records kept outside matches (champions,
// final tables, competition rules). Cached, since several pages share it.
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { fetchAll } from './stats'
import {
  EVENT_MATCH_COLS,
  loadEvents,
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

export async function loadArchive(): Promise<Archive> {
  const [matches, standings, editions, rules] = await Promise.all([
    fetchAll<HMatch>(() =>
      supabase.from('matches').select(EVENT_MATCH_COLS).is('deleted_at', null),
    ),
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
  return { ...(await loadEvents(matches)), standings, editions, rules }
}

export function useArchive() {
  return useQuery({
    queryKey: ['archive-all'],
    queryFn: loadArchive,
    staleTime: 10 * 60_000,
  })
}
