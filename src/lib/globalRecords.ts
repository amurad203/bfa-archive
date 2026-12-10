// Historical records encyclopedia (admin brief §9): records across the whole
// archive, filterable by team, team type, competition, season and period.
// Each record keeps its full ranking (and the matches behind it) so the page
// can show where every number comes from. Counting follows brief §32.
import { byDateAsc, daysBetween, goalsFor, isPlayed, resultFor } from './stats'
import { parseStage } from './stage'
import { isPlayerCard, isSendingOff, isYellow } from './cards'
import {
  buildParts,
  goalOrder,
  keepers,
  makeView,
  type HMatch,
  type H2HData,
} from './h2h'
import type { Archive } from './archive'
import { BIRTH, ageAt, bounds, formatAge, readPartial } from './partialDate'

export interface RecFilters {
  team?: string
  kind?: 'club' | 'national'
  comp?: string
  season?: string
  from?: string
  to?: string
}
export interface RecItem {
  id: string
  label: string
  to?: string
  photo?: string | null
  value: number
  display?: string
  sub?: string
  match?: HMatch
}
export interface GRecord {
  id: string
  group: string
  title: string
  unit: string
  items: RecItem[]
  note?: string
  /**
   * Age records: people with a partial birth date whose possible age could
   * beat the exact record (brief §3.7) — listed apart, never ranked.
   */
  pending?: RecItem[]
}

const kindOf = (m: HMatch) =>
  m.home?.team_type === 'national_team' || m.away?.team_type === 'national_team'
    ? 'national'
    : 'club'

export function filterArchive(a: Archive, f: RecFilters) {
  return a.matches.filter((m) => {
    if (f.team && m.home_team_id !== f.team && m.away_team_id !== f.team)
      return false
    if (f.kind && kindOf(m) !== f.kind) return false
    if (f.comp && (m.cs?.competition?.id ?? 'friendly') !== f.comp) return false
    if (f.season && (m.cs?.season?.label ?? m.season?.label) !== f.season)
      return false
    if (f.from && m.match_date < f.from) return false
    if (f.to && m.match_date > f.to) return false
    return true
  })
}

type Acc = Map<string, RecItem>
const add = (acc: Acc, id: string, base: Omit<RecItem, 'value'>, by = 1) => {
  const cur = acc.get(id) ?? { ...base, value: 0 }
  cur.value += by
  acc.set(id, cur)
}
const rank = (acc: Acc, min = 1) =>
  [...acc.values()]
    .filter((x) => x.value >= min)
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'ar'))

export function computeGlobalRecords(a: Archive, f: RecFilters): GRecord[] {
  const ms = filterArchive(a, f).sort(byDateAsc)
  const ids = new Set(ms.map((m) => m.id))
  const mById = new Map(ms.map((m) => [m.id, m]))
  // When a team is chosen, people's figures count only on that team's side.
  const side = (teamId: string | null | undefined) =>
    !f.team || teamId === f.team
  const player = (id: string) => a.players.get(id)
  const pBase = (id: string) => ({
    id,
    label: player(id)?.name_ar ?? '—',
    to: `/players/${id}`,
    photo: player(id)?.photo_url,
  })

  const parts = [...buildParts(a).values()].filter(
    (p) => ids.has(p.matchId) && side(p.teamId),
  )
  const goals = a.goals.filter((g) => ids.has(g.match_id))
  const ownGoals = goals.filter(
    (g) => !g.is_own_goal && g.scorer_player_id && side(g.team_id),
  )
  const out: GRecord[] = []
  const rec = (r: GRecord) => out.push(r)

  // ---- players ----------------------------------------------------------
  const scorers: Acc = new Map()
  const pens: Acc = new Map()
  const golden: Acc = new Map()
  const silver: Acc = new Map()
  const finals: Acc = new Map()
  const perMatch = new Map<string, number>()
  for (const g of ownGoals) {
    const pid = g.scorer_player_id!
    add(scorers, pid, pBase(pid))
    if (g.is_penalty) add(pens, pid, pBase(pid))
    if (g.decisive === 'golden') add(golden, pid, pBase(pid))
    if (g.decisive === 'silver') add(silver, pid, pBase(pid))
    if (parseStage(mById.get(g.match_id)?.stage).ko === 'النهائي')
      add(finals, pid, pBase(pid))
    const k = `${g.match_id}|${pid}`
    perMatch.set(k, (perMatch.get(k) ?? 0) + 1)
  }
  const hatTricks: Acc = new Map()
  for (const [k, n] of perMatch)
    if (n >= 3) {
      const pid = k.split('|')[1]
      add(hatTricks, pid, pBase(pid))
    }
  const apps: Acc = new Map()
  const titles: Acc = new Map()
  const titleSeen = new Set<string>()
  for (const p of parts) {
    add(apps, p.playerId, pBase(p.playerId))
    const m = mById.get(p.matchId)!
    if (
      m.cs &&
      m.champ?.champion_team_id === p.teamId &&
      !titleSeen.has(`${p.playerId}|${m.cs.id}`)
    ) {
      titleSeen.add(`${p.playerId}|${m.cs.id}`)
      add(titles, p.playerId, pBase(p.playerId))
    }
  }
  const yellows: Acc = new Map()
  const reds: Acc = new Map()
  for (const c of a.cards)
    if (
      ids.has(c.match_id) &&
      c.player_id &&
      isPlayerCard(c) &&
      side(c.team_id)
    ) {
      if (isYellow(c)) add(yellows, c.player_id, pBase(c.player_id))
      if (isSendingOff(c)) add(reds, c.player_id, pBase(c.player_id))
    }
  const G = 'اللاعبون'
  rec({
    id: 'scorers',
    group: G,
    title: 'الهداف التاريخي',
    unit: 'هدف',
    items: rank(scorers),
  })
  rec({
    id: 'apps',
    group: G,
    title: 'الأكثر مشاركة',
    unit: 'مباراة',
    items: rank(apps),
    note: 'من المشاركات الموثقة (تشكيلة أو حدث داخل الملعب).',
  })
  rec({
    id: 'titles',
    group: G,
    title: 'الأكثر تتويجًا',
    unit: 'بطولة',
    items: rank(titles),
    note: 'نسخ تُوج فيها فريقه وثبتت مشاركته فيها.',
  })
  rec({
    id: 'finals',
    group: G,
    title: 'الأكثر تسجيلًا في النهائيات',
    unit: 'هدف',
    items: rank(finals),
  })
  rec({
    id: 'hattricks',
    group: G,
    title: 'الأكثر تسجيلًا للهاتريك',
    unit: 'هاتريك',
    items: rank(hatTricks),
    note: '3 أهداف أو أكثر في المباراة.',
  })
  rec({
    id: 'pens',
    group: G,
    title: 'الأكثر تسجيلًا لركلات الجزاء',
    unit: 'هدف',
    items: rank(pens),
  })
  rec({
    id: 'golden',
    group: G,
    title: 'الأكثر تسجيلًا للأهداف الذهبية',
    unit: 'هدف',
    items: rank(golden),
  })
  rec({
    id: 'silver',
    group: G,
    title: 'الأكثر تسجيلًا للأهداف الفضية',
    unit: 'هدف',
    items: rank(silver),
  })
  rec({
    id: 'yellows',
    group: G,
    title: 'الأكثر حصولًا على الإنذارات',
    unit: 'إنذار',
    items: rank(yellows),
  })
  rec({
    id: 'reds',
    group: G,
    title: 'الأكثر تعرضًا للطرد',
    unit: 'طرد',
    items: rank(reds),
  })

  // Goalkeepers: clean sheets only when he is proven to have played it all.
  const view = makeView(
    { ...(a as unknown as H2HData), a: '', b: '' },
    new Map(parts.map((p) => [`${p.matchId}|${p.playerId}`, p])),
    ms,
  )
  const gk = keepers(view)
  const cs: Acc = new Map()
  for (const k of gk)
    if (k.cleanSheets) add(cs, k.playerId, pBase(k.playerId), k.cleanSheets)
  rec({
    id: 'cleansheets',
    group: G,
    title: 'أكثر الحراس حفاظًا على نظافة الشباك',
    unit: 'مباراة',
    items: rank(cs),
    note: 'تُحتسب فقط حين يثبت أنه لعب المباراة كاملة.',
  })

  // Fastest / latest goals.
  const timed = goals.filter((g) => g.minute != null && side(g.team_id))
  const goalItem = (g: (typeof goals)[number]): RecItem => ({
    id: g.id,
    label: g.scorer_player_id
      ? (player(g.scorer_player_id)?.name_ar ?? '—')
      : 'هداف غير معروف',
    to: `/matches/${g.match_id}`,
    value: goalOrder(g),
    display: `${g.minute}${g.stoppage_minute ? `+${g.stoppage_minute}` : ''}'`,
    match: mById.get(g.match_id),
  })
  rec({
    id: 'fastest',
    group: G,
    title: 'أسرع هدف',
    unit: '',
    items: [...timed]
      .sort((x, y) => goalOrder(x) - goalOrder(y))
      .slice(0, 20)
      .map(goalItem),
  })
  rec({
    id: 'latest',
    group: G,
    title: 'أحدث هدف من حيث الدقيقة',
    unit: '',
    items: [...timed]
      .sort((x, y) => goalOrder(y) - goalOrder(x))
      .slice(0, 20)
      .map(goalItem),
  })

  // Youngest / oldest to play and to score. Ranked only from full birth
  // dates (exact ages); people with a partial birth date who could beat the
  // record are listed apart (brief §3.7).
  const ageRecord = (list: { pid: string; m: HMatch }[], young: boolean) => {
    const best = new Map<string, { pid: string; m: HMatch; days: number }>()
    const partial = new Map<
      string,
      { pid: string; m: HMatch; near: number; far: number }
    >()
    for (const x of list) {
      const pd = readPartial(player(x.pid), BIRTH)
      if (pd.precision === 'full' && pd.date) {
        const days = daysBetween(pd.date, x.m.match_date)
        if (days <= 0) continue
        const cur = best.get(x.pid)
        if (!cur || (young ? days < cur.days : days > cur.days))
          best.set(x.pid, { ...x, days })
        continue
      }
      const b = bounds(pd)
      if (!b) continue
      // Youngest possible = born on the latest possible day, and the reverse.
      const near = daysBetween(young ? b[1] : b[0], x.m.match_date)
      const far = daysBetween(young ? b[0] : b[1], x.m.match_date)
      const cur = partial.get(x.pid)
      if (!cur || (young ? near < cur.near : near > cur.near))
        partial.set(x.pid, { ...x, near, far })
    }
    const exact = [...best.values()].sort((p, q) =>
      young ? p.days - q.days : q.days - p.days,
    )
    const top = exact[0]?.days
    const items = exact.slice(0, 20).map((x) => {
      const a = ageAt(readPartial(player(x.pid), BIRTH), x.m.match_date)
      return {
        ...pBase(x.pid),
        value: x.days,
        display:
          a?.kind === 'exact'
            ? `${a.years} سنة و${a.months} شهر و${a.days} يوم`
            : `${Math.floor(x.days / 365.25)} سنة`,
        match: x.m,
      }
    })
    const pending = [...partial.values()]
      .filter((x) => top == null || (young ? x.near < top : x.near > top))
      .sort((p, q) => (young ? p.near - q.near : q.near - p.near))
      .slice(0, 20)
      .map((x) => ({
        ...pBase(x.pid),
        value: x.near,
        display: formatAge(
          ageAt(readPartial(player(x.pid), BIRTH), x.m.match_date),
        ),
        match: x.m,
      }))
    return { items, pending }
  }
  const ageRec = (
    id: string,
    title: string,
    list: { pid: string; m: HMatch }[],
    young: boolean,
  ) => {
    const { items, pending } = ageRecord(list, young)
    rec({
      id,
      group: AG,
      title,
      unit: '',
      items,
      pending,
      note: 'الترتيب من تواريخ الميلاد الكاملة فقط (أعمار دقيقة).',
    })
  }
  const played = parts.map((p) => ({
    pid: p.playerId,
    m: mById.get(p.matchId)!,
  }))
  const scored = ownGoals.map((g) => ({
    pid: g.scorer_player_id!,
    m: mById.get(g.match_id)!,
  }))
  const AG = 'الأعمار'
  ageRec('young-play', 'أصغر لاعب مشاركة', played, true)
  ageRec('old-play', 'أكبر لاعب مشاركة', played, false)
  ageRec('young-score', 'أصغر هداف', scored, true)
  ageRec('old-score', 'أكبر هداف', scored, false)

  // ---- coaches, referees, stadiums --------------------------------------
  const coachMatches: Acc = new Map()
  for (const m of ms)
    for (const [c, t] of [
      [m.home_coach, m.home_team_id],
      [m.away_coach, m.away_team_id],
    ] as const)
      if (c && side(t))
        add(coachMatches, c.id, {
          id: c.id,
          label: c.name_ar,
          to: `/coaches/${c.id}`,
          photo: c.photo_url,
        })
  const coachTitles: Acc = new Map()
  const byCs = new Map<string, HMatch[]>()
  for (const m of a.matches)
    if (m.cs) byCs.set(m.cs.id, [...(byCs.get(m.cs.id) ?? []), m])
  for (const [csId, list] of byCs) {
    if (!list.some((m) => ids.has(m.id))) continue
    const champ = list[0].champ?.champion_team_id
    if (!champ || !side(champ)) continue
    const mine = list
      .filter((m) => m.home_team_id === champ || m.away_team_id === champ)
      .sort(byDateAsc)
    const last = mine[mine.length - 1]
    const c =
      last && (last.home_team_id === champ ? last.home_coach : last.away_coach)
    if (c)
      add(coachTitles, c.id, {
        id: c.id,
        label: c.name_ar,
        to: `/coaches/${c.id}`,
        photo: c.photo_url,
        sub: csId,
      })
  }
  const refs: Acc = new Map()
  for (const o of a.officials)
    if (o.role === 'referee' && o.referee && ids.has(o.match_id))
      add(refs, o.referee.id, {
        id: o.referee.id,
        label: o.referee.name_ar,
        to: `/referees/${o.referee.id}`,
        photo: o.referee.photo_url,
      })
  const stadiums: Acc = new Map()
  for (const m of ms)
    if (m.stadium)
      add(stadiums, m.stadium.id, {
        id: m.stadium.id,
        label: m.stadium.name_ar,
        to: `/stadiums/${m.stadium.id}`,
      })
  const P = 'المدربون والحكام والملاعب'
  rec({
    id: 'coach-matches',
    group: P,
    title: 'أكثر المدربين قيادة للمباريات',
    unit: 'مباراة',
    items: rank(coachMatches),
  })
  rec({
    id: 'coach-titles',
    group: P,
    title: 'أكثر المدربين تتويجًا',
    unit: 'بطولة',
    items: rank(coachTitles),
    note: 'اللقب للمدرب الذي قاد البطل في آخر مباراة له في النسخة.',
  })
  rec({
    id: 'refs',
    group: P,
    title: 'أكثر الحكام إدارة للمباريات',
    unit: 'مباراة',
    items: rank(refs),
    note: 'حكمًا للساحة.',
  })
  rec({
    id: 'stadiums',
    group: P,
    title: 'أكثر الملاعب احتضانًا للمباريات',
    unit: 'مباراة',
    items: rank(stadiums),
  })

  // ---- teams ---------------------------------------------------------------
  const playedMs = ms.filter(isPlayed)
  const wins: Acc = new Map()
  const tGoals: Acc = new Map()
  const tBase = (m: HMatch, t: string) => {
    const x = m.home_team_id === t ? m.home : m.away
    return {
      id: t,
      label: x?.name_ar ?? '—',
      to: `/clubs/${t}`,
      photo: x?.logo_url,
    }
  }
  for (const m of playedMs)
    for (const t of [m.home_team_id, m.away_team_id]) {
      if (!side(t)) continue
      if (resultFor(m, t) === 'W') add(wins, t, tBase(m, t))
      add(tGoals, t, tBase(m, t), goalsFor(m, t)[0])
    }
  const tTitles: Acc = new Map()
  const csInFilter = new Set(ms.map((m) => m.cs?.id).filter(Boolean))
  for (const e of a.editions) {
    if (!e.champion_team_id || !side(e.champion_team_id)) continue
    if (
      (f.comp || f.season || f.from || f.to || f.kind) &&
      !csInFilter.has(e.id)
    )
      continue
    const m = a.matches.find(
      (x) =>
        x.home_team_id === e.champion_team_id ||
        x.away_team_id === e.champion_team_id,
    )
    const base = m
      ? tBase(m, e.champion_team_id)
      : {
          id: e.champion_team_id,
          label: '—',
          to: `/clubs/${e.champion_team_id}`,
        }
    add(tTitles, e.champion_team_id, base)
  }
  // Runs per team (in date order across the filtered matches).
  const runs = (ok: (m: HMatch, t: string) => boolean): RecItem[] => {
    const best = new Map<string, RecItem>()
    const teams = new Set(
      playedMs
        .flatMap((m) => [m.home_team_id, m.away_team_id])
        .filter((t) => side(t)),
    )
    for (const t of teams) {
      const list = playedMs.filter(
        (m) => m.home_team_id === t || m.away_team_id === t,
      )
      let len = 0
      let from: HMatch | null = null
      for (const m of list) {
        if (!ok(m, t)) {
          len = 0
          continue
        }
        if (len === 0) from = m
        len++
        const cur = best.get(t)
        if (!cur || len > cur.value)
          best.set(t, {
            ...tBase(m, t),
            value: len,
            sub: `${from!.match_date} ← ${m.match_date}`,
          })
      }
    }
    return [...best.values()].sort((x, y) => y.value - x.value)
  }
  const T = 'الفرق'
  rec({
    id: 'team-wins',
    group: T,
    title: 'أكثر الفرق تحقيقًا للانتصارات',
    unit: 'فوز',
    items: rank(wins),
  })
  rec({
    id: 'team-goals',
    group: T,
    title: 'أكثر الفرق تسجيلًا للأهداف',
    unit: 'هدف',
    items: rank(tGoals),
  })
  rec({
    id: 'team-titles',
    group: T,
    title: 'أكثر الفرق تتويجًا',
    unit: 'بطولة',
    items: rank(tTitles),
    note: 'من الأبطال المسجلين لكل نسخة.',
  })
  rec({
    id: 'win-run',
    group: T,
    title: 'أطول سلسلة انتصارات',
    unit: 'مباراة',
    items: runs((m, t) => resultFor(m, t) === 'W'),
  })
  rec({
    id: 'unbeaten-run',
    group: T,
    title: 'أطول سلسلة دون خسارة',
    unit: 'مباراة',
    items: runs((m, t) => resultFor(m, t) !== 'L'),
  })
  rec({
    id: 'clean-run',
    group: T,
    title: 'أطول سلسلة شباك نظيفة',
    unit: 'مباراة',
    items: runs((m, t) => goalsFor(m, t)[1] === 0),
  })

  // ---- matches ---------------------------------------------------------------
  const margin = (m: HMatch) => Math.abs(m.home_score! - m.away_score!)
  const total = (m: HMatch) => m.home_score! + m.away_score!
  const mItem = (m: HMatch, v: number, display?: string): RecItem => ({
    id: m.id,
    label: `${m.home?.name_ar ?? '—'} × ${m.away?.name_ar ?? '—'}`,
    to: `/matches/${m.id}`,
    value: v,
    display,
    match: m,
  })
  const pairs: Acc = new Map()
  for (const m of ms) {
    const [x, y] = [m.home_team_id, m.away_team_id].sort()
    const nx = (x === m.home_team_id ? m.home : m.away)?.name_ar ?? '—'
    const ny = (y === m.home_team_id ? m.home : m.away)?.name_ar ?? '—'
    add(pairs, `${x}|${y}`, {
      id: `${x}|${y}`,
      label: `${nx} × ${ny}`,
      to: `/head-to-head?a=${x}&b=${y}`,
    })
  }
  const M = 'المباريات'
  rec({
    id: 'biggest',
    group: M,
    title: 'أكبر نتيجة',
    unit: '',
    items: [...playedMs]
      .sort((p, q) => margin(q) - margin(p) || total(q) - total(p))
      .slice(0, 20)
      .map((m) => mItem(m, margin(m), `${m.home_score}–${m.away_score}`)),
  })
  rec({
    id: 'highest',
    group: M,
    title: 'المباراة الأكثر أهدافًا',
    unit: 'هدف',
    items: [...playedMs]
      .sort((p, q) => total(q) - total(p) || margin(q) - margin(p))
      .slice(0, 20)
      .map((m) => mItem(m, total(m))),
  })
  rec({
    id: 'pairs',
    group: M,
    title: 'أكثر مواجهة تكرارًا',
    unit: 'مواجهة',
    items: rank(pairs, 2),
  })
  rec({
    id: 'attendance',
    group: M,
    title: 'أعلى حضور جماهيري موثق',
    unit: 'متفرج',
    items: ms
      .filter((m) => m.attendance != null)
      .sort((p, q) => q.attendance! - p.attendance!)
      .slice(0, 20)
      .map((m) => mItem(m, m.attendance!, m.attendance!.toLocaleString('en'))),
  })
  return out
}
