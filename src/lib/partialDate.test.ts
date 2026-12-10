// Partial dates and ages (Phase 2 brief §3, acceptance tests §21.3).
import { describe, expect, it } from 'vitest'
import {
  BIRTH,
  EMPTY,
  ageAt,
  formatAge,
  formatPartial,
  matchesYears,
  parsePartial,
  readPartial,
  validatePartial,
  writePartial,
  type PartialDate,
} from './partialDate'

const full = (date: string): PartialDate => ({
  ...EMPTY,
  precision: 'full',
  date,
})
const year = (y: number): PartialDate => ({
  ...EMPTY,
  precision: 'year',
  year: y,
})

describe('display', () => {
  it('shows only what is documented', () => {
    expect(formatPartial(full('1958-05-15'))).toBe('15 مايو 1958')
    expect(
      formatPartial({ ...EMPTY, precision: 'month', year: 1958, month: 5 }),
    ).toBe('مايو 1958')
    expect(formatPartial(year(1958))).toBe('1958')
    expect(
      formatPartial({ ...EMPTY, precision: 'approx_year', year: 1958 }),
    ).toBe('حوالي 1958')
    expect(
      formatPartial({
        ...EMPTY,
        precision: 'year_range',
        year: 1957,
        yearTo: 1959,
      }),
    ).toBe('بين 1957 و1959')
    expect(formatPartial({ ...EMPTY, precision: 'unknown' })).toBe('غير معروف')
    expect(formatPartial(EMPTY)).toBeNull()
  })
})

describe('ages on the day of a match', () => {
  it('brief example: born 1958, match on 15 March 1980 → 21 or 22', () => {
    const a = ageAt(year(1958), '1980-03-15')
    expect(a).toEqual({ kind: 'possible', min: 21, max: 22 })
    expect(formatAge(a)).toBe('21 أو 22 سنة (محتمل)')
  })
  it('a full date gives an exact age in years, months and days', () => {
    const a = ageAt(full('1958-05-15'), '1980-03-15')
    expect(a?.kind).toBe('exact')
    if (a?.kind === 'exact')
      expect([a.years, a.months, a.days]).toEqual([21, 10, 0])
  })
  it('a month and year gives the range possible within that month', () => {
    // Born May 1958: on 20 May 1980 aged 21 (if born after the 20th) or 22.
    expect(
      ageAt(
        { ...EMPTY, precision: 'month', year: 1958, month: 5 },
        '1980-05-20',
      ),
    ).toEqual({ kind: 'possible', min: 21, max: 22 })
    // On 1 June 1980 every May birthday has passed: exactly 22 completed years,
    // still not an exact age.
    expect(
      ageAt(
        { ...EMPTY, precision: 'month', year: 1958, month: 5 },
        '1980-06-01',
      ),
    ).toEqual({ kind: 'possible', min: 22, max: 22 })
  })
  it('an approximate year is marked approximate', () => {
    expect(
      ageAt({ ...EMPTY, precision: 'approx_year', year: 1958 }, '1980-03-15')
        ?.kind,
    ).toBe('approx')
  })
  it('a range of years gives the full possible range', () => {
    expect(
      ageAt(
        { ...EMPTY, precision: 'year_range', year: 1957, yearTo: 1959 },
        '1980-03-15',
      ),
    ).toEqual({ kind: 'possible', min: 20, max: 23 })
    expect(
      formatAge(
        ageAt(
          { ...EMPTY, precision: 'year_range', year: 1957, yearTo: 1959 },
          '1980-03-15',
        ),
      ),
    ).toBe('20–23 سنة (محتمل)')
  })
  it('unknown birth or unknown match date gives no age', () => {
    expect(ageAt({ ...EMPTY, precision: 'unknown' }, '1980-03-15')).toBeNull()
    expect(ageAt(EMPTY, '1980-03-15')).toBeNull()
    expect(ageAt(year(1958), null)).toBeNull()
  })
})

describe('saving', () => {
  it('never stores an invented day or month', () => {
    expect(writePartial(year(1958), BIRTH)).toEqual({
      date_of_birth: null,
      birth_precision: 'year',
      birth_year: 1958,
      birth_month: null,
      birth_year_to: null,
    })
  })
  it('a full date keeps only the date column', () => {
    expect(writePartial(full('1958-05-15'), BIRTH)).toMatchObject({
      date_of_birth: '1958-05-15',
      birth_year: null,
    })
  })
  it('reads rows saved before partial dates as full dates', () => {
    expect(readPartial({ date_of_birth: '1958-05-15' }, BIRTH).precision).toBe(
      'full',
    )
    expect(readPartial({ date_of_birth: null }, BIRTH).precision).toBeNull()
  })
  it('refuses invalid values but accepts valid partial ones', () => {
    expect(validatePartial(year(1958))).toBeNull()
    expect(
      validatePartial({ ...EMPTY, precision: 'month', year: 1958, month: 13 }),
    ).not.toBeNull()
    expect(validatePartial(full('1958-02-30'))).not.toBeNull()
    expect(
      validatePartial({
        ...EMPTY,
        precision: 'year_range',
        year: 1959,
        yearTo: 1957,
      }),
    ).not.toBeNull()
  })
})

describe('importing', () => {
  it('accepts 1958 as a birth year, not an invalid date', () => {
    expect(parsePartial('1958')).toMatchObject({
      precision: 'year',
      year: 1958,
    })
  })
  it('reads every documented form', () => {
    expect(parsePartial('1958-05-15')).toMatchObject({
      precision: 'full',
      date: '1958-05-15',
    })
    expect(parsePartial('15/05/1958')).toMatchObject({
      precision: 'full',
      date: '1958-05-15',
    })
    expect(parsePartial('1958-05')).toMatchObject({
      precision: 'month',
      year: 1958,
      month: 5,
    })
    expect(parsePartial('5/1958')).toMatchObject({
      precision: 'month',
      year: 1958,
      month: 5,
    })
    expect(parsePartial('حوالي 1958')).toMatchObject({
      precision: 'approx_year',
      year: 1958,
    })
    expect(parsePartial('~1958')).toMatchObject({ precision: 'approx_year' })
    expect(parsePartial('1957-1959')).toMatchObject({
      precision: 'year_range',
      year: 1957,
      yearTo: 1959,
    })
    expect(parsePartial('١٩٥٨')).toMatchObject({
      precision: 'year',
      year: 1958,
    })
    expect(parsePartial('غير معروف')).toMatchObject({ precision: 'unknown' })
    expect(parsePartial('')).toEqual(EMPTY)
    // Excel day numbers, including 4-digit ones for dates before 1928.
    expect(parsePartial('7306')).toMatchObject({
      precision: 'full',
      date: '1920-01-01',
    })
    expect(parsePartial('21320')).toMatchObject({
      precision: 'full',
      date: '1958-05-15',
    })
  })
  it('rejects invalid dates without rejecting valid partial ones', () => {
    expect(parsePartial('1958-02-30')).toBeNull()
    expect(parsePartial('1958-13')).toBeNull()
    expect(parsePartial('1959-1957')).toBeNull()
    expect(parsePartial('next year')).toBeNull()
  })
})

describe('searching by year and decade', () => {
  it('a year-only player appears in 1958 and in the 1950s', () => {
    expect(matchesYears(year(1958), 1958, 1958)).toBe('exact')
    expect(matchesYears(year(1958), 1950, 1959)).toBe('exact')
    expect(matchesYears(year(1958), 1960, 1969)).toBeNull()
  })
  it('approximate years and overlapping ranges are marked uncertain', () => {
    expect(
      matchesYears(
        { ...EMPTY, precision: 'approx_year', year: 1958 },
        1950,
        1959,
      ),
    ).toBe('uncertain')
    expect(
      matchesYears(
        { ...EMPTY, precision: 'year_range', year: 1958, yearTo: 1961 },
        1950,
        1959,
      ),
    ).toBe('uncertain')
  })
})
