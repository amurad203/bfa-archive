// Club / national-team insights (admin brief §4–§5): trophy cabinet, history
// timeline, seasons register, player register and club records. Titles come
// from each competition season's recorded champion, so they appear even when
// the matches of that season are not in the archive yet.
import { periodSelect, periodText } from './partialDate'
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import {
  byDateAsc,
  fetchIn,
  goalsFor,
  isPlayed,
  recordOf,
  seasonLabel,
  type MatchRow,
  type TeamRecord,
} from './stats'
import { parseStage } from './stage'
import {
  EVENT_MATCH_COLS,
  buildParts,
  loadEvents,
  type EventData,
  type HMatch,
} from './h2h'
import { isPlayerCard, isSendingOff, isYellow } from './cards'
import type { TeamMatch } from './teamData'

// ---------------------------------------------------------------------------
// Records kept outside matches: titles, standings, names
// ---------------------------------------------------------------------------
export interface CsRow {
  id: string
  champion_team_id: string | null
  runner_up_team_id: string | null
  competition: {
    id: string
    name_ar: string
    logo_url: string | null
    scope: string
    competition_type: string
    tier: number | null
  } | null
  season: { label: string } | null
}
export interface StandingRow {
  competition_season_id: string
  position: number | null
  played: number | null
  points: number | null
  movement: 'promoted' | 'relegated' | 'playoff' | null
  cs: CsRow | null
}
export interface NameRow {
  id: string
  name_ar: string
  name_en: string | null
  from_date: string | null
  to_date: string | null
  from_year?: number | null
  to_year?: number | null
  notes: string | null
}

const CS_COLS =
  'id, champion_team_id, runner_up_team_id, competition:competition_id(id, name_ar, logo_url, scope, competition_type, tier), season:season_id(label)'

export function useClubRecords(teamId: string) {
  return useQuery({
    queryKey: ['club-records', teamId],
    queryFn: async () => {
      const [honours, standings, names] = await Promise.all([
        supabase
          .from('competition_seasons')
          .select(CS_COLS)
          .or(`champion_team_id.eq.${teamId},runner_up_team_id.eq.${teamId}`),
        supabase
          .from('standings')
          .select(
            `competition_season_id, position, played, points, movement, cs:competition_season_id(${CS_COLS})`,
          )
          .eq('team_id', teamId),
        supabase
          .from('team_name_history')
          .select(`id, name_ar, name_en, ${periodSelect('from', 'to')}, notes`)
          .eq('team_id', teamId)
          .order('from_date', { nullsFirst: true }),
      ])
      return {
        honours: (honours.data ?? []) as unknown as CsRow[],
        standings: (standings.data ?? []) as unknown as StandingRow[],
        names: (names.data ?? []) as unknown as NameRow[],
      }
    },
  })
}

const csLabel = (cs: CsRow) =>
  `${cs.competition?.name_ar ?? ''} ${cs.season?.label ?? ''}`.trim()

// ---------------------------------------------------------------------------
// Trophy cabinet
// ---------------------------------------------------------------------------
export const SCOPE_LABEL: Record<string, string> = {
  local: 'محلية',
  gulf: 'خليجية',
  arab: 'عربية',
  asian: 'آسيوية',
  world: 'عالمية',
  friendly: 'ودية',
}

export function trophyCabinet(
  teamId: string,
  honours: CsRow[],
  matches: TeamMatch[],
) {
  // Who led the team in its last match of each won season (coach credit).
  const coachOf = (csId: string) => {
    const list = matches.filter((m) => m.cs?.id === csId).sort(byDateAsc)
    const last = list[list.length - 1]
    if (!last) return null
    return last.home_team_id === teamId ? last.home_coach : last.away_coach
  }
  const byComp = new Map<
    string,
    {
      id: string
      name: string
      logo: string | null
      scope: string
      titles: {
        csId: string
        season: string
        coach: ReturnType<typeof coachOf>
      }[]
      runnerUp: string[]
    }
  >()
  for (const cs of honours) {
    const c = cs.competition
    if (!c) continue
    const cur = byComp.get(c.id) ?? {
      id: c.id,
      name: c.name_ar,
      logo: c.logo_url,
      scope: c.scope,
      titles: [],
      runnerUp: [],
    }
    if (cs.champion_team_id === teamId)
      cur.titles.push({
        csId: cs.id,
        season: cs.season?.label ?? '—',
        coach: coachOf(cs.id),
      })
    else if (cs.runner_up_team_id === teamId)
      cur.runnerUp.push(cs.season?.label ?? '—')
    byComp.set(c.id, cur)
  }
  for (const c of byComp.values()) {
    c.titles.sort((a, b) => a.season.localeCompare(b.season))
    c.runnerUp.sort()
  }
  // Finals played (from documented matches).
  const finals = matches
    .filter((m) => parseStage(m.stage).ko === 'النهائي')
    .sort(byDateAsc)
  // Participations by scope: every competition season he took part in.
  const seasons = new Map<
    string,
    { scope: string; label: string; csId: string }
  >()
  for (const m of matches) {
    const c = m.cs?.competition
    if (!m.cs || !c) continue
    seasons.set(m.cs.id, {
      scope: c.scope ?? 'local',
      label: competitionLabelOf(m),
      csId: m.cs.id,
    })
  }
  const byScope = new Map<
    string,
    { scope: string; list: { csId: string; label: string }[] }
  >()
  for (const s of seasons.values()) {
    const cur = byScope.get(s.scope) ?? { scope: s.scope, list: [] }
    cur.list.push({ csId: s.csId, label: s.label })
    byScope.set(s.scope, cur)
  }
  return {
    competitions: [...byComp.values()].sort(
      (a, b) =>
        b.titles.length - a.titles.length ||
        b.runnerUp.length - a.runnerUp.length,
    ),
    totalTitles: [...byComp.values()].reduce((n, c) => n + c.titles.length, 0),
    finals,
    participations: [...byScope.values()].sort(
      (a, b) => b.list.length - a.list.length,
    ),
  }
}
const competitionLabelOf = (m: MatchRow) =>
  `${m.cs?.competition?.name_ar ?? ''} ${m.cs?.season?.label ?? ''}`.trim()

// ---------------------------------------------------------------------------
// History: names, stadiums, timeline
// ---------------------------------------------------------------------------
export interface TimelineItem {
  date: string // yyyy or yyyy-mm-dd, for sorting
  kind:
    | 'founded'
    | 'name'
    | 'first'
    | 'title'
    | 'promoted'
    | 'relegated'
    | 'stadium'
  text: string
  to?: string
}

export function history(
  team: { founded_year: number | null; name_ar: string },
  teamId: string,
  matches: HMatch[],
  rec: { honours: CsRow[]; standings: StandingRow[]; names: NameRow[] },
) {
  // Home grounds by season (neutral venues excluded).
  const grounds = new Map<
    string,
    { id: string; name: string; n: number; first: string; last: string }
  >()
  for (const m of matches) {
    if (m.home_team_id !== teamId || m.is_neutral_venue || !m.stadium_id)
      continue
    const s = m.stadium
    const cur = grounds.get(m.stadium_id) ?? {
      id: m.stadium_id,
      name: s?.name_ar ?? '—',
      n: 0,
      first: m.match_date,
      last: m.match_date,
    }
    cur.n++
    if (m.match_date < cur.first) cur.first = m.match_date
    if (m.match_date > cur.last) cur.last = m.match_date
    grounds.set(m.stadium_id, cur)
  }
  const stadiums = [...grounds.values()].sort((a, b) =>
    a.first.localeCompare(b.first),
  )

  const items: TimelineItem[] = []
  if (team.founded_year)
    items.push({
      date: String(team.founded_year),
      kind: 'founded',
      text: 'تأسيس النادي',
    })
  for (const n of rec.names)
    items.push({
      // A year-only date sorts by its year, as founding years already do.
      date: n.from_date ?? (n.from_year != null ? String(n.from_year) : ''),
      kind: 'name',
      text: `الاسم: ${n.name_ar}${periodText(n, 'to') ? ` (حتى ${periodText(n, 'to')})` : ''}`,
    })
  const asc = [...matches].sort(byDateAsc)
  if (asc[0])
    items.push({
      date: asc[0].match_date,
      kind: 'first',
      text: 'أول مباراة موثقة في الأرشيف',
      to: `/matches/${asc[0].id}`,
    })
  for (const s of stadiums)
    items.push({
      date: s.first,
      kind: 'stadium',
      text: `أول مباراة موثقة على أرضه في ${s.name}`,
      to: `/stadiums/${s.id}`,
    })
  for (const cs of rec.honours)
    if (cs.champion_team_id === teamId)
      items.push({
        date: cs.season?.label ?? '',
        kind: 'title',
        text: `لقب ${csLabel(cs)}`,
        to: `/competition-seasons/${cs.id}`,
      })
  for (const st of rec.standings)
    if (st.movement === 'promoted' || st.movement === 'relegated')
      items.push({
        date: st.cs?.season?.label ?? '',
        kind: st.movement,
        text: `${st.movement === 'promoted' ? 'الصعود' : 'الهبوط'} — ${st.cs ? csLabel(st.cs) : ''}`,
        to: `/competition-seasons/${st.competition_season_id}`,
      })
  items.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))
  return { stadiums, timeline: items.filter((x) => x.date) }
}

// ---------------------------------------------------------------------------
// Seasons register
// ---------------------------------------------------------------------------
export interface SeasonRow {
  season: string
  matches: TeamMatch[]
  rec: TeamRecord
  comps: {
    csId: string
    name: string
    tier: number | null
    position: number | null
    movement: string | null
    champion: boolean
    runnerUp: boolean
    lastStage: string | null
  }[]
  coaches: { id: string; name: string; n: number }[]
  scorers: { id: string; name: string; n: number }[]
}

export function seasonsRegister(
  teamId: string,
  matches: TeamMatch[],
  rec: { honours: CsRow[]; standings: StandingRow[] },
  goals: {
    scorer_player_id: string | null
    match_id: string
    scorer: { id: string; name_ar: string } | null
  }[],
): SeasonRow[] {
  const bySeason = new Map<string, TeamMatch[]>()
  for (const m of matches) {
    const s = seasonLabel(m) ?? m.match_date.slice(0, 4)
    bySeason.set(s, [...(bySeason.get(s) ?? []), m])
  }
  // Standings-only seasons (table recorded, matches not yet).
  for (const st of rec.standings) {
    const s = st.cs?.season?.label
    if (s && !bySeason.has(s)) bySeason.set(s, [])
  }
  const standingOf = new Map(
    rec.standings.map((s) => [s.competition_season_id, s]),
  )
  const goalsByMatch = new Map<string, typeof goals>()
  for (const g of goals)
    goalsByMatch.set(g.match_id, [...(goalsByMatch.get(g.match_id) ?? []), g])
  return [...bySeason.entries()]
    .map(([season, list]) => {
      const asc = [...list].sort(byDateAsc)
      const cs = new Map<string, SeasonRow['comps'][number]>()
      for (const m of asc) {
        if (!m.cs) continue
        const st = standingOf.get(m.cs.id)
        cs.set(m.cs.id, {
          csId: m.cs.id,
          name: m.cs.competition?.name_ar ?? '—',
          tier: m.cs.competition?.tier ?? null,
          position: st?.position ?? null,
          movement: st?.movement ?? null,
          champion: m.cs.champion_team_id === teamId,
          runnerUp: m.cs.runner_up_team_id === teamId,
          lastStage: m.stage,
        })
      }
      for (const st of rec.standings)
        if (
          st.cs?.season?.label === season &&
          !cs.has(st.competition_season_id)
        )
          cs.set(st.competition_season_id, {
            csId: st.competition_season_id,
            name: st.cs.competition?.name_ar ?? '—',
            tier: st.cs.competition?.tier ?? null,
            position: st.position,
            movement: st.movement,
            champion: st.cs.champion_team_id === teamId,
            runnerUp: st.cs.runner_up_team_id === teamId,
            lastStage: null,
          })
      const coaches = new Map<string, { id: string; name: string; n: number }>()
      const scorers = new Map<string, { id: string; name: string; n: number }>()
      for (const m of asc) {
        const c = m.home_team_id === teamId ? m.home_coach : m.away_coach
        if (c) {
          const cur = coaches.get(c.id) ?? { id: c.id, name: c.name_ar, n: 0 }
          cur.n++
          coaches.set(c.id, cur)
        }
        for (const g of goalsByMatch.get(m.id) ?? [])
          if (g.scorer) {
            const cur = scorers.get(g.scorer.id) ?? {
              id: g.scorer.id,
              name: g.scorer.name_ar,
              n: 0,
            }
            cur.n++
            scorers.set(g.scorer.id, cur)
          }
      }
      const top = [...scorers.values()].sort((a, b) => b.n - a.n)
      return {
        season,
        matches: asc,
        rec: recordOf(asc, () => teamId),
        comps: [...cs.values()].sort((a, b) => (a.tier ?? 99) - (b.tier ?? 99)),
        coaches: [...coaches.values()].sort((a, b) => b.n - a.n),
        scorers: top.filter((x) => x.n === top[0]?.n),
      }
    })
    .sort((a, b) => b.season.localeCompare(a.season))
}

// ---------------------------------------------------------------------------
// Player register (from documented participation, brief §32)
// ---------------------------------------------------------------------------
export function useTeamEvents(
  teamId: string,
  matchIds: string[],
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['team-events', teamId, matchIds.length],
    enabled: enabled && matchIds.length > 0,
    queryFn: async () => {
      const ms = await fetchIn<HMatch>(
        'matches',
        EVENT_MATCH_COLS,
        'id',
        matchIds,
      )
      return loadEvents(ms)
    },
  })
}

export interface RegisterRow {
  playerId: string
  name: string
  photo: string | null
  country: string | null
  countryName: string | null
  flag: string | null
  position: string | null
  apps: number
  starts: number
  subs: number
  minutes: number
  timed: number
  goals: number
  pens: number
  assists: number
  yellows: number
  reds: number
  titles: number
  captaincies: number
  /** Competition seasons he took part in (for squad lists per tournament). */
  csIds: string[]
  seasons: string[]
  shirts: number[]
  first: string
  last: string
}

export function playerRegister(teamId: string, d: EventData): RegisterRow[] {
  const parts = [...buildParts(d).values()].filter((p) => p.teamId === teamId)
  const mById = new Map(d.matches.map((m) => [m.id, m]))
  const rows = new Map<string, RegisterRow & { cs: Set<string> }>()
  for (const p of parts) {
    const m = mById.get(p.matchId)!
    const pl = d.players.get(p.playerId)
    const r =
      rows.get(p.playerId) ??
      ({
        playerId: p.playerId,
        name: pl?.name_ar ?? '—',
        photo: pl?.photo_url ?? null,
        country: pl?.nationality_country_code ?? null,
        countryName: pl?.country?.name_ar ?? null,
        flag: pl?.country?.flag_emoji ?? null,
        position: pl?.position ?? null,
        apps: 0,
        starts: 0,
        subs: 0,
        minutes: 0,
        timed: 0,
        goals: 0,
        pens: 0,
        assists: 0,
        yellows: 0,
        reds: 0,
        titles: 0,
        captaincies: 0,
        csIds: [],
        seasons: [],
        shirts: [],
        first: m.match_date,
        last: m.match_date,
        cs: new Set<string>(),
      } as RegisterRow & { cs: Set<string> })
    r.apps++
    if (p.role === 'starter') r.starts++
    else if (p.role === 'substitute') r.subs++
    if (p.app?.minutes_played != null) {
      r.minutes += p.app.minutes_played
      r.timed++
    }
    const s = seasonLabel(m)
    if (s && !r.seasons.includes(s)) r.seasons.push(s)
    if (m.match_date < r.first) r.first = m.match_date
    if (m.match_date > r.last) r.last = m.match_date
    if (m.cs?.id && m.cs.champion_team_id === teamId) r.cs.add(m.cs.id)
    if (m.cs?.id && !r.csIds.includes(m.cs.id)) r.csIds.push(m.cs.id)
    if (p.app?.is_captain) r.captaincies++
    rows.set(p.playerId, r)
  }
  for (const a of d.apps) {
    const r = rows.get(a.player_id)
    const n = a.shirt_number
    if (r && a.team_id === teamId && n != null && !r.shirts.includes(n))
      r.shirts.push(n)
  }
  for (const g of d.goals) {
    if (g.is_own_goal || g.team_id !== teamId) continue
    const sc = g.scorer_player_id ? rows.get(g.scorer_player_id) : null
    if (sc) {
      sc.goals++
      if (g.is_penalty) sc.pens++
    }
    const as = g.assist_player_id ? rows.get(g.assist_player_id) : null
    if (as) as.assists++
  }
  for (const c of d.cards) {
    if (c.team_id !== teamId || !c.player_id || !isPlayerCard(c)) continue
    const r = rows.get(c.player_id)
    if (!r) continue
    if (isYellow(c)) r.yellows++
    if (isSendingOff(c)) r.reds++
  }
  return [...rows.values()].map(({ cs, ...r }) => ({
    ...r,
    titles: cs.size,
    seasons: r.seasons.sort(),
    shirts: r.shirts.sort((a, b) => a - b),
  }))
}

// ---------------------------------------------------------------------------
// Club records (summary; the records centre has the full list)
// ---------------------------------------------------------------------------
export function clubRecords(
  teamId: string,
  matches: TeamMatch[],
  seasons: SeasonRow[],
) {
  const played = matches.filter(isPlayed).sort(byDateAsc)
  const margin = (m: MatchRow) => {
    const [f, a] = goalsFor(m, teamId)
    return f - a
  }
  const byMargin = [...played].sort(
    (x, y) =>
      margin(y) - margin(x) || goalsFor(y, teamId)[0] - goalsFor(x, teamId)[0],
  )
  const run = (ok: (m: MatchRow) => boolean) => {
    let best = { len: 0, from: '', to: '' }
    let len = 0
    let from = ''
    for (const m of played) {
      if (!ok(m)) {
        len = 0
        continue
      }
      if (len === 0) from = m.match_date
      len++
      if (len > best.len) best = { len, from, to: m.match_date }
    }
    return best
  }
  // Season attack/defence over seasons with at least 5 played matches.
  const full = seasons.filter((s) => s.rec.played >= 5)
  const perGame = (s: SeasonRow, k: 'gf' | 'ga') => s.rec[k] / s.rec.played
  const coachMatches = new Map<
    string,
    { id: string; name: string; n: number }
  >()
  for (const m of played) {
    const c = m.home_team_id === teamId ? m.home_coach : m.away_coach
    if (!c) continue
    const cur = coachMatches.get(c.id) ?? { id: c.id, name: c.name_ar, n: 0 }
    cur.n++
    coachMatches.set(c.id, cur)
  }
  const opp = new Map<string, { id: string; name: string; n: number }>()
  for (const m of played) {
    const o = m.home_team_id === teamId ? m.away : m.home
    if (!o) continue
    const cur = opp.get(o.id) ?? { id: o.id, name: o.name_ar, n: 0 }
    cur.n++
    opp.set(o.id, cur)
  }
  return {
    biggestWin: byMargin.find((m) => margin(m) > 0) ?? null,
    worstLoss: [...byMargin].reverse().find((m) => margin(m) < 0) ?? null,
    winRun: run((m) => goalsFor(m, teamId)[0] > goalsFor(m, teamId)[1]),
    unbeatenRun: run((m) => goalsFor(m, teamId)[0] >= goalsFor(m, teamId)[1]),
    bestAttack:
      [...full].sort((a, b) => perGame(b, 'gf') - perGame(a, 'gf'))[0] ?? null,
    bestDefence:
      [...full].sort((a, b) => perGame(a, 'ga') - perGame(b, 'ga'))[0] ?? null,
    topCoach: [...coachMatches.values()].sort((a, b) => b.n - a.n)[0] ?? null,
    topOpponent: [...opp.values()].sort((a, b) => b.n - a.n)[0] ?? null,
  }
}
