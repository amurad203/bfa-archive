// Partial and uncertain historical dates (Phase 2 brief §3, migration 0025).
// One service for reading, writing, formatting and parsing them, and for
// ages: exact only from a full date; otherwise the possible range, never a
// date completed with an invented day or month.

export type Precision =
  'full' | 'month' | 'year' | 'approx_year' | 'year_range' | 'unknown'

export interface PartialDate {
  precision: Precision | null // null = nothing entered
  date: string | null // yyyy-mm-dd, only when precision = 'full'
  year: number | null
  month: number | null
  yearTo: number | null
}

export const ALL_PRECISIONS: Precision[] = [
  'full',
  'month',
  'year',
  'approx_year',
  'year_range',
  'unknown',
]

export const PRECISION_LABELS: Record<Precision, string> = {
  full: 'تاريخ كامل',
  month: 'شهر وسنة',
  year: 'سنة فقط',
  approx_year: 'سنة تقريبية',
  year_range: 'نطاق سنوات',
  unknown: 'غير معروف',
}

export const AR_MONTHS = [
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

export const EMPTY: PartialDate = {
  precision: null,
  date: null,
  year: null,
  month: null,
  yearTo: null,
}

/** Columns of one partial date on a row, e.g. birth → date_of_birth, birth_*. */
export interface DateCols {
  date: string
  precision: string
  year: string
  month: string
  yearTo?: string
}
export const BIRTH: DateCols = {
  date: 'date_of_birth',
  precision: 'birth_precision',
  year: 'birth_year',
  month: 'birth_month',
  yearTo: 'birth_year_to',
}
export const DEATH: DateCols = {
  date: 'death_date',
  precision: 'death_precision',
  year: 'death_year',
  month: 'death_month',
}
export const periodCols = (prefix: string, dateCol: string): DateCols => ({
  date: dateCol,
  precision: `${prefix}_precision`,
  year: `${prefix}_year`,
  month: `${prefix}_month`,
})

export function readPartial(
  record: object | null | undefined,
  c: DateCols,
): PartialDate {
  if (!record) return EMPTY
  const row = record as Record<string, unknown>
  const date = (row[c.date] as string | null) ?? null
  const precision = (row[c.precision] as Precision | null) ?? null
  return {
    // Rows from before 0025: a date with no precision is a full date.
    precision: precision ?? (date ? 'full' : null),
    date: date ? date.slice(0, 10) : null,
    year: (row[c.year] as number | null) ?? null,
    month: (row[c.month] as number | null) ?? null,
    yearTo: c.yearTo ? ((row[c.yearTo] as number | null) ?? null) : null,
  }
}

/** The column values to save: only what the precision allows, rest null. */
export function writePartial(
  p: PartialDate,
  c: DateCols,
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    [c.date]: p.precision === 'full' ? p.date : null,
    [c.precision]: p.precision,
    [c.year]:
      p.precision && !['full', 'unknown'].includes(p.precision) ? p.year : null,
    [c.month]: p.precision === 'month' ? p.month : null,
  }
  if (c.yearTo) out[c.yearTo] = p.precision === 'year_range' ? p.yearTo : null
  return out
}

const validDay = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}
const okYear = (y: number | null): y is number =>
  y != null && Number.isInteger(y) && y >= 1800 && y <= 2100

/** Why this partial date cannot be saved, or null when it is valid. */
export function validatePartial(p: PartialDate): string | null {
  switch (p.precision) {
    case null:
    case 'unknown':
      return null
    case 'full':
      return p.date && validDay(p.date) ? null : 'التاريخ غير صحيح'
    case 'month':
      if (!okYear(p.year)) return 'السنة غير صحيحة'
      return p.month != null && p.month >= 1 && p.month <= 12
        ? null
        : 'اختر الشهر'
    case 'year':
    case 'approx_year':
      return okYear(p.year) ? null : 'السنة غير صحيحة'
    case 'year_range':
      if (!okYear(p.year) || !okYear(p.yearTo)) return 'سنتا النطاق مطلوبتان'
      return p.yearTo > p.year ? null : 'نهاية النطاق يجب أن تكون بعد بدايته'
  }
}

const pad = (n: number) => String(n).padStart(2, '0')
const lastDay = (y: number, m: number) =>
  new Date(Date.UTC(y, m, 0)).getUTCDate()

/** Earliest and latest possible day (yyyy-mm-dd), or null when unknown. */
export function bounds(p: PartialDate): [string, string] | null {
  switch (p.precision) {
    case 'full':
      return p.date ? [p.date, p.date] : null
    case 'month':
      return p.year && p.month
        ? [
            `${p.year}-${pad(p.month)}-01`,
            `${p.year}-${pad(p.month)}-${pad(lastDay(p.year, p.month))}`,
          ]
        : null
    case 'year':
    case 'approx_year':
      return p.year ? [`${p.year}-01-01`, `${p.year}-12-31`] : null
    case 'year_range':
      return p.year && p.yearTo
        ? [`${p.year}-01-01`, `${p.yearTo}-12-31`]
        : null
    default:
      return null
  }
}

/** Completed years between two yyyy-mm-dd days. */
export function completedYears(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number)
  const [ty, tm, td] = to.split('-').map(Number)
  let y = ty - fy
  if (tm < fm || (tm === fm && td < fd)) y--
  return y
}

/** Years, months and days between two full dates (for exact ages). */
export function ymd(from: string, to: string) {
  const [fy, fm, fd] = from.split('-').map(Number)
  const [ty, tm, td] = to.split('-').map(Number)
  let years = ty - fy
  let months = tm - fm
  let days = td - fd
  if (days < 0) {
    months--
    days += lastDay(ty, tm - 1 === 0 ? 12 : tm - 1) // days in previous month
  }
  if (months < 0) {
    years--
    months += 12
  }
  return { years, months, days }
}

export type Age =
  | {
      kind: 'exact'
      years: number
      months: number
      days: number
      /** Days since birth, for exact ordering of records. */
      totalDays: number
    }
  | {
      /** possible: from month/year/range; approx: from an approximate year. */
      kind: 'possible' | 'approx'
      min: number
      max: number
    }

/**
 * Age on a given full day. Exact only when the birth date is full; a month,
 * a year or a range gives the possible completed years; an approximate year
 * is marked approximate. Null when it cannot be worked out.
 */
export function ageAt(p: PartialDate, on: string | null): Age | null {
  if (!on || !validDay(on)) return null
  const b = bounds(p)
  if (!b) return null
  if (p.precision === 'full') {
    const { years, months, days } = ymd(b[0], on)
    const totalDays = Math.round(
      (Date.parse(`${on}T12:00:00Z`) - Date.parse(`${b[0]}T12:00:00Z`)) /
        86_400_000,
    )
    return { kind: 'exact', years, months, days, totalDays }
  }
  // Youngest possible = born on the latest possible day, and the reverse.
  const min = completedYears(b[1], on)
  const max = completedYears(b[0], on)
  return {
    kind: p.precision === 'approx_year' ? 'approx' : 'possible',
    min,
    max,
  }
}

/** "21", "21 أو 22" (two possible ages), "11–15" (a wider range). */
const ageSpan = (a: { min: number; max: number }) =>
  a.min === a.max
    ? `${a.min}`
    : a.max - a.min === 1
      ? `${a.min} أو ${a.max}`
      : `${a.min}–${a.max}`

export function formatAge(a: Age | null): string {
  if (!a) return 'غير معروف'
  if (a.kind === 'exact')
    return `${a.years} سنة${a.months || a.days ? ` و${a.months} شهر و${a.days} يوم` : ''}`
  return a.kind === 'approx'
    ? `حوالي ${ageSpan(a)} سنة (تقديري)`
    : `${ageSpan(a)} سنة (محتمل)`
}

/** Text as it should read on a page, or null when nothing is entered. */
export function formatPartial(p: PartialDate): string | null {
  switch (p.precision) {
    case 'full': {
      if (!p.date) return null
      const [y, m, d] = p.date.split('-').map(Number)
      return `${d} ${AR_MONTHS[m - 1]} ${y}`
    }
    case 'month':
      return p.month && p.year ? `${AR_MONTHS[p.month - 1]} ${p.year}` : null
    case 'year':
      return p.year ? `${p.year}` : null
    case 'approx_year':
      return p.year ? `حوالي ${p.year}` : null
    case 'year_range':
      return p.year && p.yearTo ? `بين ${p.year} و${p.yearTo}` : null
    case 'unknown':
      return 'غير معروف'
    default:
      return null
  }
}

/** Label for a birth date line: «تاريخ الميلاد» or «مواليد» for years. */
export const birthLabel = (p: PartialDate) =>
  p.precision === 'year' ||
  p.precision === 'approx_year' ||
  p.precision === 'year_range'
    ? 'مواليد'
    : 'تاريخ الميلاد'

/** Possible birth years (for searching by year and decade), or null. */
export function yearSpan(p: PartialDate): [number, number] | null {
  switch (p.precision) {
    case 'full':
      return p.date
        ? [Number(p.date.slice(0, 4)), Number(p.date.slice(0, 4))]
        : null
    case 'month':
    case 'year':
    case 'approx_year':
      return p.year ? [p.year, p.year] : null
    case 'year_range':
      return p.year && p.yearTo ? [p.year, p.yearTo] : null
    default:
      return null
  }
}

/**
 * Matches a birth-year or decade search. 'exact' when the year is certain,
 * 'uncertain' for an approximate year or a range that only overlaps.
 */
export function matchesYears(
  p: PartialDate,
  from: number,
  to: number,
): 'exact' | 'uncertain' | null {
  const s = yearSpan(p)
  if (!s || s[1] < from || s[0] > to) return null
  if (p.precision === 'approx_year') return 'uncertain'
  return s[0] >= from && s[1] <= to ? 'exact' : 'uncertain'
}

/**
 * Parse a typed or imported value: 1958-05-15, 15/05/1958, 1958-05, 05/1958,
 * 1958, ~1958 / حوالي 1958 / c. 1958, 1957-1959 / 1957–1959, «غير معروف».
 * An Excel day number is a full date. Never fills in a day or month.
 */
export function parsePartial(input: string): PartialDate | null {
  const s = input
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  if (!s) return EMPTY
  if (/^(غير معروف|unknown)$/i.test(s))
    return { ...EMPTY, precision: 'unknown' }
  let m: RegExpMatchArray | null
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)))
    return validDay(s) ? { ...EMPTY, precision: 'full', date: s } : null
  if ((m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/))) {
    const d = `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`
    return validDay(d) ? { ...EMPTY, precision: 'full', date: d } : null
  }
  if (
    (m = s.match(/^(\d{4})-(\d{1,2})$/)) ||
    (m = s.match(/^(\d{1,2})[/.](\d{4})$/))
  ) {
    const [y, mo] =
      m[1].length === 4
        ? [Number(m[1]), Number(m[2])]
        : [Number(m[2]), Number(m[1])]
    const p: PartialDate = { ...EMPTY, precision: 'month', year: y, month: mo }
    return validatePartial(p) ? null : p
  }
  if ((m = s.match(/^(\d{4})\s*[-–—]\s*(\d{4})$/))) {
    const p: PartialDate = {
      ...EMPTY,
      precision: 'year_range',
      year: Number(m[1]),
      yearTo: Number(m[2]),
    }
    return validatePartial(p) ? null : p
  }
  if ((m = s.match(/^(?:~|حوالي|حوالى|c\.?|ca\.?)\s*(\d{4})$/i))) {
    const p: PartialDate = {
      ...EMPTY,
      precision: 'approx_year',
      year: Number(m[1]),
    }
    return validatePartial(p) ? null : p
  }
  // A whole number above 2100 is an Excel day number (Excel writes dates
  // before 1928 with four digits or fewer), so it is a full date.
  if (/^\d{1,5}(?:\.\d+)?$/.test(s) && Number(s) > 2100) {
    const n = Math.floor(Number(s))
    if (n < 2_958_466) {
      const d = new Date(Date.UTC(1899, 11, 30) + n * 86_400_000)
        .toISOString()
        .slice(0, 10)
      return { ...EMPTY, precision: 'full', date: d }
    }
    return null
  }
  if ((m = s.match(/^(\d{4})$/))) {
    const p: PartialDate = { ...EMPTY, precision: 'year', year: Number(m[1]) }
    return validatePartial(p) ? null : p
  }
  return null
}

/** A short current-age text: "45", "45 أو 46", "حوالي 45". */
export function shortAge(a: Age | null): string | null {
  if (!a) return null
  if (a.kind === 'exact') return `${a.years}`
  return a.kind === 'approx' ? `حوالي ${ageSpan(a)}` : ageSpan(a)
}

/**
 * Birth (and age today, while alive) as one line for a person's page, e.g.
 * "15 مايو 1958 (66 سنة)", "1958 (66 أو 67 سنة)". Null when not entered.
 */
export function birthLine(
  row: object,
  today = new Date().toISOString().slice(0, 10),
): { label: string; text: string } | null {
  const b = readPartial(row, BIRTH)
  const text = formatPartial(b)
  if (!text) return null
  const dead = readPartial(row, DEATH).precision != null
  const age =
    dead || b.precision === 'unknown' ? null : shortAge(ageAt(b, today))
  return { label: birthLabel(b), text: age ? `${text} (${age} سنة)` : text }
}

/** Death date as it should read, or null. */
export const deathText = (row: object) => formatPartial(readPartial(row, DEATH))

// ---- Periods (transfers, coaching spells, former names) — migration 0025.
export type PeriodSide = 'start' | 'end' | 'from' | 'to'
const PERIOD_DATE_COL: Record<PeriodSide, string> = {
  start: 'start_date',
  end: 'end_date',
  from: 'from_date',
  to: 'to_date',
}
export const periodSideCols = (side: PeriodSide) =>
  periodCols(side, PERIOD_DATE_COL[side])

/** Columns to select for a period's two ends, e.g. 'start_date, start_precision, …'. */
export const periodSelect = (a: PeriodSide, b: PeriodSide) =>
  [a, b]
    .map((s) => `${PERIOD_DATE_COL[s]}, ${s}_precision, ${s}_year, ${s}_month`)
    .join(', ')

/** How one end of a period should read ("مايو 1975", "1975"), or null. */
export const periodText = (row: object, side: PeriodSide) =>
  formatPartial(readPartial(row, periodSideCols(side)))

/**
 * The widest possible day for one end of a period: the earliest possible
 * start or the latest possible end. Null when not known (open).
 */
export function periodBound(row: object, side: PeriodSide): string | null {
  const b = bounds(readPartial(row, periodSideCols(side)))
  if (!b) return null
  return side === 'start' || side === 'from' ? b[0] : b[1]
}
