// Team-centred data: a team's matches (with coaches), coach spells, standings
// tables and stage helpers shared by the team, coach and tournament pages.
import { supabase } from './supabase'
import {
  MATCH_COLS,
  byDateAsc,
  fetchAll,
  goalsFor,
  isPlayed,
  type MatchRow,
} from './stats'

export interface CoachRef {
  id: string
  name_ar: string
  photo_url: string | null
  country: { name_ar: string; flag_emoji: string | null } | null
}
export type TeamMatch = MatchRow & {
  home_coach: CoachRef | null
  away_coach: CoachRef | null
}

const COACH_EMBED =
  'id, name_ar, photo_url, country:nationality_country_code(name_ar, flag_emoji)'
export const TEAM_MATCH_COLS = `${MATCH_COLS},
  home_coach:home_coach_id(${COACH_EMBED}), away_coach:away_coach_id(${COACH_EMBED})`

export async function loadTeamMatches(teamId: string): Promise<TeamMatch[]> {
  return fetchAll<TeamMatch>(() =>
    supabase
      .from('matches')
      .select(TEAM_MATCH_COLS)
      .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
      .is('deleted_at', null),
  )
}

export interface Spell {
  coach: CoachRef
  teamId: string
  matches: TeamMatch[] // ascending
}

/** Consecutive runs of the same coach across a team's matches, oldest first. */
export function coachSpells(teamMatches: TeamMatch[], teamId: string): Spell[] {
  const spells: Spell[] = []
  for (const m of [...teamMatches].sort(byDateAsc)) {
    const coach = m.home_team_id === teamId ? m.home_coach : m.away_coach
    if (!coach) continue
    const cur = spells[spells.length - 1]
    if (cur && cur.coach.id === coach.id) cur.matches.push(m)
    else spells.push({ coach, teamId, matches: [m] })
  }
  return spells
}

// ---------------------------------------------------------------------------
// Standings
// ---------------------------------------------------------------------------
export interface StandingRow {
  teamId: string
  name: string
  logo: string | null
  p: number
  w: number
  d: number
  l: number
  gf: number
  ga: number
  pts: number
  adj: number // points adjustment (deductions) from the standings table
}

/** League-style table from played matches (3 pts a win), plus adjustments. */
export function standingsOf(
  matches: MatchRow[],
  adjustments: Map<string, number> = new Map(),
): StandingRow[] {
  const rows = new Map<string, StandingRow>()
  const ensure = (id: string, t: MatchRow['home']) => {
    let r = rows.get(id)
    if (!r) {
      r = {
        teamId: id,
        name: t?.name_ar ?? '—',
        logo: t?.logo_url ?? null,
        p: 0,
        w: 0,
        d: 0,
        l: 0,
        gf: 0,
        ga: 0,
        pts: 0,
        adj: adjustments.get(id) ?? 0,
      }
      rows.set(id, r)
    }
    return r
  }
  for (const m of matches) {
    // Teams in a group appear even before they've played.
    ensure(m.home_team_id, m.home)
    ensure(m.away_team_id, m.away)
    if (!isPlayed(m)) continue
    for (const id of [m.home_team_id, m.away_team_id]) {
      const r = rows.get(id)!
      const [gf, ga] = goalsFor(m, id)
      r.p++
      r.gf += gf
      r.ga += ga
      if (gf > ga) {
        r.w++
        r.pts += 3
      } else if (gf === ga) {
        r.d++
        r.pts += 1
      } else r.l++
    }
  }
  return [...rows.values()]
    .map((r) => ({ ...r, pts: r.pts + r.adj }))
    .sort(
      (x, y) =>
        y.pts - x.pts ||
        y.gf - y.ga - (x.gf - x.ga) ||
        y.gf - x.gf ||
        x.name.localeCompare(y.name, 'ar'),
    )
}

/** Group-stage label ("مجموعة (A)", "Group B", "المجموعة الأولى"…). */
export function isGroupStage(stage: string | null): boolean {
  return !!stage && /مجموع|group/i.test(stage)
}

/** Stages in the order they were first played. Null stage → "—". */
export function groupByStage<T extends MatchRow>(matches: T[]) {
  const order: string[] = []
  const map = new Map<string, T[]>()
  for (const m of [...matches].sort(byDateAsc)) {
    const key = m.stage?.trim() || ''
    if (!map.has(key)) {
      map.set(key, [])
      order.push(key)
    }
    map.get(key)!.push(m)
  }
  return order.map((stage) => ({ stage, matches: map.get(stage)! }))
}

export async function loadAdjustments(csId: string) {
  const { data } = await supabase
    .from('standings')
    .select('team_id, points_adjustment')
    .eq('competition_season_id', csId)
  return new Map(
    ((data ?? []) as { team_id: string; points_adjustment: number }[])
      .filter((r) => r.points_adjustment)
      .map((r) => [r.team_id, r.points_adjustment]),
  )
}

/**
 * Which tables an edition has: the league itself; one per group stage; or,
 * for a round-robin entered without stages (old Gulf Cups), one overall table.
 * Knockout cups with no stages get none.
 */
export function tablesFor(
  matches: MatchRow[],
  competitionType?: string,
): { title: string; matches: MatchRow[] }[] {
  if (matches.length === 0) return []
  if (competitionType === 'league') return [{ title: 'جدول الترتيب', matches }]
  const groups = groupByStage(matches).filter((g) => isGroupStage(g.stage))
  if (groups.length > 0)
    return groups.map((g) => ({ title: g.stage, matches: g.matches }))
  const noStages = matches.every((m) => !m.stage?.trim())
  const knockout = ['cup', 'super_cup', 'friendly'].includes(
    competitionType ?? '',
  )
  if (noStages && !knockout) return [{ title: 'جدول الترتيب', matches }]
  return []
}
