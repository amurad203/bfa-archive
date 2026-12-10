// Group tables, results matrix and missing pairings (Phase 2 brief §2.4–
// §2.7). Results come from archive matches and supplementary results alike;
// the edition's own points system and tie-break order are used — no single
// rule for every era. A result whose score is unknown never counts, and
// never shows as a 0–0 draw.

export interface GResult {
  id: string
  home: string
  away: string
  hs: number | null
  as: number | null
  status: string
  awarded?: boolean
  /** archive = a full archive match; supplementary = recorded to complete the group. */
  kind: 'archive' | 'supplementary'
  date?: string | null
  neutral?: boolean | null
}

export type Tiebreaker =
  | 'h2h_points'
  | 'h2h_goal_difference'
  | 'h2h_goals_for'
  | 'goal_difference'
  | 'goal_ratio'
  | 'goals_for'
  | 'wins'

export const TIEBREAKER_LABELS: Record<Tiebreaker, string> = {
  h2h_points: 'نقاط المواجهات المباشرة',
  h2h_goal_difference: 'فارق الأهداف في المواجهات المباشرة',
  h2h_goals_for: 'الأهداف في المواجهات المباشرة',
  goal_difference: 'فارق الأهداف',
  goal_ratio: 'نسبة الأهداف (له ÷ عليه)',
  goals_for: 'الأهداف المسجلة',
  wins: 'عدد الانتصارات',
}
/** Used when the edition's own order is not documented — and said so. */
export const DEFAULT_TIEBREAKERS: Tiebreaker[] = [
  'goal_difference',
  'goals_for',
]

export interface TableOptions {
  win: number
  draw: number
  loss: number
  /** null = the edition's order is not documented (defaults used). */
  tiebreakers: Tiebreaker[] | null
  /** Points deducted (negative) or added, per team. */
  adjustments?: Map<string, number>
}

export interface TableRow {
  team: string
  p: number
  w: number
  d: number
  l: number
  gf: number
  ga: number
  pts: number
  adj: number
  position: number
  /** Still level with another team after every documented criterion. */
  tied: boolean
}

/** Counts towards a table: a played (or walkover) result with both scores. */
export const counts = (r: GResult) =>
  (r.status === 'played' || r.status === 'walkover') &&
  r.hs != null &&
  r.as != null

function tally(teams: string[], results: GResult[], o: TableOptions) {
  const rows = new Map<string, TableRow>(
    teams.map((t) => [
      t,
      {
        team: t,
        p: 0,
        w: 0,
        d: 0,
        l: 0,
        gf: 0,
        ga: 0,
        pts: 0,
        adj: o.adjustments?.get(t) ?? 0,
        position: 0,
        tied: false,
      },
    ]),
  )
  for (const r of results) {
    if (!counts(r)) continue
    const h = rows.get(r.home)
    const a = rows.get(r.away)
    if (!h || !a) continue
    const [hs, as] = [r.hs!, r.as!]
    h.p++
    a.p++
    h.gf += hs
    h.ga += as
    a.gf += as
    a.ga += hs
    if (hs > as) {
      h.w++
      a.l++
      h.pts += o.win
      a.pts += o.loss
    } else if (hs < as) {
      a.w++
      h.l++
      a.pts += o.win
      h.pts += o.loss
    } else {
      h.d++
      a.d++
      h.pts += o.draw
      a.pts += o.draw
    }
  }
  for (const r of rows.values()) r.pts += r.adj
  return rows
}

const ratio = (r: TableRow) =>
  r.ga === 0 ? (r.gf > 0 ? Infinity : 0) : r.gf / r.ga

/** Group, results and options → the table, best first. */
export function computeTable(
  teams: string[],
  results: GResult[],
  o: TableOptions,
): TableRow[] {
  const full = tally(teams, results, o)
  const order = o.tiebreakers ?? DEFAULT_TIEBREAKERS
  // Sort one block of teams level on points, criterion by criterion.
  const settle = (block: TableRow[], criteria: Tiebreaker[]): TableRow[][] => {
    if (block.length < 2 || criteria.length === 0) return [block]
    const [c, ...rest] = criteria
    let key: (r: TableRow) => number
    if (c.startsWith('h2h_')) {
      const ids = new Set(block.map((r) => r.team))
      const mini = tally(
        [...ids],
        results.filter((r) => ids.has(r.home) && ids.has(r.away)),
        { ...o, adjustments: undefined },
      )
      key =
        c === 'h2h_points'
          ? (r) => mini.get(r.team)!.pts
          : c === 'h2h_goal_difference'
            ? (r) => mini.get(r.team)!.gf - mini.get(r.team)!.ga
            : (r) => mini.get(r.team)!.gf
    } else
      key =
        c === 'goal_difference'
          ? (r) => r.gf - r.ga
          : c === 'goal_ratio'
            ? ratio
            : c === 'goals_for'
              ? (r) => r.gf
              : (r) => r.w
    const groups = new Map<number, TableRow[]>()
    for (const r of block) {
      const k = key(r)
      groups.set(k, [...(groups.get(k) ?? []), r])
    }
    return [...groups.entries()]
      .sort((x, y) => y[0] - x[0])
      .flatMap(([, g]) => settle(g, rest))
  }
  const byPts = new Map<number, TableRow[]>()
  for (const r of full.values())
    byPts.set(r.pts, [...(byPts.get(r.pts) ?? []), r])
  const blocks = [...byPts.entries()]
    .sort((x, y) => y[0] - x[0])
    .flatMap(([, b]) => settle(b, order))
  const out: TableRow[] = []
  let pos = 1
  for (const b of blocks) {
    for (const r of b) out.push({ ...r, position: pos, tied: b.length > 1 })
    pos += b.length
  }
  return out
}

/** All results between two teams, keyed "home|away". */
export function matrix(results: GResult[]) {
  const m = new Map<string, GResult[]>()
  for (const r of results) {
    const k = `${r.home}|${r.away}`
    m.set(k, [...(m.get(k) ?? []), r])
  }
  return m
}

/** A cell of the matrix: the score, or "؟" when not known (never 0–0). */
export const cellText = (r: GResult) =>
  r.hs != null && r.as != null ? `${r.hs}–${r.as}` : '؟'

/**
 * Pairings still missing in a group: once per pair for a one-round group,
 * home and away for a two-leg group. Any recorded meeting counts, even one
 * whose score is unknown. Only a suggestion — editable before saving.
 */
export function missingPairings(
  teams: string[],
  results: GResult[],
  legs: 1 | 2,
): { home: string; away: string }[] {
  const have = new Set(results.map((r) => `${r.home}|${r.away}`))
  const out: { home: string; away: string }[] = []
  for (let i = 0; i < teams.length; i++)
    for (let j = i + 1; j < teams.length; j++) {
      const [a, b] = [teams[i], teams[j]]
      if (legs === 1) {
        if (!have.has(`${a}|${b}`) && !have.has(`${b}|${a}`))
          out.push({ home: a, away: b })
      } else {
        if (!have.has(`${a}|${b}`)) out.push({ home: a, away: b })
        if (!have.has(`${b}|${a}`)) out.push({ home: b, away: a })
      }
    }
  return out
}

/** Points system from an edition's recorded rules; 3-1-0 when not recorded. */
export function pointsOf(
  rules: {
    points_win?: number | null
    points_draw?: number | null
    points_loss?: number | null
  } | null,
) {
  const documented = rules?.points_win != null && rules?.points_draw != null
  return {
    documented,
    win: documented ? Number(rules!.points_win) : 3,
    draw: documented ? Number(rules!.points_draw) : 1,
    loss: documented ? Number(rules!.points_loss ?? 0) : 0,
  }
}
