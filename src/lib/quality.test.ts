// Data-quality checks, duplicate detection and CSV parsing (admin brief §27).
import { describe, expect, it } from 'vitest'
import { duplicatePairs, findIssues } from './quality'
import { parseCsv } from './csv'
import type { Archive } from './archive'
import type { HGoal, HMatch } from './h2h'

const m = (over: Partial<HMatch> = {}): HMatch =>
  ({
    id: 'm1',
    match_date: '2000-01-01',
    status: 'played',
    home_team_id: 'h',
    away_team_id: 'a',
    home_score: 1,
    away_score: 0,
    home_pens: null,
    away_pens: null,
    decision_method: null,
    tie_id: null,
    ...over,
  }) as HMatch
const g = (over: Partial<HGoal> = {}): HGoal => ({
  id: 'g1',
  match_id: 'm1',
  team_id: 'h',
  scorer_player_id: null,
  assist_player_id: null,
  minute: 10,
  stoppage_minute: null,
  is_penalty: false,
  is_own_goal: false,
  goal_type: null,
  decisive: null,
  period: null,
  ...over,
})
const archive = (over: Partial<Archive> = {}): Archive => ({
  matches: [m()],
  apps: [],
  goals: [],
  subs: [],
  missed: [],
  kicks: [],
  officials: [],
  cards: [],
  cardTotals: [],
  status: new Map(),
  players: new Map(),
  incidents: [],
  standings: [],
  editions: [],
  rules: [],
  ...over,
})
const kinds = (a: Archive) => findIssues(a).map((i) => i.kind)

describe('possible errors', () => {
  it('a match with no lineup and no events is not an error', () => {
    expect(findIssues(archive())).toEqual([])
  })
  it('fewer recorded goals than the score is not an error (scorers may be unknown)', () => {
    expect(
      kinds(archive({ matches: [m({ home_score: 3 })], goals: [g()] })),
    ).toEqual([])
  })
  it('more recorded goals than the score is an error', () => {
    const a = archive({ goals: [g(), g({ id: 'g2' })] })
    expect(kinds(a)).toContain('goals_exceed')
    expect(kinds(a)).toContain('team_goals')
  })
  it('a played match without a score is flagged', () => {
    expect(
      kinds(archive({ matches: [m({ home_score: null, away_score: null })] })),
    ).toContain('played_no_score')
  })
  it('two golden goals, or a goal after the golden goal, are flagged', () => {
    const golden = archive({
      matches: [m({ home_score: 2, away_score: 0 })],
      goals: [
        g({ decisive: 'golden', minute: 95 }),
        g({ id: 'g2', minute: 100 }),
      ],
    })
    expect(kinds(golden)).toContain('after_golden')
    const two = archive({
      matches: [m({ home_score: 2, away_score: 0 })],
      goals: [g({ decisive: 'golden' }), g({ id: 'g2', decisive: 'golden' })],
    })
    expect(kinds(two)).toContain('multi_golden')
  })
})

describe('cards after a sending-off', () => {
  const card = (id: string, card_type: string, minute: number) =>
    ({
      id,
      match_id: 'm1',
      team_id: 'h',
      player_id: 'p1',
      coach_id: null,
      card_type,
      minute,
      stoppage_minute: null,
      person_role: 'on_pitch',
    }) as Archive['cards'][number]
  it('a card after the same player’s red card is flagged', () => {
    expect(
      kinds(
        archive({ cards: [card('c1', 'red', 30), card('c2', 'yellow', 60)] }),
      ),
    ).toContain('card_after_red')
  })
  it('a yellow then a later red is normal', () => {
    expect(
      kinds(
        archive({ cards: [card('c1', 'yellow', 30), card('c2', 'red', 60)] }),
      ),
    ).not.toContain('card_after_red')
  })
})

describe('duplicate people', () => {
  it('matches the same name across spelling variants of alef', () => {
    const pairs = duplicatePairs([
      { id: '1', name_ar: 'أحمد علي' },
      { id: '2', name_ar: 'احمد علي' },
    ])
    expect(pairs).toHaveLength(1)
  })
  it('matches a name against another record’s alternative spellings', () => {
    const pairs = duplicatePairs([
      { id: '1', name_ar: 'سمير محمد' },
      { id: '2', name_ar: 'سمير', alt_names: ['سمير محمد'] },
    ])
    expect(pairs).toHaveLength(1)
  })
  it('different recorded birth dates mean different people', () => {
    expect(
      duplicatePairs([
        { id: '1', name_ar: 'عادل محمد', date_of_birth: '1970-01-01' },
        { id: '2', name_ar: 'عادل محمد', date_of_birth: '1980-05-05' },
      ]),
    ).toHaveLength(0)
  })
  it('birth years that cannot overlap mean different people', () => {
    expect(
      duplicatePairs([
        {
          id: '1',
          name_ar: 'عادل محمد',
          birth_precision: 'year',
          birth_year: 1958,
        },
        {
          id: '2',
          name_ar: 'عادل محمد',
          birth_precision: 'year',
          birth_year: 1970,
        },
      ]),
    ).toHaveLength(0)
  })
  it('a year inside the other record’s range, or an approximate year, stays possible', () => {
    expect(
      duplicatePairs([
        {
          id: '1',
          name_ar: 'عادل محمد',
          birth_precision: 'year',
          birth_year: 1958,
        },
        {
          id: '2',
          name_ar: 'عادل محمد',
          birth_precision: 'year_range',
          birth_year: 1957,
          birth_year_to: 1959,
        },
      ]),
    ).toHaveLength(1)
    expect(
      duplicatePairs([
        { id: '1', name_ar: 'عادل محمد', date_of_birth: '1958-05-15' },
        {
          id: '2',
          name_ar: 'عادل محمد',
          birth_precision: 'approx_year',
          birth_year: 1960,
        },
      ]),
    ).toHaveLength(1)
  })
  it('one missing birth date is still a possible duplicate', () => {
    expect(
      duplicatePairs([
        { id: '1', name_ar: 'عادل محمد', date_of_birth: '1970-01-01' },
        { id: '2', name_ar: 'عادل محمد' },
      ]),
    ).toHaveLength(1)
  })
})

describe('CSV import parsing', () => {
  it('handles a BOM, quoted commas, escaped quotes and newlines in cells', () => {
    const rows = parseCsv(
      '﻿name,notes\r\n"علي, الأول","قال ""نعم"""\n"سطر\nثان",x\n\n',
    )
    expect(rows).toEqual([
      ['name', 'notes'],
      ['علي, الأول', 'قال "نعم"'],
      ['سطر\nثان', 'x'],
    ])
  })
  it('keeps a last row without a trailing newline', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
  })
})
