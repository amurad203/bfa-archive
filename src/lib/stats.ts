// Shared, pure stat helpers for profile / records pages. Everything is computed
// client-side from raw match rows so the numbers always reflect the archive.
import { supabase } from './supabase'

/** Columns every stats page selects for a match (embed as `match:match_id(...)`). */
export const MATCH_COLS = `id, match_date, kickoff_time, status, stage, deleted_at,
  home_team_id, away_team_id, home_score, away_score, home_pens, away_pens,
  decided_by, score_is_awarded,
  attendance, is_neutral_venue, stadium_id, home_coach_id, away_coach_id,
  home:home_team_id(id, name_ar, logo_url, team_type),
  away:away_team_id(id, name_ar, logo_url, team_type),
  season:season_id(label),
  cs:competition_season_id(id, champion_team_id, runner_up_team_id, competition:competition_id(id, name_ar, logo_url, competition_type, scope, tier), season:season_id(label))`

export interface MatchRow {
  id: string
  match_date: string
  kickoff_time?: string | null
  status: string
  stage: string | null
  deleted_at?: string | null
  home_team_id: string
  away_team_id: string
  home_score: number | null
  away_score: number | null
  home_pens: number | null
  away_pens: number | null
  decided_by?: string | null
  score_is_awarded?: boolean
  attendance: number | null
  is_neutral_venue?: boolean
  stadium_id: string | null
  home_coach_id: string | null
  away_coach_id: string | null
  home: {
    id: string
    name_ar: string
    logo_url: string | null
    team_type?: string
  } | null
  away: {
    id: string
    name_ar: string
    logo_url: string | null
    team_type?: string
  } | null
  season: { label: string } | null
  cs: {
    id: string
    champion_team_id?: string | null
    runner_up_team_id?: string | null
    competition: {
      id: string
      name_ar: string
      logo_url: string | null
      competition_type?: string
      scope?: string
      tier?: number | null
    } | null
    season: { label: string } | null
  } | null
}

export type Result = 'W' | 'D' | 'L'

export function isPlayed(m: MatchRow): boolean {
  return m.status === 'played' && m.home_score != null && m.away_score != null
}

/** Goals for / against from one team's point of view. */
export function goalsFor(m: MatchRow, teamId: string): [number, number] {
  const home = m.home_team_id === teamId
  return home
    ? [m.home_score ?? 0, m.away_score ?? 0]
    : [m.away_score ?? 0, m.home_score ?? 0]
}

/** Result for a team. A shootout counts as a draw, as in official records. */
export function resultFor(m: MatchRow, teamId: string): Result | null {
  if (!isPlayed(m)) return null
  const [gf, ga] = goalsFor(m, teamId)
  return gf > ga ? 'W' : gf < ga ? 'L' : 'D'
}

export interface TeamRecord {
  played: number
  w: number
  d: number
  l: number
  gf: number
  ga: number
}

export const emptyRecord = (): TeamRecord => ({
  played: 0,
  w: 0,
  d: 0,
  l: 0,
  gf: 0,
  ga: 0,
})

/** Aggregate W/D/L/GF/GA; `teamOf` picks the perspective team per match. */
export function recordOf(
  matches: MatchRow[],
  teamOf: (m: MatchRow) => string | null,
): TeamRecord {
  const r = emptyRecord()
  for (const m of matches) {
    const t = teamOf(m)
    if (!t) continue
    const res = resultFor(m, t)
    if (!res) continue
    const [gf, ga] = goalsFor(m, t)
    r.played++
    r.gf += gf
    r.ga += ga
    if (res === 'W') r.w++
    else if (res === 'D') r.d++
    else r.l++
  }
  return r
}

export function pct(n: number, of: number): number {
  return of ? Math.round((n / of) * 1000) / 10 : 0
}

export function signed(n: number): string {
  return n > 0 ? `+${n}` : `${n}`
}

export function byDateAsc(
  a: { match_date: string },
  b: { match_date: string },
) {
  return a.match_date.localeCompare(b.match_date)
}
export function byDateDesc(
  a: { match_date: string },
  b: { match_date: string },
) {
  return b.match_date.localeCompare(a.match_date)
}

export function daysBetween(from: string, to: string): number {
  const ms =
    new Date(`${to}T12:00:00`).getTime() -
    new Date(`${from}T12:00:00`).getTime()
  return Math.round(ms / 86_400_000)
}

function arYears(n: number): string {
  if (n === 1) return 'سنة'
  if (n === 2) return 'سنتان'
  if (n <= 10) return `${n} سنوات`
  return `${n} سنة`
}
function arDays(n: number): string {
  if (n === 1) return 'يوم واحد'
  if (n === 2) return 'يومان'
  if (n <= 10) return `${n} أيام`
  return `${n} يوم`
}
/** "3 سنوات و 205 يوم" style duration (inclusive of both end days). */
export function durationText(from: string, to: string): string {
  const days = daysBetween(from, to) + 1
  const years = Math.floor(days / 365)
  const rest = days - years * 365
  if (years === 0) return arDays(days)
  if (rest === 0) return arYears(years)
  return `${arYears(years)} و ${arDays(rest)}`
}

export function seasonLabel(m: MatchRow): string | null {
  return m.cs?.season?.label ?? m.season?.label ?? null
}

export function competitionLabel(m: MatchRow): string {
  if (!m.cs?.competition) return 'مباراة ودية'
  return `${m.cs.competition.name_ar}${m.cs.season ? ` ${m.cs.season.label}` : ''}`
}

/** Arabic first letter for A–Z grouping (hamza/madda forms fold into ا). */
export function arabicInitial(name: string): string {
  const ch = name.trim().charAt(0)
  if ('أإآٱا'.includes(ch)) return 'ا'
  if (ch === 'ة') return 'ه'
  if (ch === 'ى') return 'ي'
  return ch
}
export const ARABIC_LETTERS = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'.split('')

/**
 * PostgREST caps responses (1000 rows on Supabase). Page through a query so
 * stats never silently truncate. `build` must return a fresh builder each call.
 */
export async function fetchAll<T>(
  build: () => any,
  pageSize = 1000,
): Promise<T[]> {
  const page = async (n: number) => {
    const { data, error } = await build().range(
      n * pageSize,
      (n + 1) * pageSize - 1,
    )
    if (error) throw error
    return (data ?? []) as T[]
  }
  // First page alone (most queries fit in it); after that, pages in parallel
  // groups of four until one comes back short.
  const out = await page(0)
  if (out.length < pageSize) return out
  for (let n = 1; ; n += 4) {
    const pages = await Promise.all([n, n + 1, n + 2, n + 3].map(page))
    for (const p of pages) out.push(...p)
    if (pages.some((p) => p.length < pageSize)) return out
  }
}

/**
 * `.in()` with long id lists, chunked to keep URLs short (chunks fetched in
 * parallel). Pass 'all' to read the whole table instead — cheaper than
 * sending thousands of ids when the caller wants everything anyway.
 */
export async function fetchIn<T>(
  table: string,
  select: string,
  column: string,
  ids: string[] | 'all',
  extra?: (q: any) => any,
): Promise<T[]> {
  const query = (chunk?: string[]) => () => {
    let q = supabase.from(table).select(select)
    if (chunk) q = q.in(column, chunk)
    if (extra) q = extra(q)
    return q
  }
  if (ids === 'all') return fetchAll<T>(query())
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150))
  const out: T[] = []
  for (let i = 0; i < chunks.length; i += 4) {
    const rows = await Promise.all(
      chunks.slice(i, i + 4).map((c) => fetchAll<T>(query(c))),
    )
    for (const r of rows) out.push(...r)
  }
  return out
}

/** Matches embedded via `match:match_id(...)`, minus soft-deleted ones. */
export function liveMatch<T extends { match: MatchRow | null }>(rows: T[]) {
  return rows.filter((r) => r.match && !r.match.deleted_at)
}
