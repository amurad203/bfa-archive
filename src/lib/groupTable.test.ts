// Group tables and supplementary results (Phase 2 acceptance §21.2).
import { describe, expect, it } from 'vitest'
import {
  cellText,
  computeTable,
  matrix,
  missingPairings,
  pointsOf,
  type GResult,
  type TableOptions,
} from './groupTable'

let n = 0
const r = (
  home: string,
  away: string,
  hs: number | null,
  as: number | null,
  kind: GResult['kind'] = 'supplementary',
  status = 'played',
): GResult => ({ id: `r${++n}`, home, away, hs, as, status, kind })
const three: TableOptions = { win: 3, draw: 1, loss: 0, tiebreakers: null }

// Brief example: four clubs, one Bahraini (BH); its three matches are in the
// archive, the other three are supplementary.
const teams = ['BH', 'X', 'Y', 'Z']
const bahraini = [
  r('BH', 'X', 2, 0, 'archive'),
  r('Y', 'BH', 1, 1, 'archive'),
  r('BH', 'Z', 0, 1, 'archive'),
]

describe('completing a group', () => {
  it('with only the Bahraini club’s matches, the table is partial', () => {
    const t = computeTable(teams, bahraini, three)
    expect(t.find((x) => x.team === 'BH')).toMatchObject({ p: 3, pts: 4 })
    expect(t.find((x) => x.team === 'X')?.p).toBe(1)
  })
  it('suggests the three missing matches of a one-round group', () => {
    expect(missingPairings(teams, bahraini, 1)).toEqual([
      { home: 'X', away: 'Y' },
      { home: 'X', away: 'Z' },
      { home: 'Y', away: 'Z' },
    ])
  })
  it('home and away: each pairing is needed both ways', () => {
    expect(missingPairings(['A', 'B'], [r('A', 'B', 1, 0)], 2)).toEqual([
      { home: 'B', away: 'A' },
    ])
  })
  it('a recorded meeting with an unknown score is not suggested again', () => {
    expect(missingPairings(['A', 'B'], [r('A', 'B', null, null)], 1)).toEqual(
      [],
    )
  })
  it('with the three supplementary results added, the table is complete and correct', () => {
    const all = [
      ...bahraini,
      r('X', 'Y', 3, 3),
      r('X', 'Z', 0, 2),
      r('Y', 'Z', 1, 0),
    ]
    const t = computeTable(teams, all, three)
    expect(
      t.map((x) => [x.team, x.p, x.w, x.d, x.l, x.gf, x.ga, x.pts]),
    ).toEqual([
      ['Z', 3, 2, 0, 1, 3, 1, 6],
      ['Y', 3, 1, 2, 0, 5, 4, 5],
      ['BH', 3, 1, 1, 1, 3, 2, 4],
      ['X', 3, 0, 1, 2, 3, 7, 1],
    ])
  })
})

describe('points systems and tie-breaks', () => {
  const two = { win: 2, draw: 1, loss: 0, tiebreakers: null }
  it('two points for a win changes the table', () => {
    const res = [
      r('A', 'B', 1, 0),
      r('B', 'C', 0, 0),
      r('C', 'A', 0, 0),
      r('B', 'D', 0, 0),
    ]
    expect(
      computeTable(['A', 'B', 'C', 'D'], res, two).find((x) => x.team === 'A')
        ?.pts,
    ).toBe(3)
    expect(
      computeTable(['A', 'B', 'C', 'D'], res, three).find((x) => x.team === 'A')
        ?.pts,
    ).toBe(4)
  })
  it('head-to-head decides before goal difference when the edition says so', () => {
    // A and B level on 4 points; B has the better goal difference (+4 vs +1),
    // but A won their meeting.
    const res = [
      r('A', 'B', 1, 0),
      r('B', 'C', 5, 0),
      r('A', 'D', 0, 0),
      r('B', 'D', 0, 0),
    ]
    const teams4 = ['A', 'B', 'C', 'D']
    const t1 = computeTable(teams4, res, {
      ...three,
      tiebreakers: ['goal_difference'],
    })
    const t2 = computeTable(teams4, res, {
      ...three,
      tiebreakers: ['h2h_points', 'goal_difference'],
    })
    expect(t1.slice(0, 2).map((x) => x.team)).toEqual(['B', 'A'])
    expect(t2.slice(0, 2).map((x) => x.team)).toEqual(['A', 'B'])
  })
  it('goal ratio is supported', () => {
    // Same difference (+2), A 4-2 (ratio 2), B 3-1 (ratio 3).
    const res = [r('A', 'C', 4, 2), r('B', 'D', 3, 1)]
    const t = computeTable(['A', 'B', 'C', 'D'], res, {
      ...three,
      tiebreakers: ['goal_ratio'],
    })
    expect(t[0].team).toBe('B')
  })
  it('teams still level share a position and are flagged', () => {
    const t = computeTable(['A', 'B'], [r('A', 'B', 1, 1)], three)
    expect(t.map((x) => [x.position, x.tied])).toEqual([
      [1, true],
      [1, true],
    ])
  })
  it('points deductions and awarded results count', () => {
    const res = [
      { ...r('A', 'B', 3, 0, 'supplementary', 'walkover'), awarded: true },
    ]
    const t = computeTable(['A', 'B'], res, {
      ...three,
      adjustments: new Map([['A', -2]]),
    })
    expect(t.find((x) => x.team === 'A')).toMatchObject({
      pts: 1,
      adj: -2,
      w: 1,
    })
  })
  it('an unknown score never counts and never shows as 0–0', () => {
    const unknown = r('A', 'B', null, null)
    expect(computeTable(['A', 'B'], [unknown], three)[0].p).toBe(0)
    expect(cellText(unknown)).toBe('؟')
  })
  it('falls back to 3-1-0 only when the edition’s system is not recorded, and says so', () => {
    expect(pointsOf(null)).toEqual({
      documented: false,
      win: 3,
      draw: 1,
      loss: 0,
    })
    expect(
      pointsOf({ points_win: 2, points_draw: 1, points_loss: 0 }),
    ).toMatchObject({
      documented: true,
      win: 2,
    })
  })
})

describe('results matrix', () => {
  it('keeps every meeting of a pairing, including replays', () => {
    const m = matrix([r('A', 'B', 1, 0), r('A', 'B', 2, 2), r('B', 'A', 0, 0)])
    expect(m.get('A|B')?.map(cellText)).toEqual(['1–0', '2–2'])
    expect(m.get('B|A')?.map(cellText)).toEqual(['0–0'])
  })
})
