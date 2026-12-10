// Grid entry: pasting from Excel and matching names (Phase 2 brief §1.4).
import { describe, expect, it } from 'vitest'
import {
  buildIndex,
  emptyGridRow,
  headerMap,
  parseStatus,
  parseTsv,
  pasteInto,
  resolveGridRow,
  type Indexes,
} from './gridEntry'

const teams = buildIndex([
  { id: 'muh', names: ['المحرق', 'Muharraq', 'نادي المحرق'] },
  { id: 'riffa', names: ['الرفاع', null, 'الرفاع الغربي'] }, // former name
  { id: 'ahli', names: ['الأهلي'] },
  { id: 'ahli-y', names: ['الأهلي'] }, // same name, another age group
])
const none = buildIndex([])
const ix: Indexes = {
  teams,
  competitions: buildIndex([{ id: 'league', names: ['الدوري الممتاز'] }]),
  seasons: buildIndex([{ id: 's85', names: ['1984-1985'] }]),
  stadiums: none,
  sources: none,
}

describe('name matching', () => {
  it('matches spelling variants, the English name and former names', () => {
    expect(teams.find('المحرق')).toEqual({ id: 'muh' })
    expect(teams.find('نادي المحرق')).toEqual({ id: 'muh' })
    expect(teams.find('muharraq')).toEqual({ id: 'muh' })
    expect(teams.find('الرفاع الغربي')).toEqual({ id: 'riffa' })
    expect(teams.find('الرفاع  ')).toEqual({ id: 'riffa' })
  })
  it('reports a name shared by two records instead of guessing', () => {
    expect(teams.find('الاهلي')).toEqual({ ambiguous: ['ahli', 'ahli-y'] })
  })
  it('returns nothing for an unknown name', () => {
    expect(teams.find('نادي غير موجود')).toBeNull()
  })
})

describe('pasting from Excel', () => {
  it('reads tab-separated rows and fills from the chosen cell', () => {
    const block = parseTsv('المحرق\t2\t1\tالرفاع\r\nالأهلي\t0\t0\tالمحرق\r\n')
    expect(block).toEqual([
      ['المحرق', '2', '1', 'الرفاع'],
      ['الأهلي', '0', '0', 'المحرق'],
    ])
    // Paste starting at the "home team" column of the first row.
    const rows = pasteInto([emptyGridRow()], block, 0, 4)
    expect(rows).toHaveLength(2)
    expect([rows[0].home, rows[0].hs, rows[0].as, rows[0].away]).toEqual([
      'المحرق',
      '2',
      '1',
      'الرفاع',
    ])
  })
  it('maps a file header by column names', () => {
    const m = headerMap(['التاريخ', 'الفريق الأول', 'x', 'home'])
    expect(m.get(0)).toBe('date')
    expect(m.get(1)).toBe('home')
    expect(m.has(2)).toBe(false)
    expect(m.get(3)).toBe('home')
  })
  it('understands Arabic and English statuses', () => {
    expect(parseStatus('أقيمت')).toBe('played')
    expect(parseStatus('مؤجلة')).toBe('postponed')
    expect(parseStatus('walkover')).toBe('walkover')
    expect(parseStatus('??')).toBeNull()
  })
})

describe('a grid row becomes a match row', () => {
  const g = (over: Partial<ReturnType<typeof emptyGridRow>>) => ({
    ...emptyGridRow(),
    ...over,
  })
  it('resolves names, dates and a combined score', () => {
    const r = resolveGridRow(
      g({
        date: '01/03/1985',
        competition: 'الدوري الممتاز',
        season: '1984-1985',
        stage: 'الجولة 5',
        home: 'المحرق',
        hs: '2-1',
        away: 'الرفاع',
      }),
      ix,
      'new-id',
    )
    expect(r.errors).toEqual({})
    expect(r.row).toMatchObject({
      id: 'new-id',
      home: 'muh',
      away: 'riffa',
      hs: '2',
      as: '1',
      override: {
        date: '1985-03-01',
        competitionId: 'league',
        seasonId: 's85',
      },
    })
  })
  it('leaves empty cells to the shared details', () => {
    const r = resolveGridRow(g({ home: 'المحرق', away: 'الرفاع' }), ix, 'x')
    expect(r.row?.override).toEqual({})
  })
  it('reports each problem on its own cell and keeps nothing half-made', () => {
    const r = resolveGridRow(
      g({ home: 'الأهلي', away: 'فريق مجهول', date: '1985', status: 'xyz' }),
      ix,
      'x',
    )
    expect(r.row).toBeNull()
    expect(Object.keys(r.errors).sort()).toEqual([
      'away',
      'date',
      'home',
      'status',
    ])
  })
})
