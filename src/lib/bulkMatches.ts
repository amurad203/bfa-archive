// Bulk match entry (Phase 2 brief §1.1, §1.8): shared details set once, a
// row per match, any shared detail overridable for one row. Pure rules here,
// so they can be tested; saving lives in the page.
import { buildStage, emptyStage, type StageParts } from './stage'

export interface Shared {
  competitionId: string | null
  seasonId: string
  stage: StageParts
  date: string
  stadiumId: string | null
  neutral: boolean
  refereeId: string | null
  status: string
  sourceId: string
}
export const emptyShared = (): Shared => ({
  competitionId: null,
  seasonId: '',
  stage: emptyStage(),
  date: '',
  stadiumId: null,
  neutral: false,
  refereeId: null,
  status: 'played',
  sourceId: '',
})

/** Shared details a single row can change without touching the others. */
export interface Override {
  date?: string
  stadiumId?: string | null
  stage?: StageParts
  status?: string
  /** From the grid, where each row can name its own competition etc. */
  competitionId?: string | null
  seasonId?: string
  sourceId?: string
}

export interface BulkRow {
  key: string
  /** Generated before saving, so a retried save cannot create a copy. */
  id: string
  home: string | null
  away: string | null
  hs: string
  as: string
  override: Override
  notes: string
  /** Saved: the match exists. */
  saved: boolean
  error: string | null
  /** Ids of existing matches with the same teams on the same day. */
  duplicates: string[]
  /** The editor confirmed it is a different match (e.g. a replay that day). */
  allowDuplicate: boolean
}

let seq = 0
export const newRow = (id: string): BulkRow => ({
  key: `r${Date.now()}-${++seq}`,
  id,
  home: null,
  away: null,
  hs: '',
  as: '',
  override: {},
  notes: '',
  saved: false,
  error: null,
  duplicates: [],
  allowDuplicate: false,
})

export interface Effective {
  date: string
  stadiumId: string | null
  stage: string | null
  status: string
  competitionId: string | null
  seasonId: string
  sourceId: string
}
export function effective(row: BulkRow, s: Shared): Effective {
  const o = row.override
  return {
    date: o.date ?? s.date,
    stadiumId: o.stadiumId !== undefined ? o.stadiumId : s.stadiumId,
    stage: buildStage(o.stage ?? s.stage) || null,
    status: o.status ?? s.status,
    competitionId:
      o.competitionId !== undefined ? o.competitionId : s.competitionId,
    seasonId: o.seasonId ?? s.seasonId,
    sourceId: o.sourceId ?? s.sourceId,
  }
}

const validDay = (d: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false
  const t = new Date(`${d}T12:00:00Z`)
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d
}
const score = (s: string) => (s.trim() === '' ? null : Number(s))

/** Problems that stop a row from saving, and notes that only warn. */
export function checkRow(row: BulkRow, e: Effective) {
  const errors: string[] = []
  const warnings: string[] = []
  if (!row.home || !row.away) errors.push('اختر الفريقين')
  else if (row.home === row.away) errors.push('الفريق نفسه في الطرفين')
  // Until undated matches are supported (Batch 1, step F) a date is needed.
  if (!e.date) errors.push('التاريخ مطلوب')
  else if (!validDay(e.date)) errors.push('تاريخ غير صحيح')
  for (const v of [row.hs, row.as])
    if (v.trim() !== '' && !/^\d{1,2}$/.test(v.trim()))
      errors.push('النتيجة يجب أن تكون رقمًا')
  const [h, a] = [score(row.hs), score(row.as)]
  if ((h == null) !== (a == null)) errors.push('أدخل نتيجة الفريقين أو اتركهما')
  // Same rule as the single match form: a played match needs its score.
  // When the score is not known, record the match with another status.
  if (e.status === 'played' && h == null && a == null)
    errors.push('النتيجة مطلوبة لمباراة أُقيمت — أو غيّر حالتها')
  if (e.status !== 'played' && e.status !== 'walkover' && h != null)
    warnings.push('نتيجة لمباراة لم تُقم')
  return { errors, warnings }
}

/** Same day and same two teams, in either order. */
export const pairKey = (date: string, a: string | null, b: string | null) =>
  `${date}|${[a ?? '', b ?? ''].sort().join('|')}`

/** Rows of the batch that repeat an earlier row of the same batch. */
export function repeatsInBatch(rows: BulkRow[], s: Shared): Set<string> {
  const seen = new Set<string>()
  const out = new Set<string>()
  for (const r of rows) {
    if (!r.home || !r.away) continue
    const k = pairKey(effective(r, s).date, r.home, r.away)
    if (seen.has(k)) out.add(r.key)
    seen.add(k)
  }
  return out
}

/** The match row to write for one bulk row. */
export function matchRecord(
  row: BulkRow,
  s: Shared,
  competitionSeasonId: string | null,
  userId: string | null,
) {
  const e = effective(row, s)
  return {
    id: row.id,
    season_id: e.seasonId || null,
    competition_season_id: competitionSeasonId,
    stage: e.stage,
    match_date: e.date,
    home_team_id: row.home,
    away_team_id: row.away,
    home_score: score(row.hs),
    away_score: score(row.as),
    stadium_id: e.stadiumId,
    is_neutral_venue: s.neutral,
    status: e.status,
    verification_status: 'under_review',
    notes: row.notes.trim() || null,
    created_by: userId,
  }
}
