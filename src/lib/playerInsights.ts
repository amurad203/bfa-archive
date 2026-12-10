// Player profile insights (admin brief §2): career timeline, titles,
// international record, shirt numbers, special goals, and — from the full
// events of his matches — teammates, opponents, coaches and stadiums.
// Everything comes from documented matches; nothing is inferred.
import { periodSelect } from './partialDate'
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import {
  byDateAsc,
  fetchIn,
  goalsFor,
  isPlayed,
  resultFor,
  seasonLabel,
  type MatchRow,
} from './stats'
import { parseStage } from './stage'
import {
  EVENT_MATCH_COLS,
  buildParts,
  goalOrder,
  loadEvents,
  type EventData,
  type HMatch,
} from './h2h'
import type { Entry } from './playerCareer'

const teamName = (m: MatchRow, t: string) =>
  (m.home_team_id === t ? m.home : m.away)?.name_ar ?? '—'
const teamType = (m: MatchRow, t: string) =>
  (m.home_team_id === t ? m.home : m.away)?.team_type
export const isNational = (e: Entry) =>
  teamType(e.match, e.teamId) === 'national_team'
const opponentOf = (e: Entry) =>
  e.match.home_team_id === e.teamId
    ? e.match.away_team_id
    : e.match.home_team_id

// ---------------------------------------------------------------------------
// Career (from his own entries)
// ---------------------------------------------------------------------------
export interface Stint {
  teamId: string
  name: string
  national: boolean
  first: string
  last: string
  matches: number
  goals: number
  seasons: string[]
}
export interface Title {
  csId: string
  label: string
  teamId: string
  teamName: string
  runnerUp: boolean
}

export function career(entries: Entry[]) {
  const asc = [...entries].sort((a, b) => byDateAsc(a.match, b.match))
  // Consecutive spells per team (a return to a club starts a new spell).
  const clubStints: Stint[] = []
  const natStints = new Map<string, Stint>()
  for (const e of asc) {
    const national = isNational(e)
    const season = seasonLabel(e.match)
    if (national) {
      const s = natStints.get(e.teamId) ?? {
        teamId: e.teamId,
        name: teamName(e.match, e.teamId),
        national: true,
        first: e.match.match_date,
        last: e.match.match_date,
        matches: 0,
        goals: 0,
        seasons: [],
      }
      s.last = e.match.match_date
      s.matches++
      s.goals += e.goals.length
      natStints.set(e.teamId, s)
      continue
    }
    let cur = clubStints[clubStints.length - 1]
    if (!cur || cur.teamId !== e.teamId) {
      cur = {
        teamId: e.teamId,
        name: teamName(e.match, e.teamId),
        national: false,
        first: e.match.match_date,
        last: e.match.match_date,
        matches: 0,
        goals: 0,
        seasons: [],
      }
      clubStints.push(cur)
    }
    cur.last = e.match.match_date
    cur.matches++
    cur.goals += e.goals.length
    if (season && !cur.seasons.includes(season)) cur.seasons.push(season)
  }
  // Titles: he took part for the champion in that competition season.
  const titles = new Map<string, Title>()
  for (const e of asc) {
    const cs = e.match.cs
    if (!cs) continue
    const champ = cs.champion_team_id === e.teamId
    const second = cs.runner_up_team_id === e.teamId
    if (!champ && !second) continue
    titles.set(`${cs.id}|${e.teamId}`, {
      csId: cs.id,
      label:
        `${cs.competition?.name_ar ?? ''} ${cs.season?.label ?? ''}`.trim(),
      teamId: e.teamId,
      teamName: teamName(e.match, e.teamId),
      runnerUp: !champ,
    })
  }
  // Shirt numbers by team, with the years worn.
  const shirts = new Map<
    string,
    {
      number: number
      teamId: string
      name: string
      from: string
      to: string
      n: number
    }
  >()
  for (const e of asc) {
    const n = e.app?.shirt_number
    if (n == null) continue
    const k = `${e.teamId}|${n}`
    const cur = shirts.get(k) ?? {
      number: n,
      teamId: e.teamId,
      name: teamName(e.match, e.teamId),
      from: e.match.match_date,
      to: e.match.match_date,
      n: 0,
    }
    cur.to = e.match.match_date
    cur.n++
    shirts.set(k, cur)
  }
  const intl = asc.filter(isNational)
  const intlGoals = intl.filter((e) => e.goals.length > 0)
  return {
    clubStints,
    national: [...natStints.values()],
    titles: [...titles.values()],
    shirts: [...shirts.values()].sort((a, b) => a.from.localeCompare(b.from)),
    intl: {
      first: intl[0] ?? null,
      last: intl[intl.length - 1] ?? null,
      firstGoal: intlGoals[0] ?? null,
      lastGoal: intlGoals[intlGoals.length - 1] ?? null,
    },
  }
}

// ---------------------------------------------------------------------------
// Goals (from his own entries)
// ---------------------------------------------------------------------------
export function goalFacts(entries: Entry[]) {
  const asc = [...entries].sort((a, b) => byDateAsc(a.match, b.match))
  const multi = asc.filter((e) => e.goals.length >= 2)
  // A club he had played for before that match.
  const formerClubGoals = asc.filter((e) => {
    if (e.goals.length === 0) return false
    const opp = opponentOf(e)
    return asc.some(
      (x) =>
        x.teamId === opp &&
        !isNational(x) &&
        x.match.match_date < e.match.match_date,
    )
  })
  return {
    braces: multi.filter((e) => e.goals.length === 2),
    hatTricks: multi.filter((e) => e.goals.length >= 3),
    finals: asc.filter(
      (e) => e.goals.length > 0 && parseStage(e.match.stage).ko === 'النهائي',
    ),
    formerClubGoals,
    assists: asc.filter((e) => e.assists > 0),
  }
}

/** Opponent teams he faced: matches, W/D/L, his goals against them. */
export function opponents(entries: Entry[]) {
  const map = new Map<
    string,
    {
      teamId: string
      name: string
      n: number
      w: number
      d: number
      l: number
      goals: number
    }
  >()
  for (const e of entries) {
    const opp = opponentOf(e)
    const cur = map.get(opp) ?? {
      teamId: opp,
      name: teamName(e.match, opp),
      n: 0,
      w: 0,
      d: 0,
      l: 0,
      goals: 0,
    }
    cur.n++
    const r = resultFor(e.match, e.teamId)
    if (r === 'W') cur.w++
    else if (r === 'D') cur.d++
    else if (r === 'L') cur.l++
    cur.goals += e.goals.length
    map.set(opp, cur)
  }
  return [...map.values()].sort((a, b) => b.n - a.n || b.goals - a.goals)
}

// ---------------------------------------------------------------------------
// Connections — need every event of his matches (loaded on demand)
// ---------------------------------------------------------------------------
export async function loadPlayerEvents(entries: Entry[]): Promise<EventData> {
  const ids = entries.map((e) => e.match.id)
  const matches = await fetchIn<HMatch>('matches', EVENT_MATCH_COLS, 'id', ids)
  return loadEvents(matches)
}

export function usePlayerEvents(
  id: string,
  entries: Entry[],
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['player-events', id, entries.length],
    enabled: enabled && entries.length > 0,
    queryFn: () => loadPlayerEvents(entries),
  })
}

interface Count {
  id: string
  name: string
  photo?: string | null
  n: number
  extra?: number
}
const top = (m: Map<string, Count>, k = 10) =>
  [...m.values()]
    .sort(
      (a, b) =>
        b.n - a.n ||
        (b.extra ?? 0) - (a.extra ?? 0) ||
        a.name.localeCompare(b.name, 'ar'),
    )
    .slice(0, k)

export function connections(playerId: string, entries: Entry[], d: EventData) {
  const parts = [...buildParts(d).values()]
  const mine = new Map(entries.map((e) => [e.match.id, e.teamId]))
  const mById = new Map(d.matches.map((m) => [m.id, m]))
  const teammates = new Map<string, Count>()
  const rivals = new Map<string, Count>()
  for (const p of parts) {
    if (p.playerId === playerId) continue
    const myTeam = mine.get(p.matchId)
    if (!myTeam) continue
    const pl = d.players.get(p.playerId)
    const target = p.teamId === myTeam ? teammates : rivals
    const cur = target.get(p.playerId) ?? {
      id: p.playerId,
      name: pl?.name_ar ?? '—',
      photo: pl?.photo_url,
      n: 0,
    }
    cur.n++
    target.set(p.playerId, cur)
  }
  // Who set up his goals / whose goals he set up.
  const assistedBy = new Map<string, Count>()
  const assistedTo = new Map<string, Count>()
  for (const g of d.goals) {
    if (g.is_own_goal) continue
    const add = (map: Map<string, Count>, pid: string) => {
      const pl = d.players.get(pid)
      const cur = map.get(pid) ?? {
        id: pid,
        name: pl?.name_ar ?? '—',
        photo: pl?.photo_url,
        n: 0,
      }
      cur.n++
      map.set(pid, cur)
    }
    if (g.scorer_player_id === playerId && g.assist_player_id)
      add(assistedBy, g.assist_player_id)
    if (g.assist_player_id === playerId && g.scorer_player_id)
      add(assistedTo, g.scorer_player_id)
  }
  // His team's coach and the stadium of each match.
  const coaches = new Map<string, Count>()
  const stadiums = new Map<string, Count>()
  for (const e of entries) {
    const m = mById.get(e.match.id)
    if (!m) continue
    const c = m.home_team_id === e.teamId ? m.home_coach : m.away_coach
    if (c) {
      const cur = coaches.get(c.id) ?? {
        id: c.id,
        name: c.name_ar,
        photo: c.photo_url,
        n: 0,
        extra: 0,
      }
      cur.n++
      if (resultFor(m, e.teamId) === 'W') cur.extra!++
      coaches.set(c.id, cur)
    }
    if (m.stadium) {
      const cur = stadiums.get(m.stadium.id) ?? {
        id: m.stadium.id,
        name: m.stadium.name_ar,
        n: 0,
        extra: 0,
      }
      cur.n++
      cur.extra! += e.goals.length
      stadiums.set(m.stadium.id, cur)
    }
  }
  // Winning goals: the goal that put his team ahead for good. Needs every
  // goal of the match recorded with a minute.
  const byMatch = new Map<string, typeof d.goals>()
  for (const g of d.goals)
    byMatch.set(g.match_id, [...(byMatch.get(g.match_id) ?? []), g])
  const winners: { match: HMatch; minute: number | null }[] = []
  for (const e of entries) {
    const m = mById.get(e.match.id)
    if (!m || !isPlayed(m)) continue
    const gs = (byMatch.get(m.id) ?? [])
      .slice()
      .sort((x, y) => goalOrder(x) - goalOrder(y))
    if (
      gs.length !== m.home_score! + m.away_score! ||
      gs.some((g) => g.minute == null)
    )
      continue
    const [f, a] = goalsFor(m, e.teamId)
    if (f <= a) continue
    const w = gs.filter((g) => g.team_id === e.teamId)[a]
    if (w && w.scorer_player_id === playerId && !w.is_own_goal)
      winners.push({ match: m, minute: w.minute })
  }
  return {
    teammates: top(teammates),
    rivals: top(rivals),
    assistedBy: top(assistedBy, 5),
    assistedTo: top(assistedTo, 5),
    coaches: top(coaches),
    stadiums: top(stadiums),
    winners: winners.sort((a, b) => byDateAsc(a.match, b.match)),
  }
}

// ---------------------------------------------------------------------------
// Records kept outside matches
// ---------------------------------------------------------------------------
export function usePlayerExtras(id: string) {
  return useQuery({
    queryKey: ['player-extras', id],
    queryFn: async () => {
      const [aff, awards] = await Promise.all([
        supabase
          .from('player_team_affiliations')
          .select(
            `id, ${periodSelect('start', 'end')}, shirt_number, transfer_type, notes, team:team_id(id, name_ar, team_type)`,
          )
          .eq('player_id', id)
          .order('start_date', { nullsFirst: false }),
        supabase
          .from('individual_awards')
          .select(
            'id, title, year, awarded_by, notes, competition:competition_id(id, name_ar), season:season_id(label)',
          )
          .eq('player_id', id)
          .order('year', { nullsFirst: false }),
      ])
      return {
        affiliations: (aff.data ?? []) as any[],
        // Table arrives with migration 0018; absent before that.
        awards: (awards.error ? [] : (awards.data ?? [])) as any[],
      }
    },
  })
}
