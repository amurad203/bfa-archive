// Archive completeness (admin brief §26). Each data type is measured on its
// own — goals can be complete while the lineup is missing — as "matches where
// it is documented" against "matches where it is expected".
import { isPlayed } from './stats'
import type { HMatch } from './h2h'
import type { Archive } from './archive'

export const TYPES = [
  { id: 'result', label: 'النتائج' },
  { id: 'scorers', label: 'الهدافون' },
  { id: 'goal_minutes', label: 'دقائق الأهداف' },
  { id: 'lineup', label: 'التشكيلات' },
  { id: 'captains', label: 'قادة الفرق' },
  { id: 'coaches', label: 'المدربون' },
  { id: 'referee', label: 'الحكام' },
  { id: 'stadium', label: 'الملاعب' },
  { id: 'cards', label: 'الإنذارات والطرد' },
  { id: 'subs', label: 'التبديلات' },
  { id: 'attendance', label: 'الحضور' },
  { id: 'sources', label: 'المصادر' },
  { id: 'method', label: 'طريقة الحسم' },
] as const
export type TypeId = (typeof TYPES)[number]['id']
/** 2 = documented, 1 = partly, 0 = missing, null = not expected. */
export type Level = 0 | 1 | 2 | null

const ok = (s: string | undefined) => s === 'complete' || s === 'none_confirmed'

export function matchLevels(a: Archive, sourced: Set<string>) {
  const byMatch = <T extends { match_id: string }>(rows: T[]) => {
    const m = new Map<string, T[]>()
    for (const r of rows) m.set(r.match_id, [...(m.get(r.match_id) ?? []), r])
    return m
  }
  const goals = byMatch(a.goals)
  const apps = byMatch(a.apps.filter((x) => x.participation !== 'squad_only'))
  const cards = byMatch(a.cards)
  const subs = byMatch(a.subs)
  const refs = new Set(
    a.officials.filter((o) => o.role === 'referee').map((o) => o.match_id),
  )
  const out = new Map<string, Record<TypeId, Level>>()
  for (const m of a.matches) {
    const st = (t: string) => a.status.get(`${m.id}|${t}`)
    const played = isPlayed(m)
    const total = played ? m.home_score! + m.away_score! : 0
    const named = (goals.get(m.id) ?? []).filter(
      (g) => g.scorer_player_id || g.is_own_goal,
    ).length
    const lineupTeams = new Set((apps.get(m.id) ?? []).map((x) => x.team_id))
      .size
    const captainTeams = new Set(
      (apps.get(m.id) ?? []).filter((x) => x.is_captain).map((x) => x.team_id),
    ).size
    const gs = goals.get(m.id) ?? []
    const timed = gs.filter((g) => g.minute != null).length
    const ko =
      ['penalties', 'extra_time'].includes(m.decided_by ?? '') ||
      (m.home_pens != null && m.away_pens != null)
    out.set(m.id, {
      result: m.status === 'scheduled' ? null : played ? 2 : 0,
      scorers: !played
        ? null
        : total === 0
          ? 2
          : named >= total
            ? 2
            : named > 0
              ? 1
              : 0,
      // Expected when goals were scored; complete when every goal of the
      // score is recorded with its minute.
      goal_minutes:
        !played || total === 0 ? null : timed >= total ? 2 : timed > 0 ? 1 : 0,
      lineup: lineupTeams === 2 ? 2 : lineupTeams === 1 ? 1 : 0,
      captains: captainTeams === 2 ? 2 : captainTeams === 1 ? 1 : 0,
      coaches:
        m.home_coach_id && m.away_coach_id
          ? 2
          : m.home_coach_id || m.away_coach_id
            ? 1
            : 0,
      referee: refs.has(m.id) || m.referee_name?.trim() ? 2 : 0,
      stadium: m.stadium_id ? 2 : 0,
      cards: ok(st('cards'))
        ? 2
        : (cards.get(m.id) ?? []).length > 0 || st('cards') === 'partial'
          ? 1
          : 0,
      subs: ok(st('substitutions'))
        ? 2
        : (subs.get(m.id) ?? []).length > 0 || st('substitutions') === 'partial'
          ? 1
          : 0,
      attendance: m.attendance != null ? 2 : 0,
      sources: sourced.has(m.id) ? 2 : 0,
      // Expected when the match needed more than regulation to settle.
      method: ko || m.decision_method ? (m.decision_method ? 2 : 0) : null,
    })
  }
  return out
}

export interface Summary {
  key: string
  label: string
  to?: string
  matches: number
  cells: Record<TypeId, { done: number; partial: number; expected: number }>
}

export function summarise(
  ms: HMatch[],
  levels: Map<string, Record<TypeId, Level>>,
  key: string,
  label: string,
  to?: string,
): Summary {
  const cells = Object.fromEntries(
    TYPES.map((t) => [t.id, { done: 0, partial: 0, expected: 0 }]),
  ) as Summary['cells']
  for (const m of ms) {
    const l = levels.get(m.id)
    if (!l) continue
    for (const t of TYPES) {
      const v = l[t.id]
      if (v == null) continue
      cells[t.id].expected++
      if (v === 2) cells[t.id].done++
      else if (v === 1) cells[t.id].partial++
    }
  }
  return { key, label, to, matches: ms.length, cells }
}

export function groupSummaries(
  a: Archive,
  levels: Map<string, Record<TypeId, Level>>,
  by: 'competition' | 'season' | 'club' | 'round',
) {
  const groups = new Map<string, { label: string; to?: string; ms: HMatch[] }>()
  const add = (k: string, label: string, to: string | undefined, m: HMatch) => {
    const g = groups.get(k) ?? { label, to, ms: [] }
    g.ms.push(m)
    groups.set(k, g)
  }
  for (const m of a.matches) {
    if (by === 'competition')
      add(
        m.cs?.competition?.id ?? 'friendly',
        m.cs?.competition?.name_ar ?? 'مباريات ودية',
        m.cs?.competition ? `/competitions/${m.cs.competition.id}` : undefined,
        m,
      )
    else if (by === 'season') {
      const s = m.cs?.season?.label ?? m.season?.label ?? 'دون موسم'
      add(s, s, undefined, m)
    } else if (by === 'round') {
      // A round: one competition edition and one stage (brief §1.7).
      const comp = m.cs?.competition?.name_ar ?? 'ودية'
      const season = m.cs?.season?.label ?? m.season?.label ?? ''
      const stage = m.stage ?? 'دون مرحلة'
      add(
        `${m.cs?.id ?? 'x'}|${stage}`,
        `${comp} ${season} — ${stage}`,
        undefined,
        m,
      )
    } else
      for (const [t, x] of [
        [m.home_team_id, m.home],
        [m.away_team_id, m.away],
      ] as const)
        add(t, x?.name_ar ?? '—', `/clubs/${t}`, m)
  }
  return [...groups.entries()]
    .map(([k, g]) => summarise(g.ms, levels, k, g.label, g.to))
    .sort((x, y) => y.matches - x.matches)
}
