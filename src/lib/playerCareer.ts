// One player's documented career: every match he took part in (lineup row
// or an on-pitch event, brief §35.6), with his goals, cards and penalties.
// Shared by the player page and the player comparison page.
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import {
  MATCH_COLS,
  byDateDesc,
  fetchAll,
  liveMatch,
  type MatchRow,
} from './stats'

export interface Appearance {
  id: string
  team_id: string
  is_starter: boolean
  is_captain: boolean
  shirt_number: number | null
  minutes_played: number | null
  participated_minute_unknown: boolean
  participation: string | null
  match: MatchRow
}
export interface Goal {
  id: string
  team_id: string
  minute: number | null
  stoppage_minute: number | null
  is_penalty: boolean
  decisive: 'golden' | 'silver' | null
  match: MatchRow
}
/** A card from match_cards, with its match. */
export interface PCard {
  id: string
  match_id: string
  team_id: string | null
  card_type: 'yellow' | 'second_yellow' | 'red'
  minute: number | null
  person_role: string
  match: MatchRow
}

/** One match the player took part in (from a lineup row and/or a goal). */
export interface Entry {
  match: MatchRow
  teamId: string
  app: Appearance | null
  goals: Goal[]
  subbedOff: number | null | undefined // undefined = not subbed off
  missedPens: number
  kicks: { scored: boolean }[]
  cards: PCard[]
  /** Goals he set up (assists recorded on the goal). */
  assists: number
  /** Took part without a lineup row (goal, substitution, on-pitch card). */
  viaEvent: boolean
}

export async function loadPlayerCareer(id: string) {
  const [
    apps,
    goals,
    ownGoals,
    subsIn,
    subsOff,
    missed,
    kicks,
    cards,
    assists,
  ] = await Promise.all([
    fetchAll<Appearance>(() =>
      supabase
        .from('appearances')
        .select(
          `id, team_id, is_starter, is_captain, shirt_number, minutes_played,
                 participated_minute_unknown, participation, match:match_id(${MATCH_COLS})`,
        )
        .eq('player_id', id)
        .is('deleted_at', null),
    ),
    fetchAll<Goal>(() =>
      supabase
        .from('goals')
        .select(
          `id, team_id, minute, stoppage_minute, is_penalty, decisive, match:match_id(${MATCH_COLS})`,
        )
        .eq('scorer_player_id', id)
        .eq('is_own_goal', false)
        .is('deleted_at', null),
    ),
    // Own goals also prove he played (credited to the other side).
    fetchAll<{ team_id: string; match: MatchRow }>(() =>
      supabase
        .from('goals')
        .select(`team_id, match:match_id(${MATCH_COLS})`)
        .eq('scorer_player_id', id)
        .eq('is_own_goal', true)
        .is('deleted_at', null),
    ),
    fetchAll<{ team_id: string; minute: number | null; match: MatchRow }>(() =>
      supabase
        .from('substitutions')
        .select(`team_id, minute, match:match_id(${MATCH_COLS})`)
        .eq('player_in_id', id)
        .is('deleted_at', null),
    ),
    fetchAll<{ team_id: string; minute: number | null; match: MatchRow }>(() =>
      supabase
        .from('substitutions')
        .select(`team_id, minute, match:match_id(${MATCH_COLS})`)
        .eq('player_out_id', id)
        .is('deleted_at', null),
    ),
    fetchAll<{ match_id: string }>(() =>
      supabase.from('missed_penalties').select('match_id').eq('player_id', id),
    ),
    fetchAll<{ match_id: string; scored: boolean }>(() =>
      supabase
        .from('shootout_kicks')
        .select('match_id, scored')
        .eq('player_id', id),
    ),
    fetchAll<PCard>(() =>
      supabase
        .from('match_cards')
        .select(
          `id, match_id, team_id, card_type, minute, person_role, match:match_id(${MATCH_COLS})`,
        )
        .eq('player_id', id),
    ).catch(() => [] as PCard[]),
    fetchAll<{ team_id: string; match: MatchRow }>(() =>
      supabase
        .from('goals')
        .select(`team_id, match:match_id(${MATCH_COLS})`)
        .eq('assist_player_id', id)
        .eq('is_own_goal', false)
        .is('deleted_at', null),
    ),
  ])

  const entries = new Map<string, Entry>()
  const ensure = (match: MatchRow, teamId: string, viaEvent: boolean) => {
    let e = entries.get(match.id)
    if (!e) {
      e = {
        match,
        teamId,
        app: null,
        goals: [],
        subbedOff: undefined,
        missedPens: 0,
        kicks: [],
        cards: [],
        assists: 0,
        viaEvent,
      }
      entries.set(match.id, e)
    }
    return e
  }
  // Participation: a lineup row (not "squad only"), or an event that
  // proves he was on the pitch (brief §35.6). Never a bench card alone.
  for (const a of liveMatch(apps))
    if (a.participation !== 'squad_only') {
      const e = ensure(a.match, a.team_id, false)
      e.app = a
      e.viaEvent = false
    }
  for (const g of liveMatch(goals))
    ensure(g.match, g.team_id, true).goals.push(g)
  for (const g of liveMatch(ownGoals)) {
    const m = g.match
    ensure(
      m,
      g.team_id === m.home_team_id ? m.away_team_id : m.home_team_id,
      true,
    )
  }
  // An assist also proves he was on the pitch.
  for (const x of liveMatch(assists)) ensure(x.match, x.team_id, true).assists++
  for (const x of liveMatch(subsIn)) ensure(x.match, x.team_id, true)
  for (const x of liveMatch(subsOff))
    ensure(x.match, x.team_id, true).subbedOff = x.minute
  const liveCards = liveMatch(cards)
  for (const c of liveCards) {
    const onPitch =
      c.person_role === 'on_pitch' || c.person_role === 'substituted_off'
    if (onPitch && c.team_id) ensure(c.match, c.team_id, true)
    const e = entries.get(c.match_id)
    if (e) e.cards.push(c)
  }
  for (const p of missed) {
    const e = entries.get(p.match_id)
    if (e) e.missedPens++
  }
  for (const k of kicks) {
    const e = entries.get(k.match_id)
    if (e) e.kicks.push({ scored: k.scored })
  }
  return {
    entries: [...entries.values()].sort((a, b) => byDateDesc(a.match, b.match)),
    // Every card, including bench cards that are not a match played.
    cards: liveCards.sort((a, b) => byDateDesc(a.match, b.match)),
  }
}

export function usePlayerCareer(id: string) {
  return useQuery({
    queryKey: ['player-career', id],
    queryFn: () => loadPlayerCareer(id),
  })
}

export type PlayerCareer = Awaited<ReturnType<typeof loadPlayerCareer>>
