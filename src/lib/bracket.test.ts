// Knockout brackets from archive and supplementary results (brief §2.9).
import { describe, expect, it } from 'vitest'
import { buildBracket, type KoGame } from './bracket'

let n = 0
const g = (over: Partial<KoGame>): KoGame => ({
  id: `g${++n}`,
  kind: 'supplementary',
  stage: 'نصف النهائي',
  home: 'A',
  away: 'B',
  hs: 1,
  as: 0,
  hp: null,
  ap: null,
  date: null,
  ...over,
})

describe('bracket', () => {
  it('orders rounds and joins two legs into one tie with the aggregate', () => {
    const rounds = buildBracket([
      g({
        stage: 'النهائي',
        home: 'A',
        away: 'C',
        hs: 2,
        as: 1,
        kind: 'archive',
      }),
      g({
        stage: 'نصف النهائي - ذهاب',
        home: 'A',
        away: 'B',
        hs: 1,
        as: 0,
        date: '1990-01-01',
      }),
      g({
        stage: 'نصف النهائي - إياب',
        home: 'B',
        away: 'A',
        hs: 2,
        as: 2,
        date: '1990-01-08',
      }),
    ])
    expect(rounds.map((r) => r.round)).toEqual(['نصف النهائي', 'النهائي'])
    const semi = rounds[0].ties[0]
    expect(semi.legs).toHaveLength(2)
    expect(semi.aggregate).toEqual([3, 2])
    expect(semi.qualified).toBe('A')
    expect(rounds[1].ties[0].qualified).toBe('A')
  })
  it('a shootout decides a level tie', () => {
    const [r] = buildBracket([
      g({ home: 'A', away: 'B', hs: 1, as: 1, hp: 3, ap: 4 }),
    ])
    expect(r.ties[0].qualified).toBe('B')
  })
  it('a level tie with no shootout recorded has no winner, unless the record names one', () => {
    expect(buildBracket([g({ hs: 0, as: 0 })])[0].ties[0].qualified).toBeNull()
    expect(
      buildBracket([g({ hs: 0, as: 0, qualified: 'B' })])[0].ties[0].qualified,
    ).toBe('B')
  })
  it('an unknown score gives no aggregate and no guessed winner', () => {
    const [r] = buildBracket([g({ hs: null, as: null })])
    expect(r.ties[0].aggregate).toBeNull()
    expect(r.ties[0].qualified).toBeNull()
  })
  it('ignores group and league matches', () => {
    expect(
      buildBracket([g({ stage: 'مجموعة (A)' }), g({ stage: 'الجولة 3' })]),
    ).toEqual([])
  })
})
