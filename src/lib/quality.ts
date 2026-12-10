// Data quality (admin brief §27): possible errors and likely duplicates.
// A missing lineup is never an error — events stand on their own (§35).
import { BIRTH, readPartial, yearSpan } from './partialDate'
import { normalizeAr } from './normalize'
import { daysBetween, isPlayed } from './stats'
import { goalOrder, methodOf, type HMatch } from './h2h'
import type { Archive } from './archive'

export interface Issue {
  key: string
  kind: string
  severity: 'error' | 'warning'
  text: string
  match?: HMatch
  to: string
}
export const ISSUE_KINDS: Record<string, string> = {
  goals_exceed: 'أهداف مسجلة أكثر من النتيجة',
  team_goals: 'أهداف فريق لا تطابق نتيجته',
  both_lineups: 'لاعب في تشكيلتي الفريقين',
  played_no_score: 'مباراة ملعوبة دون نتيجة',
  score_not_played: 'نتيجة لمباراة غير ملعوبة',
  future_result: 'نتيجة بتاريخ مستقبلي',
  after_golden: 'أحداث بعد الهدف الذهبي',
  multi_golden: 'أكثر من هدف ذهبي',
  card_after_red: 'بطاقة بعد الطرد',
  sub_twice: 'لاعب دخل أو خرج مرتين',
  pens_no_draw: 'ركلات ترجيح دون تعادل',
  too_young: 'عمر غير منطقي عند المباراة',
}

export function findIssues(a: Archive): Issue[] {
  const out: Issue[] = []
  const today = new Date().toISOString().slice(0, 10)
  const by = <T extends { match_id: string }>(rows: T[]) => {
    const m = new Map<string, T[]>()
    for (const r of rows) m.set(r.match_id, [...(m.get(r.match_id) ?? []), r])
    return m
  }
  const goals = by(a.goals)
  const apps = by(a.apps)
  const cards = by(a.cards)
  const subs = by(a.subs)
  const push = (
    m: HMatch,
    kind: string,
    text: string,
    severity: Issue['severity'] = 'error',
  ) =>
    out.push({
      key: `${kind}-${m.id}-${out.length}`,
      kind,
      severity,
      text,
      match: m,
      to: `/admin/matches/${m.id}/edit`,
    })
  for (const m of a.matches) {
    const gs = goals.get(m.id) ?? []
    if (m.status === 'played' && (m.home_score == null || m.away_score == null))
      push(m, 'played_no_score', 'الحالة «ملعوبة» والنتيجة فارغة')
    if (
      m.status !== 'played' &&
      m.status !== 'walkover' &&
      m.home_score != null
    )
      push(m, 'score_not_played', `الحالة «${m.status}» ومعها نتيجة`, 'warning')
    if (m.match_date > today && m.home_score != null)
      push(m, 'future_result', 'نتيجة مسجلة لمباراة لم يحن موعدها')
    if (isPlayed(m)) {
      const total = m.home_score! + m.away_score!
      if (gs.length > total)
        push(
          m,
          'goals_exceed',
          `${gs.length} أهداف مسجلة والنتيجة ${m.home_score}–${m.away_score}`,
        )
      const h = gs.filter((g) => g.team_id === m.home_team_id).length
      const aw = gs.filter((g) => g.team_id === m.away_team_id).length
      if (h > m.home_score! || aw > m.away_score!)
        push(m, 'team_goals', `المسجل: ${h} للمضيف و${aw} للضيف`)
      if (
        m.home_pens != null &&
        m.home_score !== m.away_score &&
        methodOf(m) !== 'aggregate' &&
        !m.tie_id
      )
        push(
          m,
          'pens_no_draw',
          'ركلات ترجيح مسجلة والنتيجة ليست تعادلًا (إن لم تكن مباراة إياب)',
          'warning',
        )
    }
    const golden = gs.filter((g) => g.decisive === 'golden')
    if (golden.length > 1)
      push(m, 'multi_golden', `${golden.length} أهداف ذهبية في المباراة`)
    if (golden.length === 1 && golden[0].minute != null) {
      const later = gs.filter(
        (g) => g.minute != null && goalOrder(g) > goalOrder(golden[0]),
      )
      if (later.length)
        push(m, 'after_golden', `${later.length} هدف بعد الهدف الذهبي`)
    }
    const teamsOf = new Map<string, Set<string>>()
    for (const x of apps.get(m.id) ?? [])
      teamsOf.set(
        x.player_id,
        (teamsOf.get(x.player_id) ?? new Set()).add(x.team_id),
      )
    for (const [pid, s] of teamsOf)
      if (s.size > 1)
        push(
          m,
          'both_lineups',
          `${a.players.get(pid)?.name_ar ?? 'لاعب'} في تشكيلتي الفريقين`,
        )
    const cs = cards.get(m.id) ?? []
    for (const c of cs) {
      if (!c.player_id || c.minute == null) continue
      const red = cs.find(
        (x) =>
          x.player_id === c.player_id &&
          x.card_type !== 'yellow' &&
          x.minute != null &&
          x.minute < c.minute! &&
          x.id !== c.id,
      )
      if (red)
        push(
          m,
          'card_after_red',
          `${a.players.get(c.player_id)?.name_ar ?? 'لاعب'} نال بطاقة بعد طرده`,
        )
    }
    const ins = new Map<string, number>()
    const outs = new Map<string, number>()
    for (const s of subs.get(m.id) ?? []) {
      if (s.player_in_id)
        ins.set(s.player_in_id, (ins.get(s.player_in_id) ?? 0) + 1)
      if (s.player_out_id)
        outs.set(s.player_out_id, (outs.get(s.player_out_id) ?? 0) + 1)
    }
    for (const [pid, n] of [...ins, ...outs])
      if (n > 1)
        push(
          m,
          'sub_twice',
          `${a.players.get(pid)?.name_ar ?? 'لاعب'} مسجل في تبديلين`,
          'warning',
        )
  }
  // Implausible ages (under 14 or over 50 when playing).
  const mById = new Map(a.matches.map((m) => [m.id, m]))
  const seen = new Set<string>()
  for (const x of a.apps) {
    const dob = a.players.get(x.player_id)?.date_of_birth
    const m = mById.get(x.match_id)
    if (!dob || !m || seen.has(x.player_id)) continue
    const years = daysBetween(dob, m.match_date) / 365.25
    if (years < 14 || years > 50) {
      seen.add(x.player_id)
      out.push({
        key: `age-${x.player_id}`,
        kind: 'too_young',
        severity: 'warning',
        text: `${a.players.get(x.player_id)?.name_ar}: ${Math.floor(years)} سنة في ${m.match_date}`,
        match: m,
        to: `/admin/players/${x.player_id}/edit`,
      })
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Duplicates: same normalised name, or one's name among the other's spellings
// ---------------------------------------------------------------------------
export interface Person {
  id: string
  name_ar: string
  alt_names?: string[] | null
  date_of_birth?: string | null
  birth_precision?: string | null
  birth_year?: number | null
  birth_month?: number | null
  birth_year_to?: number | null
  nationality_country_code?: string | null
}

/** Recorded birth information that rules out the same person. */
function differentBirth(x: Person, y: Person) {
  const a = readPartial(x, BIRTH)
  const b = readPartial(y, BIRTH)
  if (a.precision === 'full' && b.precision === 'full') return a.date !== b.date
  // Partial dates: different people only when the possible years cannot
  // overlap (approximate years are too loose to rule anyone out).
  if (a.precision === 'approx_year' || b.precision === 'approx_year')
    return false
  const sa = yearSpan(a)
  const sb = yearSpan(b)
  return !!sa && !!sb && (sa[1] < sb[0] || sb[1] < sa[0])
}
export function duplicatePairs(people: Person[]) {
  const key = (s: string) => normalizeAr(s).replace(/\s+/g, ' ').trim()
  const byName = new Map<string, Person[]>()
  for (const p of people) {
    const names = [p.name_ar, ...(p.alt_names ?? [])].map(key)
    for (const n of new Set(names)) byName.set(n, [...(byName.get(n) ?? []), p])
  }
  const pairs = new Map<string, { a: Person; b: Person; reason: string }>()
  for (const [n, list] of byName) {
    if (list.length < 2) continue
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [x, y] = [list[i], list[j]].sort((p, q) =>
          p.id.localeCompare(q.id),
        )
        if (x.id === y.id) continue
        // Different recorded birth dates (or years) mean different people.
        if (differentBirth(x, y)) continue
        pairs.set(`${x.id}|${y.id}`, { a: x, b: y, reason: `الاسم «${n}»` })
      }
  }
  return [...pairs.values()]
}
