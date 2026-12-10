// "On this day" (admin brief §11): everything documented for a given day and
// month across all years — matches, notable goals, births and deaths, titles
// decided, debuts and first goals. Clubs and stadiums only carry a founding /
// opening year, so they are listed only when a full date is recorded (none yet).
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { byDateAsc, fetchAll, isPlayed } from './stats'
import { parseStage } from './stage'
import { buildParts, goalOrder, matchWinner, type HMatch } from './h2h'
import type { Archive } from './archive'

export interface Person {
  id: string
  name_ar: string
  photo_url: string | null
  date_of_birth: string | null
  death_date?: string | null
  kind: 'player' | 'coach' | 'referee'
}

/** Birth and death dates of everyone in the archive (death only where 0018 ran). */
export function usePeopleDates() {
  return useQuery({
    queryKey: ['people-dates'],
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const get = async (
        table: string,
        kind: Person['kind'],
        withDeath: boolean,
      ) => {
        const cols = `id, name_ar, photo_url, date_of_birth${withDeath ? ', death_date' : ''}`
        const rows = await fetchAll<Omit<Person, 'kind'>>(() =>
          supabase.from(table).select(cols),
        ).catch(() =>
          fetchAll<Omit<Person, 'kind'>>(() =>
            supabase
              .from(table)
              .select('id, name_ar, photo_url, date_of_birth'),
          ),
        )
        return rows.map((r) => ({ ...r, kind }))
      }
      const [p, c, r] = await Promise.all([
        get('players', 'player', true),
        get('coaches', 'coach', true),
        get('referees', 'referee', false),
      ])
      return [...p, ...c, ...r]
    },
  })
}

export interface DayItem {
  key: string
  year: number
  kind: 'match' | 'goal' | 'title' | 'debut' | 'firstGoal' | 'birth' | 'death'
  text: string
  to: string
  match?: HMatch
}
export const KIND_LABEL: Record<DayItem['kind'], string> = {
  title: 'بطولات حُسمت',
  goal: 'أهداف تاريخية',
  match: 'المباريات والنتائج',
  debut: 'أول مشاركة',
  firstGoal: 'أول هدف',
  birth: 'مواليد',
  death: 'ذكرى وفاة',
}

const mmdd = (d: string | null | undefined) => (d ? d.slice(5, 10) : '')
const year = (d: string) => Number(d.slice(0, 4))
const KIND_WORD = { player: 'اللاعب', coach: 'المدرب', referee: 'الحكم' }

export function onThisDay(a: Archive, people: Person[], md: string): DayItem[] {
  const items: DayItem[] = []
  const today = a.matches
    .filter((m) => mmdd(m.match_date) === md)
    .sort(byDateAsc)
  const editionOf = new Map(a.editions.map((e) => [e.id, e]))
  const label = (m: HMatch) =>
    `${m.cs?.competition?.name_ar ?? 'مباراة ودية'}${m.cs?.season ? ` ${m.cs.season.label}` : ''}`
  for (const m of today) {
    const score = isPlayed(m)
      ? `${m.home_score}\u200F–\u200F${m.away_score}`
      : 'دون نتيجة'
    items.push({
      key: `m${m.id}`,
      year: year(m.match_date),
      kind: 'match',
      text: `${m.home?.name_ar} ${score} ${m.away?.name_ar} — ${label(m)}`,
      to: `/matches/${m.id}`,
      match: m,
    })
    // A final decided on this day.
    const p = parseStage(m.stage)
    if (p.ko === 'النهائي' && p.leg !== 'ذهاب') {
      const champ =
        (m.cs && editionOf.get(m.cs.id)?.champion_team_id) ||
        (!p.leg ? matchWinner(m) : null)
      const name = champ
        ? (champ === m.home_team_id ? m.home : m.away)?.name_ar
        : null
      if (name)
        items.push({
          key: `t${m.id}`,
          year: year(m.match_date),
          kind: 'title',
          text: `${name} بطلًا لـ${label(m)}`,
          to: `/matches/${m.id}`,
          match: m,
        })
    }
  }
  // Golden / silver goals and hat-tricks on this day.
  const ids = new Set(today.map((m) => m.id))
  const mById = new Map(today.map((m) => [m.id, m]))
  const per = new Map<string, number>()
  for (const g of a.goals
    .filter((x) => ids.has(x.match_id))
    .sort((x, y) => goalOrder(x) - goalOrder(y))) {
    const m = mById.get(g.match_id)!
    const who = g.scorer_player_id
      ? a.players.get(g.scorer_player_id)?.name_ar
      : null
    if (g.decisive)
      items.push({
        key: `g${g.id}`,
        year: year(m.match_date),
        kind: 'goal',
        text: `هدف ${g.decisive === 'golden' ? 'ذهبي' : 'فضي'}${who ? ` لـ${who}` : ''}${g.minute != null ? ` في الدقيقة ${g.minute}` : ''} — ${m.home?.name_ar} × ${m.away?.name_ar}`,
        to: `/matches/${m.id}`,
        match: m,
      })
    if (!g.is_own_goal && g.scorer_player_id)
      per.set(
        `${g.match_id}|${g.scorer_player_id}`,
        (per.get(`${g.match_id}|${g.scorer_player_id}`) ?? 0) + 1,
      )
  }
  for (const [k, n] of per)
    if (n >= 3) {
      const [mid, pid] = k.split('|')
      const m = mById.get(mid)!
      items.push({
        key: `h${k}`,
        year: year(m.match_date),
        kind: 'goal',
        text: `${a.players.get(pid)?.name_ar ?? '—'} يسجل ${n} أهداف — ${m.home?.name_ar} × ${m.away?.name_ar}`,
        to: `/players/${pid}`,
        match: m,
      })
    }
  // Debuts and first goals that fell on this day.
  const firstApp = new Map<string, HMatch>()
  const allById = new Map(a.matches.map((m) => [m.id, m]))
  for (const p of buildParts(a).values()) {
    const m = allById.get(p.matchId)
    if (!m) continue
    const cur = firstApp.get(p.playerId)
    if (!cur || m.match_date < cur.match_date) firstApp.set(p.playerId, m)
  }
  for (const [pid, m] of firstApp)
    if (mmdd(m.match_date) === md)
      items.push({
        key: `d${pid}`,
        year: year(m.match_date),
        kind: 'debut',
        text: `أول مشاركة موثقة لـ${a.players.get(pid)?.name_ar ?? '—'} — ${m.home?.name_ar} × ${m.away?.name_ar}`,
        to: `/players/${pid}`,
      })
  const firstGoal = new Map<string, HMatch>()
  for (const g of a.goals) {
    if (g.is_own_goal || !g.scorer_player_id) continue
    const m = allById.get(g.match_id)
    if (!m) continue
    const cur = firstGoal.get(g.scorer_player_id)
    if (!cur || m.match_date < cur.match_date)
      firstGoal.set(g.scorer_player_id, m)
  }
  for (const [pid, m] of firstGoal)
    if (mmdd(m.match_date) === md)
      items.push({
        key: `f${pid}`,
        year: year(m.match_date),
        kind: 'firstGoal',
        text: `أول هدف موثق لـ${a.players.get(pid)?.name_ar ?? '—'} — ${m.home?.name_ar} × ${m.away?.name_ar}`,
        to: `/players/${pid}`,
      })
  // Births and deaths.
  const to = (p: Person) =>
    p.kind === 'player'
      ? `/players/${p.id}`
      : p.kind === 'coach'
        ? `/coaches/${p.id}`
        : `/referees/${p.id}`
  for (const p of people) {
    if (mmdd(p.date_of_birth) === md)
      items.push({
        key: `b${p.kind}${p.id}`,
        year: year(p.date_of_birth!),
        kind: 'birth',
        text: `وُلد ${KIND_WORD[p.kind]} ${p.name_ar}`,
        to: to(p),
      })
    if (mmdd(p.death_date) === md)
      items.push({
        key: `x${p.kind}${p.id}`,
        year: year(p.death_date!),
        kind: 'death',
        text: `توفي ${KIND_WORD[p.kind]} ${p.name_ar}`,
        to: to(p),
      })
  }
  return items.sort((x, y) => x.year - y.year)
}

/** Days of the year that have at least one documented match (for browsing). */
export function busyDays(a: Archive) {
  const c = new Map<string, number>()
  for (const m of a.matches)
    c.set(mmdd(m.match_date), (c.get(mmdd(m.match_date)) ?? 0) + 1)
  return c
}

export const MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
]
/** "12 مايو" from "05-12". */
export function dayTitle(md: string) {
  const [m, d] = md.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}`
}
