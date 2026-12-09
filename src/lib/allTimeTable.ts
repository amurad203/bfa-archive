// All-time league table (admin brief §10). Per club and league season the
// figures come from the recorded final table when there is one (official),
// otherwise from the documented matches. Points can follow each season's own
// system (from its recorded rules) or a uniform 3-1-0; deductions recorded on
// the final table apply in both, and official points are shown alongside.
import { goalsFor, isPlayed } from './stats'
import type { Archive } from './archive'

export type PointsMode = 'original' | 'uniform'
export interface TableFilters {
  from?: string // season label
  to?: string
  tier?: string
  comp?: string
}

interface SeasonLine {
  csId: string
  season: string
  w: number
  d: number
  l: number
  gf: number
  ga: number
  adj: number
  official: number | null
  position: number | null
  fromTable: boolean
}
export interface AllTimeRow {
  teamId: string
  name: string
  logo: string | null
  seasons: number
  p: number
  w: number
  d: number
  l: number
  gf: number
  ga: number
  pts: number
  adj: number
  official: number
  officialSeasons: number
  titles: number
  best: number | null
  lines: SeasonLine[]
}

export function leagueOptions(a: Archive) {
  const leagues = a.editions.filter(
    (e) => e.competition?.competition_type === 'league',
  )
  const comps = new Map<string, string>()
  const tiers = new Set<number>()
  const seasons = new Set<string>()
  for (const e of leagues) {
    if (e.competition) comps.set(e.competition.id, e.competition.name_ar)
    if (e.competition?.tier) tiers.add(e.competition.tier)
    if (e.season) seasons.add(e.season.label)
  }
  return {
    comps: [...comps.entries()].map(([value, label]) => ({ value, label })),
    tiers: [...tiers].sort(),
    seasons: [...seasons].sort(),
  }
}

export function allTimeTable(a: Archive, mode: PointsMode, f: TableFilters) {
  const editions = a.editions.filter((e) => {
    const c = e.competition
    if (c?.competition_type !== 'league') return false
    const s = e.season?.label ?? ''
    if (f.from && s < f.from) return false
    if (f.to && s > f.to) return false
    if (f.tier && String(c.tier ?? '') !== f.tier) return false
    if (f.comp && c.id !== f.comp) return false
    return true
  })
  const rulesOf = new Map(a.rules.map((r) => [r.competition_season_id, r]))
  const rows = new Map<string, AllTimeRow>()
  let undocumented = 0
  const usedSeasons = new Set<string>()

  for (const e of editions) {
    const ms = a.matches.filter((m) => m.cs?.id === e.id && isPlayed(m))
    const table = a.standings.filter((s) => s.competition_season_id === e.id)
    // Computed lines from matches.
    const lines = new Map<
      string,
      SeasonLine & { name: string; logo: string | null }
    >()
    const line = (tid: string, name: string, logo: string | null) => {
      let l = lines.get(tid)
      if (!l) {
        l = {
          csId: e.id,
          season: e.season?.label ?? '',
          w: 0,
          d: 0,
          l: 0,
          gf: 0,
          ga: 0,
          adj: 0,
          official: null,
          position: null,
          fromTable: false,
          name,
          logo,
        }
        lines.set(tid, l)
      }
      return l
    }
    for (const m of ms)
      for (const [tid, t] of [
        [m.home_team_id, m.home],
        [m.away_team_id, m.away],
      ] as const) {
        const l = line(tid, t?.name_ar ?? '—', t?.logo_url ?? null)
        const [gf, ga] = goalsFor(m, tid)
        l.gf += gf
        l.ga += ga
        if (gf > ga) l.w++
        else if (gf === ga) l.d++
        else l.l++
      }
    // A recorded final table overrides the computed figures for that club.
    for (const s of table) {
      const l = line(
        s.team_id,
        s.team?.name_ar ?? '—',
        s.team?.logo_url ?? null,
      )
      if (s.wins != null && s.draws != null && s.losses != null) {
        l.w = s.wins
        l.d = s.draws
        l.l = s.losses
        if (s.goals_for != null) l.gf = s.goals_for
        if (s.goals_against != null) l.ga = s.goals_against
        l.fromTable = true
      }
      l.adj = s.points_adjustment ?? 0
      l.official = s.points
      l.position = s.position
    }
    if (lines.size === 0) continue
    usedSeasons.add(e.id)
    const r = rulesOf.get(e.id)
    const documented = r?.points_win != null && r?.points_draw != null
    if (mode === 'original' && !documented) undocumented++
    const [pw, pd, pl] =
      mode === 'uniform' || !documented
        ? [3, 1, 0]
        : [r!.points_win!, r!.points_draw!, r!.points_loss ?? 0]
    // Computed rank for seasons without a recorded position.
    const ranked = [...lines.entries()].sort(
      ([, x], [, y]) =>
        y.w * 3 + y.d - (x.w * 3 + x.d) ||
        y.gf - y.ga - (x.gf - x.ga) ||
        y.gf - x.gf,
    )
    ranked.forEach(([tid, l], i) => {
      const row =
        rows.get(tid) ??
        ({
          teamId: tid,
          name: l.name,
          logo: l.logo,
          seasons: 0,
          p: 0,
          w: 0,
          d: 0,
          l: 0,
          gf: 0,
          ga: 0,
          pts: 0,
          adj: 0,
          official: 0,
          officialSeasons: 0,
          titles: 0,
          best: null,
          lines: [],
        } as AllTimeRow)
      row.seasons++
      row.w += l.w
      row.d += l.d
      row.l += l.l
      row.p += l.w + l.d + l.l
      row.gf += l.gf
      row.ga += l.ga
      row.adj += l.adj
      row.pts += l.w * pw + l.d * pd + l.l * pl + l.adj
      if (l.official != null) {
        row.official += l.official
        row.officialSeasons++
      }
      if (e.champion_team_id === tid) row.titles++
      const pos = l.position ?? (ms.length > 0 ? i + 1 : null)
      if (pos != null && (row.best == null || pos < row.best)) row.best = pos
      row.lines.push({ ...l, position: pos })
      rows.set(tid, row)
    })
  }
  const list = [...rows.values()].sort(
    (x, y) =>
      y.pts - x.pts ||
      y.gf - y.ga - (x.gf - x.ga) ||
      y.gf - x.gf ||
      x.name.localeCompare(y.name, 'ar'),
  )
  return { list, seasons: usedSeasons.size, undocumented }
}
