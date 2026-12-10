// Bulk match entry rules (Phase 2 brief §1.1, §1.8, acceptance §21.1).
import { describe, expect, it } from 'vitest'
import {
  checkRow,
  effective,
  emptyShared,
  matchRecord,
  newRow,
  repeatsInBatch,
  type BulkRow,
  type Shared,
} from './bulkMatches'
import { emptyStage } from './stage'

const shared: Shared = {
  ...emptyShared(),
  competitionId: 'comp',
  seasonId: 'season',
  stage: { ...emptyStage('league'), round: '5' },
  date: '1985-03-01',
  stadiumId: 'stadium-1',
}
const row = (over: Partial<BulkRow> = {}): BulkRow => ({
  ...newRow(`id-${Math.random()}`),
  home: 'A',
  away: 'B',
  hs: '2',
  as: '1',
  ...over,
})

describe('shared details and one-row changes', () => {
  it('six matches in one round take the shared details', () => {
    const rows = Array.from({ length: 6 }, (_, i) =>
      row({ home: `H${i}`, away: `A${i}` }),
    )
    for (const r of rows) {
      const e = effective(r, shared)
      expect(e.date).toBe('1985-03-01')
      expect(e.stadiumId).toBe('stadium-1')
      expect(e.stage).toBe('الجولة 5')
    }
  })
  it('changing one match’s date leaves the others alone', () => {
    const a = row()
    const b = row({ override: { date: '1985-03-02' } })
    expect(effective(a, shared).date).toBe('1985-03-01')
    expect(effective(b, shared).date).toBe('1985-03-02')
  })
  it('a row can clear the shared stadium for itself', () => {
    expect(
      effective(row({ override: { stadiumId: null } }), shared).stadiumId,
    ).toBeNull()
  })
})

describe('checks', () => {
  it('needs two different teams', () => {
    expect(
      checkRow(row({ away: null }), effective(row(), shared)).errors,
    ).not.toHaveLength(0)
    expect(
      checkRow(row({ away: 'A' }), effective(row(), shared)).errors,
    ).toContain('الفريق نفسه في الطرفين')
  })
  it('needs both scores or neither', () => {
    const r = row({ as: '' })
    expect(checkRow(r, effective(r, shared)).errors).not.toHaveLength(0)
    // A played match needs its score (as in the single match form)…
    const none = row({ hs: '', as: '' })
    expect(checkRow(none, effective(none, shared)).errors).toHaveLength(1)
    // …a scheduled one does not.
    const later = row({ hs: '', as: '', override: { status: 'scheduled' } })
    expect(checkRow(later, effective(later, shared)).errors).toHaveLength(0)
  })
  it('refuses an impossible date', () => {
    const r = row({ override: { date: '1985-02-30' } })
    expect(checkRow(r, effective(r, shared)).errors).toContain('تاريخ غير صحيح')
  })
})

describe('duplicates', () => {
  it('finds the same two teams on the same day within the batch, in either order', () => {
    const a = row({ home: 'A', away: 'B' })
    const b = row({ home: 'B', away: 'A' })
    const c = row({ home: 'A', away: 'B', override: { date: '1985-03-08' } })
    const rep = repeatsInBatch([a, b, c], shared)
    expect([...rep]).toEqual([b.key])
  })
})

describe('the saved record', () => {
  it('keeps the row id, so retrying a save cannot create a second match', () => {
    const r = row()
    expect(matchRecord(r, shared, 'cs', 'u').id).toBe(r.id)
  })
  it('never fills in an unknown score', () => {
    const r = row({ hs: '', as: '' })
    const m = matchRecord(r, shared, 'cs', 'u')
    expect([m.home_score, m.away_score]).toEqual([null, null])
  })
})
