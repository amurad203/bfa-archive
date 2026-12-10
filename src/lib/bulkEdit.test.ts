// Bulk editing of matches (Phase 2 brief §1.6).
import { describe, expect, it } from 'vitest'
import { planEdit, type EditableMatch } from './bulkEdit'

const m = (id: string, over: Partial<EditableMatch> = {}): EditableMatch => ({
  id,
  competition_season_id: 'cs1',
  season_id: 's1',
  stage: 'الجولة 4',
  match_date: '1985-03-01',
  stadium_id: null,
  verification_status: 'under_review',
  ...over,
})

describe('planning a bulk edit', () => {
  it('lists old and new values for each match that changes', () => {
    const plan = planEdit([m('a'), m('b', { stage: 'الجولة 5' })], {
      stage: 'الجولة 5',
    })
    expect(plan).toEqual([
      { id: 'a', before: { stage: 'الجولة 4' }, after: { stage: 'الجولة 5' } },
    ])
  })
  it('changes only the chosen fields', () => {
    const plan = planEdit([m('a')], { stadium_id: 'st' })
    expect(Object.keys(plan[0].after)).toEqual(['stadium_id'])
  })
  it('can clear a value on purpose', () => {
    const plan = planEdit([m('a', { stadium_id: 'st' })], { stadium_id: null })
    expect(plan[0]).toEqual({
      id: 'a',
      before: { stadium_id: 'st' },
      after: { stadium_id: null },
    })
  })
  it('never includes scores or other columns', () => {
    const plan = planEdit([m('a')], {
      match_date: '1985-03-02',
      // @ts-expect-error — not an editable field
      home_score: 9,
    })
    expect(plan[0].after).toEqual({ match_date: '1985-03-02' })
  })
})
