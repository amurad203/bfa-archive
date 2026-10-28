// FIFA ranking history for a national team.
import { supabase } from './supabase'
import { fetchAll } from './stats'

export interface Ranking {
  id: string
  team_id: string
  ranking_date: string
  world_rank: number
  points: number | null
  confederation_rank: number | null
  arab_rank: number | null
  notes: string | null
}

export async function loadRankings(teamId: string): Promise<Ranking[]> {
  const rows = await fetchAll<Ranking>(() =>
    supabase
      .from('fifa_rankings')
      .select(
        'id, team_id, ranking_date, world_rank, points, confederation_rank, arab_rank, notes',
      )
      .eq('team_id', teamId),
  )
  return rows.sort((a, b) => a.ranking_date.localeCompare(b.ranking_date))
}

/** Movement vs the previous release: positive = climbed (rank number fell). */
export function movements(rows: Ranking[]) {
  return rows.map((r, i) => ({
    r,
    change: i === 0 ? null : rows[i - 1].world_rank - r.world_rank,
  }))
}

const MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
]
export function releaseLabel(date: string): string {
  const d = new Date(`${date}T12:00:00`)
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

/**
 * Parse pasted lines: date, world rank, [points], [confed rank], [arab rank],
 * separated by commas, tabs, semicolons or spaces. `-` leaves a field empty.
 */
export function parseRankingLines(text: string): {
  rows: Omit<Ranking, 'id' | 'team_id' | 'notes'>[]
  errors: { line: number; text: string; reason: string }[]
} {
  const rows: Omit<Ranking, 'id' | 'team_id' | 'notes'>[] = []
  const errors: { line: number; text: string; reason: string }[] = []
  const num = (s: string | undefined) => {
    if (s == null || s.trim() === '' || s.trim() === '-') return null
    const n = Number(s)
    return Number.isFinite(n) ? n : NaN
  }
  text.split(/\r?\n/).forEach((raw, i) => {
    // Arabic-Indic digits (٠-٩) and the Arabic decimal mark (٫) anywhere.
    const line = raw
      .trim()
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/٫/g, '.')
    if (!line || line.startsWith('#')) return
    const parts = line.split(/[\t,;|\s]+/).filter((p) => p !== '')
    let [date] = parts
    // Accept YYYY-MM-DD, YYYY/MM/DD, DD/MM/YYYY, YYYY-MM (first of month).
    let m = /^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/.exec(date ?? '')
    if (m)
      date = `${m[1]}-${m[2].padStart(2, '0')}-${(m[3] ?? '1').padStart(2, '0')}`
    else if ((m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(date ?? '')))
      date = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
    else {
      errors.push({ line: i + 1, text: raw, reason: 'تاريخ غير صالح' })
      return
    }
    const rank = num(parts[1])
    if (
      rank == null ||
      Number.isNaN(rank) ||
      rank < 1 ||
      !Number.isInteger(rank)
    ) {
      errors.push({
        line: i + 1,
        text: raw,
        reason: 'الترتيب العالمي مطلوب (رقم صحيح)',
      })
      return
    }
    const points = num(parts[2])
    const confed = num(parts[3])
    const arab = num(parts[4])
    if ([points, confed, arab].some((v) => v != null && Number.isNaN(v))) {
      errors.push({ line: i + 1, text: raw, reason: 'قيمة غير رقمية' })
      return
    }
    rows.push({
      ranking_date: date!,
      world_rank: rank,
      points,
      confederation_rank: confed,
      arab_rank: arab,
    })
  })
  return { rows, errors }
}
