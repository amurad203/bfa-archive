// Head-to-head engine (admin brief §1). Everything is computed client-side
// from the raw events of the two teams' meetings, so every tab follows the
// same filters and the same counting rules as the rest of the site (§32):
//   * only played matches with a score count as results; a shootout is a draw
//   * shootout kicks are never goals; own goals are never the scorer's goals
//   * participation needs a lineup row (not "squad only") or an on-pitch event
//   * minutes, clean sheets and goals conceded only when they can be verified
import { supabase } from './supabase'
import {
  byDateAsc,
  fetchAll,
  fetchIn,
  goalsFor,
  isPlayed,
  resultFor,
} from './stats'
import { TEAM_MATCH_COLS, type TeamMatch } from './teamData'
import {
  isPlayerCard,
  isSendingOff,
  isYellow,
  loadCards,
  teamCardsByMatch,
  type CardRecord,
  type CardTotal,
} from './cards'
import { parseStage } from './stage'
import { DECISION_METHODS } from './matchEvents'

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------
export type HMatch = TeamMatch & {
  decision_method: string | null
  ended_minute: number | null
  tie_id: string | null
  referee_name: string | null
  stadium: {
    id: string
    name_ar: string
    city: string | null
    country_code: string | null
    country: { name_ar: string; flag_emoji: string | null } | null
  } | null
  tie: { aggregate_winner_team_id: string | null } | null
  champ: { champion_team_id: string | null } | null
}
export interface HApp {
  match_id: string
  team_id: string
  player_id: string
  is_starter: boolean
  participation: string | null
  position: string | null
  shirt_number: number | null
  is_captain: boolean
  minute_in: number | null
  minute_out: number | null
  minutes_played: number | null
}
export interface HGoal {
  id: string
  match_id: string
  team_id: string
  scorer_player_id: string | null
  assist_player_id: string | null
  minute: number | null
  stoppage_minute: number | null
  is_penalty: boolean
  is_own_goal: boolean
  goal_type: string | null
  decisive: 'golden' | 'silver' | null
  period: string | null
}
export interface HSub {
  match_id: string
  team_id: string
  minute: number | null
  player_in_id: string | null
  player_out_id: string | null
}
export interface HMissed {
  match_id: string
  team_id: string
  player_id: string | null
  minute: number | null
  stoppage_minute: number | null
  outcome: 'saved' | 'off_target' | 'woodwork' | null
}
export interface HKick {
  match_id: string
  team_id: string
  player_id: string | null
  kick_order: number
  scored: boolean
}
export interface HOfficial {
  match_id: string
  role: string
  referee: { id: string; name_ar: string; photo_url: string | null } | null
}
export interface HPlayer {
  id: string
  name_ar: string
  photo_url: string | null
  date_of_birth: string | null
  /** Partial birth dates (migration 0025); see lib/partialDate. */
  birth_precision?: string | null
  birth_year?: number | null
  birth_month?: number | null
  birth_year_to?: number | null
  position: string | null
  nationality_country_code: string | null
  country: { name_ar: string; flag_emoji: string | null } | null
}
/** Every recorded event of a set of matches. */
export interface EventData {
  matches: HMatch[] // ascending by date
  apps: HApp[]
  goals: HGoal[]
  subs: HSub[]
  missed: HMissed[]
  kicks: HKick[]
  officials: HOfficial[]
  cards: CardRecord[]
  cardTotals: CardTotal[]
  /** `${matchId}|${dataType}` → status (lineup rows add `|${teamId}`). */
  status: Map<string, string>
  players: Map<string, HPlayer>
  /** Injuries and other incidents (migration 0023). */
  incidents: HIncident[]
}
export interface HIncident {
  match_id: string
  team_id: string | null
  player_id: string | null
  kind: string
}
export interface H2HData extends EventData {
  a: string
  b: string
}

/** Match columns for any page that runs the event engine. */
export const EVENT_MATCH_COLS = `${TEAM_MATCH_COLS}, decision_method, ended_minute, tie_id, referee_name,
  stadium:stadium_id(id, name_ar, city, country_code, country:country_code(name_ar, flag_emoji)),
  tie:tie_id(aggregate_winner_team_id),
  champ:competition_season_id(champion_team_id)`

export const PLAYER_COLS =
  'id, name_ar, photo_url, date_of_birth, birth_precision, birth_year, birth_month, birth_year_to, position, nationality_country_code, country:nationality_country_code(name_ar, flag_emoji)'

export async function loadH2H(a: string, b: string): Promise<H2HData> {
  const matches = (
    await fetchAll<HMatch>(() =>
      supabase
        .from('matches')
        .select(EVENT_MATCH_COLS)
        .or(
          `and(home_team_id.eq.${a},away_team_id.eq.${b}),and(home_team_id.eq.${b},away_team_id.eq.${a})`,
        )
        .is('deleted_at', null),
    )
  ).sort(byDateAsc)
  return { a, b, ...(await loadEvents(matches)) }
}

/** Load lineups, goals, cards, officials… for these matches (any set). */
export async function loadEvents(list: HMatch[]): Promise<EventData> {
  return assembleEvents(
    list,
    list.length ? await fetchEventRows(list.map((m) => m.id)) : null,
  )
}

/**
 * Every event row in the archive, read table by table without sending match
 * ids, so it can run alongside the matches query. Rows of soft-deleted
 * matches are dropped in assembleEvents.
 */
export function loadAllEventRows() {
  return fetchEventRows('all')
}

type EventRows = Awaited<ReturnType<typeof fetchEventRows>>

async function fetchEventRows(ids: string[] | 'all') {
  const live = (q: any) => q.is('deleted_at', null)
  // With 'all', every player is needed anyway — start that read now.
  const allPlayers =
    ids === 'all' ? fetchIn<HPlayer>('players', PLAYER_COLS, 'id', 'all') : null
  const [
    apps,
    goals,
    subs,
    missed,
    kicks,
    officials,
    cardData,
    statusRows,
    incidents,
  ] = await Promise.all([
    fetchIn<HApp>(
      'appearances',
      'match_id, team_id, player_id, is_starter, is_captain, participation, position, shirt_number, minute_in, minute_out, minutes_played',
      'match_id',
      ids,
      live,
    ),
    fetchIn<HGoal>(
      'goals',
      'id, match_id, team_id, scorer_player_id, assist_player_id, minute, stoppage_minute, is_penalty, is_own_goal, goal_type, decisive, period',
      'match_id',
      ids,
      live,
    ),
    fetchIn<HSub>(
      'substitutions',
      'match_id, team_id, minute, player_in_id, player_out_id',
      'match_id',
      ids,
      live,
    ),
    fetchIn<HMissed>(
      'missed_penalties',
      'match_id, team_id, player_id, minute, stoppage_minute, outcome',
      'match_id',
      ids,
    ),
    fetchIn<HKick>(
      'shootout_kicks',
      'match_id, team_id, player_id, kick_order, scored',
      'match_id',
      ids,
    ),
    fetchIn<HOfficial>(
      'match_officials',
      'match_id, role, referee:referee_id(id, name_ar, photo_url)',
      'match_id',
      ids,
    ),
    loadCards(ids),
    fetchIn<{
      match_id: string
      data_type: string
      team_id: string | null
      status: string
    }>(
      'match_data_status',
      'match_id, data_type, team_id, status',
      'match_id',
      ids,
    ).catch(() => []),
    // Absent before migration 0023.
    fetchIn<HIncident>(
      'match_incidents',
      'match_id, team_id, player_id, kind',
      'match_id',
      ids,
      live,
    ).catch(() => [] as HIncident[]),
  ])
  const players = await (allPlayers ??
    fetchIn<HPlayer>(
      'players',
      PLAYER_COLS,
      'id',
      playerIds(apps, goals, subs, missed, kicks, [
        ...cardData.cards,
        ...incidents,
      ]),
    ))
  return {
    apps,
    goals,
    subs,
    missed,
    kicks,
    officials,
    cardData,
    statusRows,
    players,
    incidents,
  }
}

function playerIds(
  apps: HApp[],
  goals: HGoal[],
  subs: HSub[],
  missed: HMissed[],
  kicks: HKick[],
  cards: { player_id: string | null }[],
) {
  const pids = new Set<string>()
  for (const x of apps) pids.add(x.player_id)
  for (const g of goals) {
    if (g.scorer_player_id) pids.add(g.scorer_player_id)
    if (g.assist_player_id) pids.add(g.assist_player_id)
  }
  for (const s of subs) {
    if (s.player_in_id) pids.add(s.player_in_id)
    if (s.player_out_id) pids.add(s.player_out_id)
  }
  for (const p of missed) if (p.player_id) pids.add(p.player_id)
  for (const k of kicks) if (k.player_id) pids.add(k.player_id)
  for (const c of cards) if (c.player_id) pids.add(c.player_id)
  return [...pids]
}

/** Put fetched rows together for a set of matches. */
export function assembleEvents(
  list: HMatch[],
  rows: EventRows | null,
): EventData {
  const matches = [...list].sort(byDateAsc)
  const empty: EventData = {
    matches,
    apps: [],
    goals: [],
    subs: [],
    missed: [],
    kicks: [],
    officials: [],
    cards: [],
    cardTotals: [],
    status: new Map(),
    players: new Map(),
    incidents: [],
  }
  if (!rows) return empty
  const ids = new Set(matches.map((m) => m.id))
  const keep = <T extends { match_id: string }>(xs: T[]) =>
    xs.filter((x) => ids.has(x.match_id))
  const apps = keep(rows.apps)
  const goals = keep(rows.goals)
  const subs = keep(rows.subs)
  const missed = keep(rows.missed)
  const kicks = keep(rows.kicks)
  const officials = keep(rows.officials)
  const cardData = {
    cards: keep(rows.cardData.cards),
    totals: keep(rows.cardData.totals),
  }
  const statusRows = keep(rows.statusRows)
  const incidents = keep(rows.incidents)
  const players = rows.players
  return {
    ...empty,
    apps,
    goals,
    subs,
    missed,
    kicks,
    officials,
    cards: cardData.cards,
    cardTotals: cardData.totals,
    status: new Map(
      statusRows.map((r) => [
        `${r.match_id}|${r.data_type}${r.team_id && r.data_type === 'lineup' ? `|${r.team_id}` : ''}`,
        r.status,
      ]),
    ),
    players: new Map(players.map((p) => [p.id, p])),
    incidents,
  }
}

// ---------------------------------------------------------------------------
// Participation (brief §32 / §35.6)
// ---------------------------------------------------------------------------
export type Role = 'starter' | 'substitute' | 'unknown'
export interface Part {
  matchId: string
  playerId: string
  teamId: string
  role: Role
  app: HApp | null
}

export function buildParts(d: EventData): Map<string, Part> {
  const out = new Map<string, Part>()
  const add = (
    matchId: string,
    playerId: string,
    teamId: string,
    role: Role,
    app: HApp | null = null,
  ) => {
    const k = `${matchId}|${playerId}`
    const cur = out.get(k)
    if (!cur) out.set(k, { matchId, playerId, teamId, role, app })
    else {
      if (cur.role === 'unknown' && role !== 'unknown') cur.role = role
      if (app && !cur.app) cur.app = app
    }
  }
  for (const x of d.apps) {
    if (x.participation === 'squad_only') continue
    const role: Role =
      x.participation === 'starter'
        ? 'starter'
        : x.participation === 'substitute'
          ? 'substitute'
          : x.participation === 'played_role_unknown'
            ? 'unknown'
            : x.is_starter
              ? 'starter'
              : 'substitute'
    add(x.match_id, x.player_id, x.team_id, role, x)
  }
  const mById = new Map(d.matches.map((m) => [m.id, m]))
  for (const s of d.subs) {
    if (s.player_in_id) add(s.match_id, s.player_in_id, s.team_id, 'substitute')
    if (s.player_out_id) add(s.match_id, s.player_out_id, s.team_id, 'unknown')
  }
  for (const g of d.goals) {
    if (!g.scorer_player_id) continue
    const m = mById.get(g.match_id)
    if (!m) continue
    const team = g.is_own_goal ? otherTeam(m, g.team_id) : g.team_id
    add(g.match_id, g.scorer_player_id, team, 'unknown')
  }
  for (const g of d.goals)
    if (g.assist_player_id && !g.is_own_goal)
      add(g.match_id, g.assist_player_id, g.team_id, 'unknown')
  for (const c of d.cards)
    if (
      c.player_id &&
      c.team_id &&
      (c.person_role === 'on_pitch' || c.person_role === 'substituted_off')
    )
      add(c.match_id, c.player_id, c.team_id, 'unknown')
  // An injury on the pitch shows the player took part.
  for (const i of d.incidents ?? [])
    if (i.kind === 'injury' && i.player_id && i.team_id)
      add(i.match_id, i.player_id, i.team_id, 'unknown')
  return out
}

export const otherTeam = (
  m: { home_team_id: string; away_team_id: string },
  t: string,
) => (m.home_team_id === t ? m.away_team_id : m.home_team_id)

// ---------------------------------------------------------------------------
// Filters (brief §1.13) — all kept in the URL
// ---------------------------------------------------------------------------
export const FILTER_KEYS = [
  'comp',
  'season',
  'year',
  'from',
  'to',
  'decade',
  'kind',
  'stage',
  'stadium',
  'country',
  'venue',
  'coach',
  'ref',
  'player',
  'result',
  'method',
] as const
export type FilterKey = (typeof FILTER_KEYS)[number]
export type Filters = Partial<Record<FilterKey, string>>

export const isFriendly = (m: HMatch) =>
  !m.cs?.competition || m.cs.competition.competition_type === 'friendly'

/** A readable round for grouping/filtering: knockout round, "دوري", … */
export function stageKey(m: HMatch): string {
  const p = parseStage(m.stage)
  if (p.type === 'knockout') return p.ko
  if (p.type === 'league') return 'الدوري'
  if (p.type === 'groups') return 'دور المجموعات'
  if (p.type === 'other') return p.other
  return ''
}

/** Decision method as recorded; a recorded shootout counts as one. */
export function methodOf(m: HMatch): string | null {
  if (m.decision_method) return m.decision_method
  if (m.home_pens != null && m.away_pens != null) return 'penalties'
  return null
}
export const methodLabel = (v: string | null) =>
  DECISION_METHODS.find((d) => d.value === v)?.label ?? 'غير مسجلة'

export function venueKey(
  m: HMatch,
  a: string,
): 'a_home' | 'b_home' | 'neutral' {
  if (m.is_neutral_venue) return 'neutral'
  return m.home_team_id === a ? 'a_home' : 'b_home'
}

const year = (m: HMatch) => Number(m.match_date.slice(0, 4))
export const decadeOf = (m: HMatch) => Math.floor(year(m) / 10) * 10

export function applyFilters(
  d: H2HData,
  parts: Map<string, Part>,
  f: Filters,
): HMatch[] {
  const coachMatch = f.coach
    ? (m: HMatch) => m.home_coach_id === f.coach || m.away_coach_id === f.coach
    : null
  const refMatches = f.ref
    ? new Set(
        d.officials
          .filter((o) => o.referee?.id === f.ref)
          .map((o) => o.match_id),
      )
    : null
  const playerMatches = f.player
    ? new Set(
        [...parts.values()]
          .filter((p) => p.playerId === f.player)
          .map((p) => p.matchId),
      )
    : null
  return d.matches.filter((m) => {
    if (f.comp && (m.cs?.competition?.id ?? 'friendly') !== f.comp) return false
    if (f.season && (m.cs?.season?.label ?? m.season?.label) !== f.season)
      return false
    if (f.year && String(year(m)) !== f.year) return false
    if (f.from && m.match_date < f.from) return false
    if (f.to && m.match_date > f.to) return false
    if (f.decade && String(decadeOf(m)) !== f.decade) return false
    if (f.kind === 'official' && isFriendly(m)) return false
    if (f.kind === 'friendly' && !isFriendly(m)) return false
    if (f.stage && stageKey(m) !== f.stage) return false
    if (f.stadium && m.stadium_id !== f.stadium) return false
    if (f.country && m.stadium?.country_code !== f.country) return false
    if (f.venue && venueKey(m, d.a) !== f.venue) return false
    if (coachMatch && !coachMatch(m)) return false
    if (refMatches && !refMatches.has(m.id)) return false
    if (playerMatches && !playerMatches.has(m.id)) return false
    if (f.result) {
      const r = resultFor(m, d.a)
      const want = { a: 'W', d: 'D', b: 'L' }[f.result]
      if (r !== want) return false
    }
    if (f.method && (methodOf(m) ?? 'none') !== f.method) return false
    return true
  })
}

export interface Opt {
  value: string
  label: string
}
const uniq = (list: Opt[]) => {
  const seen = new Map<string, Opt>()
  for (const o of list) if (o.value && !seen.has(o.value)) seen.set(o.value, o)
  return [...seen.values()]
}
const byLabel = (x: Opt, y: Opt) => x.label.localeCompare(y.label, 'ar')

/** Only values that occur in these two teams' meetings are offered. */
export function filterOptions(d: H2HData, parts: Map<string, Part>) {
  const ms = d.matches
  const coaches: Opt[] = []
  for (const m of ms) {
    if (m.home_coach)
      coaches.push({ value: m.home_coach.id, label: m.home_coach.name_ar })
    if (m.away_coach)
      coaches.push({ value: m.away_coach.id, label: m.away_coach.name_ar })
  }
  return {
    comp: uniq(
      ms.map((m) => ({
        value: m.cs?.competition?.id ?? 'friendly',
        label: m.cs?.competition?.name_ar ?? 'مباريات ودية',
      })),
    ).sort(byLabel),
    season: uniq(
      ms.map((m) => {
        const l = m.cs?.season?.label ?? m.season?.label ?? ''
        return { value: l, label: l }
      }),
    ).sort((x, y) => y.label.localeCompare(x.label)),
    year: uniq(
      ms.map((m) => ({ value: String(year(m)), label: String(year(m)) })),
    ).sort((x, y) => Number(y.value) - Number(x.value)),
    decade: uniq(
      ms.map((m) => ({
        value: String(decadeOf(m)),
        label: `عقد ${decadeOf(m)}`,
      })),
    ).sort((x, y) => Number(y.value) - Number(x.value)),
    stage: uniq(
      ms.map((m) => ({ value: stageKey(m), label: stageKey(m) })),
    ).sort(byLabel),
    stadium: uniq(
      ms.map((m) => ({
        value: m.stadium?.id ?? '',
        label: m.stadium?.name_ar ?? '',
      })),
    ).sort(byLabel),
    country: uniq(
      ms.map((m) => ({
        value: m.stadium?.country_code ?? '',
        label: m.stadium?.country?.name_ar ?? m.stadium?.country_code ?? '',
      })),
    ).sort(byLabel),
    coach: uniq(coaches).sort(byLabel),
    ref: uniq(
      d.officials.map((o) => ({
        value: o.referee?.id ?? '',
        label: o.referee?.name_ar ?? '',
      })),
    ).sort(byLabel),
    player: uniq(
      [...parts.values()].map((p) => ({
        value: p.playerId,
        label: d.players.get(p.playerId)?.name_ar ?? '',
      })),
    ).sort(byLabel),
    method: uniq(
      ms.map((m) => {
        const v = methodOf(m)
        return { value: v ?? 'none', label: v ? methodLabel(v) : 'غير مسجلة' }
      }),
    ),
  }
}

// ---------------------------------------------------------------------------
// The filtered view every tab reads
// ---------------------------------------------------------------------------
export interface View {
  d: H2HData
  a: string
  b: string
  /** Filtered matches, ascending. */
  ms: HMatch[]
  /** Filtered matches with a result, ascending. */
  played: HMatch[]
  ids: Set<string>
  parts: Part[]
  goals: HGoal[]
  cards: CardRecord[]
  name: (team: string) => string
  player: (id: string | null) => HPlayer | null
}

export function makeView(
  d: H2HData,
  allParts: Map<string, Part>,
  ms: HMatch[],
): View {
  const ids = new Set(ms.map((m) => m.id))
  const names = new Map<string, string>()
  for (const m of d.matches) {
    if (m.home) names.set(m.home_team_id, m.home.name_ar)
    if (m.away) names.set(m.away_team_id, m.away.name_ar)
  }
  return {
    d,
    a: d.a,
    b: d.b,
    ms,
    played: ms.filter(isPlayed),
    ids,
    parts: [...allParts.values()].filter((p) => ids.has(p.matchId)),
    goals: d.goals.filter((g) => ids.has(g.match_id)),
    cards: d.cards.filter((c) => ids.has(c.match_id)),
    name: (t) => names.get(t) ?? '—',
    player: (id) => (id ? (d.players.get(id) ?? null) : null),
  }
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------
export interface Rec {
  n: number
  aw: number
  d: number
  bw: number
  ag: number
  bg: number
}
export const emptyRec = (): Rec => ({ n: 0, aw: 0, d: 0, bw: 0, ag: 0, bg: 0 })
/** Head-to-head record from A's side over played matches. */
export function recOf(ms: HMatch[], a: string): Rec {
  const r = emptyRec()
  for (const m of ms) {
    const res = resultFor(m, a)
    if (!res) continue
    const [ga, gb] = goalsFor(m, a)
    r.n++
    r.ag += ga
    r.bg += gb
    if (res === 'W') r.aw++
    else if (res === 'L') r.bw++
    else r.d++
  }
  return r
}

export interface RunInfo {
  len: number
  from: HMatch
  to: HMatch
}
export function bestRun(
  list: HMatch[],
  pred: (m: HMatch) => boolean,
): RunInfo | null {
  let best: RunInfo | null = null
  let start: HMatch | null = null
  let len = 0
  let prev: HMatch | null = null
  const close = () => {
    if (start && prev && (!best || len > best.len))
      best = { len, from: start, to: prev }
  }
  for (const m of list) {
    if (pred(m)) {
      if (!start) start = m
      len++
      prev = m
    } else {
      close()
      start = null
      len = 0
    }
  }
  close()
  return best
}

/** Sort key for a goal inside a match (45+2 sorts after 45, before 46). */
export const goalOrder = (g: {
  minute: number | null
  stoppage_minute: number | null
}) => (g.minute ?? 0) * 100 + (g.stoppage_minute ?? 0)

/** All goals recorded with minutes and adding up to the score. */
function timelineComplete(m: HMatch, gs: HGoal[]) {
  if (m.home_score == null || m.away_score == null) return false
  return (
    gs.length === m.home_score + m.away_score &&
    gs.every((g) => g.minute != null)
  )
}

/** End of play when known — never assumed for golden/silver goal matches. */
export function matchEnd(m: HMatch): number | null {
  if (m.ended_minute) return m.ended_minute
  const meth = methodOf(m)
  if (meth === 'golden_goal' || meth === 'silver_goal' || meth === 'penalties')
    return null
  if (meth === 'extra_time' || m.decided_by === 'extra_time') return 120
  return 90
}

const statusOk = (s: string | undefined) =>
  s === 'complete' || s === 'none_confirmed'

/** Winner of one match: score, then shootout. null for a draw / unknown. */
export function matchWinner(m: HMatch): string | null {
  if (!isPlayed(m)) return null
  if (m.home_score! > m.away_score!) return m.home_team_id
  if (m.home_score! < m.away_score!) return m.away_team_id
  if (m.home_pens != null && m.away_pens != null && m.home_pens !== m.away_pens)
    return m.home_pens > m.away_pens ? m.home_team_id : m.away_team_id
  return null
}

const groupBy = <T>(list: T[], key: (x: T) => string) => {
  const out = new Map<string, T[]>()
  for (const x of list) {
    const k = key(x)
    const arr = out.get(k)
    if (arr) arr.push(x)
    else out.set(k, [x])
  }
  return out
}

// ---------------------------------------------------------------------------
// §1.1 General record
// ---------------------------------------------------------------------------
export interface BreakRow {
  key: string
  label: string
  to?: string
  rec: Rec
}
function breakdown(
  v: View,
  key: (m: HMatch) => { key: string; label: string; to?: string } | null,
): BreakRow[] {
  const map = new Map<string, BreakRow & { list: HMatch[] }>()
  for (const m of v.ms) {
    const k = key(m)
    if (!k) continue
    const row = map.get(k.key) ?? { ...k, rec: emptyRec(), list: [] }
    row.list.push(m)
    map.set(k.key, row)
  }
  return [...map.values()].map((r) => ({
    key: r.key,
    label: r.label,
    to: r.to,
    rec: recOf(r.list, v.a),
  }))
}

export function general(v: View) {
  const { a, b, played } = v
  const rec = recOf(played, a)
  const margin = (m: HMatch, t: string) => {
    const [f, x] = goalsFor(m, t)
    return f - x
  }
  const biggestWin = (t: string) =>
    played
      .filter((m) => margin(m, t) > 0)
      .sort(
        (x, y) =>
          margin(y, t) - margin(x, t) ||
          goalsFor(y, t)[0] - goalsFor(x, t)[0] ||
          x.match_date.localeCompare(y.match_date),
      )[0] ?? null
  const total = (m: HMatch) => (m.home_score ?? 0) + (m.away_score ?? 0)
  const topScoring =
    [...played].sort(
      (x, y) => total(y) - total(x) || x.match_date.localeCompare(y.match_date),
    )[0] ?? null
  const streaks = (t: string) => ({
    wins: bestRun(played, (m) => resultFor(m, t) === 'W'),
    unbeaten: bestRun(played, (m) => resultFor(m, t) !== 'L'),
    scoring: bestRun(played, (m) => goalsFor(m, t)[0] > 0),
    clean: bestRun(played, (m) => goalsFor(m, t)[1] === 0),
  })
  const count = (p: (m: HMatch) => boolean) => played.filter(p)
  const last = (n: number) => {
    const list = played.slice(-n).reverse()
    return { list, rec: recOf(list, a) }
  }
  return {
    rec,
    first: v.ms[0] ?? null,
    last: v.ms[v.ms.length - 1] ?? null,
    avgGoals: rec.n ? (rec.ag + rec.bg) / rec.n : null,
    biggestWin: { a: biggestWin(a), b: biggestWin(b) },
    topScoring,
    streaks: {
      a: streaks(a),
      b: streaks(b),
      draws: bestRun(played, (m) => resultFor(m, a) === 'D'),
    },
    goalless: count((m) => total(m) === 0),
    btts: count((m) => (m.home_score ?? 0) > 0 && (m.away_score ?? 0) > 0),
    pens: v.ms.filter((m) => methodOf(m) === 'penalties'),
    golden: v.ms.filter((m) => methodOf(m) === 'golden_goal'),
    silver: v.ms.filter((m) => methodOf(m) === 'silver_goal'),
    awarded: v.ms.filter((m) => m.score_is_awarded || m.status === 'walkover'),
    notPlayed: v.ms.filter((m) => !isPlayed(m)),
    last5: last(5),
    last10: last(10),
    last20: last(20),
    byComp: breakdown(v, (m) => ({
      key: m.cs?.competition?.id ?? 'friendly',
      label: m.cs?.competition?.name_ar ?? 'مباريات ودية',
      to: m.cs?.competition
        ? `/competitions/${m.cs.competition.id}`
        : undefined,
    })).sort((x, y) => y.rec.n - x.rec.n),
    bySeason: breakdown(v, (m) => {
      const l = m.cs?.season?.label ?? m.season?.label
      return l ? { key: l, label: l } : { key: '—', label: 'موسم غير محدد' }
    }).sort((x, y) => y.key.localeCompare(x.key)),
    byDecade: breakdown(v, (m) => ({
      key: String(decadeOf(m)),
      label: `عقد ${decadeOf(m)}`,
    })).sort((x, y) => Number(x.key) - Number(y.key)),
    byVenue: breakdown(v, (m) => {
      const k = venueKey(m, a)
      return {
        key: k,
        label:
          k === 'neutral'
            ? 'ملعب محايد'
            : `على أرض ${v.name(k === 'a_home' ? a : b)}`,
      }
    }),
  }
}

// ---------------------------------------------------------------------------
// §1.2 Scorers
// ---------------------------------------------------------------------------
export interface ScorerRow {
  key: string
  playerId: string
  teamId: string
  apps: number
  goals: number
  pens: number
  nonPens: number
  golden: number
  silver: number
  matchesScored: number
  braces: number
  hatTricks: number
  fourPlus: number
  first: HMatch
  last: HMatch
}
export function scorers(v: View) {
  const mById = new Map(v.ms.map((m) => [m.id, m]))
  const own = v.goals.filter((g) => g.scorer_player_id && !g.is_own_goal)
  const appCount = new Map<string, number>()
  for (const p of v.parts) {
    const k = `${p.playerId}|${p.teamId}`
    appCount.set(k, (appCount.get(k) ?? 0) + 1)
  }
  const rows = new Map<string, ScorerRow & { perMatch: Map<string, number> }>()
  for (const g of own) {
    const m = mById.get(g.match_id)
    if (!m) continue
    const k = `${g.scorer_player_id}|${g.team_id}`
    const r =
      rows.get(k) ??
      ({
        key: k,
        playerId: g.scorer_player_id!,
        teamId: g.team_id,
        apps: appCount.get(k) ?? 0,
        goals: 0,
        pens: 0,
        nonPens: 0,
        golden: 0,
        silver: 0,
        matchesScored: 0,
        braces: 0,
        hatTricks: 0,
        fourPlus: 0,
        first: m,
        last: m,
        perMatch: new Map(),
      } as ScorerRow & { perMatch: Map<string, number> })
    r.goals++
    if (g.is_penalty) r.pens++
    else r.nonPens++
    if (g.decisive === 'golden') r.golden++
    if (g.decisive === 'silver') r.silver++
    if (m.match_date < r.first.match_date) r.first = m
    if (m.match_date > r.last.match_date) r.last = m
    r.perMatch.set(m.id, (r.perMatch.get(m.id) ?? 0) + 1)
    rows.set(k, r)
  }
  const list: ScorerRow[] = [...rows.values()].map(({ perMatch, ...r }) => {
    const counts = [...perMatch.values()]
    return {
      ...r,
      matchesScored: counts.length,
      braces: counts.filter((n) => n === 2).length,
      hatTricks: counts.filter((n) => n === 3).length,
      fourPlus: counts.filter((n) => n >= 4).length,
    }
  })
  list.sort(
    (x, y) =>
      y.goals - x.goals ||
      x.apps - y.apps ||
      (v.player(x.playerId)?.name_ar ?? '').localeCompare(
        v.player(y.playerId)?.name_ar ?? '',
        'ar',
      ),
  )
  const topFor = (t: string) => {
    const l = list.filter((r) => r.teamId === t)
    const best = l[0]?.goals ?? 0
    return best ? l.filter((r) => r.goals === best) : []
  }
  const byPlayer = groupBy(list, (r) => r.playerId)
  const scoredForBoth = [...byPlayer.entries()]
    .filter(([, l]) => new Set(l.map((r) => r.teamId)).size === 2)
    .map(([pid, l]) => ({ playerId: pid, rows: l }))
  const unknown = {
    a: v.goals.filter(
      (g) => !g.scorer_player_id && !g.is_own_goal && g.team_id === v.a,
    ).length,
    b: v.goals.filter(
      (g) => !g.scorer_player_id && !g.is_own_goal && g.team_id === v.b,
    ).length,
  }
  return {
    list,
    top: { a: topFor(v.a), b: topFor(v.b) },
    scoredForBoth,
    unknown,
  }
}

// ---------------------------------------------------------------------------
// §1.3 Player participations
// ---------------------------------------------------------------------------
export interface PlayerRow {
  key: string
  playerId: string
  teamId: string
  apps: number
  starts: number
  subs: number
  unknownRole: number
  minutes: number
  minutesKnownIn: number
  w: number
  d: number
  l: number
  goals: number
  yellows: number
  reds: number
  first: HMatch
  last: HMatch
}
export function playerRecords(v: View) {
  const mById = new Map(v.ms.map((m) => [m.id, m]))
  const rows = new Map<string, PlayerRow>()
  for (const p of v.parts) {
    const m = mById.get(p.matchId)!
    const k = `${p.playerId}|${p.teamId}`
    const r =
      rows.get(k) ??
      ({
        key: k,
        playerId: p.playerId,
        teamId: p.teamId,
        apps: 0,
        starts: 0,
        subs: 0,
        unknownRole: 0,
        minutes: 0,
        minutesKnownIn: 0,
        w: 0,
        d: 0,
        l: 0,
        goals: 0,
        yellows: 0,
        reds: 0,
        first: m,
        last: m,
      } as PlayerRow)
    r.apps++
    if (p.role === 'starter') r.starts++
    else if (p.role === 'substitute') r.subs++
    else r.unknownRole++
    if (p.app?.minutes_played != null) {
      r.minutes += p.app.minutes_played
      r.minutesKnownIn++
    }
    const res = resultFor(m, p.teamId)
    if (res === 'W') r.w++
    else if (res === 'D') r.d++
    else if (res === 'L') r.l++
    if (m.match_date < r.first.match_date) r.first = m
    if (m.match_date > r.last.match_date) r.last = m
    rows.set(k, r)
  }
  for (const g of v.goals)
    if (g.scorer_player_id && !g.is_own_goal) {
      const r = rows.get(`${g.scorer_player_id}|${g.team_id}`)
      if (r) r.goals++
    }
  // Cards count for the player even when he has no participation (bench).
  for (const c of v.cards) {
    if (!c.player_id || !c.team_id || !isPlayerCard(c)) continue
    const r = rows.get(`${c.player_id}|${c.team_id}`)
    if (!r) continue
    if (isYellow(c)) r.yellows++
    if (isSendingOff(c)) r.reds++
  }
  const list = [...rows.values()].sort(
    (x, y) =>
      y.apps - x.apps ||
      y.starts - x.starts ||
      (v.player(x.playerId)?.name_ar ?? '').localeCompare(
        v.player(y.playerId)?.name_ar ?? '',
        'ar',
      ),
  )
  // Ages at each documented participation (date of birth only when recorded).
  const ages: {
    playerId: string
    teamId: string
    match: HMatch
    days: number
  }[] = []
  for (const p of v.parts) {
    const dob = v.player(p.playerId)?.date_of_birth
    if (!dob) continue
    const m = mById.get(p.matchId)!
    const days = Math.round(
      (new Date(`${m.match_date}T12:00:00`).getTime() -
        new Date(`${dob}T12:00:00`).getTime()) /
        86_400_000,
    )
    if (days > 0)
      ages.push({ playerId: p.playerId, teamId: p.teamId, match: m, days })
  }
  const youngestPer = new Map<string, (typeof ages)[number]>()
  const oldestPer = new Map<string, (typeof ages)[number]>()
  for (const x of ages) {
    const y = youngestPer.get(x.playerId)
    if (!y || x.days < y.days) youngestPer.set(x.playerId, x)
    const o = oldestPer.get(x.playerId)
    if (!o || x.days > o.days) oldestPer.set(x.playerId, x)
  }
  return {
    list,
    topFor: (t: string) => list.filter((r) => r.teamId === t).slice(0, 5),
    youngest: [...youngestPer.values()]
      .sort((x, y) => x.days - y.days)
      .slice(0, 5),
    oldest: [...oldestPer.values()].sort((x, y) => y.days - x.days).slice(0, 5),
  }
}

// ---------------------------------------------------------------------------
// §1.4 Stadiums
// ---------------------------------------------------------------------------
export function stadiums(v: View) {
  const known = v.ms.filter((m) => m.stadium)
  const groups = groupBy(known, (m) => m.stadium!.id)
  const own = v.goals.filter((g) => g.scorer_player_id && !g.is_own_goal)
  return {
    knownCount: known.length,
    unknownCount: v.ms.length - known.length,
    list: [...groups.values()]
      .map((list) => {
        const s = list[0].stadium!
        const played = list.filter(isPlayed)
        const rec = recOf(played, v.a)
        const ids = new Set(list.map((m) => m.id))
        const scorerMap = new Map<
          string,
          { playerId: string; teamId: string; n: number }
        >()
        for (const g of own)
          if (ids.has(g.match_id)) {
            const k = `${g.scorer_player_id}|${g.team_id}`
            const cur = scorerMap.get(k) ?? {
              playerId: g.scorer_player_id!,
              teamId: g.team_id,
              n: 0,
            }
            cur.n++
            scorerMap.set(k, cur)
          }
        const scorersList = [...scorerMap.values()].sort((x, y) => y.n - x.n)
        const topN = scorersList[0]?.n ?? 0
        const margin = (m: HMatch) =>
          Math.abs((m.home_score ?? 0) - (m.away_score ?? 0))
        const total = (m: HMatch) => (m.home_score ?? 0) + (m.away_score ?? 0)
        const withAtt = list.filter((m) => m.attendance != null)
        return {
          stadium: s,
          matches: list.length,
          rec,
          goals: rec.ag + rec.bg,
          avg: rec.n ? (rec.ag + rec.bg) / rec.n : null,
          first: list[0],
          last: list[list.length - 1],
          biggest:
            [...played].sort(
              (x, y) => margin(y) - margin(x) || total(y) - total(x),
            )[0] ?? null,
          topScorers: topN ? scorersList.filter((x) => x.n === topN) : [],
          topAttendance:
            withAtt.sort(
              (x, y) => (y.attendance ?? 0) - (x.attendance ?? 0),
            )[0] ?? null,
          share: known.length ? list.length / known.length : 0,
        }
      })
      .sort((x, y) => y.matches - x.matches),
  }
}

// ---------------------------------------------------------------------------
// §1.5 Coaches
// ---------------------------------------------------------------------------
export interface CoachRow {
  key: string
  coachId: string
  name: string
  photo: string | null
  teamId: string | null // null = total over both teams
  n: number
  w: number
  d: number
  l: number
  gf: number
  ga: number
  first: HMatch
  last: HMatch
  bestWin: HMatch | null
  worstLoss: HMatch | null
}
export function coaches(v: View) {
  const rows = new Map<string, CoachRow & { list: HMatch[] }>()
  const add = (
    k: string,
    coachId: string,
    name: string,
    photo: string | null,
    team: string | null,
    m: HMatch,
  ) => {
    const r =
      rows.get(k) ??
      ({
        key: k,
        coachId,
        name,
        photo,
        teamId: team,
        n: 0,
        w: 0,
        d: 0,
        l: 0,
        gf: 0,
        ga: 0,
        first: m,
        last: m,
        bestWin: null,
        worstLoss: null,
        list: [],
      } as CoachRow & { list: HMatch[] })
    r.list.push(m)
    rows.set(k, r)
  }
  for (const m of v.ms)
    for (const [cid, coach, team] of [
      [m.home_coach_id, m.home_coach, m.home_team_id],
      [m.away_coach_id, m.away_coach, m.away_team_id],
    ] as const)
      if (cid && coach)
        add(`${cid}|${team}`, cid, coach.name_ar, coach.photo_url, team, m)
  const fill = (
    r: CoachRow & { list: HMatch[] },
    teamOf: (m: HMatch) => string,
  ) => {
    r.list.sort(byDateAsc)
    r.first = r.list[0]
    r.last = r.list[r.list.length - 1]
    let bw = -1
    let wl = -1
    for (const m of r.list) {
      const t = teamOf(m)
      const res = resultFor(m, t)
      if (!res) continue
      const [f, x] = goalsFor(m, t)
      r.n++
      r.gf += f
      r.ga += x
      if (res === 'W') {
        r.w++
        if (f - x > bw) {
          bw = f - x
          r.bestWin = m
        }
      } else if (res === 'L') {
        r.l++
        if (x - f > wl) {
          wl = x - f
          r.worstLoss = m
        }
      } else r.d++
    }
  }
  for (const r of rows.values()) fill(r, () => r.teamId!)
  const perTeam = [...rows.values()]
  // A coach who led both sides gets a total row too.
  const byCoach = groupBy(perTeam, (r) => r.coachId)
  const totals: CoachRow[] = []
  for (const [cid, list] of byCoach)
    if (list.length > 1) {
      const t = {
        ...list[0],
        key: `${cid}|total`,
        teamId: null,
        n: 0,
        w: 0,
        d: 0,
        l: 0,
        gf: 0,
        ga: 0,
        bestWin: null,
        worstLoss: null,
        list: list.flatMap((r) => r.list),
      }
      const teamIn = new Map(
        list.flatMap((r) => r.list.map((m) => [m.id, r.teamId!] as const)),
      )
      fill(t, (m) => teamIn.get(m.id)!)
      totals.push(t)
    }
  const strip = ({ list: _l, ...r }: CoachRow & { list: HMatch[] }) => r
  // Coach vs coach duels (from A's coach's side).
  const duels = new Map<
    string,
    { aCoach: string; bCoach: string; list: HMatch[] }
  >()
  for (const m of v.ms) {
    const ac = m.home_team_id === v.a ? m.home_coach : m.away_coach
    const bc = m.home_team_id === v.a ? m.away_coach : m.home_coach
    if (!ac || !bc) continue
    const k = `${ac.id}|${bc.id}`
    const cur = duels.get(k) ?? {
      aCoach: ac.name_ar,
      bCoach: bc.name_ar,
      list: [],
    }
    cur.list.push(m)
    duels.set(k, cur)
  }
  return {
    perTeam: perTeam.map(strip).sort((x, y) => y.n - x.n || y.w - x.w),
    totals: totals.map((t) => strip(t as CoachRow & { list: HMatch[] })),
    duels: [...duels.entries()]
      .map(([key, x]) => ({ key, ...x, rec: recOf(x.list, v.a) }))
      .sort((x, y) => y.list.length - x.list.length),
    unknown: v.ms.filter((m) => !m.home_coach_id || !m.away_coach_id).length,
  }
}

// ---------------------------------------------------------------------------
// §1.6 Referees
// ---------------------------------------------------------------------------
export const isFinal = (m: HMatch) => parseStage(m.stage).ko === 'النهائي'

export function referees(v: View) {
  const offs = v.d.officials.filter((o) => v.ids.has(o.match_id) && o.referee)
  const mById = new Map(v.ms.map((m) => [m.id, m]))
  const groups = groupBy(offs, (o) => o.referee!.id)
  const penAwarded = (mid: string) =>
    v.goals.filter((g) => g.match_id === mid && g.is_penalty).length +
    v.d.missed.filter((p) => p.match_id === mid).length
  const list = [...groups.values()].map((os) => {
    const ref = os[0].referee!
    const all = [...new Set(os.map((o) => o.match_id))]
      .map((id) => mById.get(id)!)
      .sort(byDateAsc)
    const main = os
      .filter((o) => o.role === 'referee')
      .map((o) => mById.get(o.match_id)!)
      .sort(byDateAsc)
    const mainIds = main.map((m) => m.id)
    const cardsIn = v.cards.filter((c) => mainIds.includes(c.match_id))
    let y = 0
    let r = 0
    for (const t of [v.a, v.b])
      for (const x of teamCardsByMatch(
        cardsIn,
        v.d.cardTotals.filter((t2) => mainIds.includes(t2.match_id)),
        t,
      ).values()) {
        y += x.y
        r += x.r
      }
    const roles = new Map<string, number>()
    for (const o of os) roles.set(o.role, (roles.get(o.role) ?? 0) + 1)
    return {
      ref,
      matches: all.length,
      main,
      roles: [...roles.entries()],
      rec: recOf(main, v.a),
      yellows: y,
      reds: r,
      pens: mainIds.reduce((n, id) => n + penAwarded(id), 0),
      first: all[0],
      last: all[all.length - 1],
      finals: main.filter(isFinal),
    }
  })
  list.sort((x, y) => y.matches - x.matches || y.main.length - x.main.length)
  // Older matches keep the referee as plain text only.
  const withMain = new Set(
    offs.filter((o) => o.role === 'referee').map((o) => o.match_id),
  )
  const textOnly = groupBy(
    v.ms.filter((m) => !withMain.has(m.id) && m.referee_name?.trim()),
    (m) => m.referee_name!.trim(),
  )
  return {
    list,
    textOnly: [...textOnly.entries()].map(([name, ms]) => ({ name, ms })),
    unknown: v.ms.filter((m) => !withMain.has(m.id) && !m.referee_name?.trim())
      .length,
  }
}

// ---------------------------------------------------------------------------
// §1.8 Goalkeepers
// ---------------------------------------------------------------------------
const GK_WORDS = ['gk', 'حارس', 'حارس مرمى', 'ح.م']
export function isKeeper(p: Part, pl: HPlayer | null) {
  const pos = p.app?.position?.trim().toLowerCase()
  if (pos) return GK_WORDS.some((w) => pos.includes(w))
  return pl?.position === 'GK'
}

export interface KeeperRow {
  key: string
  playerId: string
  teamId: string
  apps: number
  cleanSheets: number
  unverifiedZero: number
  conceded: number
  concededIn: number
  pensSaved: number
  bestCleanRun: number
  first: HMatch
  last: HMatch
}
export function keepers(v: View) {
  const mById = new Map(v.ms.map((m) => [m.id, m]))
  const rows = new Map<
    string,
    KeeperRow & { seq: { date: string; clean: boolean }[] }
  >()
  for (const p of v.parts) {
    const pl = v.player(p.playerId)
    if (!isKeeper(p, pl)) continue
    const m = mById.get(p.matchId)!
    const k = `${p.playerId}|${p.teamId}`
    const r =
      rows.get(k) ??
      ({
        key: k,
        playerId: p.playerId,
        teamId: p.teamId,
        apps: 0,
        cleanSheets: 0,
        unverifiedZero: 0,
        conceded: 0,
        concededIn: 0,
        pensSaved: 0,
        bestCleanRun: 0,
        first: m,
        last: m,
        seq: [],
      } as KeeperRow & { seq: { date: string; clean: boolean }[] })
    r.apps++
    if (m.match_date < r.first.match_date) r.first = m
    if (m.match_date > r.last.match_date) r.last = m
    const end = matchEnd(m)
    const app = p.app
    // Whole match verified: started, and his recorded exit is the final whistle.
    const full =
      p.role === 'starter' &&
      !!app &&
      app.minute_out != null &&
      end != null &&
      app.minute_out >= end
    const onPitchAt = (t: number | null) => {
      if (full) return true
      if (t == null || !app || app.minute_in == null || app.minute_out == null)
        return false
      return t >= app.minute_in && t <= app.minute_out
    }
    if (isPlayed(m)) {
      const against = goalsFor(m, p.teamId)[1]
      if (full) {
        r.conceded += against
        r.concededIn++
        if (against === 0) r.cleanSheets++
        r.seq.push({ date: m.match_date, clean: against === 0 })
      } else {
        if (against === 0) r.unverifiedZero++
        r.seq.push({ date: m.match_date, clean: false })
      }
    }
    for (const pen of v.d.missed)
      if (
        pen.match_id === m.id &&
        pen.team_id !== p.teamId &&
        pen.outcome === 'saved' &&
        onPitchAt(pen.minute)
      )
        r.pensSaved++
    rows.set(k, r)
  }
  return [...rows.values()]
    .map(({ seq, ...r }) => {
      let best = 0
      let cur = 0
      for (const x of seq.sort((s, t) => s.date.localeCompare(t.date))) {
        cur = x.clean ? cur + 1 : 0
        best = Math.max(best, cur)
      }
      return { ...r, bestCleanRun: best }
    })
    .sort((x, y) => y.apps - x.apps || y.cleanSheets - x.cleanSheets)
}

// ---------------------------------------------------------------------------
// §1.9 Cards and discipline
// ---------------------------------------------------------------------------
export function discipline(v: View) {
  const totals = v.d.cardTotals.filter((t) => v.ids.has(t.match_id))
  const team = (t: string) => {
    let y = 0
    let r = 0
    for (const x of teamCardsByMatch(v.cards, totals, t).values()) {
      y += x.y
      r += x.r
    }
    return { y, r }
  }
  const players = v.cards.filter((c) => isPlayerCard(c) && c.player_id)
  const rank = (pred: (c: CardRecord) => boolean) => {
    const map = new Map<
      string,
      { playerId: string; teamId: string | null; n: number }
    >()
    for (const c of players)
      if (pred(c)) {
        const k = `${c.player_id}|${c.team_id}`
        const cur = map.get(k) ?? {
          playerId: c.player_id!,
          teamId: c.team_id,
          n: 0,
        }
        cur.n++
        map.set(k, cur)
      }
    return [...map.values()].sort((x, y) => y.n - x.n)
  }
  const perMatch = v.ms
    .map((m) => {
      let y = 0
      let r = 0
      for (const t of [v.a, v.b]) {
        const x = teamCardsByMatch(v.cards, totals, t).get(m.id)
        if (x) {
          y += x.y
          r += x.r
        }
      }
      return { m, y, r }
    })
    .filter((x) => x.y + x.r > 0)
    .sort((x, y) => y.y + y.r - (x.y + x.r) || y.r - x.r)
  // Role at the time of the card: from the lineup when there is one.
  const appRole = new Map(
    v.d.apps.map((x) => [`${x.match_id}|${x.player_id}`, x] as const),
  )
  const byRole = { starter: 0, substitute: 0, bench: 0, unknown: 0 }
  for (const c of players) {
    if (c.person_role === 'bench') {
      byRole.bench++
      continue
    }
    const app = appRole.get(`${c.match_id}|${c.player_id}`)
    if (!app || app.participation === 'played_role_unknown') byRole.unknown++
    else if (app.participation === 'squad_only') byRole.bench++
    else if (
      app.participation === 'starter' ||
      (app.participation == null && app.is_starter)
    )
      byRole.starter++
    else byRole.substitute++
  }
  const complete = v.ms.filter((m) =>
    statusOk(v.d.status.get(`${m.id}|cards`)),
  ).length
  return {
    a: team(v.a),
    b: team(v.b),
    yellows: rank(isYellow),
    sendingsOff: rank(isSendingOff),
    straightReds: players.filter((c) => c.card_type === 'red').length,
    secondYellows: players.filter((c) => c.card_type === 'second_yellow')
      .length,
    unknownPlayer: v.cards.filter((c) => !c.player_id && !c.coach_id).length,
    perMatch: perMatch.slice(0, 10),
    byRole,
    staff: v.cards.filter((c) => !isPlayerCard(c)),
    complete,
    hasDocumentedTotals: totals.length > 0,
  }
}

// ---------------------------------------------------------------------------
// §1.10 Penalties (in play) and shootouts — kept apart
// ---------------------------------------------------------------------------
export function penalties(v: View) {
  const pens = v.goals.filter((g) => g.is_penalty)
  const missed = v.d.missed.filter((p) => v.ids.has(p.match_id))
  const team = (t: string) => {
    const s = pens.filter((g) => g.team_id === t).length
    const ms = missed.filter((p) => p.team_id === t)
    return {
      scored: s,
      missed: ms.length,
      saved: ms.filter((p) => p.outcome === 'saved').length,
      awarded: s + ms.length,
    }
  }
  const takers = new Map<
    string,
    { playerId: string; teamId: string; scored: number; missed: number }
  >()
  const bump = (pid: string | null, t: string, scored: boolean) => {
    if (!pid) return
    const k = `${pid}|${t}`
    const cur = takers.get(k) ?? {
      playerId: pid,
      teamId: t,
      scored: 0,
      missed: 0,
    }
    if (scored) cur.scored++
    else cur.missed++
    takers.set(k, cur)
  }
  for (const g of pens) bump(g.scorer_player_id, g.team_id, true)
  for (const p of missed) bump(p.player_id, p.team_id, false)

  const shoot = v.ms.filter((m) => m.home_pens != null && m.away_pens != null)
  const kicks = v.d.kicks.filter((k) => v.ids.has(k.match_id))
  const kickers = new Map<
    string,
    { playerId: string; teamId: string; scored: number; missed: number }
  >()
  for (const k of kicks) {
    if (!k.player_id) continue
    const key = `${k.player_id}|${k.team_id}`
    const cur = kickers.get(key) ?? {
      playerId: k.player_id,
      teamId: k.team_id,
      scored: 0,
      missed: 0,
    }
    if (k.scored) cur.scored++
    else cur.missed++
    kickers.set(key, cur)
  }
  const shootTeam = (t: string) => {
    let won = 0
    for (const m of shoot) if (matchWinner(m) === t) won++
    const ks = kicks.filter((k) => k.team_id === t)
    return {
      won,
      lost: shoot.length - won,
      kicks: ks.length,
      kicksScored: ks.filter((k) => k.scored).length,
    }
  }
  const sortT = <T extends { scored: number; missed: number }>(l: T[]) =>
    l.sort(
      (x, y) =>
        y.scored + y.missed - (x.scored + x.missed) || y.scored - x.scored,
    )
  return {
    a: team(v.a),
    b: team(v.b),
    takers: sortT([...takers.values()]),
    keeperSaves: keepers(v)
      .filter((k) => k.pensSaved > 0)
      .sort((x, y) => y.pensSaved - x.pensSaved),
    savesUnattributed: missed.filter((p) => p.outcome === 'saved').length,
    shootouts: shoot,
    shootA: shootTeam(v.a),
    shootB: shootTeam(v.b),
    kickers: sortT([...kickers.values()]),
  }
}

// ---------------------------------------------------------------------------
// §1.11 Hat-tricks and special goals
// ---------------------------------------------------------------------------
export interface GoalRef {
  goal: HGoal
  match: HMatch
}
export function specialGoals(v: View) {
  const mById = new Map(v.ms.map((m) => [m.id, m]))
  const ref = (g: HGoal): GoalRef => ({
    goal: g,
    match: mById.get(g.match_id)!,
  })
  const own = v.goals.filter((g) => g.scorer_player_id && !g.is_own_goal)
  const perMatch = groupBy(
    own,
    (g) => `${g.match_id}|${g.scorer_player_id}|${g.team_id}`,
  )
  const multi = [...perMatch.values()]
    .filter((l) => l.length >= 3)
    .map((l) => ({
      n: l.length,
      playerId: l[0].scorer_player_id!,
      teamId: l[0].team_id,
      match: mById.get(l[0].match_id)!,
    }))
    .sort(
      (x, y) =>
        y.n - x.n || x.match.match_date.localeCompare(y.match.match_date),
    )
  const isET = (g: HGoal) =>
    g.period === 'extra_time_1' ||
    g.period === 'extra_time_2' ||
    (g.minute ?? 0) > 90
  // Winning / late goals need the match's full timeline.
  const byMatch = groupBy(v.goals, (g) => g.match_id)
  const decisive: GoalRef[] = []
  const lateEqualisers: GoalRef[] = []
  for (const m of v.ms) {
    const gs = (byMatch.get(m.id) ?? [])
      .slice()
      .sort((x, y) => goalOrder(x) - goalOrder(y))
    if (!isPlayed(m) || !timelineComplete(m, gs)) continue
    const w =
      m.home_score! > m.away_score!
        ? m.home_team_id
        : m.home_score! < m.away_score!
          ? m.away_team_id
          : null
    if (w) {
      const loserGoals = Math.min(m.home_score!, m.away_score!)
      const wg = gs.filter((g) => g.team_id === w)
      decisive.push(ref(wg[loserGoals]))
    }
    let h = 0
    let aw = 0
    for (const g of gs) {
      const before = g.team_id === m.home_team_id ? h < aw : aw < h
      if (g.team_id === m.home_team_id) h++
      else aw++
      if (before && h === aw && (g.minute ?? 0) >= 80)
        lateEqualisers.push(ref(g))
    }
  }
  const fastest = v.goals
    .filter((g) => g.minute != null)
    .sort((x, y) => goalOrder(x) - goalOrder(y))
    .slice(0, 5)
    .map(ref)
  const dated = (l: GoalRef[]) =>
    l.sort((x, y) => x.match.match_date.localeCompare(y.match.match_date))
  return {
    hatTricks: multi.filter((x) => x.n === 3),
    fourPlus: multi.filter((x) => x.n >= 4),
    fastest,
    stoppage: dated(v.goals.filter((g) => g.stoppage_minute != null).map(ref)),
    extraTime: dated(v.goals.filter(isET).map(ref)),
    golden: dated(v.goals.filter((g) => g.decisive === 'golden').map(ref)),
    silver: dated(v.goals.filter((g) => g.decisive === 'silver').map(ref)),
    ownGoals: dated(v.goals.filter((g) => g.is_own_goal).map(ref)),
    decisive: dated(decisive),
    lateWinners: dated(decisive.filter((x) => (x.goal.minute ?? 0) >= 80)),
    lateEqualisers: dated(lateEqualisers),
  }
}

// ---------------------------------------------------------------------------
// §1.12 Finals and deciding matches
// ---------------------------------------------------------------------------
export const DECIDER_GROUPS = [
  { id: 'final', label: 'النهائيات' },
  { id: 'semi', label: 'نصف النهائي' },
  { id: 'quarter', label: 'ربع النهائي' },
  { id: 'super', label: 'مباريات السوبر' },
  { id: 'title', label: 'تحديد البطل والمباريات الفاصلة' },
  { id: 'promo', label: 'الصعود والهبوط' },
  { id: 'pens', label: 'حُسمت بركلات الترجيح' },
  { id: 'golden', label: 'حُسمت بالهدف الذهبي' },
  { id: 'silver', label: 'حُسمت بالهدف الفضي' },
] as const

export function deciders(v: View) {
  const groups = new Map<string, HMatch[]>(
    DECIDER_GROUPS.map((g) => [g.id, []]),
  )
  for (const m of v.ms) {
    const p = parseStage(m.stage)
    const raw = m.stage ?? ''
    if (p.ko === 'النهائي') groups.get('final')!.push(m)
    if (p.ko === 'نصف النهائي') groups.get('semi')!.push(m)
    if (p.ko === 'ربع النهائي') groups.get('quarter')!.push(m)
    if (m.cs?.competition?.competition_type === 'super_cup')
      groups.get('super')!.push(m)
    if (/فاصل|تحديد البطل|ملحق/.test(raw) || methodOf(m) === 'replay')
      groups.get('title')!.push(m)
    if (/صعود|هبوط/.test(raw)) groups.get('promo')!.push(m)
    const meth = methodOf(m)
    if (meth === 'penalties') groups.get('pens')!.push(m)
    if (meth === 'golden_goal') groups.get('golden')!.push(m)
    if (meth === 'silver_goal') groups.get('silver')!.push(m)
  }
  // Who lifted the trophy / went through. Never guessed from a first leg.
  // Two legs recorded but not linked as a tie: decide on the aggregate of the
  // recorded scores; level → the second leg's recorded shootout; else unknown
  // (away goals or other rules are not assumed).
  const aggregateWinner = (second: HMatch): string | null => {
    const p = parseStage(second.stage)
    const first = v.d.matches.find(
      (x) =>
        x.id !== second.id &&
        !!second.cs?.id &&
        x.cs?.id === second.cs.id &&
        parseStage(x.stage).ko === p.ko &&
        parseStage(x.stage).leg === 'ذهاب',
    )
    if (!first || !isPlayed(first) || !isPlayed(second)) return null
    const goals = (t: string) => goalsFor(first, t)[0] + goalsFor(second, t)[0]
    const [x, y] = [second.home_team_id, second.away_team_id]
    if (goals(x) !== goals(y)) return goals(x) > goals(y) ? x : y
    return matchWinner(second)
  }
  const outcome = (m: HMatch): { team: string | null; label: string } => {
    const p = parseStage(m.stage)
    if (m.tie_id && m.tie?.aggregate_winner_team_id)
      return { team: m.tie.aggregate_winner_team_id, label: 'المتأهل / الفائز' }
    if (p.leg === 'ذهاب') return { team: null, label: '' }
    if (p.ko === 'النهائي' && m.champ?.champion_team_id) {
      const c = m.champ.champion_team_id
      if (c === v.a || c === v.b) return { team: c, label: 'المتوّج' }
    }
    if (p.leg === 'إياب') {
      const agg = aggregateWinner(m)
      return agg
        ? {
            team: agg,
            label:
              p.ko === 'النهائي' ? 'المتوّج (بالمجموع)' : 'المتأهل (بالمجموع)',
          }
        : { team: null, label: '' }
    }
    const w = matchWinner(m)
    return w
      ? { team: w, label: p.ko === 'النهائي' ? 'المتوّج' : 'الفائز' }
      : { team: null, label: '' }
  }
  const titles = { a: 0, b: 0 }
  for (const m of groups.get('final')!) {
    const o = outcome(m)
    if (!o.label.startsWith('المتوّج')) continue
    if (o.team === v.a) titles.a++
    if (o.team === v.b) titles.b++
  }
  return {
    groups: DECIDER_GROUPS.map((g) => ({ ...g, list: groups.get(g.id)! })),
    outcome,
    titles,
  }
}

// ---------------------------------------------------------------------------
// Data completeness for the scope shown (brief §32 "نطاق البيانات")
// ---------------------------------------------------------------------------
export function coverage(v: View) {
  const lineup = v.ms.filter((m) =>
    v.d.apps.some(
      (x) => x.match_id === m.id && x.participation !== 'squad_only',
    ),
  ).length
  const scoreGoals = v.played.reduce(
    (n, m) => n + (m.home_score ?? 0) + (m.away_score ?? 0),
    0,
  )
  return {
    matches: v.ms.length,
    played: v.played.length,
    withLineup: lineup,
    goalsInScores: scoreGoals,
    goalsRecorded: v.goals.length,
    withStadium: v.ms.filter((m) => m.stadium_id).length,
    withReferee: v.ms.filter(
      (m) =>
        v.d.officials.some(
          (o) => o.match_id === m.id && o.role === 'referee',
        ) || !!m.referee_name?.trim(),
    ).length,
  }
}
