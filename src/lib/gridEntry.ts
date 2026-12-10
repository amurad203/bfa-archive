// Spreadsheet-style match entry (Phase 2 brief §1.4): rows of text cells,
// pasted from Excel or opened from a CSV / Excel file, matched to the
// archive's teams, competitions, seasons, stadiums and sources by name —
// including alternative and former names. Nothing is guessed: a name that
// matches nothing, or more than one record, is reported on its cell.
import { normalizeAr } from './normalize'
import { parsePartial } from './partialDate'
import { parseStage } from './stage'
import { newRow, type BulkRow, type Override } from './bulkMatches'

export const GRID_COLUMNS = [
  { key: 'date', label: 'التاريخ', width: '7.5rem' },
  { key: 'competition', label: 'البطولة', width: '9rem' },
  { key: 'season', label: 'الموسم', width: '6rem' },
  { key: 'stage', label: 'المرحلة / الجولة', width: '7rem' },
  { key: 'home', label: 'الفريق الأول', width: '9rem' },
  { key: 'hs', label: 'نتيجته', width: '3.5rem' },
  { key: 'as', label: 'نتيجة الثاني', width: '3.5rem' },
  { key: 'away', label: 'الفريق الثاني', width: '9rem' },
  { key: 'stadium', label: 'الملعب', width: '8rem' },
  { key: 'status', label: 'الحالة', width: '5.5rem' },
  { key: 'source', label: 'المصدر', width: '8rem' },
] as const
export type GridKey = (typeof GRID_COLUMNS)[number]['key']
export type GridRow = { key: string } & Record<GridKey, string>

let seq = 0
export const emptyGridRow = (): GridRow => ({
  key: `g${Date.now()}-${++seq}`,
  date: '',
  competition: '',
  season: '',
  stage: '',
  home: '',
  hs: '',
  as: '',
  away: '',
  stadium: '',
  status: '',
  source: '',
})

/** Comparable form of a name: Arabic spelling variants, spaces, punctuation. */
export const nameKey = (s: string) =>
  normalizeAr(s)
    .replace(/[«»"'()[\].,،:-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export interface NameIndex {
  find: (text: string) => { id: string } | { ambiguous: string[] } | null
}
/** Every name of every record (current, short, English, alternative, former). */
export function buildIndex(
  items: { id: string; names: (string | null | undefined)[] }[],
): NameIndex {
  const map = new Map<string, Set<string>>()
  const add = (n: string, id: string) => {
    const k = nameKey(n)
    if (!k) return
    if (!map.has(k)) map.set(k, new Set())
    map.get(k)!.add(id)
  }
  for (const it of items)
    for (const n of it.names) {
      if (!n) continue
      add(n, it.id)
      // "نادي المحرق" and "المحرق" are the same name.
      const bare = n.replace(/^\s*(نادي|نادى|فريق)\s+/, '')
      if (bare !== n) add(bare, it.id)
    }
  return {
    find(text) {
      const k = nameKey(text)
      const ids =
        map.get(k) ??
        map.get(nameKey(text.replace(/^\s*(نادي|نادى|فريق)\s+/, '')))
      if (!ids) return null
      return ids.size === 1 ? { id: [...ids][0] } : { ambiguous: [...ids] }
    },
  }
}

const STATUS_WORDS: Record<string, string> = {
  played: 'played',
  اقيمت: 'played',
  لعبت: 'played',
  scheduled: 'scheduled',
  مجدولة: 'scheduled',
  postponed: 'postponed',
  مؤجلة: 'postponed',
  cancelled: 'cancelled',
  ملغاة: 'cancelled',
  ملغية: 'cancelled',
  abandoned: 'abandoned',
  متوقفة: 'abandoned',
  walkover: 'walkover',
  'فوز اداري': 'walkover',
  انسحاب: 'walkover',
}
// Keys compared in the same normalised form as the typed text.
const STATUS_BY_KEY = new Map(
  Object.entries(STATUS_WORDS).map(([k, v]) => [nameKey(k).toLowerCase(), v]),
)
export const parseStatus = (s: string) =>
  STATUS_BY_KEY.get(nameKey(s).toLowerCase()) ?? null

/** Text pasted from Excel: tab-separated cells, one row per line. */
export function parseTsv(text: string): string[][] {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\n$/, '')
    .split('\n')
    .map((line) =>
      line.split('\t').map((c) => c.replace(/^"([\s\S]*)"$/, '$1').trim()),
    )
}

/** Fill grid rows from a block of cells, starting at a row and column. */
export function pasteInto(
  rows: GridRow[],
  block: string[][],
  startRow: number,
  startCol: number,
): GridRow[] {
  const out = rows.map((r) => ({ ...r }))
  block.forEach((cells, i) => {
    const ri = startRow + i
    while (out.length <= ri) out.push(emptyGridRow())
    cells.forEach((v, j) => {
      const col = GRID_COLUMNS[startCol + j]
      if (col) out[ri][col.key] = v
    })
  })
  return out
}

/** Map a file's header row to grid columns by label or key. */
export function headerMap(header: string[]): Map<number, GridKey> {
  const m = new Map<number, GridKey>()
  header.forEach((h, i) => {
    const k = nameKey(h)
    const col = GRID_COLUMNS.find(
      (c) => nameKey(c.label) === k || c.key === h.trim().toLowerCase(),
    )
    if (col) m.set(i, col.key)
  })
  return m
}

export interface Indexes {
  teams: NameIndex
  competitions: NameIndex
  seasons: NameIndex
  stadiums: NameIndex
  sources: NameIndex
}

/**
 * One grid row → a bulk match row, or the problems per cell. Empty cells
 * take the shared details; filled ones override them for this row.
 */
export function resolveGridRow(
  g: GridRow,
  ix: Indexes,
  newId: string,
): { row: BulkRow | null; errors: Partial<Record<GridKey, string>> } {
  const errors: Partial<Record<GridKey, string>> = {}
  const pick = (key: GridKey, index: NameIndex, what: string) => {
    const v = g[key].trim()
    if (!v) return undefined
    const r = index.find(v)
    if (!r) errors[key] = `${what} غير موجود في الأرشيف`
    else if ('ambiguous' in r)
      errors[key] =
        `الاسم يطابق ${r.ambiguous.length} سجلات — اكتب الاسم الكامل`
    else return r.id
    return undefined
  }
  const home = pick('home', ix.teams, 'الفريق')
  const away = pick('away', ix.teams, 'الفريق')
  if (!g.home.trim()) errors.home = 'مطلوب'
  if (!g.away.trim()) errors.away = 'مطلوب'
  const override: Override = {}
  const comp = pick('competition', ix.competitions, 'البطولة')
  if (comp) override.competitionId = comp
  const season = pick('season', ix.seasons, 'الموسم')
  if (season) override.seasonId = season
  const stadium = pick('stadium', ix.stadiums, 'الملعب')
  if (stadium) override.stadiumId = stadium
  const source = pick('source', ix.sources, 'المصدر')
  if (source) override.sourceId = source
  if (g.stage.trim()) override.stage = parseStage(g.stage.trim())
  if (g.status.trim()) {
    const st = parseStatus(g.status)
    if (st) override.status = st
    else errors.status = 'حالة غير معروفة'
  }
  if (g.date.trim()) {
    const d = parsePartial(g.date)
    if (d?.precision === 'full' && d.date) override.date = d.date
    else errors.date = 'تاريخ كامل مطلوب (يوم/شهر/سنة)'
  }
  // A combined "2-1" in the first score cell is split.
  let hs = g.hs.trim()
  let as = g.as.trim()
  const both = hs.match(/^(\d+)\s*[-–:]\s*(\d+)$/)
  if (both && !as) [hs, as] = [both[1], both[2]]
  if (Object.keys(errors).length) return { row: null, errors }
  return {
    row: { ...newRow(newId), home: home!, away: away!, hs, as, override },
    errors,
  }
}
