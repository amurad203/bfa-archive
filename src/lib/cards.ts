// Cards are their own records (match_cards), independent of lineups.
// One counting rule for every page (brief §32, §35.10):
//   * yellows  = yellow + second_yellow   (the 2nd yellow is a yellow…)
//   * sendings-off = second_yellow + red  (…and also the sending-off)
//   * player statistics use player cards only; coach/staff cards are separate
//   * a team's total uses the documented total (match_card_totals) when one
//     exists for that match, otherwise the individual cards — never both
import { fetchIn } from './stats'

export type CardType = 'yellow' | 'second_yellow' | 'red'

export interface CardRecord {
  id: string
  match_id: string
  team_id: string | null
  player_id: string | null
  coach_id: string | null
  card_type: CardType
  minute: number | null
  stoppage_minute: number | null
  person_role: string
  player?: { id: string; name_ar: string; photo_url?: string | null } | null
  coach?: { id: string; name_ar: string } | null
}
export interface CardTotal {
  match_id: string
  team_id: string
  yellows: number | null
  reds: number | null
}

export const CARD_SELECT =
  'id, match_id, team_id, player_id, coach_id, card_type, minute, stoppage_minute, person_role, player:player_id(id, name_ar, photo_url), coach:coach_id(id, name_ar)'

export const isYellow = (c: { card_type: CardType }) =>
  c.card_type === 'yellow' || c.card_type === 'second_yellow'
export const isSendingOff = (c: { card_type: CardType }) =>
  c.card_type === 'second_yellow' || c.card_type === 'red'
export const isPlayerCard = (c: CardRecord) =>
  c.coach_id == null && c.person_role !== 'coach' && c.person_role !== 'staff'
/** A card proves the player took part only when he was on the pitch. */
export const provesParticipation = (c: CardRecord) =>
  !!c.player_id &&
  (c.person_role === 'on_pitch' || c.person_role === 'substituted_off')

export const CARD_LABEL: Record<CardType, string> = {
  yellow: 'إنذار',
  second_yellow: 'إنذار ثانٍ وطرد',
  red: 'طرد مباشر',
}

/** Cards and documented totals for a set of matches (tables may not exist yet). */
export async function loadCards(matchIds: string[] | 'all') {
  if (matchIds !== 'all' && matchIds.length === 0)
    return { cards: [] as CardRecord[], totals: [] as CardTotal[] }
  const [cards, totals] = await Promise.all([
    fetchIn<CardRecord>('match_cards', CARD_SELECT, 'match_id', matchIds).catch(
      () => [] as CardRecord[],
    ),
    fetchIn<CardTotal>(
      'match_card_totals',
      'match_id, team_id, yellows, reds',
      'match_id',
      matchIds,
    ).catch(() => [] as CardTotal[]),
  ])
  return { cards, totals }
}

/**
 * Yellows / sendings-off per match for one team: the documented total where
 * one exists, else the team's individual (non-coach) cards.
 */
export function teamCardsByMatch(
  cards: CardRecord[],
  totals: CardTotal[],
  teamId: string,
): Map<string, { y: number; r: number }> {
  const out = new Map<string, { y: number; r: number }>()
  for (const c of cards) {
    if (c.team_id !== teamId || !isPlayerCard(c)) continue
    const cur = out.get(c.match_id) ?? { y: 0, r: 0 }
    if (isYellow(c)) cur.y++
    if (isSendingOff(c)) cur.r++
    out.set(c.match_id, cur)
  }
  for (const t of totals) {
    if (t.team_id !== teamId) continue
    const cur = out.get(t.match_id) ?? { y: 0, r: 0 }
    out.set(t.match_id, {
      y: t.yellows ?? cur.y,
      r: t.reds ?? cur.r,
    })
  }
  return out
}

/** Totals over all teams in a set of matches, applying the same rule. */
export function cardTotalsAll(cards: CardRecord[], totals: CardTotal[]) {
  const teams = new Set<string>()
  for (const c of cards) if (c.team_id) teams.add(c.team_id)
  for (const t of totals) teams.add(t.team_id)
  let y = 0
  let r = 0
  for (const t of teams)
    for (const v of teamCardsByMatch(cards, totals, t).values()) {
      y += v.y
      r += v.r
    }
  // Cards with no team recorded still count once.
  for (const c of cards)
    if (!c.team_id && isPlayerCard(c)) {
      if (isYellow(c)) y++
      if (isSendingOff(c)) r++
    }
  return { yellows: y, reds: r }
}
