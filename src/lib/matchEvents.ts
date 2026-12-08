// Match-event types and rules shared by the match form. Sections that do NOT
// depend on the lineup (admin brief §34–36):
// cards (incl. unknown player, coach, team totals), substitutions, how the
// match was decided, and per-type data status. Plus the minutes rule: minutes
// are recorded only where they are known, never assumed.

export type Side = 'home' | 'away'

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------
export type CardType = 'yellow' | 'second_yellow' | 'red'
export type PersonRole =
  'on_pitch' | 'bench' | 'substituted_off' | 'coach' | 'staff' | 'unknown'

export interface CardRow {
  key: string
  id?: string // match_cards.id once saved
  side: Side
  /** player | coach | unknown (no name in the source) */
  who: 'player' | 'coach' | 'unknown'
  playerId: string | null
  coachId: string | null
  cardType: CardType
  minute: string
  role: PersonRole
  reason: string
}

export interface CardTotals {
  home: { yellows: string; reds: string }
  away: { yellows: string; reds: string }
}
export const emptyTotals = (): CardTotals => ({
  home: { yellows: '', reds: '' },
  away: { yellows: '', reds: '' },
})

// ---------------------------------------------------------------------------
// Substitutions
// ---------------------------------------------------------------------------
export interface SubEvent {
  key: string
  id?: string
  side: Side
  minute: string
  outId: string | null
  inId: string | null
}

// ---------------------------------------------------------------------------
// Decision
// ---------------------------------------------------------------------------
export const DECISION_METHODS: { value: string; label: string }[] = [
  { value: 'regulation', label: 'الوقت الأصلي' },
  { value: 'extra_time', label: 'الوقت الإضافي' },
  { value: 'penalties', label: 'ركلات الترجيح' },
  { value: 'golden_goal', label: 'الهدف الذهبي' },
  { value: 'silver_goal', label: 'الهدف الفضي' },
  { value: 'away_goals', label: 'قاعدة الأهداف خارج الأرض' },
  { value: 'aggregate', label: 'مجموع مباراتي الذهاب والإياب' },
  { value: 'replay', label: 'مباراة فاصلة / إعادة' },
  { value: 'lots', label: 'القرعة' },
  { value: 'administrative', label: 'قرار إداري' },
  { value: 'awarded', label: 'نتيجة اعتبارية' },
  { value: 'other', label: 'طريقة أخرى' },
  { value: 'unknown', label: 'غير معروفة' },
]

/** The legacy decided_by value kept in sync for older pages. */
export function legacyDecidedBy(
  method: string,
  hasPens: boolean,
  extraTime: boolean,
) {
  if (method === 'penalties' || hasPens) return 'penalties'
  if (
    ['extra_time', 'golden_goal', 'silver_goal'].includes(method) ||
    extraTime
  )
    return 'extra_time'
  if (method === 'awarded') return 'walkover'
  if (method === 'regulation') return 'regulation'
  return null
}

// ---------------------------------------------------------------------------
// Data status
// ---------------------------------------------------------------------------
export const DATA_TYPES: { value: string; label: string }[] = [
  { value: 'goals', label: 'الأهداف' },
  { value: 'cards', label: 'البطاقات' },
  { value: 'substitutions', label: 'التبديلات' },
  { value: 'referees', label: 'الحكام' },
  { value: 'coaches', label: 'المدربون' },
  { value: 'attendance', label: 'الحضور الجماهيري' },
  { value: 'penalties', label: 'ركلات الجزاء' },
  { value: 'shootout', label: 'ركلات الترجيح' },
]
export const STATUS_OPTIONS = [
  { value: 'complete', label: 'مكتملة' },
  { value: 'partial', label: 'جزئية' },
  { value: 'unavailable', label: 'غير متوفرة' },
  { value: 'none_confirmed', label: 'لا توجد أحداث (مؤكد)' },
  { value: 'under_review', label: 'قيد المراجعة' },
]
export const LINEUP_STATUS_OPTIONS = [
  { value: 'complete', label: 'تشكيلة مكتملة' },
  { value: 'starters_only', label: 'الأساسيون فقط (البدلاء غير متوفرين)' },
  { value: 'partial', label: 'تشكيلة جزئية' },
  { value: 'some_names', label: 'أسماء بعض المشاركين فقط' },
  { value: 'bench_only', label: 'قائمة الاحتياط دون الأساسيين' },
  { value: 'unavailable', label: 'التشكيلة غير متوفرة' },
  { value: 'under_review', label: 'قيد المراجعة' },
]

/** Keys: a data type ("cards"), or "lineup:home" / "lineup:away". */
export type DataStatus = Record<string, string>

export function statusPayload(
  ds: DataStatus,
  homeTeamId: string,
  awayTeamId: string,
) {
  return Object.entries(ds)
    .filter(([, v]) => v)
    .map(([k, status]) => {
      if (k === 'lineup:home')
        return { data_type: 'lineup', team_id: homeTeamId, status }
      if (k === 'lineup:away')
        return { data_type: 'lineup', team_id: awayTeamId, status }
      return { data_type: k, team_id: null, status }
    })
}

// ---------------------------------------------------------------------------
// Minutes — recorded only when known (brief §32: never assumed)
// ---------------------------------------------------------------------------
export interface LineupRowLite {
  id?: string
  playerId: string | null
  isStarter: boolean
  squadOnly?: boolean
}

/**
 * Minutes for one lineup row.
 * - Came on / went off minutes come from the substitutions list; a sending-off
 *   from the cards list.
 * - Staying until the end counts only when that team's substitutions are
 *   marked complete (or confirmed none) AND the end of the match is known
 *   (actual end minute, or 90/120 when not decided by a golden/silver goal).
 * Anything else stays unknown (null), never 90 by default.
 */
export function minutesFor(
  row: LineupRowLite,
  ctx: {
    subsIn: Map<string, number | null>
    subsOut: Map<string, number | null>
    sentOff: Map<string, number | null>
    subsComplete: boolean
    matchEnd: number | null
  },
): {
  minuteIn: number | null
  minuteOut: number | null
  minutes: number | null
} {
  if (!row.playerId || row.squadOnly)
    return { minuteIn: null, minuteOut: null, minutes: null }
  const pid = row.playerId
  const minuteIn = row.isStarter ? 0 : (ctx.subsIn.get(pid) ?? null)
  const offs = [ctx.subsOut.get(pid), ctx.sentOff.get(pid)].filter(
    (v): v is number => v != null,
  )
  let minuteOut: number | null = offs.length ? Math.min(...offs) : null
  const leftEarlyUnknown =
    (ctx.subsOut.has(pid) && ctx.subsOut.get(pid) == null) ||
    (ctx.sentOff.has(pid) && ctx.sentOff.get(pid) == null)
  if (minuteOut == null && !leftEarlyUnknown && ctx.subsComplete)
    minuteOut = ctx.matchEnd
  const minutes =
    minuteIn != null && minuteOut != null
      ? Math.max(0, minuteOut - minuteIn)
      : null
  return { minuteIn, minuteOut, minutes }
}

let seq = 0
export const ekey = () => `e${++seq}`
