// Coach profile insights (admin brief §3): titles and finals, runs, biggest
// results, opponents and rival coaches, stadiums — from his documented
// matches only. A title is credited to the coach who led the champion in its
// last match of that competition season (no guessing from a single game).
import { periodSelect } from './partialDate'
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import {
  MATCH_COLS,
  byDateAsc,
  fetchAll,
  fetchIn,
  goalsFor,
  isPlayed,
  resultFor,
  type MatchRow,
} from './stats'
import { parseStage } from './stage'
import { loadTeamMatches, type TeamMatch } from './teamData'

export interface Run {
  len: number
  from: MatchRow
  to: MatchRow
}
function bestRun(list: MatchRow[], ok: (m: MatchRow) => boolean): Run | null {
  let best: Run | null = null
  let len = 0
  let from = 0
  list.forEach((m, i) => {
    if (!ok(m)) {
      len = 0
      return
    }
    if (len === 0) from = i
    len++
    if (!best || len > best.len) best = { len, from: list[from], to: m }
  })
  return best
}

export interface Rec {
  n: number
  w: number
  d: number
  l: number
  gf: number
  ga: number
}
const emptyRec = (): Rec => ({ n: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 })
function add(r: Rec, m: MatchRow, team: string) {
  const res = resultFor(m, team)
  if (!res) return
  const [f, a] = goalsFor(m, team)
  r.n++
  r.gf += f
  r.ga += a
  if (res === 'W') r.w++
  else if (res === 'D') r.d++
  else r.l++
}

export function coachFacts(
  coachId: string,
  matches: MatchRow[],
  teamOf: (m: MatchRow) => string,
  /** Every match of each team he coached (to find who led the last game). */
  teamMatches: { teamId: string; rows: TeamMatch[] }[],
) {
  const asc = matches.filter(isPlayed).sort(byDateAsc)
  const margin = (m: MatchRow) => {
    const [f, a] = goalsFor(m, teamOf(m))
    return f - a
  }
  const sorted = [...asc].sort(
    (x, y) =>
      margin(y) - margin(x) ||
      goalsFor(y, teamOf(y))[0] - goalsFor(x, teamOf(x))[0],
  )
  const biggestWin = sorted.find((m) => margin(m) > 0) ?? null
  const worstLoss = [...sorted].reverse().find((m) => margin(m) < 0) ?? null

  // Opponents and rival coaches.
  const opp = new Map<
    string,
    { id: string; name: string; logo: string | null; rec: Rec }
  >()
  const rivals = new Map<string, { id: string; rec: Rec; teams: Set<string> }>()
  const stadiums = new Map<string, { id: string; n: number; rec: Rec }>()
  for (const m of asc) {
    const t = teamOf(m)
    const home = m.home_team_id === t
    const o = home ? m.away : m.home
    const oid = home ? m.away_team_id : m.home_team_id
    const cur = opp.get(oid) ?? {
      id: oid,
      name: o?.name_ar ?? '—',
      logo: o?.logo_url ?? null,
      rec: emptyRec(),
    }
    add(cur.rec, m, t)
    opp.set(oid, cur)
    const rc = home ? m.away_coach_id : m.home_coach_id
    if (rc && rc !== coachId) {
      const r = rivals.get(rc) ?? {
        id: rc,
        rec: emptyRec(),
        teams: new Set<string>(),
      }
      add(r.rec, m, t)
      r.teams.add(o?.name_ar ?? '')
      rivals.set(rc, r)
    }
    if (m.stadium_id) {
      const s = stadiums.get(m.stadium_id) ?? {
        id: m.stadium_id,
        n: 0,
        rec: emptyRec(),
      }
      s.n++
      add(s.rec, m, t)
      stadiums.set(m.stadium_id, s)
    }
  }

  // Titles: he led the champion in its last match of that competition season.
  const titles: {
    csId: string
    label: string
    teamId: string
    teamName: string
    runnerUp: boolean
  }[] = []
  const seen = new Set<string>()
  for (const m of matches) {
    const cs = m.cs
    const t = teamOf(m)
    if (!cs || seen.has(`${cs.id}|${t}`)) continue
    const champ = cs.champion_team_id === t
    const second = cs.runner_up_team_id === t
    if (!champ && !second) continue
    seen.add(`${cs.id}|${t}`)
    const all = (teamMatches.find((x) => x.teamId === t)?.rows ?? [])
      .filter((x) => x.cs?.id === cs.id)
      .sort(byDateAsc)
    const last = all[all.length - 1]
    if (!last) continue
    const lastCoach =
      last.home_team_id === t ? last.home_coach_id : last.away_coach_id
    if (lastCoach !== coachId) continue
    titles.push({
      csId: cs.id,
      label:
        `${cs.competition?.name_ar ?? ''} ${cs.season?.label ?? ''}`.trim(),
      teamId: t,
      teamName: (m.home_team_id === t ? m.home : m.away)?.name_ar ?? '—',
      runnerUp: !champ,
    })
  }

  return {
    biggestWin,
    worstLoss,
    winRun: bestRun(asc, (m) => resultFor(m, teamOf(m)) === 'W'),
    unbeatenRun: bestRun(asc, (m) => resultFor(m, teamOf(m)) !== 'L'),
    finals: matches
      .filter((m) => parseStage(m.stage).ko === 'النهائي')
      .sort(byDateAsc),
    titles,
    opponents: [...opp.values()].sort(
      (a, b) => b.rec.n - a.rec.n || b.rec.w - a.rec.w,
    ),
    rivals: [...rivals.values()].sort((a, b) => b.rec.n - a.rec.n),
    stadiums: [...stadiums.values()].sort((a, b) => b.n - a.n),
  }
}

/** Names/photos for coach and stadium ids referenced by the facts. */
export async function loadNames(coachIds: string[], stadiumIds: string[]) {
  const [coaches, stadiums] = await Promise.all([
    fetchIn<{ id: string; name_ar: string; photo_url: string | null }>(
      'coaches',
      'id, name_ar, photo_url',
      'id',
      coachIds,
    ),
    fetchIn<{ id: string; name_ar: string; city: string | null }>(
      'stadiums',
      'id, name_ar, city',
      'id',
      stadiumIds,
    ),
  ])
  return {
    coaches: new Map(coaches.map((c) => [c.id, c])),
    stadiums: new Map(stadiums.map((s) => [s.id, s])),
  }
}

/** Coaching stints (permanent / interim) recorded for this coach. */
export async function loadStints(coachId: string) {
  const { data } = await supabase
    .from('coaching_stints')
    .select(
      `id, team_id, ${periodSelect('start', 'end')}, role, team:team_id(id, name_ar)`,
    )
    .eq('coach_id', coachId)
    .order('start_date', { nullsFirst: false })
  return (data ?? []) as unknown as {
    id: string
    team_id: string
    start_date: string | null
    end_date: string | null
    role: 'head' | 'interim' | 'assistant' | 'caretaker'
    team: { id: string; name_ar: string } | null
  }[]
}

export type CoachFacts = ReturnType<typeof coachFacts>

export function useCoachFacts(
  id: string,
  matches: MatchRow[],
  teamOf: (m: MatchRow) => string,
  teamMatches: { teamId: string; rows: TeamMatch[] }[],
) {
  const facts = useMemo(
    () => coachFacts(id, matches, teamOf, teamMatches),
    [id, matches, teamOf, teamMatches],
  )
  const names = useQuery({
    queryKey: ['coach-names', id, matches.length],
    queryFn: () =>
      loadNames(
        facts.rivals.map((r) => r.id),
        facts.stadiums.map((s) => s.id),
      ),
  })
  return { facts, names: names.data }
}

/** A coach's matches plus every match of the teams he led (for titles). */
export async function loadCoachCareer(id: string) {
  const matches = await fetchAll<MatchRow>(() =>
    supabase
      .from('matches')
      .select(MATCH_COLS)
      .or(`home_coach_id.eq.${id},away_coach_id.eq.${id}`)
      .is('deleted_at', null),
  )
  const teamOf = (m: MatchRow) =>
    m.home_coach_id === id ? m.home_team_id : m.away_team_id
  const teamMatches = await Promise.all(
    [...new Set(matches.map(teamOf))].map(async (t) => ({
      teamId: t,
      rows: await loadTeamMatches(t),
    })),
  )
  return { id, matches, teamOf, teamMatches }
}
