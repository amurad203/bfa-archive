// Records centre: every record is computed from one team's raw match data.
// Each record carries a ranked list (or the matches behind it) so the page can
// show "more details" for all of them. Mirrors ksa-team.com's 12 categories,
// generalised to any team.
import { supabase } from './supabase'
import {
  daysBetween,
  fetchAll,
  fetchIn,
  goalsFor,
  isPlayed,
  pct,
  resultFor,
  type MatchRow,
} from './stats'
import { TEAM_MATCH_COLS, coachSpells, type TeamMatch } from './teamData'
import { loadRankings, movements, releaseLabel, type Ranking } from './rankings'
import {
  isPlayerCard,
  isSendingOff,
  isYellow,
  loadCards,
  provesParticipation,
  teamCardsByMatch,
  type CardRecord,
  type CardTotal,
} from './cards'

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------
export type RMatch = TeamMatch & {
  stadium: {
    id: string
    name_ar: string
    city: string | null
    country: { code: string; name_ar: string } | null
  } | null
}
interface RApp {
  match_id: string
  player_id: string
  is_starter: boolean
  minute_in: number | null
  minutes_played: number | null
  participation: string | null
  player: {
    id: string
    name_ar: string
    date_of_birth: string | null
    position: string | null
  } | null
}
interface RGoal {
  match_id: string
  team_id: string
  scorer_player_id: string | null
  minute: number | null
  stoppage_minute: number | null
  is_penalty: boolean
  is_own_goal: boolean
  decisive: 'golden' | 'silver' | null
  scorer: { id: string; name_ar: string; position: string | null } | null
}
interface RSub {
  match_id: string
  team_id: string
  minute: number | null
  player_in_id: string | null
  player_out_id: string | null
  inp: { id: string; name_ar: string } | null
  out: { id: string; name_ar: string } | null
}
interface RMissed {
  match_id: string
  team_id: string
  minute: number | null
  player: { id: string; name_ar: string } | null
}
interface ROfficial {
  match_id: string
  role: string
  referee: {
    id: string
    name_ar: string
    nationality_country_code: string | null
    country: { name_ar: string } | null
  } | null
}

export interface RecordData {
  team: string
  rankings: Ranking[]
  continents: Map<string, string>
  matches: RMatch[]
  apps: RApp[]
  goals: RGoal[]
  subs: RSub[]
  missed: RMissed[]
  officials: ROfficial[]
  cards: CardRecord[]
  cardTotals: CardTotal[]
  /** match id → card data status ('complete', 'none_confirmed', …) */
  cardStatus: Map<string, string>
}

export async function loadRecordData(team: string): Promise<RecordData> {
  const matches = await fetchAll<RMatch>(() =>
    supabase
      .from('matches')
      .select(
        `${TEAM_MATCH_COLS}, stadium:stadium_id(id, name_ar, city, country:country_code(code, name_ar))`,
      )
      .or(`home_team_id.eq.${team},away_team_id.eq.${team}`)
      .is('deleted_at', null),
  )
  // Rankings and continents come from migration 0015; tolerate it not
  // having been run yet so the rest of the records still work.
  const [rankings, continents] = await Promise.all([
    loadRankings(team).catch(() => [] as Ranking[]),
    supabase
      .from('countries')
      .select('code, continent')
      .then(({ data, error }) =>
        error
          ? new Map<string, string>()
          : new Map(
              ((data ?? []) as { code: string; continent: string | null }[])
                .filter((c) => c.continent)
                .map((c) => [c.code, c.continent!]),
            ),
      ),
  ])
  const ids = matches.map((m) => m.id)
  if (ids.length === 0)
    return {
      team,
      rankings,
      continents,
      matches,
      apps: [],
      goals: [],
      subs: [],
      missed: [],
      officials: [],
      cards: [],
      cardTotals: [],
      cardStatus: new Map(),
    }
  const [apps, goals, subs, missed, officials, cardData, statusRows] =
    await Promise.all([
      fetchIn<RApp>(
        'appearances',
        'match_id, player_id, is_starter, minute_in, minutes_played, participation, player:player_id(id, name_ar, date_of_birth, position)',
        'match_id',
        ids,
        (q) => q.is('deleted_at', null).eq('team_id', team),
      ),
      fetchIn<RGoal>(
        'goals',
        'match_id, team_id, scorer_player_id, minute, stoppage_minute, is_penalty, is_own_goal, decisive, scorer:scorer_player_id(id, name_ar, position)',
        'match_id',
        ids,
        (q) => q.is('deleted_at', null),
      ),
      fetchIn<RSub>(
        'substitutions',
        'match_id, team_id, minute, player_in_id, player_out_id, inp:player_in_id(id, name_ar), out:player_out_id(id, name_ar)',
        'match_id',
        ids,
        (q) => q.is('deleted_at', null).eq('team_id', team),
      ),
      fetchIn<RMissed>(
        'missed_penalties',
        'match_id, team_id, minute, player:player_id(id, name_ar)',
        'match_id',
        ids,
      ),
      fetchIn<ROfficial>(
        'match_officials',
        'match_id, role, referee:referee_id(id, name_ar, nationality_country_code, country:nationality_country_code(name_ar))',
        'match_id',
        ids,
      ),
      loadCards(ids),
      fetchIn<{ match_id: string; status: string }>(
        'match_data_status',
        'match_id, status',
        'match_id',
        ids,
        (q) => q.eq('data_type', 'cards'),
      ).catch(() => [] as { match_id: string; status: string }[]),
    ])
  return {
    team,
    rankings,
    continents,
    matches,
    apps,
    goals,
    subs,
    missed,
    officials,
    cards: cardData.cards,
    cardTotals: cardData.totals,
    cardStatus: new Map(statusRows.map((r) => [r.match_id, r.status])),
  }
}

// ---------------------------------------------------------------------------
// Output shapes
// ---------------------------------------------------------------------------
export interface RecItem {
  key: string
  label: string
  value: number
  display?: string
  to?: string
  note?: string
  match?: MatchRow
}
export interface RecordDef {
  id: string
  title: string
  /** Ranked candidates, best first. Empty for pure counts. */
  items: RecItem[]
  /** For counts: the headline number and the matches behind it. */
  value?: string
  matches?: MatchRow[]
}
export interface Category {
  id: string
  title: string
  records: RecordDef[]
  note?: string
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const MONTHS = [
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
const DAYS = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
]
const VENUES = [
  { id: 'all', suffix: '' },
  { id: 'home', suffix: ' على أرضه' },
  { id: 'away', suffix: ' خارج أرضه' },
  { id: 'neutral', suffix: ' في أرض محايدة' },
] as const
type VenueId = (typeof VENUES)[number]['id']

const dateOf = (m: MatchRow) => new Date(`${m.match_date}T12:00:00`)
const fmt2 = (n: number) => (Math.round(n * 100) / 100).toString()

function venueOf(m: MatchRow, team: string): Exclude<VenueId, 'all'> {
  if (m.is_neutral_venue) return 'neutral'
  return m.home_team_id === team ? 'home' : 'away'
}

/** Ranked items from a count map. */
function ranked(
  map: Map<
    string,
    {
      label: string
      value: number
      to?: string
      note?: string
      display?: string
    }
  >,
  min = 1,
): RecItem[] {
  return [...map.entries()]
    .map(([key, v]) => ({ key, ...v }))
    .filter((x) => x.value >= min)
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'ar'))
}
function bump(
  map: Map<string, { label: string; value: number; to?: string }>,
  key: string,
  label: string,
  to?: string,
  by = 1,
) {
  const cur = map.get(key) ?? { label, value: 0, to }
  cur.value += by
  map.set(key, cur)
}
function rankRec(id: string, title: string, items: RecItem[]): RecordDef {
  return { id, title, items }
}
function countRec(
  id: string,
  title: string,
  value: number | string,
  matches?: MatchRow[],
): RecordDef {
  return { id, title, items: [], value: String(value), matches }
}
function matchItems(
  list: MatchRow[],
  value: (m: MatchRow) => number,
  display?: (m: MatchRow) => string,
): RecItem[] {
  return list.map((m) => ({
    key: m.id,
    label: '',
    value: value(m),
    display: display?.(m),
    match: m,
    to: `/matches/${m.id}`,
  }))
}

export function ageText(fromDob: string, at: string): string {
  const b = new Date(`${fromDob}T12:00:00`)
  const d = new Date(`${at}T12:00:00`)
  let years = d.getFullYear() - b.getFullYear()
  const anniversary = new Date(b)
  anniversary.setFullYear(b.getFullYear() + years)
  if (anniversary > d) {
    years--
    anniversary.setFullYear(b.getFullYear() + years)
  }
  const days = Math.round((d.getTime() - anniversary.getTime()) / 86_400_000)
  return `${years} سنة و ${days} يوم`
}
const ageDays = (dob: string, at: string) => daysBetween(dob, at)

/** Per-key W/D/L/GF/GA/cards aggregate from the team's side. */
interface Agg {
  label: string
  to?: string
  played: number
  w: number
  d: number
  l: number
  gf: number
  ga: number
  y: number
  r: number
}
function aggregate(
  matches: MatchRow[],
  team: string,
  keyOf: (m: MatchRow) => { key: string; label: string; to?: string } | null,
  cards: Map<string, { y: number; r: number }>,
): Map<string, Agg> {
  const out = new Map<string, Agg>()
  for (const m of matches) {
    const k = keyOf(m)
    if (!k) continue
    const a = out.get(k.key) ?? {
      label: k.label,
      to: k.to,
      played: 0,
      w: 0,
      d: 0,
      l: 0,
      gf: 0,
      ga: 0,
      y: 0,
      r: 0,
    }
    const [gf, ga] = goalsFor(m, team)
    const res = resultFor(m, team)
    a.played++
    a.gf += gf
    a.ga += ga
    if (res === 'W') a.w++
    else if (res === 'D') a.d++
    else if (res === 'L') a.l++
    const c = cards.get(m.id)
    if (c) {
      a.y += c.y
      a.r += c.r
    }
    out.set(k.key, a)
  }
  return out
}
function fromAgg(
  map: Map<string, Agg>,
  metric: (a: Agg) => number,
  opts: {
    min?: number
    minPlayed?: number
    display?: (a: Agg, v: number) => string
  } = {},
): RecItem[] {
  return [...map.entries()]
    .filter(([, a]) => a.played >= (opts.minPlayed ?? 1))
    .map(([key, a]) => {
      const v = metric(a)
      return {
        key,
        label: a.label,
        value: v,
        to: a.to,
        display: opts.display?.(a, v),
        note: `${a.played} مباراة`,
      }
    })
    .filter((x) => x.value >= (opts.min ?? 1) && Number.isFinite(x.value))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'ar'))
}

/** Longest runs of consecutive matches satisfying `pred`, best first. */
function runs(
  list: MatchRow[],
  pred: (m: MatchRow) => boolean,
): { len: number; from: MatchRow; to: MatchRow }[] {
  const out: { len: number; from: MatchRow; to: MatchRow }[] = []
  let start: MatchRow | null = null
  let len = 0
  let prev: MatchRow | null = null
  for (const m of list) {
    if (pred(m)) {
      if (!start) start = m
      len++
    } else if (start) {
      out.push({ len, from: start, to: prev! })
      start = null
      len = 0
    }
    prev = m
  }
  if (start) out.push({ len, from: start, to: prev! })
  return out.sort((a, b) => b.len - a.len)
}
function runItems(r: ReturnType<typeof runs>): RecItem[] {
  return r.map((x, i) => ({
    key: `${x.from.id}-${i}`,
    label:
      x.from.id === x.to.id
        ? x.from.match_date
        : `${x.from.match_date} ← ${x.to.match_date}`,
    value: x.len,
    to: `/matches/${x.from.id}`,
  }))
}

// ---------------------------------------------------------------------------
// Compute
// ---------------------------------------------------------------------------
export function computeRecords(data: RecordData): Category[] {
  const T = data.team
  const played = data.matches
    .filter(isPlayed)
    .sort(
      (a, b) =>
        a.match_date.localeCompare(b.match_date) ||
        (a.kickoff_time ?? '').localeCompare(b.kickoff_time ?? ''),
    )
  const byId = new Map(played.map((m) => [m.id, m]))
  const opp = (m: MatchRow) => (m.home_team_id === T ? m.away : m.home)
  const venueFilter = (v: VenueId) => (m: MatchRow) =>
    v === 'all' || venueOf(m, T) === v

  // Cards per match for T: documented team total where one exists, else
  // the team's individual player cards (never both).
  const cards = teamCardsByMatch(data.cards, data.cardTotals, T)
  const myCards = data.cards.filter(
    (c) => c.team_id === T && isPlayerCard(c) && byId.has(c.match_id),
  )
  const myGoals = data.goals.filter(
    (g) => g.team_id === T && byId.has(g.match_id),
  )
  const scorerGoals = myGoals.filter((g) => !g.is_own_goal && g.scorer)
  const lineupMatches = new Set(
    data.apps
      .filter((a) => a.participation !== 'squad_only')
      .map((a) => a.match_id),
  )

  // Player participation = lineup ∪ scored.
  interface P {
    id: string
    name: string
    dob: string | null
    position: string | null
    matches: MatchRow[]
    starts: number
    full: number
    subIn: number
    subOff: number
    minutes: number
    goals: number
    y: number
    r: number
  }
  const P = new Map<string, P>()
  const pOf = (
    id: string,
    name: string,
    dob: string | null,
    position: string | null,
  ) => {
    let p = P.get(id)
    if (!p)
      P.set(
        id,
        (p = {
          id,
          name,
          dob,
          position,
          matches: [],
          starts: 0,
          full: 0,
          subIn: 0,
          subOff: 0,
          minutes: 0,
          goals: 0,
          y: 0,
          r: 0,
        }),
      )
    return p
  }
  const subbedOff = new Set(
    data.subs.map((s) => `${s.match_id}:${s.player_out_id}`),
  )
  const seen = new Set<string>()
  const sentOffIn = new Set(
    myCards
      .filter((c) => c.player_id && isSendingOff(c))
      .map((c) => `${c.match_id}:${c.player_id}`),
  )
  for (const a of data.apps) {
    const m = byId.get(a.match_id)
    if (!m || !a.player || a.participation === 'squad_only') continue
    const p = pOf(
      a.player.id,
      a.player.name_ar,
      a.player.date_of_birth,
      a.player.position,
    )
    if (!seen.has(`${m.id}:${p.id}`)) {
      seen.add(`${m.id}:${p.id}`)
      p.matches.push(m)
    }
    if (a.is_starter) p.starts++
    else p.subIn++
    const off = subbedOff.has(`${m.id}:${p.id}`)
    if (off) p.subOff++
    const sent = sentOffIn.has(`${m.id}:${p.id}`)
    if (a.is_starter && !off && !sent) p.full++
    p.minutes += a.minutes_played ?? 0
  }
  // Discipline: every documented player card, with or without a lineup.
  for (const c of myCards) {
    if (!c.player_id || !c.player) continue
    const p = pOf(c.player.id, c.player.name_ar, null, null)
    if (isYellow(c)) p.y++
    if (isSendingOff(c)) p.r++
    // A card on the pitch proves he played (a bench card does not).
    const m = byId.get(c.match_id)
    if (m && provesParticipation(c) && !seen.has(`${m.id}:${p.id}`)) {
      seen.add(`${m.id}:${p.id}`)
      p.matches.push(m)
    }
  }
  // Substitutions prove participation too.
  for (const x of data.subs) {
    const m = byId.get(x.match_id)
    if (!m) continue
    for (const who of [x.inp, x.out]) {
      if (!who) continue
      const p = pOf(who.id, who.name_ar, null, null)
      if (!seen.has(`${m.id}:${p.id}`)) {
        seen.add(`${m.id}:${p.id}`)
        p.matches.push(m)
      }
    }
  }
  for (const g of scorerGoals) {
    const m = byId.get(g.match_id)!
    const p = pOf(g.scorer!.id, g.scorer!.name_ar, null, g.scorer!.position)
    p.goals++
    if (!seen.has(`${m.id}:${p.id}`)) {
      seen.add(`${m.id}:${p.id}`)
      p.matches.push(m)
    }
  }
  for (const p of P.values())
    p.matches.sort((a, b) => a.match_date.localeCompare(b.match_date))
  // DOB for scorer-only players from the lineup side, if any.
  const players = [...P.values()]
  const pTo = (id: string) => `/players/${id}`
  const pRank = (
    metric: (p: P) => number,
    min = 1,
    display?: (p: P) => string,
  ): RecItem[] =>
    players
      .map((p) => ({
        key: p.id,
        label: p.name,
        value: metric(p),
        to: pTo(p.id),
        display: display?.(p),
      }))
      .filter((x) => x.value >= min)
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'ar'))
  const goalsWhere = (pred: (g: RGoal) => boolean): RecItem[] => {
    const map = new Map<string, { label: string; value: number; to?: string }>()
    for (const g of scorerGoals)
      if (pred(g)) bump(map, g.scorer!.id, g.scorer!.name_ar, pTo(g.scorer!.id))
    return ranked(map)
  }
  const half = (g: RGoal | { minute: number | null }) => {
    const mi = g.minute
    if (mi == null) return null
    if (mi <= 45) return 1
    if (mi <= 90) return 2
    if (mi <= 105) return 3
    return 4
  }

  const categories: Category[] = []

  // ========================================================================= 1
  {
    const recs: RecordDef[] = []
    const oppKey = (m: MatchRow) => {
      const o = opp(m)
      return o
        ? { key: o.id, label: o.name_ar, to: `/head-to-head?a=${T}&b=${o.id}` }
        : null
    }
    const all = aggregate(played, T, oppKey, cards)
    recs.push(
      countRec('opp-count', 'عدد المنتخبات/الفرق التي واجهها', all.size),
    )
    const metrics: { id: string; title: string; f: (a: Agg) => number }[] = [
      { id: 'played', title: 'أكثر فريق واجهه', f: (a) => a.played },
      { id: 'w', title: 'أكثر فريق فاز عليه', f: (a) => a.w },
      { id: 'd', title: 'أكثر فريق تعادل معه', f: (a) => a.d },
      { id: 'l', title: 'أكثر فريق خسر منه', f: (a) => a.l },
      { id: 'gf', title: 'أكثر فريق سجّل عليه', f: (a) => a.gf },
      { id: 'ga', title: 'أكثر فريق استقبل منه', f: (a) => a.ga },
    ]
    for (const mt of metrics)
      for (const v of VENUES) {
        const agg =
          v.id === 'all'
            ? all
            : aggregate(played.filter(venueFilter(v.id)), T, oppKey, cards)
        recs.push(
          rankRec(
            `opp-${mt.id}-${v.id}`,
            mt.title + v.suffix,
            fromAgg(agg, mt.f),
          ),
        )
      }
    categories.push({ id: 'opponents', title: 'المنافسون', records: recs })
  }

  // ========================================================================= 2
  {
    const recs: RecordDef[] = []
    recs.push(
      rankRec(
        'p-goals',
        'أكثر اللاعبين تسجيلًا',
        pRank((p) => p.goals),
      ),
    )
    recs.push(
      rankRec(
        'p-goals-h1',
        'الأكثر تسجيلًا في الشوط الأول',
        goalsWhere((g) => half(g) === 1),
      ),
    )
    recs.push(
      rankRec(
        'p-goals-h2',
        'الأكثر تسجيلًا في الشوط الثاني',
        goalsWhere((g) => half(g) === 2),
      ),
    )
    recs.push(
      rankRec(
        'p-goals-et1',
        'الأكثر تسجيلًا في الشوط الإضافي الأول',
        goalsWhere((g) => half(g) === 3),
      ),
    )
    recs.push(
      rankRec(
        'p-goals-et2',
        'الأكثر تسجيلًا في الشوط الإضافي الثاني',
        goalsWhere((g) => half(g) === 4),
      ),
    )
    recs.push(
      rankRec(
        'p-golden',
        'أكثر اللاعبين تسجيلًا للأهداف الذهبية',
        goalsWhere((g) => g.decisive === 'golden'),
      ),
    )
    recs.push(
      rankRec(
        'p-silver',
        'أكثر اللاعبين تسجيلًا للأهداف الفضية',
        goalsWhere((g) => g.decisive === 'silver'),
      ),
    )
    recs.push(countRec('p-count', 'عدد اللاعبين الذين شاركوا', players.length))
    recs.push(
      rankRec(
        'p-caps',
        'الأكثر مشاركة (عدد المباريات)',
        pRank((p) => p.matches.length),
      ),
    )
    recs.push(
      rankRec(
        'p-minutes',
        'الأكثر لعبًا بالدقائق',
        pRank((p) => p.minutes),
      ),
    )
    recs.push(
      rankRec(
        'p-starts',
        'الأكثر لعبًا أساسيًا',
        pRank((p) => p.starts),
      ),
    )
    recs.push(
      rankRec(
        'p-full',
        'الأكثر لعبًا مباراة كاملة',
        pRank((p) => p.full),
      ),
    )
    recs.push(
      rankRec(
        'p-subin',
        'الأكثر دخولًا كبديل',
        pRank((p) => p.subIn),
      ),
    )
    recs.push(
      rankRec(
        'p-suboff',
        'الأكثر استبدالًا',
        pRank((p) => p.subOff),
      ),
    )
    {
      const items = data.subs
        .filter((s) => s.minute != null && byId.has(s.match_id) && s.inp)
        .sort((a, b) => a.minute! - b.minute!)
        .map((s, i) => ({
          key: `${s.match_id}-${i}`,
          label: `${s.inp!.name_ar} بدلًا من ${s.out?.name_ar ?? '—'}`,
          value: s.minute!,
          display: `الدقيقة ${s.minute}`,
          match: byId.get(s.match_id),
          to: `/matches/${s.match_id}`,
        }))
      recs.push({
        id: 'p-fastest-sub',
        title: 'أسرع تبديل',
        items: items.map((x) => ({ ...x, value: -x.value })),
      })
    }
    {
      const subIn = new Map<string, number | null>()
      for (const a of data.apps)
        if (!a.is_starter)
          subIn.set(`${a.match_id}:${a.player_id}`, a.minute_in)
      recs.push(
        rankRec(
          'p-sub-goals',
          'أكثر بديل تسجيلًا للأهداف',
          goalsWhere((g) => subIn.has(`${g.match_id}:${g.scorer_player_id}`)),
        ),
      )
    }
    // Century club (100+ matches).
    const century = players.filter((p) => p.matches.length >= 100)
    recs.push(
      rankRec(
        'p-century',
        'لاعبو نادي المئة (100 مباراة فأكثر)',
        pRank((p) => (p.matches.length >= 100 ? p.matches.length : 0)),
      ),
    )
    recs.push(
      rankRec(
        'p-near-century',
        'القريبون من نادي المئة (90–99)',
        pRank((p) =>
          p.matches.length >= 90 && p.matches.length < 100
            ? p.matches.length
            : 0,
        ),
      ),
    )
    {
      const items = century
        .map((p) => ({ p, m: p.matches[99] }))
        .sort((a, b) => a.m.match_date.localeCompare(b.m.match_date))
        .map(({ p, m }, i, arr) => ({
          key: p.id,
          label: p.name,
          value: arr.length - i,
          display: m.match_date,
          to: pTo(p.id),
          match: m,
        }))
      recs.push({
        id: 'p-first-century',
        title: 'أول من بلغ 100 مباراة',
        items,
      })
      const young = century
        .filter((p) => p.dob)
        .map((p) => ({
          p,
          m: p.matches[99],
          d: ageDays(p.dob!, p.matches[99].match_date),
        }))
        .sort((a, b) => a.d - b.d)
        .map(({ p, m, d }) => ({
          key: p.id,
          label: p.name,
          value: -d,
          display: ageText(p.dob!, m.match_date),
          to: pTo(p.id),
        }))
      recs.push({
        id: 'p-young-century',
        title: 'أصغر من بلغ 100 مباراة',
        items: young,
      })
    }
    // Scoring spread.
    const pairs = (
      keyOf: (g: RGoal, m: MatchRow) => { key: string; label: string } | null,
    ) => {
      const distinct = new Map<string, { label: string; set: Set<string> }>()
      const pair = new Map<
        string,
        { label: string; value: number; to?: string }
      >()
      for (const g of scorerGoals) {
        const m = byId.get(g.match_id)!
        const k = keyOf(g, m)
        if (!k) continue
        const d = distinct.get(g.scorer!.id) ?? {
          label: g.scorer!.name_ar,
          set: new Set(),
        }
        d.set.add(k.key)
        distinct.set(g.scorer!.id, d)
        bump(
          pair,
          `${g.scorer!.id}|${k.key}`,
          `${g.scorer!.name_ar} — ${k.label}`,
          pTo(g.scorer!.id),
        )
      }
      return {
        multi: ranked(
          new Map(
            [...distinct.entries()].map(([id, d]) => [
              id,
              { label: d.label, value: d.set.size, to: pTo(id) },
            ]),
          ),
        ),
        single: ranked(pair),
      }
    }
    const byOpp = pairs((_, m) =>
      opp(m) ? { key: opp(m)!.id, label: opp(m)!.name_ar } : null,
    )
    recs.push(
      rankRec('p-multi-opp', 'أكثر لاعب سجّل على فرق مختلفة', byOpp.multi),
    )
    recs.push(
      rankRec('p-one-opp', 'أكثر لاعب سجّل على فريق معيّن', byOpp.single),
    )
    {
      const perMatch = new Map<
        string,
        { label: string; value: number; to?: string; match?: MatchRow }
      >()
      for (const g of scorerGoals) {
        const k = `${g.match_id}|${g.scorer!.id}`
        const cur = perMatch.get(k) ?? {
          label: g.scorer!.name_ar,
          value: 0,
          to: `/matches/${g.match_id}`,
          match: byId.get(g.match_id),
        }
        cur.value++
        perMatch.set(k, cur)
      }
      recs.push(
        rankRec(
          'p-match-goals',
          'أكثر أهداف للاعب في مباراة واحدة',
          ranked(perMatch, 2),
        ),
      )
      const hat = new Map<
        string,
        { label: string; value: number; to?: string }
      >()
      for (const [k, x] of perMatch)
        if (x.value >= 3)
          bump(hat, k.split('|')[1], x.label, pTo(k.split('|')[1]))
      recs.push(
        rankRec('p-hattricks', 'أكثر اللاعبين تسجيلًا للهاتريك', ranked(hat)),
      )
    }
    {
      const opps = new Map<string, { label: string; set: Set<string> }>()
      const oneOpp = new Map<
        string,
        { label: string; value: number; to?: string }
      >()
      for (const p of players)
        for (const m of p.matches) {
          const o = opp(m)
          if (!o) continue
          const d = opps.get(p.id) ?? { label: p.name, set: new Set() }
          d.set.add(o.id)
          opps.set(p.id, d)
          bump(oneOpp, `${p.id}|${o.id}`, `${p.name} — ${o.name_ar}`, pTo(p.id))
        }
      recs.push(
        rankRec(
          'p-vs-many',
          'أكثر لاعب لعب ضد فرق مختلفة',
          ranked(
            new Map(
              [...opps.entries()].map(([id, d]) => [
                id,
                { label: d.label, value: d.set.size, to: pTo(id) },
              ]),
            ),
          ),
        ),
      )
      recs.push(
        rankRec('p-vs-one', 'أكثر لاعب لعب ضد فريق معيّن', ranked(oneOpp)),
      )
    }
    const timeKey = (fmt: (m: MatchRow) => string) =>
      pairs((_, m) => ({ key: fmt(m), label: fmt(m) })).single
    recs.push(
      rankRec(
        'p-year',
        'أكثر لاعب سجّل في سنة واحدة',
        timeKey((m) => m.match_date.slice(0, 4)),
      ),
    )
    recs.push(
      rankRec(
        'p-yearmonth',
        'أكثر لاعب سجّل في شهر واحد',
        timeKey(
          (m) => `${MONTHS[dateOf(m).getMonth()]} ${m.match_date.slice(0, 4)}`,
        ),
      ),
    )
    recs.push(
      rankRec(
        'p-month',
        'أكثر لاعب سجّل في شهر معيّن',
        timeKey((m) => MONTHS[dateOf(m).getMonth()]),
      ),
    )
    recs.push(
      rankRec(
        'p-weekday',
        'أكثر لاعب سجّل في يوم معيّن',
        timeKey((m) => DAYS[dateOf(m).getDay()]),
      ),
    )
    const place = (
      pick: (m: RMatch) => { key: string; label: string } | null,
    ) => pairs((_, m) => pick(m as RMatch))
    const stad = place((m) =>
      m.stadium ? { key: m.stadium.id, label: m.stadium.name_ar } : null,
    )
    recs.push(
      rankRec('p-stadiums', 'أكثر لاعب سجّل في ملاعب مختلفة', stad.multi),
    )
    recs.push(rankRec('p-stadium', 'أكثر لاعب سجّل في ملعب معيّن', stad.single))
    const city = place((m) =>
      m.stadium?.city ? { key: m.stadium.city, label: m.stadium.city } : null,
    )
    recs.push(rankRec('p-cities', 'أكثر لاعب سجّل في مدن مختلفة', city.multi))
    recs.push(rankRec('p-city', 'أكثر لاعب سجّل في مدينة معيّنة', city.single))
    const ctry = place((m) =>
      m.stadium?.country
        ? { key: m.stadium.country.code, label: m.stadium.country.name_ar }
        : null,
    )
    recs.push(
      rankRec('p-countries', 'أكثر لاعب سجّل في دول مختلفة', ctry.multi),
    )
    recs.push(
      rankRec('p-country', 'أكثر لاعب سجّل في دولة معيّنة', ctry.single),
    )
    recs.push(
      rankRec(
        'p-clean-minutes',
        'الأكثر دقائق دون أي بطاقة',
        pRank((p) => (p.y + p.r === 0 ? p.minutes : 0)),
      ),
    )
    recs.push(
      countRec(
        'p-gk-count',
        'عدد حراس المرمى الذين شاركوا',
        players.filter((p) => p.position === 'GK').length,
      ),
    )
    // Ages.
    const withDob = players.filter((p) => p.dob && p.matches.length)
    recs.push({
      id: 'p-youngest',
      title: 'أصغر لاعب شارك',
      items: withDob
        .map((p) => ({ p, d: ageDays(p.dob!, p.matches[0].match_date) }))
        .sort((a, b) => a.d - b.d)
        .map(({ p, d }) => ({
          key: p.id,
          label: p.name,
          value: -d,
          display: ageText(p.dob!, p.matches[0].match_date),
          to: pTo(p.id),
        })),
    })
    recs.push({
      id: 'p-oldest',
      title: 'أكبر لاعب شارك',
      items: withDob
        .map((p) => {
          const last = p.matches[p.matches.length - 1]
          return { p, last, d: ageDays(p.dob!, last.match_date) }
        })
        .sort((a, b) => b.d - a.d)
        .map(({ p, last, d }) => ({
          key: p.id,
          label: p.name,
          value: d,
          display: ageText(p.dob!, last.match_date),
          to: pTo(p.id),
        })),
    })
    // Consecutive matches (only over matches with a recorded lineup).
    const lineupList = played.filter((m) => lineupMatches.has(m.id))
    const consec = (has: (p: P) => Set<string>, list: MatchRow[]) =>
      players
        .map((p) => {
          const s = has(p)
          const best = runs(list, (m) => s.has(m.id))[0]
          return {
            key: p.id,
            label: p.name,
            value: best?.len ?? 0,
            to: pTo(p.id),
          }
        })
        .filter((x) => x.value >= 2)
        .sort((a, b) => b.value - a.value)
    recs.push(
      rankRec(
        'p-consec-play',
        'أكثر مباريات متتالية لعبها',
        consec((p) => new Set(p.matches.map((m) => m.id)), lineupList),
      ),
    )
    const scoredIn = new Map<string, Set<string>>()
    for (const g of scorerGoals) {
      const s = scoredIn.get(g.scorer!.id) ?? new Set()
      s.add(g.match_id)
      scoredIn.set(g.scorer!.id, s)
    }
    recs.push(
      rankRec(
        'p-consec-score',
        'أكثر مباريات متتالية سجّل فيها',
        consec((p) => scoredIn.get(p.id) ?? new Set(), played),
      ),
    )
    categories.push({
      id: 'players',
      title: 'اللاعبون',
      records: recs,
      note: 'المشاركات تشمل المباريات التي سجّل فيها اللاعب حتى دون تشكيلة موثّقة؛ الدقائق والأساسي/البديل من التشكيلات فقط.',
    })
  }

  // ========================================================================= 3
  {
    const recs: RecordDef[] = []
    const coachOf = (m: TeamMatch) =>
      m.home_team_id === T ? m.home_coach : m.away_coach
    const coachKey = (m: MatchRow) => {
      const c = coachOf(m as TeamMatch)
      return c ? { key: c.id, label: c.name_ar, to: `/coaches/${c.id}` } : null
    }
    const agg = aggregate(played, T, coachKey, cards)
    const coaches = new Map<string, { name: string; country: string | null }>()
    for (const m of played) {
      const c = coachOf(m)
      if (c)
        coaches.set(c.id, {
          name: c.name_ar,
          country: c.country?.name_ar ?? null,
        })
    }
    const local = [...coaches.values()].filter(
      (c) => !c.country || c.country === 'البحرين',
    )
    const foreign = [...coaches.values()].filter(
      (c) => c.country && c.country !== 'البحرين',
    )
    recs.push(countRec('c-count', 'عدد المدربين', coaches.size))
    recs.push(countRec('c-local', 'عدد المدربين المواطنين', local.length))
    recs.push(countRec('c-foreign', 'عدد المدربين الأجانب', foreign.length))
    const nat = new Map<string, { label: string; value: number }>()
    for (const c of foreign) bump(nat, c.country!, c.country!)
    recs.push(countRec('c-nats', 'عدد جنسيات المدربين الأجانب', nat.size))
    recs.push(rankRec('c-nat', 'أكثر جنسيات المدربين الأجانب', ranked(nat)))
    recs.push(
      rankRec(
        'c-matches',
        'الأكثر مباريات',
        fromAgg(agg, (a) => a.played),
      ),
    )
    recs.push(
      rankRec(
        'c-w',
        'الأكثر فوزًا',
        fromAgg(agg, (a) => a.w),
      ),
    )
    recs.push(
      rankRec(
        'c-d',
        'الأكثر تعادلًا',
        fromAgg(agg, (a) => a.d),
      ),
    )
    recs.push(
      rankRec(
        'c-l',
        'الأكثر خسارة',
        fromAgg(agg, (a) => a.l),
      ),
    )
    recs.push(
      rankRec(
        'c-gf',
        'الأكثر أهدافًا مسجّلة',
        fromAgg(agg, (a) => a.gf),
      ),
    )
    recs.push(
      rankRec(
        'c-ga',
        'الأكثر أهدافًا مستقبلة',
        fromAgg(agg, (a) => a.ga),
      ),
    )
    const pctOpts = (f: (a: Agg) => number) => ({
      minPlayed: 5,
      min: 0.0001,
      display: (a: Agg) => `${pct(f(a), a.played)}%`,
    })
    recs.push(
      rankRec(
        'c-wp',
        'أعلى نسبة فوز (5 مباريات فأكثر)',
        fromAgg(
          agg,
          (a) => a.w / a.played,
          pctOpts((a) => a.w),
        ),
      ),
    )
    recs.push(
      rankRec(
        'c-dp',
        'أعلى نسبة تعادل (5 مباريات فأكثر)',
        fromAgg(
          agg,
          (a) => a.d / a.played,
          pctOpts((a) => a.d),
        ),
      ),
    )
    recs.push(
      rankRec(
        'c-lp',
        'أعلى نسبة خسارة (5 مباريات فأكثر)',
        fromAgg(
          agg,
          (a) => a.l / a.played,
          pctOpts((a) => a.l),
        ),
      ),
    )
    const avg = (f: (a: Agg) => number) => ({
      minPlayed: 5,
      min: 0.0001,
      display: (a: Agg) => fmt2(f(a) / a.played),
    })
    recs.push(
      rankRec(
        'c-gfa',
        'أعلى معدل أهداف مسجّلة (5 مباريات فأكثر)',
        fromAgg(
          agg,
          (a) => a.gf / a.played,
          avg((a) => a.gf),
        ),
      ),
    )
    recs.push(
      rankRec(
        'c-gaa',
        'أعلى معدل أهداف مستقبلة (5 مباريات فأكثر)',
        fromAgg(
          agg,
          (a) => a.ga / a.played,
          avg((a) => a.ga),
        ),
      ),
    )
    const spells = coachSpells(data.matches, T)
    const spellCount = new Map<
      string,
      { label: string; value: number; to?: string }
    >()
    for (const s of spells)
      bump(spellCount, s.coach.id, s.coach.name_ar, `/coaches/${s.coach.id}`)
    recs.push(rankRec('c-spells', 'الأكثر فترات', ranked(spellCount)))
    recs.push({
      id: 'c-longest',
      title: 'أطول فترة لمدرب',
      items: spells
        .map((s, i) => {
          const f = s.matches[0].match_date
          const l = s.matches[s.matches.length - 1].match_date
          const d = daysBetween(f, l)
          const y = Math.floor((d + 1) / 365)
          return {
            key: `${s.coach.id}-${i}`,
            label: s.coach.name_ar,
            value: d,
            display: y ? `${y} سنة و ${d + 1 - y * 365} يوم` : `${d + 1} يوم`,
            note: `${s.matches.length} مباراة`,
            to: `/coaches/${s.coach.id}`,
          }
        })
        .sort((a, b) => b.value - a.value),
    })
    categories.push({ id: 'coaches', title: 'المدربون', records: recs })
  }

  // ========================================================================= 4
  {
    const recs: RecordDef[] = []
    const gf = (m: MatchRow) => goalsFor(m, T)[0]
    const sum = (list: MatchRow[]) => list.reduce((n, m) => n + gf(m), 0)
    recs.push(countRec('g-total', 'مجموع الأهداف', sum(played)))
    for (const v of VENUES.slice(1)) {
      const list = played.filter(venueFilter(v.id))
      recs.push(
        countRec(
          `g-${v.id}`,
          `الأهداف${v.suffix}`,
          sum(list),
          list.filter((m) => gf(m) > 0),
        ),
      )
    }
    for (const v of VENUES) {
      const list = played.filter(venueFilter(v.id))
      recs.push(
        countRec(
          `g-avg-${v.id}`,
          `معدل الأهداف لكل مباراة${v.suffix}`,
          list.length ? fmt2(sum(list) / list.length) : '—',
        ),
      )
    }
    const withMinute = myGoals.filter((g) => g.minute != null)
    const halfCount = (h: number) => withMinute.filter((g) => half(g) === h)
    const mOf = (gs: RGoal[]) =>
      [...new Set(gs.map((g) => g.match_id))].map((id) => byId.get(id)!)
    for (const [h, t] of [
      [1, 'أهداف الشوط الأول'],
      [2, 'أهداف الشوط الثاني'],
      [3, 'أهداف الشوط الإضافي الأول'],
      [4, 'أهداف الشوط الإضافي الثاني'],
    ] as const)
      recs.push(
        countRec(`g-half-${h}`, t, halfCount(h).length, mOf(halfCount(h))),
      )
    const pens = myGoals.filter((g) => g.is_penalty)
    recs.push(countRec('g-pens', 'أهداف ضربات الجزاء', pens.length, mOf(pens)))
    const own = myGoals.filter((g) => g.is_own_goal)
    recs.push(countRec('g-own', 'أهداف عكسية لصالحه', own.length, mOf(own)))
    const golden = myGoals.filter((g) => g.decisive === 'golden')
    const silver = myGoals.filter((g) => g.decisive === 'silver')
    recs.push(
      countRec('g-golden', 'الأهداف الذهبية', golden.length, mOf(golden)),
    )
    recs.push(
      countRec('g-silver', 'الأهداف الفضية', silver.length, mOf(silver)),
    )
    const awarded = played.filter((m) => m.score_is_awarded)
    if (awarded.length)
      recs.push(
        countRec('g-awarded', 'مباريات بنتيجة إدارية', awarded.length, awarded),
      )
    recs.push({
      id: 'g-fastest',
      title: 'أسرع هدف',
      items: withMinute
        .filter((g) => !g.is_own_goal)
        .sort(
          (a, b) =>
            a.minute! - b.minute! ||
            (a.stoppage_minute ?? 0) - (b.stoppage_minute ?? 0),
        )
        .map((g, i) => ({
          key: `${g.match_id}-${i}`,
          label: g.scorer?.name_ar ?? 'غير معروف',
          value: -g.minute!,
          display: `الدقيقة ${g.minute}`,
          match: byId.get(g.match_id),
          to: `/matches/${g.match_id}`,
        })),
    })
    {
      const inAt = new Map<string, number>()
      for (const a of data.apps)
        if (!a.is_starter && a.minute_in != null)
          inAt.set(`${a.match_id}:${a.player_id}`, a.minute_in)
      recs.push({
        id: 'g-fastest-sub',
        title: 'أسرع هدف لبديل بعد دخوله',
        items: withMinute
          .filter(
            (g) =>
              !g.is_own_goal && inAt.has(`${g.match_id}:${g.scorer_player_id}`),
          )
          .map((g) => ({
            g,
            after: g.minute! - inAt.get(`${g.match_id}:${g.scorer_player_id}`)!,
          }))
          .filter((x) => x.after >= 0)
          .sort((a, b) => a.after - b.after)
          .map(({ g, after }, i) => ({
            key: `${g.match_id}-${i}`,
            label: g.scorer?.name_ar ?? '—',
            value: -after,
            display: after <= 1 ? 'بعد دقيقة واحدة' : `بعد ${after} دقائق`,
            match: byId.get(g.match_id),
            to: `/matches/${g.match_id}`,
          })),
      })
    }
    {
      const labels = [
        '1-15',
        '16-30',
        '31-45',
        '46-60',
        '61-75',
        '76-90',
        '90+',
      ]
      const b = new Map<string, { label: string; value: number }>()
      for (const g of withMinute) {
        const i =
          g.minute! > 90
            ? 6
            : Math.min(5, Math.floor((Math.max(1, g.minute!) - 1) / 15))
        bump(b, labels[i], `الدقائق (${labels[i]})`)
      }
      recs.push(rankRec('g-quarter', 'أكثر ربع ساعة شهد أهدافًا', ranked(b)))
    }
    const posLabel: Record<string, string> = {
      GK: 'حراس المرمى',
      DF: 'لاعبي الدفاع',
      MF: 'لاعبي الوسط',
      FW: 'لاعبي الهجوم',
    }
    for (const pos of ['GK', 'DF', 'MF', 'FW'])
      recs.push(
        countRec(
          `g-pos-${pos}`,
          `أهداف ${posLabel[pos]}`,
          scorerGoals.filter((g) => g.scorer!.position === pos).length,
        ),
      )
    categories.push({
      id: 'goals',
      title: 'الأهداف',
      records: recs,
      note: 'توزيع الأهداف على الأشواط والدقائق من الأهداف ذات الدقيقة المعروفة فقط.',
    })
  }

  // ========================================================================= 5
  {
    const recs: RecordDef[] = []
    const scored = myGoals.filter((g) => g.is_penalty)
    const missed = data.missed.filter(
      (p) => p.team_id === T && byId.has(p.match_id),
    )
    const mOf = (ids: string[]) => [...new Set(ids)].map((id) => byId.get(id)!)
    recs.push(
      countRec(
        'pk-total',
        'عدد ضربات الجزاء',
        scored.length + missed.length,
        mOf([...scored, ...missed].map((x) => x.match_id)),
      ),
    )
    recs.push(
      countRec(
        'pk-scored',
        'ضربات الجزاء المسجّلة',
        scored.length,
        mOf(scored.map((g) => g.match_id)),
      ),
    )
    recs.push(
      countRec(
        'pk-missed',
        'ضربات الجزاء المهدرة',
        missed.length,
        mOf(missed.map((p) => p.match_id)),
      ),
    )
    recs.push({
      id: 'pk-fastest',
      title: 'أسرع ضربة جزاء مسجّلة',
      items: scored
        .filter((g) => g.minute != null)
        .sort((a, b) => a.minute! - b.minute!)
        .map((g, i) => ({
          key: `${g.match_id}-${i}`,
          label: g.scorer?.name_ar ?? '—',
          value: -g.minute!,
          display: `الدقيقة ${g.minute}`,
          match: byId.get(g.match_id),
          to: `/matches/${g.match_id}`,
        })),
    })
    const takers = new Map<
      string,
      { label: string; value: number; to?: string }
    >()
    for (const g of scored)
      if (g.scorer)
        bump(takers, g.scorer.id, g.scorer.name_ar, pTo(g.scorer.id))
    for (const p of missed)
      if (p.player)
        bump(takers, p.player.id, p.player.name_ar, pTo(p.player.id))
    recs.push(rankRec('pk-takers', 'أكثر لاعب سدّد ضربات جزاء', ranked(takers)))
    recs.push(
      rankRec(
        'pk-scorers',
        'أكثر لاعب سجّل ضربات جزاء',
        goalsWhere((g) => g.is_penalty),
      ),
    )
    const missers = new Map<
      string,
      { label: string; value: number; to?: string }
    >()
    for (const p of missed)
      if (p.player)
        bump(missers, p.player.id, p.player.name_ar, pTo(p.player.id))
    recs.push(
      rankRec('pk-missers', 'أكثر لاعب أهدر ضربات جزاء', ranked(missers)),
    )
    for (const v of VENUES.slice(1)) {
      const n = [...scored, ...missed].filter(
        (x) => venueOf(byId.get(x.match_id)!, T) === v.id,
      ).length
      recs.push(countRec(`pk-${v.id}`, `ضربات الجزاء${v.suffix}`, n))
    }
    const vsOpp = new Map<
      string,
      { label: string; value: number; to?: string }
    >()
    const perMatch = new Map<string, number>()
    for (const x of [...scored, ...missed]) {
      const m = byId.get(x.match_id)!
      const o = opp(m)
      if (o) bump(vsOpp, o.id, o.name_ar, `/clubs/${o.id}`)
      perMatch.set(m.id, (perMatch.get(m.id) ?? 0) + 1)
    }
    recs.push(
      rankRec('pk-opp', 'أكثر فريق احتُسبت أمامه ضربات جزاء', ranked(vsOpp)),
    )
    recs.push({
      id: 'pk-match',
      title: 'أكثر مباراة احتُسبت فيها ضربات جزاء له',
      items: matchItems(
        [...perMatch.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([id]) => byId.get(id)!),
        (m) => perMatch.get(m.id)!,
      ),
    })
    categories.push({ id: 'penalties', title: 'ضربات الجزاء', records: recs })
  }

  // ========================================================================= 6
  {
    const recs: RecordDef[] = []
    const res = (m: MatchRow) => resultFor(m, T)
    const W = played.filter((m) => res(m) === 'W')
    const D = played.filter((m) => res(m) === 'D')
    const L = played.filter((m) => res(m) === 'L')
    recs.push(countRec('m-total', 'عدد المباريات', played.length))
    recs.push(countRec('m-w', 'المباريات التي انتهت بالفوز', W.length, W))
    recs.push(
      countRec(
        'm-d0',
        'المباريات التي انتهت بالتعادل السلبي',
        D.filter((m) => m.home_score === 0).length,
        D.filter((m) => m.home_score === 0),
      ),
    )
    recs.push(
      countRec(
        'm-d1',
        'المباريات التي انتهت بالتعادل الإيجابي',
        D.filter((m) => m.home_score! > 0).length,
        D.filter((m) => m.home_score! > 0),
      ),
    )
    recs.push(countRec('m-l', 'المباريات التي انتهت بالخسارة', L.length, L))
    const et = played.filter((m) => m.decided_by === 'extra_time')
    recs.push(countRec('m-et', 'مباريات حُسمت في الوقت الإضافي', et.length, et))
    const sh = played.filter((m) => m.home_pens != null && m.away_pens != null)
    const shW = sh.filter((m) =>
      m.home_team_id === T
        ? m.home_pens! > m.away_pens!
        : m.away_pens! > m.home_pens!,
    )
    recs.push(countRec('m-sh', 'مباريات حُسمت بركلات الترجيح', sh.length, sh))
    recs.push(countRec('m-shw', 'الفوز بركلات الترجيح', shW.length, shW))
    recs.push(
      countRec(
        'm-shl',
        'الخسارة بركلات الترجيح',
        sh.length - shW.length,
        sh.filter((m) => !shW.includes(m)),
      ),
    )
    const wo = data.matches.filter(
      (m) => m.status === 'walkover' || m.score_is_awarded,
    )
    recs.push(
      countRec('m-wo', 'مباريات انتهت إداريًا / بالانسحاب', wo.length, wo),
    )
    for (const v of VENUES.slice(1)) {
      const list = played.filter(venueFilter(v.id))
      recs.push(
        countRec(`m-n-${v.id}`, `عدد المباريات${v.suffix}`, list.length, list),
      )
      for (const [r, t] of [
        ['W', 'الفوز'],
        ['D', 'التعادل'],
        ['L', 'الخسارة'],
      ] as const) {
        const l2 = list.filter((m) => res(m) === r)
        recs.push(
          countRec(`m-${r}-${v.id}`, `مرات ${t}${v.suffix}`, l2.length, l2),
        )
      }
    }
    const margin = (m: MatchRow) => {
      const [a, b] = goalsFor(m, T)
      return a - b
    }
    const total = (m: MatchRow) => m.home_score! + m.away_score!
    recs.push({
      id: 'm-big-w',
      title: 'أكبر فوز',
      items: matchItems(
        [...W].sort((a, b) => margin(b) - margin(a) || total(b) - total(a)),
        margin,
      ),
    })
    recs.push({
      id: 'm-big-d',
      title: 'أكبر تعادل',
      items: matchItems(
        [...D].sort((a, b) => total(b) - total(a)),
        total,
      ),
    })
    recs.push({
      id: 'm-big-l',
      title: 'أكبر خسارة',
      items: matchItems(
        [...L].sort((a, b) => margin(a) - margin(b) || total(b) - total(a)),
        (m) => -margin(m),
      ),
    })
    recs.push({
      id: 'm-most-goals',
      title: 'أكثر مباراة شهدت أهدافًا',
      items: matchItems(
        [...played].sort((a, b) => total(b) - total(a)),
        total,
      ),
    })
    {
      const sl = new Map<string, { label: string; value: number }>()
      for (const m of played) {
        const [a, b] = goalsFor(m, T)
        const hi = Math.max(a, b)
        const lo = Math.min(a, b)
        bump(sl, `${hi}-${lo}`, `${hi} - ${lo}`)
      }
      recs.push(rankRec('m-scoreline', 'أكثر نتيجة تكررت', ranked(sl)))
    }
    const streak = (
      id: string,
      title: string,
      pred: (m: MatchRow) => boolean,
    ) => recs.push({ id, title, items: runItems(runs(played, pred)) })
    streak('m-s-w', 'أطول سلسلة انتصارات متتالية', (m) => res(m) === 'W')
    streak('m-s-d', 'أطول سلسلة تعادلات متتالية', (m) => res(m) === 'D')
    streak('m-s-l', 'أطول سلسلة خسائر متتالية', (m) => res(m) === 'L')
    streak('m-s-unb', 'أطول سلسلة دون خسارة', (m) => res(m) !== 'L')
    streak('m-s-winless', 'أطول سلسلة دون فوز', (m) => res(m) !== 'W')
    streak(
      'm-s-noscore',
      'أطول سلسلة دون تسجيل',
      (m) => goalsFor(m, T)[0] === 0,
    )
    streak(
      'm-s-clean',
      'أطول سلسلة دون استقبال أهداف',
      (m) => goalsFor(m, T)[1] === 0,
    )
    const scoredIn = played.filter((m) => goalsFor(m, T)[0] > 0)
    const conceded = played.filter((m) => goalsFor(m, T)[1] > 0)
    recs.push(
      countRec('m-scored', 'مباريات سجّل فيها', scoredIn.length, scoredIn),
    )
    recs.push(
      countRec(
        'm-blank',
        'مباريات لم يسجّل فيها',
        played.length - scoredIn.length,
        played.filter((m) => !scoredIn.includes(m)),
      ),
    )
    recs.push(
      countRec('m-conc', 'مباريات استقبل فيها', conceded.length, conceded),
    )
    recs.push(
      countRec(
        'm-cs',
        'مباريات بشباك نظيفة',
        played.length - conceded.length,
        played.filter((m) => !conceded.includes(m)),
      ),
    )
    {
      const xi = new Map<string, string>()
      for (const m of played) {
        const ids = data.apps
          .filter((a) => a.match_id === m.id && a.is_starter)
          .map((a) => a.player_id)
        if (ids.length >= 11) xi.set(m.id, ids.sort().join(','))
      }
      const list = played.filter((m) => xi.has(m.id))
      const out: { len: number; from: MatchRow; to: MatchRow }[] = []
      let i = 0
      while (i < list.length) {
        let j = i
        while (
          j + 1 < list.length &&
          xi.get(list[j + 1].id) === xi.get(list[i].id)
        )
          j++
        out.push({ len: j - i + 1, from: list[i], to: list[j] })
        i = j + 1
      }
      recs.push({
        id: 'm-same-xi',
        title: 'أكثر مباريات متتالية بنفس التشكيلة الأساسية',
        items: runItems(
          out.filter((x) => x.len >= 2).sort((a, b) => b.len - a.len),
        ),
      })
    }
    categories.push({ id: 'matches', title: 'المباريات', records: recs })
  }

  // ========================================================================= 7
  {
    const recs: RecordDef[] = []
    const offs = data.officials.filter((o) => byId.has(o.match_id) && o.referee)
    const role = (r: string[]) => {
      const map = new Map<
        string,
        { label: string; value: number; to?: string }
      >()
      for (const o of offs)
        if (r.includes(o.role))
          bump(
            map,
            o.referee!.id,
            o.referee!.name_ar,
            `/referees/${o.referee!.id}`,
          )
      return ranked(map)
    }
    recs.push(
      rankRec('r-main', 'أكثر حكم ساحة أدار مبارياته', role(['referee'])),
    )
    recs.push(
      rankRec('r-ast', 'أكثر حكم مساعد', role(['assistant_1', 'assistant_2'])),
    )
    recs.push(rankRec('r-4th', 'أكثر حكم رابع', role(['fourth'])))
    recs.push(rankRec('r-var', 'أكثر حكم فيديو', role(['var', 'avar'])))
    const main = offs.filter((o) => o.role === 'referee')
    const mainBy = new Map(main.map((o) => [o.match_id, o.referee!]))
    const pens = new Map<
      string,
      { label: string; value: number; to?: string }
    >()
    for (const x of [
      ...myGoals.filter((g) => g.is_penalty),
      ...data.missed.filter((p) => p.team_id === T),
    ]) {
      const r = mainBy.get(x.match_id)
      if (r) bump(pens, r.id, r.name_ar, `/referees/${r.id}`)
    }
    recs.push(rankRec('r-pens', 'أكثر حكم احتسب له ضربات جزاء', ranked(pens)))
    const localRef = main.filter(
      (o) =>
        !o.referee!.nationality_country_code ||
        o.referee!.nationality_country_code === 'BH',
    )
    recs.push(
      countRec(
        'r-local',
        'مباريات أدارها حكام مواطنون',
        localRef.length,
        localRef.map((o) => byId.get(o.match_id)!),
      ),
    )
    recs.push(
      countRec(
        'r-foreign',
        'مباريات أدارها حكام أجانب',
        main.length - localRef.length,
      ),
    )
    const nat = new Map<string, { label: string; value: number }>()
    for (const o of main)
      if (!localRef.includes(o))
        bump(
          nat,
          o.referee!.country?.name_ar ?? '—',
          o.referee!.country?.name_ar ?? '—',
        )
    recs.push(rankRec('r-nat', 'أكثر جنسيات الحكام الأجانب', ranked(nat)))
    const perRef = new Map<
      string,
      { label: string; to: string; n: number; y: number; r: number }
    >()
    for (const o of main) {
      const cur = perRef.get(o.referee!.id) ?? {
        label: o.referee!.name_ar,
        to: `/referees/${o.referee!.id}`,
        n: 0,
        y: 0,
        r: 0,
      }
      cur.n++
      const c = cards.get(o.match_id)
      if (c) {
        cur.y += c.y
        cur.r += c.r
      }
      perRef.set(o.referee!.id, cur)
    }
    const refRank = (
      f: (x: { n: number; y: number; r: number }) => number,
      minN = 1,
      display?: (x: { n: number; y: number; r: number }) => string,
    ) =>
      [...perRef.entries()]
        .filter(([, x]) => x.n >= minN)
        .map(([k, x]) => ({
          key: k,
          label: x.label,
          to: x.to,
          value: f(x),
          display: display?.(x),
          note: `${x.n} مباراة`,
        }))
        .filter((x) => x.value > 0)
        .sort((a, b) => b.value - a.value)
    recs.push(
      rankRec(
        'r-y',
        'أكثر حكم أشهر بطاقات صفراء',
        refRank((x) => x.y),
      ),
    )
    recs.push(
      rankRec(
        'r-r',
        'أكثر حكم أشهر بطاقات حمراء',
        refRank((x) => x.r),
      ),
    )
    recs.push(
      rankRec(
        'r-ya',
        'أعلى معدل بطاقات صفراء (3 مباريات فأكثر)',
        refRank(
          (x) => x.y / x.n,
          3,
          (x) => fmt2(x.y / x.n),
        ),
      ),
    )
    recs.push(
      rankRec(
        'r-ra',
        'أعلى معدل بطاقات حمراء (3 مباريات فأكثر)',
        refRank(
          (x) => x.r / x.n,
          3,
          (x) => fmt2(x.r / x.n),
        ),
      ),
    )
    categories.push({
      id: 'referees',
      title: 'الحكام',
      records: recs,
      note: 'البطاقات المحتسبة هي بطاقات لاعبي هذا الفريق الموثّقة، بتشكيلة أو بدونها.',
    })
  }

  // ========================================================================= 8
  {
    const recs: RecordDef[] = []
    // Individual player cards (2nd yellow = a yellow AND a sending-off).
    interface Card {
      kind: 'Y' | 'R' | 'R2'
      minute: number | null
      c: CardRecord
    }
    const list: Card[] = []
    for (const c of myCards) {
      if (c.card_type === 'yellow')
        list.push({ kind: 'Y', minute: c.minute, c })
      else if (c.card_type === 'second_yellow') {
        list.push({ kind: 'Y', minute: c.minute, c })
        list.push({ kind: 'R2', minute: c.minute, c })
      } else list.push({ kind: 'R', minute: c.minute, c })
    }
    const ys = list.filter((x) => x.kind === 'Y')
    const rs = list.filter((x) => x.kind !== 'Y')
    const mOf = (cs: Card[]) =>
      [...new Set(cs.map((x) => x.c.match_id))].map((id) => byId.get(id)!)
    // Team totals include documented totals without names (counted once).
    let teamY = 0
    let teamR = 0
    for (const [mid, v] of cards)
      if (byId.has(mid)) {
        teamY += v.y
        teamR += v.r
      }
    recs.push(countRec('k-y', 'عدد البطاقات الصفراء', teamY, mOf(ys)))
    recs.push(countRec('k-r', 'عدد البطاقات الحمراء', teamR, mOf(rs)))
    recs.push(
      countRec(
        'k-rd',
        'البطاقات الحمراء المباشرة',
        rs.filter((x) => x.kind === 'R').length,
        mOf(rs.filter((x) => x.kind === 'R')),
      ),
    )
    recs.push(
      countRec(
        'k-r2',
        'البطاقات الحمراء كإنذار ثانٍ',
        rs.filter((x) => x.kind === 'R2').length,
        mOf(rs.filter((x) => x.kind === 'R2')),
      ),
    )
    // Averages only over matches whose card data is known to be complete:
    // "no cards recorded" is not "no cards" (brief §36).
    const known = played.filter((m) => {
      const st = data.cardStatus.get(m.id)
      return st === 'complete' || st === 'none_confirmed'
    })
    let ky = 0
    let kr = 0
    for (const m of known) {
      const v = cards.get(m.id)
      ky += v?.y ?? 0
      kr += v?.r ?? 0
    }
    recs.push(
      countRec(
        'k-ya',
        `معدل البطاقات الصفراء لكل مباراة (${known.length} مباراة بيانات بطاقاتها مكتملة)`,
        known.length ? fmt2(ky / known.length) : '—',
      ),
    )
    recs.push(
      countRec(
        'k-ra',
        `معدل البطاقات الحمراء لكل مباراة (${known.length} مباراة بيانات بطاقاتها مكتملة)`,
        known.length ? fmt2(kr / known.length) : '—',
      ),
    )
    recs.push(
      rankRec(
        'k-py',
        'أكثر لاعب نال بطاقات صفراء',
        pRank((p) => p.y),
      ),
    )
    recs.push(
      rankRec(
        'k-pr',
        'أكثر لاعب طُرد',
        pRank((p) => p.r),
      ),
    )
    const timed = (cs: Card[]) =>
      cs.filter((x) => x.minute != null) as (Card & { minute: number })[]
    const byHalf = (cs: Card[], h: number) =>
      timed(cs).filter((x) => half(x) === h || (h === 3 && (half(x) ?? 0) >= 3))
    for (const [h, t] of [
      [1, 'الشوط الأول'],
      [2, 'الشوط الثاني'],
      [3, 'الأشواط الإضافية'],
    ] as const) {
      recs.push(
        countRec(
          `k-y-h${h}`,
          `بطاقات صفراء في ${t}`,
          byHalf(ys, h).length,
          mOf(byHalf(ys, h)),
        ),
      )
      recs.push(
        countRec(
          `k-r-h${h}`,
          `بطاقات حمراء في ${t}`,
          byHalf(rs, h).length,
          mOf(byHalf(rs, h)),
        ),
      )
    }
    const quarter = (cs: Card[]) => {
      const labels = [
        '1-15',
        '16-30',
        '31-45',
        '46-60',
        '61-75',
        '76-90',
        '90+',
      ]
      const b = new Map<string, { label: string; value: number }>()
      for (const x of timed(cs)) {
        const i =
          x.minute > 90
            ? 6
            : Math.min(5, Math.floor((Math.max(1, x.minute) - 1) / 15))
        bump(b, labels[i], `الدقائق (${labels[i]})`)
      }
      return ranked(b)
    }
    recs.push(rankRec('k-qy', 'أكثر ربع ساعة شهد بطاقات صفراء', quarter(ys)))
    recs.push(rankRec('k-qr', 'أكثر ربع ساعة شهد بطاقات حمراء', quarter(rs)))
    const fastest = (cs: Card[]) =>
      timed(cs)
        .sort((a, b) => a.minute - b.minute)
        .map((x, i) => ({
          key: `${x.c.match_id}-${i}`,
          label: x.c.player?.name_ar ?? 'لاعب غير معروف',
          value: -x.minute,
          display: `الدقيقة ${x.minute}`,
          match: byId.get(x.c.match_id),
          to: `/matches/${x.c.match_id}`,
        }))
    recs.push({ id: 'k-fy', title: 'أسرع بطاقة صفراء', items: fastest(ys) })
    recs.push({ id: 'k-fr', title: 'أسرع بطاقة حمراء', items: fastest(rs) })
    categories.push({
      id: 'cards',
      title: 'البطاقات الملونة',
      records: recs,
      note: 'من البطاقات الموثّقة (بتشكيلة أو بدونها) وإجماليات الفرق الموثّقة؛ بطاقات المدربين والأجهزة الفنية منفصلة.',
    })
  }

  // ========================================================================= 9
  {
    const recs: RecordDef[] = []
    const CONT: Record<string, string> = {
      asia: 'آسيا',
      africa: 'أفريقيا',
      europe: 'أوروبا',
      north_america: 'أمريكا الشمالية',
      south_america: 'أمريكا الجنوبية',
      oceania: 'أوقيانوسيا',
    }
    const levels: {
      id: string
      noun: string
      key: (m: MatchRow) => { key: string; label: string; to?: string } | null
    }[] = [
      {
        id: 'continent',
        noun: 'قارة',
        key: (m) => {
          const code = (m as RMatch).stadium?.country?.code
          const c = code ? data.continents.get(code) : undefined
          return c ? { key: c, label: CONT[c] ?? c } : null
        },
      },
      {
        id: 'country',
        noun: 'دولة',
        key: (m) => {
          const c = (m as RMatch).stadium?.country
          return c
            ? { key: c.code, label: c.name_ar, to: `/countries/${c.code}` }
            : null
        },
      },
      {
        id: 'city',
        noun: 'مدينة',
        key: (m) => {
          const c = (m as RMatch).stadium?.city
          return c
            ? { key: c, label: c, to: `/cities/${encodeURIComponent(c)}` }
            : null
        },
      },
      {
        id: 'stadium',
        noun: 'ملعب',
        key: (m) => {
          const s = (m as RMatch).stadium
          return s
            ? { key: s.id, label: s.name_ar, to: `/stadiums/${s.id}` }
            : null
        },
      },
    ]
    const counts: { id: string; t: string; f: (a: Agg) => number }[] = [
      { id: 'played', t: 'لعب فيها', f: (a) => a.played },
      { id: 'w', t: 'فاز فيها', f: (a) => a.w },
      { id: 'd', t: 'تعادل فيها', f: (a) => a.d },
      { id: 'l', t: 'خسر فيها', f: (a) => a.l },
      { id: 'gf', t: 'سجّل فيها أهدافًا', f: (a) => a.gf },
      { id: 'ga', t: 'استقبل فيها أهدافًا', f: (a) => a.ga },
      { id: 'y', t: 'شهدت بطاقات صفراء', f: (a) => a.y },
      { id: 'r', t: 'شهدت بطاقات حمراء', f: (a) => a.r },
    ]
    const rates: {
      id: string
      t: string
      f: (a: Agg) => number
      d: (a: Agg) => string
    }[] = [
      {
        id: 'wp',
        t: 'نسبة فوز',
        f: (a) => a.w / a.played,
        d: (a) => `${pct(a.w, a.played)}%`,
      },
      {
        id: 'dp',
        t: 'نسبة تعادل',
        f: (a) => a.d / a.played,
        d: (a) => `${pct(a.d, a.played)}%`,
      },
      {
        id: 'lp',
        t: 'نسبة خسارة',
        f: (a) => a.l / a.played,
        d: (a) => `${pct(a.l, a.played)}%`,
      },
      {
        id: 'gfa',
        t: 'معدل تسجيل أهداف لكل مباراة',
        f: (a) => a.gf / a.played,
        d: (a) => fmt2(a.gf / a.played),
      },
      {
        id: 'gaa',
        t: 'معدل استقبال أهداف لكل مباراة',
        f: (a) => a.ga / a.played,
        d: (a) => fmt2(a.ga / a.played),
      },
    ]
    for (const lv of levels) {
      const agg = aggregate(played, T, lv.key, cards)
      for (const c of counts)
        recs.push(
          rankRec(
            `v-${lv.id}-${c.id}`,
            `أكثر ${lv.noun} ${c.t}`,
            fromAgg(agg, c.f),
          ),
        )
      for (const r of rates)
        recs.push(
          rankRec(
            `v-${lv.id}-${r.id}`,
            `أعلى ${lv.noun} ${r.t} (3 مباريات فأكثر)`,
            fromAgg(agg, r.f, { minPlayed: 3, min: 0.0001, display: r.d }),
          ),
        )
    }
    categories.push({
      id: 'venues',
      title: 'الملاعب والمدن',
      records: recs,
      note: 'من المباريات المحدَّد ملعبها؛ القارة من دولة الملعب.',
    })
  }

  // ======================================================================== 10
  {
    const recs: RecordDef[] = []
    const withCrowd = played.filter((m) => m.attendance != null)
    for (const v of VENUES)
      recs.push({
        id: `a-${v.id}`,
        title: `أعلى حضور جماهيري${v.suffix}`,
        items: matchItems(
          withCrowd
            .filter(venueFilter(v.id))
            .sort((a, b) => b.attendance! - a.attendance!),
          (m) => m.attendance!,
          (m) => m.attendance!.toLocaleString('en'),
        ),
      })
    const total = withCrowd.reduce((n, m) => n + m.attendance!, 0)
    recs.push(
      countRec(
        'a-total',
        'مجموع الحضور المسجّل',
        total ? total.toLocaleString('en') : '—',
      ),
    )
    recs.push(
      countRec(
        'a-avg',
        'معدل الحضور',
        withCrowd.length
          ? Math.round(total / withCrowd.length).toLocaleString('en')
          : '—',
        withCrowd,
      ),
    )
    categories.push({
      id: 'attendance',
      title: 'الحضور الجماهيري',
      records: recs,
    })
  }

  // ======================================================================== 11
  {
    const recs: RecordDef[] = []
    const levels = [
      {
        id: 'year',
        noun: 'عام',
        key: (m: MatchRow) => ({
          key: m.match_date.slice(0, 4),
          label: m.match_date.slice(0, 4),
        }),
      },
      {
        id: 'month',
        noun: 'شهر',
        key: (m: MatchRow) => ({
          key: String(dateOf(m).getMonth()),
          label: MONTHS[dateOf(m).getMonth()],
        }),
      },
      {
        id: 'day',
        noun: 'يوم',
        key: (m: MatchRow) => ({
          key: String(dateOf(m).getDay()),
          label: DAYS[dateOf(m).getDay()],
        }),
      },
    ]
    const counts: { id: string; t: string; f: (a: Agg) => number }[] = [
      { id: 'played', t: 'لعب فيه', f: (a) => a.played },
      { id: 'w', t: 'فاز فيه', f: (a) => a.w },
      { id: 'd', t: 'تعادل فيه', f: (a) => a.d },
      { id: 'l', t: 'خسر فيه', f: (a) => a.l },
      { id: 'gf', t: 'سجّل فيه أهدافًا', f: (a) => a.gf },
      { id: 'ga', t: 'استقبل فيه أهدافًا', f: (a) => a.ga },
      { id: 'y', t: 'شهد بطاقات صفراء', f: (a) => a.y },
      { id: 'r', t: 'شهد بطاقات حمراء', f: (a) => a.r },
    ]
    const rates: {
      id: string
      t: string
      f: (a: Agg) => number
      d: (a: Agg) => string
    }[] = [
      {
        id: 'wp',
        t: 'نسبة فوز',
        f: (a) => a.w / a.played,
        d: (a) => `${pct(a.w, a.played)}%`,
      },
      {
        id: 'dp',
        t: 'نسبة تعادل',
        f: (a) => a.d / a.played,
        d: (a) => `${pct(a.d, a.played)}%`,
      },
      {
        id: 'lp',
        t: 'نسبة خسارة',
        f: (a) => a.l / a.played,
        d: (a) => `${pct(a.l, a.played)}%`,
      },
      {
        id: 'gfa',
        t: 'معدل تسجيل أهداف',
        f: (a) => a.gf / a.played,
        d: (a) => fmt2(a.gf / a.played),
      },
      {
        id: 'gaa',
        t: 'معدل استقبال أهداف',
        f: (a) => a.ga / a.played,
        d: (a) => fmt2(a.ga / a.played),
      },
    ]
    for (const lv of levels) {
      const agg = aggregate(played, T, lv.key, cards)
      for (const c of counts)
        recs.push(
          rankRec(
            `t-${lv.id}-${c.id}`,
            `أكثر ${lv.noun} ${c.t}`,
            fromAgg(agg, c.f),
          ),
        )
      for (const r of rates)
        recs.push(
          rankRec(
            `t-${lv.id}-${r.id}`,
            `أعلى ${lv.noun} ${r.t} (3 مباريات فأكثر)`,
            fromAgg(agg, r.f, { minPlayed: 3, min: 0.0001, display: r.d }),
          ),
        )
    }
    categories.push({
      id: 'time',
      title: 'الأعوام والأشهر والأيام',
      records: recs,
    })
  }

  // ======================================================================== 12
  {
    const recs: RecordDef[] = []
    const rows = data.rankings
    const to = `/clubs/${T}`
    const byRank = (
      pick: (r: Ranking) => number | null,
      best: boolean,
    ): RecItem[] =>
      rows
        .filter((r) => pick(r) != null)
        .sort((a, b) =>
          best
            ? pick(a)! - pick(b)! ||
              a.ranking_date.localeCompare(b.ranking_date)
            : pick(b)! - pick(a)!,
        )
        .map((r) => ({
          key: r.id,
          label: releaseLabel(r.ranking_date),
          value: best ? -pick(r)! : pick(r)!,
          display: String(pick(r)),
          to,
        }))
    if (rows.length) {
      const cur = rows[rows.length - 1]
      recs.push(
        countRec(
          'fr-current',
          `التصنيف الحالي (${releaseLabel(cur.ranking_date)})`,
          cur.world_rank,
        ),
      )
    }
    recs.push(countRec('fr-count', 'عدد إصدارات التصنيف المسجّلة', rows.length))
    recs.push(
      rankRec(
        'fr-best',
        'أفضل تصنيف عالمي',
        byRank((r) => r.world_rank, true),
      ),
    )
    recs.push(
      rankRec(
        'fr-worst',
        'أسوأ تصنيف عالمي',
        byRank((r) => r.world_rank, false),
      ),
    )
    const mv = movements(rows).filter((m) => m.change != null)
    recs.push({
      id: 'fr-rise',
      title: 'أكبر صعود بين إصدارين',
      items: mv
        .filter((m) => m.change! > 0)
        .sort((a, b) => b.change! - a.change!)
        .map((m) => ({
          key: m.r.id,
          label: releaseLabel(m.r.ranking_date),
          value: m.change!,
          display: `+${m.change}`,
          to,
        })),
    })
    recs.push({
      id: 'fr-drop',
      title: 'أكبر هبوط بين إصدارين',
      items: mv
        .filter((m) => m.change! < 0)
        .sort((a, b) => a.change! - b.change!)
        .map((m) => ({
          key: m.r.id,
          label: releaseLabel(m.r.ranking_date),
          value: -m.change!,
          display: String(m.change),
          to,
        })),
    })
    recs.push(
      rankRec(
        'fr-best-conf',
        'أفضل تصنيف آسيوي',
        byRank((r) => r.confederation_rank, true),
      ),
    )
    recs.push(
      rankRec(
        'fr-worst-conf',
        'أسوأ تصنيف آسيوي',
        byRank((r) => r.confederation_rank, false),
      ),
    )
    recs.push(
      rankRec(
        'fr-best-arab',
        'أفضل تصنيف عربي',
        byRank((r) => r.arab_rank, true),
      ),
    )
    recs.push(
      rankRec(
        'fr-worst-arab',
        'أسوأ تصنيف عربي',
        byRank((r) => r.arab_rank, false),
      ),
    )
    categories.push({
      id: 'ranking',
      title: 'التصنيف',
      records: recs,
      note: 'من إصدارات تصنيف الفيفا المُدخلة يدويًا (لوحة الإدارة ← تصنيف الفيفا).',
    })
  }

  return categories
}
