// Comparison engine (admin brief §24) for clubs, national teams, goalkeepers,
// referees, seasons and competitions. Every metric comes with coverage rows
// (how much of the underlying data is documented) so comparisons stay fair.
import { goalsFor, isPlayed, resultFor } from './stats'
import { isPlayerCard, isSendingOff, isYellow } from './cards'
import {
  buildParts,
  isKeeper,
  keepers,
  makeView,
  type H2HData,
  type HMatch,
} from './h2h'
import type { Archive } from './archive'

export type CompareType =
  'clubs' | 'national' | 'keepers' | 'referees' | 'seasons' | 'competitions'
export interface CompareFilters {
  comp?: string
  season?: string
  from?: string
  to?: string
}
export interface Metric {
  label: string
  /** Lower is better. */
  low?: boolean
  /** Coverage rows are shown apart and never highlighted. */
  coverage?: boolean
  pct?: boolean
  decimals?: number
}
export interface Entity {
  id: string
  label: string
  photo?: string | null
  to?: string
  values: (number | null)[] // aligned with the metric list
}

const seasonOf = (m: HMatch) => m.cs?.season?.label ?? m.season?.label ?? null
const ratio = (n: number, d: number) => (d ? n / d : null)

export function scope(a: Archive, f: CompareFilters) {
  return a.matches.filter((m) => {
    if (f.comp && (m.cs?.competition?.id ?? 'friendly') !== f.comp) return false
    if (f.season && seasonOf(m) !== f.season) return false
    if (f.from && m.match_date < f.from) return false
    if (f.to && m.match_date > f.to) return false
    return true
  })
}

/** Share of matches whose lineup / goal scorers are documented. */
function coverageOf(a: Archive, ms: HMatch[]) {
  const ids = new Set(ms.map((m) => m.id))
  const withLineup = new Set(
    a.apps
      .filter((x) => ids.has(x.match_id) && x.participation !== 'squad_only')
      .map((x) => x.match_id),
  )
  const played = ms.filter(isPlayed)
  const goalsInScores = played.reduce(
    (n, m) => n + m.home_score! + m.away_score!,
    0,
  )
  const goalsNamed = a.goals.filter(
    (g) => ids.has(g.match_id) && (g.scorer_player_id || g.is_own_goal),
  ).length
  return {
    lineup: ratio(withLineup.size, ms.length),
    scorers: ratio(Math.min(goalsNamed, goalsInScores), goalsInScores),
  }
}

// ---------------------------------------------------------------------------
// Clubs / national teams
// ---------------------------------------------------------------------------
export const TEAM_METRICS: Metric[] = [
  { label: 'المباريات' },
  { label: 'فوز' },
  { label: 'تعادل' },
  { label: 'خسارة', low: true },
  { label: 'نسبة الفوز', pct: true },
  { label: 'أهداف له' },
  { label: 'أهداف عليه', low: true },
  { label: 'معدل التسجيل', decimals: 2 },
  { label: 'معدل الاستقبال', low: true, decimals: 2 },
  { label: 'شباك نظيفة' },
  { label: 'نسبة الشباك النظيفة', pct: true },
  { label: 'الألقاب' },
  { label: 'إنذارات للمباراة', low: true, decimals: 2 },
  { label: 'تغطية التشكيلات', pct: true, coverage: true },
  { label: 'تغطية الهدافين', pct: true, coverage: true },
]
export function teamEntity(
  a: Archive,
  teamId: string,
  f: CompareFilters,
): Entity {
  const ms = scope(a, f).filter(
    (m) => m.home_team_id === teamId || m.away_team_id === teamId,
  )
  const played = ms.filter(isPlayed)
  let w = 0
  let d = 0
  let l = 0
  let gf = 0
  let ga = 0
  let clean = 0
  for (const m of played) {
    const r = resultFor(m, teamId)
    const [x, y] = goalsFor(m, teamId)
    gf += x
    ga += y
    if (y === 0) clean++
    if (r === 'W') w++
    else if (r === 'D') d++
    else l++
  }
  const csIds = new Set(ms.map((m) => m.cs?.id).filter(Boolean))
  const titles = a.editions.filter(
    (e) =>
      e.champion_team_id === teamId &&
      (f.comp || f.season || f.from || f.to ? csIds.has(e.id) : true),
  ).length
  const ids = new Set(ms.map((m) => m.id))
  const yellows = a.cards.filter(
    (c) =>
      ids.has(c.match_id) &&
      c.team_id === teamId &&
      isPlayerCard(c) &&
      isYellow(c),
  ).length
  const cov = coverageOf(a, ms)
  const sample = a.matches.find(
    (m) => m.home_team_id === teamId || m.away_team_id === teamId,
  )
  const t = sample
    ? sample.home_team_id === teamId
      ? sample.home
      : sample.away
    : null
  const n = played.length
  return {
    id: teamId,
    label: t?.name_ar ?? '—',
    photo: t?.logo_url,
    to: `/clubs/${teamId}`,
    values: [
      n,
      w,
      d,
      l,
      ratio(w, n),
      gf,
      ga,
      ratio(gf, n),
      ratio(ga, n),
      clean,
      ratio(clean, n),
      titles,
      ratio(yellows, n),
      cov.lineup,
      cov.scorers,
    ],
  }
}

// ---------------------------------------------------------------------------
// Goalkeepers
// ---------------------------------------------------------------------------
export const KEEPER_METRICS: Metric[] = [
  { label: 'المشاركات' },
  { label: 'شباك نظيفة مؤكدة' },
  { label: 'نسبة الشباك النظيفة', pct: true },
  { label: 'أهداف مستقبلة (مباريات مؤكدة)', low: true },
  { label: 'معدل الاستقبال', low: true, decimals: 2 },
  { label: 'ركلات جزاء تصدى لها' },
  { label: 'أطول سلسلة نظيفة' },
  { label: 'مباريات كاملة مؤكدة', coverage: true },
]
export function keeperEntity(
  a: Archive,
  playerId: string,
  f: CompareFilters,
): Entity {
  const ms = scope(a, f)
  const ids = new Set(ms.map((m) => m.id))
  const parts = new Map(
    [...buildParts(a).entries()].filter(
      ([, p]) => ids.has(p.matchId) && p.playerId === playerId,
    ),
  )
  const view = makeView(
    { ...(a as unknown as H2HData), a: '', b: '' },
    parts,
    ms,
  )
  const rows = keepers(view)
  const sum = (
    k: 'apps' | 'cleanSheets' | 'conceded' | 'concededIn' | 'pensSaved',
  ) => rows.reduce((n, r) => n + r[k], 0)
  const pl = a.players.get(playerId)
  const full = sum('concededIn')
  return {
    id: playerId,
    label: pl?.name_ar ?? '—',
    photo: pl?.photo_url,
    to: `/players/${playerId}`,
    values: [
      sum('apps'),
      sum('cleanSheets'),
      ratio(sum('cleanSheets'), full),
      full ? sum('conceded') : null,
      ratio(sum('conceded'), full),
      sum('pensSaved'),
      Math.max(0, ...rows.map((r) => r.bestCleanRun)),
      full,
    ],
  }
}
/** Every player documented as a goalkeeper in at least one match. */
export function keeperOptions(a: Archive) {
  const out = new Map<string, string>()
  for (const p of buildParts(a).values()) {
    const pl = a.players.get(p.playerId)
    if (isKeeper(p, pl ?? null)) out.set(p.playerId, pl?.name_ar ?? '—')
  }
  return [...out.entries()].map(([id, label]) => ({ id, label }))
}

// ---------------------------------------------------------------------------
// Referees (as referee in charge)
// ---------------------------------------------------------------------------
export const REFEREE_METRICS: Metric[] = [
  { label: 'مباريات حكمًا للساحة' },
  { label: 'مباريات بأدوار أخرى' },
  { label: 'إنذارات' },
  { label: 'إنذارات للمباراة', decimals: 2 },
  { label: 'حالات طرد' },
  { label: 'طرد للمباراة', decimals: 2 },
  { label: 'ركلات جزاء محتسبة' },
  { label: 'جزاء للمباراة', decimals: 2 },
  { label: 'فوز صاحب الأرض', pct: true },
  { label: 'مباريات ببيانات بطاقات مكتملة', coverage: true },
]
export function refereeEntity(
  a: Archive,
  refId: string,
  f: CompareFilters,
): Entity {
  const ms = scope(a, f)
  const ids = new Set(ms.map((m) => m.id))
  const offs = a.officials.filter(
    (o) => o.referee?.id === refId && ids.has(o.match_id),
  )
  const main = new Set(
    offs.filter((o) => o.role === 'referee').map((o) => o.match_id),
  )
  const mainMs = ms.filter((m) => main.has(m.id))
  const cards = a.cards.filter((c) => main.has(c.match_id) && isPlayerCard(c))
  const y = cards.filter(isYellow).length
  const r = cards.filter(isSendingOff).length
  const pens =
    a.goals.filter((g) => main.has(g.match_id) && g.is_penalty).length +
    a.missed.filter((p) => main.has(p.match_id)).length
  const played = mainMs.filter(isPlayed)
  const homeW = played.filter(
    (m) => m.home_score! > m.away_score! && !m.is_neutral_venue,
  ).length
  const complete = mainMs.filter((m) =>
    ['complete', 'none_confirmed'].includes(
      a.status.get(`${m.id}|cards`) ?? '',
    ),
  ).length
  const ref =
    offs[0]?.referee ??
    a.officials.find((o) => o.referee?.id === refId)?.referee
  const n = main.size
  return {
    id: refId,
    label: ref?.name_ar ?? '—',
    photo: ref?.photo_url,
    to: `/referees/${refId}`,
    values: [
      n,
      new Set(offs.filter((o) => o.role !== 'referee').map((o) => o.match_id))
        .size,
      y,
      ratio(y, n),
      r,
      ratio(r, n),
      pens,
      ratio(pens, n),
      ratio(homeW, played.length),
      complete,
    ],
  }
}

// ---------------------------------------------------------------------------
// Seasons / competitions (overall character)
// ---------------------------------------------------------------------------
export const ARENA_METRICS: Metric[] = [
  { label: 'المباريات' },
  { label: 'الفرق المشاركة' },
  { label: 'الأهداف' },
  { label: 'معدل الأهداف', decimals: 2 },
  { label: 'فوز صاحب الأرض', pct: true },
  { label: 'التعادلات', pct: true },
  { label: 'مباريات دون أهداف', pct: true },
  { label: 'هاتريك' },
  { label: 'حُسمت بركلات الترجيح' },
  { label: 'إنذارات للمباراة', decimals: 2 },
  { label: 'متوسط الحضور' },
  { label: 'تغطية التشكيلات', pct: true, coverage: true },
  { label: 'تغطية الهدافين', pct: true, coverage: true },
]
function arena(a: Archive, ms: HMatch[]): (number | null)[] {
  const played = ms.filter(isPlayed)
  const n = played.length
  const goals = played.reduce((s, m) => s + m.home_score! + m.away_score!, 0)
  const teams = new Set(ms.flatMap((m) => [m.home_team_id, m.away_team_id]))
  const homeW = played.filter((m) => m.home_score! > m.away_score!).length
  const draws = played.filter((m) => m.home_score === m.away_score).length
  const nil = played.filter(
    (m) => m.home_score === 0 && m.away_score === 0,
  ).length
  const ids = new Set(ms.map((m) => m.id))
  const per = new Map<string, number>()
  for (const g of a.goals)
    if (ids.has(g.match_id) && !g.is_own_goal && g.scorer_player_id)
      per.set(
        `${g.match_id}|${g.scorer_player_id}`,
        (per.get(`${g.match_id}|${g.scorer_player_id}`) ?? 0) + 1,
      )
  const hat = [...per.values()].filter((x) => x >= 3).length
  const pens = ms.filter(
    (m) => m.home_pens != null && m.away_pens != null,
  ).length
  const yellows = a.cards.filter(
    (c) => ids.has(c.match_id) && isPlayerCard(c) && isYellow(c),
  ).length
  const att = ms.filter((m) => m.attendance != null)
  const cov = coverageOf(a, ms)
  return [
    ms.length,
    teams.size,
    goals,
    ratio(goals, n),
    ratio(homeW, n),
    ratio(draws, n),
    ratio(nil, n),
    hat,
    pens,
    ratio(yellows, n),
    att.length
      ? Math.round(att.reduce((s, m) => s + m.attendance!, 0) / att.length)
      : null,
    cov.lineup,
    cov.scorers,
  ]
}
export function seasonEntity(
  a: Archive,
  label: string,
  f: CompareFilters,
): Entity {
  return {
    id: label,
    label,
    values: arena(
      a,
      scope(a, { ...f, season: undefined }).filter(
        (m) => seasonOf(m) === label,
      ),
    ),
  }
}
export function competitionEntity(
  a: Archive,
  compId: string,
  f: CompareFilters,
): Entity {
  const ms = scope(a, { ...f, comp: undefined }).filter(
    (m) => (m.cs?.competition?.id ?? 'friendly') === compId,
  )
  const name =
    ms[0]?.cs?.competition?.name_ar ??
    a.editions.find((e) => e.competition?.id === compId)?.competition
      ?.name_ar ??
    'مباريات ودية'
  return {
    id: compId,
    label: name,
    to: compId === 'friendly' ? undefined : `/competitions/${compId}`,
    values: arena(a, ms),
  }
}
