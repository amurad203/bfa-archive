// Loading an edition's groups, their teams, archive matches, supplementary
// results, rules and official tables (Phase 2 brief §2) — shared by the
// admin page and the public edition page.
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { GResult, Tiebreaker } from './groupTable'
import type { KoGame } from './bracket'

export interface EditionGroup {
  id: string
  name: string
  stage_label: string | null
  legs: 1 | 2 | null
  qualify_count: number | null
  notes: string | null
  sort_order: number
}
export interface TeamRef {
  id: string
  name_ar: string
  logo_url: string | null
  country_code: string | null
}
export interface Supplementary {
  id: string
  group_id: string | null
  stage: string | null
  round: string | null
  home_team_id: string
  away_team_id: string
  home_score: number | null
  away_score: number | null
  home_pens: number | null
  away_pens: number | null
  status: string
  score_is_awarded: boolean
  decision_method: string | null
  qualified_team_id: string | null
  qualification_note: string | null
  match_date: string | null
  date_precision: string | null
  date_year: number | null
  date_month: number | null
  source_id: string | null
  notes: string | null
  converted_match_id: string | null
}
export interface ArchiveMatch {
  id: string
  match_date: string
  stage: string | null
  group_id: string | null
  home_team_id: string
  away_team_id: string
  home_score: number | null
  away_score: number | null
  home_pens: number | null
  away_pens: number | null
  status: string
  score_is_awarded: boolean
}
export interface OfficialRow {
  id: string
  group_id: string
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
  difference_note: string | null
}
export interface EditionData {
  edition: {
    id: string
    competition: { id: string; name_ar: string } | null
    season: { label: string } | null
  }
  groups: EditionGroup[]
  members: Map<string, string[]> // group → team ids, in order
  teams: Map<string, TeamRef>
  matches: ArchiveMatch[]
  supplementary: Supplementary[]
  official: OfficialRow[]
  rules: {
    points_win: number | null
    points_draw: number | null
    points_loss: number | null
    tiebreakers: Tiebreaker[] | null
  } | null
}

export function useEditionGroups(csId: string | undefined) {
  return useQuery({
    queryKey: ['edition-groups', csId],
    enabled: !!csId,
    queryFn: async (): Promise<EditionData> => {
      const [ed, groups, matches, sup, rules] = await Promise.all([
        supabase
          .from('competition_seasons')
          .select(
            'id, competition:competition_id(id, name_ar), season:season_id(label)',
          )
          .eq('id', csId!)
          .single(),
        supabase
          .from('edition_groups')
          .select('*')
          .eq('competition_season_id', csId!)
          .order('sort_order')
          .order('name'),
        supabase
          .from('matches')
          .select(
            'id, match_date, stage, group_id, home_team_id, away_team_id, home_score, away_score, home_pens, away_pens, status, score_is_awarded',
          )
          .eq('competition_season_id', csId!)
          .is('deleted_at', null)
          .order('match_date'),
        supabase
          .from('supplementary_results')
          .select('*')
          .eq('competition_season_id', csId!)
          .is('deleted_at', null)
          .is('converted_match_id', null)
          .order('match_date', { nullsFirst: false }),
        supabase
          .from('competition_rules')
          .select('points_win, points_draw, points_loss, tiebreakers')
          .eq('competition_season_id', csId!)
          .maybeSingle(),
      ])
      if (ed.error) throw ed.error
      const gs = (groups.data ?? []) as EditionGroup[]
      const gids = gs.map((g) => g.id)
      const [gt, off] = gids.length
        ? await Promise.all([
            supabase
              .from('edition_group_teams')
              .select('group_id, team_id, sort_order')
              .in('group_id', gids)
              .order('sort_order'),
            supabase.from('group_standings').select('*').in('group_id', gids),
          ])
        : [{ data: [] }, { data: [] }]
      const members = new Map<string, string[]>()
      for (const r of (gt.data ?? []) as {
        group_id: string
        team_id: string
      }[])
        members.set(r.group_id, [...(members.get(r.group_id) ?? []), r.team_id])
      const ms = (matches.data ?? []) as ArchiveMatch[]
      const sp = (sup.data ?? []) as Supplementary[]
      const ids = new Set<string>()
      for (const list of members.values()) list.forEach((t) => ids.add(t))
      for (const m of ms) ids.add(m.home_team_id).add(m.away_team_id)
      for (const s of sp) ids.add(s.home_team_id).add(s.away_team_id)
      const { data: teams } = ids.size
        ? await supabase
            .from('teams')
            .select('id, name_ar, logo_url, country_code')
            .in('id', [...ids])
        : { data: [] }
      return {
        edition: ed.data as unknown as EditionData['edition'],
        groups: gs,
        members,
        teams: new Map(((teams ?? []) as TeamRef[]).map((t) => [t.id, t])),
        matches: ms,
        supplementary: sp,
        official: (off.data ?? []) as OfficialRow[],
        rules: (rules.data as EditionData['rules']) ?? null,
      }
    },
  })
}

/** Archive matches of a group: linked to it, or carrying its stage text. */
export const groupMatches = (d: EditionData, g: EditionGroup) =>
  d.matches.filter(
    (m) =>
      m.group_id === g.id ||
      (!m.group_id && !!g.stage_label && m.stage === g.stage_label),
  )

/** Every result of a group, archive and supplementary, for tables. */
export function groupResults(d: EditionData, g: EditionGroup): GResult[] {
  return [
    ...groupMatches(d, g).map((m): GResult => ({
      id: m.id,
      home: m.home_team_id,
      away: m.away_team_id,
      hs: m.home_score,
      as: m.away_score,
      status: m.status,
      awarded: m.score_is_awarded,
      kind: 'archive',
      date: m.match_date,
    })),
    ...d.supplementary
      .filter((s) => s.group_id === g.id)
      .map((s): GResult => ({
        id: s.id,
        home: s.home_team_id,
        away: s.away_team_id,
        hs: s.home_score,
        as: s.away_score,
        status: s.status,
        awarded: s.score_is_awarded,
        kind: 'supplementary',
        date: s.match_date,
      })),
  ]
}

/** Group teams: the recorded list, plus any team that appears in its results. */
export function groupTeams(d: EditionData, g: EditionGroup): string[] {
  const list = [...(d.members.get(g.id) ?? [])]
  for (const r of groupResults(d, g))
    for (const t of [r.home, r.away]) if (!list.includes(t)) list.push(t)
  return list
}

/** Knockout games of an edition: archive matches and supplementary results. */
export function knockoutGames(d: EditionData): KoGame[] {
  return [
    ...d.matches.map((m): KoGame => ({
      id: m.id,
      kind: 'archive',
      stage: m.stage,
      home: m.home_team_id,
      away: m.away_team_id,
      hs: m.home_score,
      as: m.away_score,
      hp: m.home_pens,
      ap: m.away_pens,
      date: m.match_date,
    })),
    ...d.supplementary
      .filter((s) => !s.group_id)
      .map((s): KoGame => ({
        id: s.id,
        kind: 'supplementary',
        stage: s.stage,
        home: s.home_team_id,
        away: s.away_team_id,
        hs: s.home_score,
        as: s.away_score,
        hp: s.home_pens,
        ap: s.away_pens,
        date: s.match_date,
        qualified: s.qualified_team_id,
      })),
  ]
}
