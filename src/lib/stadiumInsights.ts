// Stadium insights (admin brief §6): who used it, who played and scored most,
// coaches and referees, finals and titles decided there, international vs
// domestic, the head-to-heads it hosted — from documented matches only.
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { fetchAll, isPlayed, resultFor, type MatchRow } from './stats'
import { parseStage } from './stage'
import {
  EVENT_MATCH_COLS,
  buildParts,
  loadEvents,
  methodOf,
  type EventData,
  type HMatch,
} from './h2h'

export function useStadiumEvents(id: string) {
  return useQuery({
    queryKey: ['stadium-events', id],
    queryFn: async () => {
      const matches = await fetchAll<HMatch>(() =>
        supabase
          .from('matches')
          .select(EVENT_MATCH_COLS)
          .eq('stadium_id', id)
          .is('deleted_at', null),
      )
      return loadEvents(matches)
    },
  })
}

export function useStadiumExtras(id: string) {
  return useQuery({
    queryKey: ['stadium-extras', id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stadium_capacities')
        .select('id, from_year, capacity, notes')
        .eq('stadium_id', id)
        .order('from_year', { nullsFirst: true })
      return {
        capacities: (error ? [] : (data ?? [])) as {
          id: string
          from_year: number | null
          capacity: number
          notes: string | null
        }[],
      }
    },
  })
}

interface Tally {
  id: string
  name: string
  photo?: string | null
  n: number
  w?: number
  extra?: number
}
const bump = (
  map: Map<string, Tally>,
  id: string,
  name: string,
  photo?: string | null,
) => {
  const cur = map.get(id) ?? { id, name, photo, n: 0, w: 0, extra: 0 }
  cur.n++
  map.set(id, cur)
  return cur
}
const sorted = (
  map: Map<string, Tally>,
  by: (t: Tally) => number = (t) => t.n,
) =>
  [...map.values()].sort(
    (a, b) => by(b) - by(a) || b.n - a.n || a.name.localeCompare(b.name, 'ar'),
  )

export function stadiumFacts(d: EventData) {
  const ms = d.matches
  const played = ms.filter(isPlayed)

  // Home users (clubs / national teams playing at home here, not neutral).
  const users = new Map<string, Tally & { first: string; last: string }>()
  for (const m of ms) {
    if (m.is_neutral_venue || !m.home) continue
    const cur = users.get(m.home_team_id) ?? {
      id: m.home_team_id,
      name: m.home.name_ar,
      n: 0,
      first: m.match_date,
      last: m.match_date,
    }
    cur.n++
    if (m.match_date < cur.first) cur.first = m.match_date
    if (m.match_date > cur.last) cur.last = m.match_date
    users.set(m.home_team_id, cur)
  }

  // Teams: played and won here.
  const teams = new Map<string, Tally>()
  for (const m of played)
    for (const [tid, t] of [
      [m.home_team_id, m.home],
      [m.away_team_id, m.away],
    ] as const) {
      if (!t) continue
      const cur = bump(teams, tid, t.name_ar, t.logo_url)
      if (resultFor(m, tid) === 'W') cur.w!++
    }

  // Players: documented participations and goals here.
  const parts = [...buildParts(d).values()]
  const apps = new Map<string, Tally>()
  for (const p of parts) {
    const pl = d.players.get(p.playerId)
    bump(apps, p.playerId, pl?.name_ar ?? '—', pl?.photo_url)
  }
  const scorers = new Map<string, Tally>()
  for (const g of d.goals) {
    if (g.is_own_goal || !g.scorer_player_id) continue
    const pl = d.players.get(g.scorer_player_id)
    bump(scorers, g.scorer_player_id, pl?.name_ar ?? '—', pl?.photo_url)
  }

  // Coaches and referees (referee = in charge on the pitch).
  const coaches = new Map<string, Tally>()
  for (const m of ms)
    for (const [c, tid] of [
      [m.home_coach, m.home_team_id],
      [m.away_coach, m.away_team_id],
    ] as const) {
      if (!c) continue
      const cur = bump(coaches, c.id, c.name_ar, c.photo_url)
      if (resultFor(m, tid) === 'W') cur.w!++
    }
  const refs = new Map<string, Tally>()
  for (const o of d.officials)
    if (o.role === 'referee' && o.referee)
      bump(refs, o.referee.id, o.referee.name_ar, o.referee.photo_url)

  // By competition and by season.
  const byComp = new Map<string, Tally>()
  const bySeason = new Map<string, Tally>()
  for (const m of ms) {
    bump(
      byComp,
      m.cs?.competition?.id ?? 'friendly',
      m.cs?.competition?.name_ar ?? 'مباريات ودية',
    )
    const s = m.cs?.season?.label ?? m.season?.label ?? m.match_date.slice(0, 4)
    bump(bySeason, s, s)
  }

  // Finals hosted; titles decided here (final played here, champion recorded).
  const finals = ms.filter((m) => parseStage(m.stage).ko === 'النهائي')
  const titlesDecided = finals.filter((m) => {
    const p = parseStage(m.stage)
    const champ = m.champ?.champion_team_id
    return (
      p.leg !== 'ذهاب' &&
      !!champ &&
      (champ === m.home_team_id || champ === m.away_team_id)
    )
  })

  // International (national teams or a non-local competition) vs domestic.
  const isIntl = (m: MatchRow) =>
    m.home?.team_type === 'national_team' ||
    m.away?.team_type === 'national_team' ||
    (!!m.cs?.competition?.scope &&
      m.cs.competition.scope !== 'local' &&
      m.cs.competition.scope !== 'friendly')
  const intl = ms.filter(isIntl)

  // Head-to-heads hosted most often.
  const pairs = new Map<
    string,
    { a: string; b: string; an: string; bn: string; n: number }
  >()
  for (const m of ms) {
    const [a, b] = [m.home_team_id, m.away_team_id].sort()
    const k = `${a}|${b}`
    const cur = pairs.get(k) ?? {
      a,
      b,
      an: (a === m.home_team_id ? m.home : m.away)?.name_ar ?? '—',
      bn: (b === m.home_team_id ? m.home : m.away)?.name_ar ?? '—',
      n: 0,
    }
    cur.n++
    pairs.set(k, cur)
  }

  return {
    users: [...users.values()].sort((a, b) => b.n - a.n),
    teams: sorted(teams).slice(0, 10),
    winners: sorted(teams, (t) => t.w ?? 0)
      .filter((t) => (t.w ?? 0) > 0)
      .slice(0, 10),
    apps: sorted(apps).slice(0, 10),
    scorers: sorted(scorers).slice(0, 10),
    coaches: sorted(coaches).slice(0, 10),
    refs: sorted(refs).slice(0, 10),
    byComp: sorted(byComp),
    bySeason: [...bySeason.values()].sort((a, b) => b.id.localeCompare(a.id)),
    finals,
    titlesDecided,
    intl,
    domestic: ms.filter((m) => !isIntl(m)),
    pairs: [...pairs.values()]
      .filter((p) => p.n > 1)
      .sort((a, b) => b.n - a.n)
      .slice(0, 10),
    decisive: ms.filter((m) =>
      ['golden_goal', 'silver_goal'].includes(methodOf(m) ?? ''),
    ),
  }
}
