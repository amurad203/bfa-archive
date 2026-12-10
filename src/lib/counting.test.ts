// Counting rules (admin brief §32, §34–36). These tests pin down how the
// archive counts minutes, appearances, results and league points, so a later
// change cannot quietly alter the statistics. Pure functions only — no
// database (see vite.config.ts).
import { describe, expect, it } from 'vitest'
import { minutesFor } from './matchEvents'
import {
  buildParts,
  matchEnd,
  matchWinner,
  methodOf,
  type EventData,
  type HApp,
  type HGoal,
  type HMatch,
} from './h2h'
import { goalsFor, isPlayed, resultFor } from './stats'
import { allTimeTable } from './allTimeTable'
import type { Archive, ArchiveEdition, ArchiveStanding } from './archive'
import type { CardRecord } from './cards'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
const H = 'team-home'
const A = 'team-away'

function match(over: Partial<HMatch> = {}): HMatch {
  return {
    id: 'm1',
    match_date: '2000-01-01',
    status: 'played',
    home_team_id: H,
    away_team_id: A,
    home_score: 1,
    away_score: 0,
    home_pens: null,
    away_pens: null,
    decided_by: null,
    decision_method: null,
    ended_minute: null,
    tie_id: null,
    is_neutral_venue: false,
    home: { id: H, name_ar: 'المضيف', logo_url: null, team_type: 'club' },
    away: { id: A, name_ar: 'الضيف', logo_url: null, team_type: 'club' },
    cs: null,
    ...over,
  } as HMatch
}

function events(over: Partial<EventData> = {}): EventData {
  return {
    matches: [match()],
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
    ...over,
  }
}

const app = (player_id: string, over: Partial<HApp> = {}): HApp =>
  ({
    match_id: 'm1',
    team_id: H,
    player_id,
    is_starter: true,
    is_captain: false,
    participation: 'starter',
    position: null,
    shirt_number: null,
    minute_in: null,
    minute_out: null,
    minutes_played: null,
    ...over,
  }) as HApp

const goal = (over: Partial<HGoal> = {}): HGoal => ({
  id: 'g1',
  match_id: 'm1',
  team_id: H,
  scorer_player_id: 'p1',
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

const card = (over: Partial<CardRecord> = {}): CardRecord => ({
  id: 'c1',
  match_id: 'm1',
  team_id: H,
  player_id: 'p1',
  coach_id: null,
  card_type: 'yellow',
  minute: 50,
  stoppage_minute: null,
  person_role: 'on_pitch',
  ...over,
})

// ---------------------------------------------------------------------------
// Minutes: never assumed (brief §36)
// ---------------------------------------------------------------------------
describe('minutes played', () => {
  const ctx = (over = {}) => ({
    subsIn: new Map<string, number | null>(),
    subsOut: new Map<string, number | null>(),
    sentOff: new Map<string, number | null>(),
    subsComplete: false,
    matchEnd: 90 as number | null,
    ...over,
  })
  const starter = { playerId: 'p1', isStarter: true }
  const sub = { playerId: 'p1', isStarter: false }

  it('a starter is not given 90 minutes unless substitutions are complete', () => {
    expect(minutesFor(starter, ctx()).minutes).toBeNull()
    expect(minutesFor(starter, ctx({ subsComplete: true })).minutes).toBe(90)
  })
  it('extra time ends at 120 when that is the recorded end', () => {
    expect(
      minutesFor(starter, ctx({ subsComplete: true, matchEnd: 120 })).minutes,
    ).toBe(120)
  })
  it('a known substitution gives minutes even when the list is incomplete', () => {
    const subsOut = new Map([['p1', 60]])
    expect(minutesFor(starter, ctx({ subsOut })).minutes).toBe(60)
    const subsIn = new Map([['p1', 70]])
    expect(minutesFor(sub, ctx({ subsIn, subsComplete: true })).minutes).toBe(
      20,
    )
  })
  it('a sending-off ends the player’s minutes', () => {
    const sentOff = new Map([['p1', 30]])
    expect(minutesFor(starter, ctx({ sentOff })).minutes).toBe(30)
  })
  it('a golden-goal match has no assumed end, so minutes stay unknown', () => {
    expect(
      minutesFor(starter, ctx({ subsComplete: true, matchEnd: null })).minutes,
    ).toBeNull()
  })
  it('leaving at an unknown minute is never turned into the full match', () => {
    const subsOut = new Map<string, number | null>([['p1', null]])
    expect(
      minutesFor(starter, ctx({ subsOut, subsComplete: true })).minutes,
    ).toBeNull()
  })
  it('a substitute with no recorded entry minute has unknown minutes', () => {
    expect(minutesFor(sub, ctx({ subsComplete: true })).minutes).toBeNull()
  })
  it('a squad-only player has no minutes', () => {
    expect(
      minutesFor({ ...starter, squadOnly: true }, ctx({ subsComplete: true }))
        .minutes,
    ).toBeNull()
  })
})

describe('end of the match', () => {
  it('uses the recorded end minute first', () => {
    expect(matchEnd(match({ ended_minute: 105 }))).toBe(105)
  })
  it('is unknown for golden goal, silver goal and shootouts', () => {
    expect(matchEnd(match({ decision_method: 'golden_goal' }))).toBeNull()
    expect(matchEnd(match({ decision_method: 'silver_goal' }))).toBeNull()
    expect(matchEnd(match({ home_pens: 4, away_pens: 3 }))).toBeNull()
  })
  it('is 120 after extra time and 90 otherwise', () => {
    expect(matchEnd(match({ decision_method: 'extra_time' }))).toBe(120)
    expect(matchEnd(match())).toBe(90)
  })
})

// ---------------------------------------------------------------------------
// Appearances: counted from evidence, not only from lineups (brief §35)
// ---------------------------------------------------------------------------
describe('appearances', () => {
  it('counts lineup players but not squad-only players', () => {
    const parts = buildParts(
      events({
        apps: [app('p1'), app('p2', { participation: 'squad_only' })],
      }),
    )
    expect(parts.has('m1|p1')).toBe(true)
    expect(parts.has('m1|p2')).toBe(false)
  })
  it('a scorer with no lineup still counts as having played (role unknown)', () => {
    const p = buildParts(events({ goals: [goal()] })).get('m1|p1')
    expect(p?.role).toBe('unknown')
    expect(p?.teamId).toBe(H)
  })
  it('an own goal counts the scorer for the other team', () => {
    const p = buildParts(
      events({ goals: [goal({ is_own_goal: true, team_id: H })] }),
    ).get('m1|p1')
    expect(p?.teamId).toBe(A)
  })
  it('an assist counts as playing, but not an assist on an own goal', () => {
    expect(
      buildParts(events({ goals: [goal({ assist_player_id: 'p9' })] })).has(
        'm1|p9',
      ),
    ).toBe(true)
    expect(
      buildParts(
        events({
          goals: [goal({ is_own_goal: true, assist_player_id: 'p9' })],
        }),
      ).has('m1|p9'),
    ).toBe(false)
  })
  it('a card counts only when the player was on the pitch', () => {
    expect(buildParts(events({ cards: [card()] })).has('m1|p1')).toBe(true)
    expect(
      buildParts(events({ cards: [card({ person_role: 'bench' })] })).has(
        'm1|p1',
      ),
    ).toBe(false)
  })
  it('an injury to a named player counts as playing; other incidents do not', () => {
    const inc = (kind: string) => ({
      match_id: 'm1',
      team_id: H,
      player_id: 'p7',
      kind,
    })
    expect(
      buildParts(events({ incidents: [inc('injury')] })).get('m1|p7')?.role,
    ).toBe('unknown')
    expect(buildParts(events({ incidents: [inc('crowd')] })).has('m1|p7')).toBe(
      false,
    )
  })
  it('coming on as a substitute counts, with the substitute role', () => {
    const p = buildParts(
      events({
        subs: [
          {
            match_id: 'm1',
            team_id: H,
            minute: 70,
            player_in_id: 'p5',
            player_out_id: null,
          },
        ],
      }),
    ).get('m1|p5')
    expect(p?.role).toBe('substitute')
  })
  it('one player in one match is one appearance however much evidence there is', () => {
    const parts = buildParts(
      events({
        apps: [app('p1')],
        goals: [goal(), goal({ id: 'g2', minute: 20 })],
        cards: [card()],
      }),
    )
    expect([...parts.keys()].filter((k) => k === 'm1|p1')).toHaveLength(1)
    expect(parts.get('m1|p1')?.role).toBe('starter')
  })
})

// ---------------------------------------------------------------------------
// Results: missing data is never zero (brief core rules)
// ---------------------------------------------------------------------------
describe('results', () => {
  it('only a played match with both scores counts', () => {
    expect(isPlayed(match())).toBe(true)
    expect(isPlayed(match({ home_score: null }))).toBe(false)
    expect(isPlayed(match({ status: 'postponed' }))).toBe(false)
  })
  it('a match without a score has no result, not a 0–0 draw', () => {
    const m = match({ home_score: null, away_score: null })
    expect(resultFor(m, H)).toBeNull()
    expect(matchWinner(m)).toBeNull()
  })
  it('results and goals are read from each team’s side', () => {
    const m = match({ home_score: 2, away_score: 1 })
    expect(resultFor(m, H)).toBe('W')
    expect(resultFor(m, A)).toBe('L')
    expect(goalsFor(m, A)).toEqual([1, 2])
  })
  it('a shootout decides the winner of a drawn match, but the result stays a draw', () => {
    const m = match({
      home_score: 1,
      away_score: 1,
      home_pens: 3,
      away_pens: 4,
    })
    expect(matchWinner(m)).toBe(A)
    expect(resultFor(m, A)).toBe('D')
  })
  it('the decision method is the recorded one, else a recorded shootout', () => {
    expect(methodOf(match({ decision_method: 'golden_goal' }))).toBe(
      'golden_goal',
    )
    expect(methodOf(match({ home_pens: 5, away_pens: 4 }))).toBe('penalties')
    expect(methodOf(match())).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// All-time league table (brief §10)
// ---------------------------------------------------------------------------
describe('all-time table', () => {
  const edition = (over: Partial<ArchiveEdition> = {}): ArchiveEdition =>
    ({
      id: 'cs1',
      champion_team_id: null,
      runner_up_team_id: null,
      competition: {
        id: 'league',
        name_ar: 'الدوري',
        competition_type: 'league',
        tier: 1,
        scope: 'domestic',
      },
      season: { label: '2000-2001' },
      ...over,
    }) as ArchiveEdition
  const leagueMatch = (id: string, hs: number, as: number) =>
    match({
      id,
      home_score: hs,
      away_score: as,
      cs: { id: 'cs1' } as HMatch['cs'],
    })
  const archive = (over: Partial<Archive> = {}): Archive => ({
    ...events({
      matches: [leagueMatch('m1', 2, 0), leagueMatch('m2', 1, 1)],
    }),
    standings: [],
    editions: [edition()],
    rules: [],
    ...over,
  })
  const row = (a: Archive, mode: 'original' | 'uniform', team: string) =>
    allTimeTable(a, mode, {}).list.find((r) => r.teamId === team)!

  it('counts documented matches at 3-1-0 by default', () => {
    const h = row(archive(), 'uniform', H)
    expect([h.p, h.w, h.d, h.l, h.gf, h.ga, h.pts]).toEqual([
      2, 1, 1, 0, 3, 1, 4,
    ])
  })
  it('uses the season’s own points system when it is recorded', () => {
    const a = archive({
      rules: [
        {
          competition_season_id: 'cs1',
          points_win: 2,
          points_draw: 1,
          points_loss: 0,
        },
      ],
    })
    expect(row(a, 'original', H).pts).toBe(3)
    expect(row(a, 'uniform', H).pts).toBe(4)
  })
  it('falls back to 3-1-0 when the season’s system is not recorded, and says so', () => {
    const t = allTimeTable(archive(), 'original', {})
    expect(t.undocumented).toBe(1)
    expect(t.list.find((r) => r.teamId === H)!.pts).toBe(4)
  })
  it('a recorded final table overrides the matches, and deductions apply', () => {
    const standing: ArchiveStanding = {
      competition_season_id: 'cs1',
      team_id: H,
      position: 1,
      played: 10,
      wins: 7,
      draws: 2,
      losses: 1,
      goals_for: 20,
      goals_against: 8,
      points: 20,
      points_adjustment: -3,
      adjustment_reason: 'عقوبة',
      movement: null,
      team: { id: H, name_ar: 'المضيف', logo_url: null },
    }
    const h = row(archive({ standings: [standing] }), 'uniform', H)
    expect([h.p, h.w, h.d, h.l, h.gf, h.ga]).toEqual([10, 7, 2, 1, 20, 8])
    expect(h.pts).toBe(7 * 3 + 2 - 3)
    expect(h.official).toBe(20)
  })
  it('only league competitions are counted', () => {
    const cup = archive({
      editions: [
        edition({
          competition: {
            id: 'cup',
            name_ar: 'الكأس',
            competition_type: 'cup',
            tier: null,
            scope: 'domestic',
          } as ArchiveEdition['competition'],
        }),
      ],
    })
    expect(allTimeTable(cup, 'uniform', {}).list).toHaveLength(0)
  })
})
