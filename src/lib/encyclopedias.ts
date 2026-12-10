// Encyclopedias computed from the whole archive (admin brief §13, §15, §16,
// §17, §19, §22). Nothing is inferred beyond what the matches and records
// document; each item links back to the match, player, team or edition.
import { periodBound } from './partialDate'
import { byDateAsc, goalsFor, isPlayed, resultFor } from './stats'
import { parseStage } from './stage'
import { isPlayerCard } from './cards'
import {
  buildParts,
  goalOrder,
  matchWinner,
  methodOf,
  type HGoal,
  type HMatch,
  type Part,
} from './h2h'
import type { Archive } from './archive'

const teamName = (m: HMatch, t: string) =>
  (m.home_team_id === t ? m.home : m.away)?.name_ar ?? '—'
const teamLogo = (m: HMatch, t: string) =>
  (m.home_team_id === t ? m.home : m.away)?.logo_url ?? null
const isClubMatch = (m: HMatch) =>
  m.home?.team_type !== 'national_team' && m.away?.team_type !== 'national_team'

// ---------------------------------------------------------------------------
// §15 Finals
// ---------------------------------------------------------------------------
export interface FinalRow {
  match: HMatch
  leg: string
  champion: string | null
  runnerUp: string | null
  referee: string | null
  scorers: {
    name: string
    teamId: string
    minute: string
    pid: string | null
  }[]
}
export function finals(a: Archive) {
  const list = a.matches
    .filter((m) => parseStage(m.stage).ko === 'النهائي')
    .sort(byDateAsc)
    .reverse()
  const editionOf = new Map(a.editions.map((e) => [e.id, e]))
  const rows: FinalRow[] = list.map((m) => {
    const e = m.cs ? editionOf.get(m.cs.id) : undefined
    const leg = parseStage(m.stage).leg
    let champion = e?.champion_team_id ?? null
    let runnerUp = e?.runner_up_team_id ?? null
    if (!champion && !leg) {
      champion = matchWinner(m)
      runnerUp = champion
        ? champion === m.home_team_id
          ? m.away_team_id
          : m.home_team_id
        : null
    }
    const ref =
      a.officials.find((o) => o.match_id === m.id && o.role === 'referee')
        ?.referee?.name_ar ??
      m.referee_name ??
      null
    const scorers = a.goals
      .filter((g) => g.match_id === m.id)
      .sort((x, y) => goalOrder(x) - goalOrder(y))
      .map((g) => ({
        pid: g.scorer_player_id,
        name:
          (g.scorer_player_id
            ? a.players.get(g.scorer_player_id)?.name_ar
            : null) ?? 'هداف غير معروف',
        teamId: g.team_id,
        minute:
          g.minute == null
            ? ''
            : `${g.minute}${g.stoppage_minute ? `+${g.stoppage_minute}` : ''}'`,
      }))
    return { match: m, leg, champion, runnerUp, referee: ref, scorers }
  })
  // Leaders in finals.
  const ids = new Set(list.map((m) => m.id))
  const tally = (key: (x: Part) => string | null) => {
    const map = new Map<string, number>()
    for (const p of [...buildParts(a).values()].filter((p) =>
      ids.has(p.matchId),
    )) {
      const k = key(p)
      if (k) map.set(k, (map.get(k) ?? 0) + 1)
    }
    return map
  }
  const teams = new Map<
    string,
    { id: string; name: string; logo: string | null; n: number; won: number }
  >()
  for (const r of rows) {
    if (r.leg === 'ذهاب') continue
    for (const t of [r.match.home_team_id, r.match.away_team_id]) {
      const cur = teams.get(t) ?? {
        id: t,
        name: teamName(r.match, t),
        logo: teamLogo(r.match, t),
        n: 0,
        won: 0,
      }
      cur.n++
      if (r.champion === t) cur.won++
      teams.set(t, cur)
    }
  }
  const goalsBy = new Map<string, number>()
  for (const g of a.goals)
    if (ids.has(g.match_id) && !g.is_own_goal && g.scorer_player_id)
      goalsBy.set(
        g.scorer_player_id,
        (goalsBy.get(g.scorer_player_id) ?? 0) + 1,
      )
  const apps = tally((p) => p.playerId)
  const named = (map: Map<string, number>, name: (id: string) => string) =>
    [...map.entries()]
      .map(([id, n]) => ({ id, name: name(id), n }))
      .sort((x, y) => y.n - x.n)
      .slice(0, 10)
  const coaches = new Map<string, number>()
  const coachName = new Map<string, string>()
  const refs = new Map<string, number>()
  const refName = new Map<string, string>()
  const stadiums = new Map<string, number>()
  const stadiumName = new Map<string, string>()
  for (const m of list) {
    for (const c of [m.home_coach, m.away_coach])
      if (c) {
        coaches.set(c.id, (coaches.get(c.id) ?? 0) + 1)
        coachName.set(c.id, c.name_ar)
      }
    const o = a.officials.find(
      (x) => x.match_id === m.id && x.role === 'referee',
    )?.referee
    if (o) {
      refs.set(o.id, (refs.get(o.id) ?? 0) + 1)
      refName.set(o.id, o.name_ar)
    }
    if (m.stadium) {
      stadiums.set(m.stadium.id, (stadiums.get(m.stadium.id) ?? 0) + 1)
      stadiumName.set(m.stadium.id, m.stadium.name_ar)
    }
  }
  const pName = (id: string) => a.players.get(id)?.name_ar ?? '—'
  return {
    rows,
    teams: [...teams.values()].sort((x, y) => y.n - x.n || y.won - x.won),
    scorers: named(goalsBy, pName),
    apps: named(apps, pName),
    coaches: named(coaches, (id) => coachName.get(id) ?? '—'),
    refs: named(refs, (id) => refName.get(id) ?? '—'),
    stadiums: named(stadiums, (id) => stadiumName.get(id) ?? '—'),
  }
}

// ---------------------------------------------------------------------------
// §19 Notable events
// ---------------------------------------------------------------------------
export interface EventItem {
  key: string
  match: HMatch
  who?: { id: string; name: string } | null
  teamId?: string | null
  note: string
}
export const EVENT_KINDS = [
  { id: 'own', label: 'الأهداف العكسية' },
  { id: 'golden', label: 'الأهداف الذهبية' },
  { id: 'silver', label: 'الأهداف الفضية' },
  { id: 'hattrick', label: 'الهاتريك' },
  { id: 'four', label: '4 أهداف أو أكثر' },
  { id: 'pens', label: 'ركلات الجزاء المسجلة' },
  { id: 'missed', label: 'ركلات الجزاء المهدرة' },
  { id: 'shootout', label: 'ركلات الترجيح' },
  { id: 'red', label: 'حالات الطرد' },
  { id: 'yellow', label: 'الإنذارات' },
  { id: 'comeback', label: 'العودة بعد التأخر' },
  { id: 'comeback2', label: 'العودة من التأخر بهدفين أو أكثر' },
  { id: 'latewin', label: 'انتصارات في الدقائق الأخيرة' },
  { id: 'latedraw', label: 'تعادلات في الدقائق الأخيرة' },
  { id: 'highest', label: 'المباريات الأكثر أهدافًا' },
  { id: 'extratime', label: 'مباريات بأشواط إضافية' },
  { id: 'earlyend', label: 'انتهت قبل اكتمال الوقت الإضافي' },
  { id: 'stopped', label: 'متوقفة أو ملغاة أو معادة' },
  { id: 'awarded', label: 'نتائج اعتبارية وقرارات إدارية' },
] as const
export type EventKind = (typeof EVENT_KINDS)[number]['id']

const minuteOf = (g: HGoal) =>
  g.minute == null
    ? ''
    : `${g.minute}${g.stoppage_minute ? `+${g.stoppage_minute}` : ''}'`

export function notableEvents(a: Archive, kind: EventKind): EventItem[] {
  const mById = new Map(a.matches.map((m) => [m.id, m]))
  const who = (pid: string | null) =>
    pid ? { id: pid, name: a.players.get(pid)?.name_ar ?? '—' } : null
  const byDate = (l: EventItem[]) =>
    l.sort((x, y) => y.match.match_date.localeCompare(x.match.match_date))
  const goalItem = (g: HGoal, note: string): EventItem | null => {
    const m = mById.get(g.match_id)
    return m
      ? {
          key: g.id,
          match: m,
          who: who(g.scorer_player_id),
          teamId: g.team_id,
          note,
        }
      : null
  }
  const goalList = (pred: (g: HGoal) => boolean, note: (g: HGoal) => string) =>
    byDate(
      a.goals
        .filter(pred)
        .map((g) => goalItem(g, note(g)))
        .filter((x): x is EventItem => !!x),
    )
  // Full timelines: every goal recorded with a minute and adding up to the score.
  const timelines = () => {
    const by = new Map<string, HGoal[]>()
    for (const g of a.goals)
      by.set(g.match_id, [...(by.get(g.match_id) ?? []), g])
    return a.matches
      .filter(isPlayed)
      .map((m) => ({
        m,
        gs: (by.get(m.id) ?? [])
          .slice()
          .sort((x, y) => goalOrder(x) - goalOrder(y)),
      }))
      .filter(
        ({ m, gs }) =>
          gs.length === m.home_score! + m.away_score! &&
          gs.every((g) => g.minute != null),
      )
  }
  switch (kind) {
    case 'own':
      return goalList(
        (g) => g.is_own_goal,
        (g) => `هدف عكسي ${minuteOf(g)}`,
      )
    case 'golden':
      return goalList(
        (g) => g.decisive === 'golden',
        (g) => `هدف ذهبي ${minuteOf(g)}`,
      )
    case 'silver':
      return goalList(
        (g) => g.decisive === 'silver',
        (g) => `هدف فضي ${minuteOf(g)}`,
      )
    case 'pens':
      return goalList(
        (g) => g.is_penalty,
        (g) => `ركلة جزاء ${minuteOf(g)}`,
      )
    case 'hattrick':
    case 'four': {
      const per = new Map<string, HGoal[]>()
      for (const g of a.goals)
        if (!g.is_own_goal && g.scorer_player_id)
          per.set(`${g.match_id}|${g.scorer_player_id}`, [
            ...(per.get(`${g.match_id}|${g.scorer_player_id}`) ?? []),
            g,
          ])
      return byDate(
        [...per.values()]
          .filter((l) => (kind === 'four' ? l.length >= 4 : l.length === 3))
          .map((l) => ({
            key: `${l[0].match_id}|${l[0].scorer_player_id}`,
            match: mById.get(l[0].match_id)!,
            who: who(l[0].scorer_player_id),
            teamId: l[0].team_id,
            note: `${l.length} أهداف`,
          }))
          .filter((x) => x.match),
      )
    }
    case 'missed':
      return byDate(
        a.missed
          .map((p, i): EventItem | null => {
            const m = mById.get(p.match_id)
            const out = {
              saved: 'تصدى لها الحارس',
              off_target: 'خارج المرمى',
              woodwork: 'في القائم أو العارضة',
            }
            return m
              ? {
                  key: `mp${i}`,
                  match: m,
                  who: who(p.player_id),
                  teamId: p.team_id,
                  note: `أهدر ركلة جزاء${p.minute != null ? ` ${p.minute}'` : ''}${p.outcome ? ` — ${out[p.outcome]}` : ''}`,
                }
              : null
          })
          .filter((x): x is EventItem => !!x),
      )
    case 'shootout':
      return byDate(
        a.matches
          .filter((m) => m.home_pens != null && m.away_pens != null)
          .map((m) => ({
            key: m.id,
            match: m,
            teamId: matchWinner(m),
            note: `ترجيح ${m.home_pens}–${m.away_pens}`,
          })),
      )
    case 'red':
    case 'yellow':
      return byDate(
        a.cards
          .filter((c) =>
            kind === 'red' ? c.card_type !== 'yellow' : c.card_type !== 'red',
          )
          .map((c): EventItem | null => {
            const m = mById.get(c.match_id)
            if (!m) return null
            const label = {
              yellow: 'إنذار',
              second_yellow: 'إنذار ثانٍ وطرد',
              red: 'طرد مباشر',
            }[c.card_type]
            return {
              key: c.id,
              match: m,
              who: c.player_id
                ? who(c.player_id)
                : c.coach
                  ? { id: c.coach.id, name: c.coach.name_ar }
                  : null,
              teamId: c.team_id,
              note: `${label}${c.minute != null ? ` ${c.minute}'` : ''}${!isPlayerCard(c) ? ' (جهاز فني)' : ''}`,
            }
          })
          .filter((x): x is EventItem => !!x),
      )
    case 'comeback':
    case 'comeback2':
    case 'latewin':
    case 'latedraw': {
      const out: EventItem[] = []
      for (const { m, gs } of timelines()) {
        let h = 0
        let aw = 0
        let worst = { home: 0, away: 0 } // deepest deficit for each side
        let lastLevel: HGoal | null = null
        let lastLead: HGoal | null = null
        for (const g of gs) {
          if (g.team_id === m.home_team_id) h++
          else aw++
          worst = {
            home: Math.max(worst.home, aw - h),
            away: Math.max(worst.away, h - aw),
          }
          if (h === aw) lastLevel = g
          else if (
            (h > aw && g.team_id === m.home_team_id) ||
            (aw > h && g.team_id === m.away_team_id)
          ) {
            if (Math.abs(h - aw) === 1) lastLead = g
          }
        }
        const w = matchWinner(m)
        const res = m.home_score! === m.away_score! ? null : w
        if ((kind === 'comeback' || kind === 'comeback2') && res) {
          const deficit = res === m.home_team_id ? worst.home : worst.away
          if (deficit >= (kind === 'comeback2' ? 2 : 1))
            out.push({
              key: m.id,
              match: m,
              teamId: res,
              note: `فاز بعد تأخر بـ${deficit}`,
            })
        }
        if (
          kind === 'latewin' &&
          res &&
          lastLead &&
          (lastLead.minute ?? 0) >= 80 &&
          lastLead === gs[gs.length - 1]
        )
          out.push({
            key: m.id,
            match: m,
            who: who(lastLead.scorer_player_id),
            teamId: res,
            note: `هدف الفوز ${minuteOf(lastLead)}`,
          })
        if (
          kind === 'latedraw' &&
          !res &&
          lastLevel &&
          lastLevel === gs[gs.length - 1] &&
          (lastLevel.minute ?? 0) >= 80
        )
          out.push({
            key: m.id,
            match: m,
            who: who(lastLevel.scorer_player_id),
            teamId: lastLevel.team_id,
            note: `هدف التعادل ${minuteOf(lastLevel)}`,
          })
      }
      return byDate(out)
    }
    case 'highest':
      return a.matches
        .filter(isPlayed)
        .sort(
          (x, y) =>
            y.home_score! + y.away_score! - (x.home_score! + x.away_score!),
        )
        .slice(0, 50)
        .map((m) => ({
          key: m.id,
          match: m,
          note: `${m.home_score! + m.away_score!} أهداف`,
        }))
    case 'extratime':
      return byDate(
        a.matches
          .filter(
            (m) =>
              ['extra_time', 'golden_goal', 'silver_goal'].includes(
                methodOf(m) ?? '',
              ) ||
              m.decided_by === 'extra_time' ||
              a.goals.some(
                (g) =>
                  g.match_id === m.id &&
                  (g.period?.startsWith('extra') || (g.minute ?? 0) > 90),
              ),
          )
          .map((m) => ({
            key: m.id,
            match: m,
            note:
              methodOf(m) === 'golden_goal'
                ? 'حُسمت بهدف ذهبي'
                : methodOf(m) === 'silver_goal'
                  ? 'حُسمت بهدف فضي'
                  : 'أشواط إضافية',
          })),
      )
    case 'earlyend':
      return byDate(
        a.matches
          .filter((m) =>
            ['golden_goal', 'silver_goal'].includes(methodOf(m) ?? ''),
          )
          .map((m) => ({
            key: m.id,
            match: m,
            note: `${methodOf(m) === 'golden_goal' ? 'هدف ذهبي' : 'هدف فضي'}${m.ended_minute ? ` — انتهت في الدقيقة ${m.ended_minute}` : ''}`,
          })),
      )
    case 'stopped':
      return byDate(
        a.matches
          .filter(
            (m) =>
              ['abandoned', 'cancelled', 'postponed'].includes(m.status) ||
              methodOf(m) === 'replay',
          )
          .map((m) => ({
            key: m.id,
            match: m,
            note:
              { abandoned: 'متوقفة', cancelled: 'ملغاة', postponed: 'مؤجلة' }[
                m.status as 'abandoned'
              ] ?? 'أُعيدت',
          })),
      )
    case 'awarded':
      return byDate(
        a.matches
          .filter(
            (m) =>
              m.score_is_awarded ||
              m.status === 'walkover' ||
              ['awarded', 'administrative', 'lots'].includes(methodOf(m) ?? ''),
          )
          .map((m) => ({
            key: m.id,
            match: m,
            note:
              methodOf(m) === 'administrative'
                ? 'قرار إداري'
                : methodOf(m) === 'lots'
                  ? 'حُسمت بالقرعة'
                  : 'نتيجة اعتبارية',
          })),
      )
  }
}

// ---------------------------------------------------------------------------
// §17 Shirt numbers
// ---------------------------------------------------------------------------
export interface ShirtRow {
  playerId: string
  name: string
  number: number
  teamId: string
  team: string
  matches: HMatch[]
}
export function shirtRegister(a: Archive) {
  const mById = new Map(a.matches.map((m) => [m.id, m]))
  const map = new Map<string, ShirtRow>()
  for (const x of a.apps) {
    if (x.shirt_number == null || x.participation === 'squad_only') continue
    const m = mById.get(x.match_id)
    if (!m) continue
    const k = `${x.team_id}|${x.shirt_number}|${x.player_id}`
    const cur = map.get(k) ?? {
      playerId: x.player_id,
      name: a.players.get(x.player_id)?.name_ar ?? '—',
      number: x.shirt_number,
      teamId: x.team_id,
      team: teamName(m, x.team_id),
      matches: [],
    }
    cur.matches.push(m)
    map.set(k, cur)
  }
  return [...map.values()].map((r) => ({
    ...r,
    matches: r.matches.sort(byDateAsc),
  }))
}

// ---------------------------------------------------------------------------
// §16 Professional (foreign) players at clubs
// ---------------------------------------------------------------------------
export function professionals(a: Archive, home = 'BH') {
  const parts = [...buildParts(a).values()]
  const mById = new Map(a.matches.map((m) => [m.id, m]))
  const rows = new Map<
    string,
    {
      pid: string
      name: string
      country: string
      countryName: string
      flag: string | null
      position: string | null
      clubs: Map<string, string>
      seasons: Set<string>
      apps: number
      goals: number
      titles: Set<string>
      first: string
      last: string
    }
  >()
  for (const p of parts) {
    const m = mById.get(p.matchId)
    if (!m || !isClubMatch(m)) continue
    const pl = a.players.get(p.playerId)
    if (!pl?.nationality_country_code || pl.nationality_country_code === home)
      continue
    // Clubs from the home country only (foreign players in Bahraini clubs).
    const club = m.home_team_id === p.teamId ? m.home : m.away
    if (!club) continue
    const r = rows.get(p.playerId) ?? {
      pid: p.playerId,
      name: pl.name_ar,
      country: pl.nationality_country_code,
      countryName: pl.country?.name_ar ?? pl.nationality_country_code,
      flag: pl.country?.flag_emoji ?? null,
      position: pl.position,
      clubs: new Map(),
      seasons: new Set<string>(),
      apps: 0,
      goals: 0,
      titles: new Set<string>(),
      first: m.match_date,
      last: m.match_date,
    }
    r.apps++
    r.clubs.set(p.teamId, club.name_ar)
    const s = m.cs?.season?.label ?? m.season?.label
    if (s) r.seasons.add(s)
    if (m.cs && m.champ?.champion_team_id === p.teamId) r.titles.add(m.cs.id)
    if (m.match_date < r.first) r.first = m.match_date
    if (m.match_date > r.last) r.last = m.match_date
    rows.set(p.playerId, r)
  }
  for (const g of a.goals) {
    if (g.is_own_goal || !g.scorer_player_id) continue
    const r = rows.get(g.scorer_player_id)
    const m = mById.get(g.match_id)
    if (r && m && isClubMatch(m)) r.goals++
  }
  const list = [...rows.values()].map((r) => ({
    ...r,
    clubs: [...r.clubs.entries()],
    seasons: [...r.seasons].sort(),
    titles: r.titles.size,
  }))
  const byNat = new Map<
    string,
    { code: string; name: string; flag: string | null; players: typeof list }
  >()
  for (const r of list) {
    const cur = byNat.get(r.country) ?? {
      code: r.country,
      name: r.countryName,
      flag: r.flag,
      players: [],
    }
    cur.players.push(r)
    byNat.set(r.country, cur)
  }
  return {
    list,
    nations: [...byNat.values()]
      .map((n) => {
        const sorted = [...n.players].sort((x, y) =>
          x.first.localeCompare(y.first),
        )
        return {
          ...n,
          first: sorted[0],
          last: [...n.players].sort((x, y) => y.last.localeCompare(x.last))[0],
        }
      })
      .sort((x, y) => y.players.length - x.players.length),
  }
}

// ---------------------------------------------------------------------------
// §13 Transfers (from documented club spells + recorded registrations)
// ---------------------------------------------------------------------------
export interface Move {
  playerId: string
  name: string
  from: { id: string; name: string; country: string | null }
  to: { id: string; name: string; country: string | null }
  lastDate: string
  firstDate: string
  season: string | null
  isReturn: boolean
}
export function transfers(a: Archive, clubCountry: Map<string, string | null>) {
  const parts = [...buildParts(a).values()]
  const mById = new Map(a.matches.map((m) => [m.id, m]))
  const byPlayer = new Map<
    string,
    { date: string; teamId: string; name: string; season: string | null }[]
  >()
  for (const p of parts) {
    const m = mById.get(p.matchId)
    if (!m) continue
    const t = m.home_team_id === p.teamId ? m.home : m.away
    if (!t || t.team_type === 'national_team') continue
    byPlayer.set(p.playerId, [
      ...(byPlayer.get(p.playerId) ?? []),
      {
        date: m.match_date,
        teamId: p.teamId,
        name: t.name_ar,
        season: m.cs?.season?.label ?? m.season?.label ?? null,
      },
    ])
  }
  const moves: Move[] = []
  for (const [pid, evs] of byPlayer) {
    evs.sort((x, y) => x.date.localeCompare(y.date))
    const stints: {
      teamId: string
      name: string
      first: string
      last: string
      season: string | null
    }[] = []
    for (const e of evs) {
      const cur = stints[stints.length - 1]
      if (cur && cur.teamId === e.teamId) cur.last = e.date
      else
        stints.push({
          teamId: e.teamId,
          name: e.name,
          first: e.date,
          last: e.date,
          season: e.season,
        })
    }
    for (let i = 1; i < stints.length; i++) {
      const prev = stints[i - 1]
      const next = stints[i]
      if (next.first < prev.last) continue // overlapping records — not a move
      moves.push({
        playerId: pid,
        name: a.players.get(pid)?.name_ar ?? '—',
        from: {
          id: prev.teamId,
          name: prev.name,
          country: clubCountry.get(prev.teamId) ?? null,
        },
        to: {
          id: next.teamId,
          name: next.name,
          country: clubCountry.get(next.teamId) ?? null,
        },
        lastDate: prev.last,
        firstDate: next.first,
        season: next.season,
        isReturn: stints.slice(0, i - 1).some((s) => s.teamId === next.teamId),
      })
    }
  }
  // Club pairs exchanging most players (either direction).
  const pairs = new Map<
    string,
    { a: string; b: string; an: string; bn: string; n: number }
  >()
  for (const mv of moves) {
    const [x, y] = [mv.from, mv.to].sort((p, q) => p.id.localeCompare(q.id))
    const k = `${x.id}|${y.id}`
    const cur = pairs.get(k) ?? {
      a: x.id,
      b: y.id,
      an: x.name,
      bn: y.name,
      n: 0,
    }
    cur.n++
    pairs.set(k, cur)
  }
  // Players who represented the most clubs.
  const clubsOf = new Map<string, Set<string>>()
  for (const [pid, evs] of byPlayer)
    clubsOf.set(pid, new Set(evs.map((e) => e.teamId)))
  return {
    moves: moves.sort((x, y) => y.firstDate.localeCompare(x.firstDate)),
    pairs: [...pairs.values()].sort((x, y) => y.n - x.n),
    travellers: [...clubsOf.entries()]
      .filter(([, s]) => s.size >= 2)
      .map(([pid, s]) => ({
        pid,
        name: a.players.get(pid)?.name_ar ?? '—',
        n: s.size,
      }))
      .sort((x, y) => y.n - x.n),
  }
}

// ---------------------------------------------------------------------------
// §22 Interim coaches (from recorded interim / caretaker stints)
// ---------------------------------------------------------------------------
export interface StintRow {
  id: string
  coach_id: string
  team_id: string
  start_date: string | null
  end_date: string | null
  role: string
  notes: string | null
  coach: { id: string; name_ar: string; photo_url: string | null } | null
  team: { id: string; name_ar: string; logo_url: string | null } | null
}
export function interimCoaches(a: Archive, stints: StintRow[]) {
  return stints
    .filter((s) => s.role === 'interim' || s.role === 'caretaker')
    .map((s) => {
      const teamMs = a.matches
        .filter(
          (m) => m.home_team_id === s.team_id || m.away_team_id === s.team_id,
        )
        .sort(byDateAsc)
      const coachOf = (m: HMatch) =>
        m.home_team_id === s.team_id ? m.home_coach : m.away_coach
      // A partial start or end (year or month only) counts at its widest.
      const startB = periodBound(s, 'start')
      const endB = periodBound(s, 'end')
      const inSpell = teamMs.filter(
        (m) =>
          coachOf(m)?.id === s.coach_id &&
          (!startB || m.match_date >= startB) &&
          (!endB || m.match_date <= endB),
      )
      const first = inSpell[0]?.match_date ?? startB
      const last = inSpell[inSpell.length - 1]?.match_date ?? endB
      const before = [...teamMs]
        .reverse()
        .find(
          (m) =>
            first &&
            m.match_date < first &&
            coachOf(m) &&
            coachOf(m)!.id !== s.coach_id,
        )
      const after = teamMs.find(
        (m) =>
          last &&
          m.match_date > last &&
          coachOf(m) &&
          coachOf(m)!.id !== s.coach_id,
      )
      let w = 0
      let d = 0
      let l = 0
      let gf = 0
      let ga = 0
      for (const m of inSpell.filter(isPlayed)) {
        const r = resultFor(m, s.team_id)
        const [f, g] = goalsFor(m, s.team_id)
        gf += f
        ga += g
        if (r === 'W') w++
        else if (r === 'D') d++
        else l++
      }
      const comps = [
        ...new Set(
          inSpell.map((m) => m.cs?.competition?.name_ar).filter(Boolean),
        ),
      ] as string[]
      return {
        stint: s,
        matches: inSpell,
        rec: { n: w + d + l, w, d, l, gf, ga },
        prev: before ? coachOf(before) : null,
        next: after ? coachOf(after) : null,
        comps,
      }
    })
    .sort((x, y) =>
      (y.stint.start_date ?? y.matches[0]?.match_date ?? '').localeCompare(
        x.stint.start_date ?? x.matches[0]?.match_date ?? '',
      ),
    )
}
