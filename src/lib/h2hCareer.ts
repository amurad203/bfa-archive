// Career-level links between two teams (admin brief §1.5, §1.7): players who
// represented both clubs and coaches who led both teams, over the WHOLE
// archive — not only the head-to-head matches, and not affected by filters.
import { periodSelect, periodText } from './partialDate'
import { supabase } from './supabase'
import { fetchAll, fetchIn } from './stats'
import { PLAYER_COLS, type HPlayer } from './h2h'

interface CMatch {
  id: string
  match_date: string
  home_team_id: string
  away_team_id: string
  home_coach_id: string | null
  away_coach_id: string | null
  competition_season_id: string | null
  season: { label: string } | null
  cs: { season: { label: string } | null } | null
}
interface Evidence {
  playerId: string
  teamId: string
  matchId: string
  date: string
}
export interface ClubSpell {
  teamId: string
  matches: number
  goals: number
  seasons: string[]
  first: string
  last: string
  titles: { id: string; label: string }[]
}
export interface Move {
  from: string
  to: string
  /** Last documented match for `from`, first for `to`. */
  lastDate: string
  firstDate: string
  direct: boolean
  via: string[]
}
export interface BothPlayer {
  player: HPlayer
  spells: ClubSpell[]
  moves: Move[]
  affiliations: {
    teamId: string
    start: string | null
    end: string | null
    type: string | null
  }[]
}
export interface BothCoach {
  coachId: string
  name: string
  photo: string | null
  spells: {
    teamId: string
    matches: number
    first: string | null
    last: string | null
  }[]
}
export interface CareerData {
  players: BothPlayer[]
  coaches: BothCoach[]
}

const seasonOf = (m: CMatch) => m.cs?.season?.label ?? m.season?.label ?? null

export async function loadCareer(a: string, b: string): Promise<CareerData> {
  const teams = [a, b]
  const matches = await fetchAll<CMatch>(() =>
    supabase
      .from('matches')
      .select(
        'id, match_date, home_team_id, away_team_id, home_coach_id, away_coach_id, competition_season_id, season:season_id(label), cs:competition_season_id(season:season_id(label))',
      )
      .or(
        `home_team_id.in.(${teams.join(',')}),away_team_id.in.(${teams.join(',')})`,
      )
      .is('deleted_at', null),
  )
  const mById = new Map(matches.map((m) => [m.id, m]))
  const ids = matches.map((m) => m.id)
  const live = (q: any) => q.is('deleted_at', null)
  const [apps, goals, subs, cards, stints, champs, affs] = await Promise.all([
    fetchIn<{
      match_id: string
      team_id: string
      player_id: string
      participation: string | null
    }>(
      'appearances',
      'match_id, team_id, player_id, participation',
      'match_id',
      ids,
      (q) => live(q).in('team_id', teams),
    ),
    fetchIn<{
      match_id: string
      team_id: string
      scorer_player_id: string | null
      is_own_goal: boolean
    }>(
      'goals',
      'match_id, team_id, scorer_player_id, is_own_goal',
      'match_id',
      ids,
      live,
    ),
    fetchIn<{
      match_id: string
      team_id: string
      player_in_id: string | null
      player_out_id: string | null
    }>(
      'substitutions',
      'match_id, team_id, player_in_id, player_out_id',
      'match_id',
      ids,
      (q) => live(q).in('team_id', teams),
    ),
    fetchIn<{
      match_id: string
      team_id: string | null
      player_id: string | null
      person_role: string
    }>(
      'match_cards',
      'match_id, team_id, player_id, person_role',
      'match_id',
      ids,
      (q) => q.in('team_id', teams),
    ).catch(() => []),
    supabase
      .from('coaching_stints')
      .select(
        'coach_id, team_id, start_date, end_date, coach:coach_id(id, name_ar, photo_url)',
      )
      .in('team_id', teams)
      .then(({ data }) => (data ?? []) as any[]),
    supabase
      .from('competition_seasons')
      .select(
        'id, champion_team_id, competition:competition_id(name_ar), season:season_id(label)',
      )
      .in('champion_team_id', teams)
      .then(({ data }) => (data ?? []) as any[]),
    supabase
      .from('player_team_affiliations')
      .select(
        `player_id, team_id, ${periodSelect('start', 'end')}, transfer_type`,
      )
      .in('team_id', teams)
      .then(({ data }) => (data ?? []) as any[]),
  ])

  // ---- players: documented participation for A or B -----------------------
  const ev: Evidence[] = []
  const push = (playerId: string | null, teamId: string, matchId: string) => {
    const m = mById.get(matchId)
    if (playerId && m && teams.includes(teamId))
      ev.push({ playerId, teamId, matchId, date: m.match_date })
  }
  for (const x of apps)
    if (x.participation !== 'squad_only')
      push(x.player_id, x.team_id, x.match_id)
  for (const g of goals) {
    const m = mById.get(g.match_id)
    if (!m) continue
    const team = g.is_own_goal
      ? g.team_id === m.home_team_id
        ? m.away_team_id
        : m.home_team_id
      : g.team_id
    push(g.scorer_player_id, team, g.match_id)
  }
  for (const s of subs) {
    push(s.player_in_id, s.team_id, s.match_id)
    push(s.player_out_id, s.team_id, s.match_id)
  }
  for (const c of cards)
    if (
      c.team_id &&
      (c.person_role === 'on_pitch' || c.person_role === 'substituted_off')
    )
      push(c.player_id, c.team_id, c.match_id)

  const teamsOf = new Map<string, Set<string>>()
  for (const e of ev) {
    const s = teamsOf.get(e.playerId) ?? new Set()
    s.add(e.teamId)
    teamsOf.set(e.playerId, s)
  }
  for (const x of affs) {
    const s = teamsOf.get(x.player_id) ?? new Set()
    s.add(x.team_id)
    teamsOf.set(x.player_id, s)
  }
  const both = [...teamsOf.entries()]
    .filter(([, s]) => s.size === 2)
    .map(([p]) => p)

  let players: BothPlayer[] = []
  if (both.length) {
    const [info, otherApps] = await Promise.all([
      fetchIn<HPlayer>('players', PLAYER_COLS, 'id', both),
      // Every club appearance of these players, to tell direct moves apart.
      fetchIn<{
        player_id: string
        team_id: string
        participation: string | null
        team: { name_ar: string; team_type: string } | null
        match: { match_date: string; deleted_at: string | null } | null
      }>(
        'appearances',
        'player_id, team_id, participation, team:team_id(name_ar, team_type), match:match_id(match_date, deleted_at)',
        'player_id',
        both,
        live,
      ),
    ])
    const goalCount = new Map<string, number>()
    for (const g of goals)
      if (g.scorer_player_id && !g.is_own_goal && teams.includes(g.team_id)) {
        const k = `${g.scorer_player_id}|${g.team_id}`
        goalCount.set(k, (goalCount.get(k) ?? 0) + 1)
      }
    players = info.map((player) => {
      const mine = ev.filter((e) => e.playerId === player.id)
      const spells: ClubSpell[] = teams.map((t) => {
        const list = mine.filter((e) => e.teamId === t)
        const matchIds = [...new Set(list.map((e) => e.matchId))]
        const dates = list.map((e) => e.date).sort()
        const csIds = new Set(
          matchIds
            .map((id) => mById.get(id)?.competition_season_id)
            .filter(Boolean),
        )
        return {
          teamId: t,
          matches: matchIds.length,
          goals: goalCount.get(`${player.id}|${t}`) ?? 0,
          seasons: [
            ...new Set(
              matchIds
                .map((id) => seasonOf(mById.get(id)!))
                .filter((s): s is string => !!s),
            ),
          ].sort(),
          first: dates[0] ?? '',
          last: dates[dates.length - 1] ?? '',
          titles: champs
            .filter((c) => c.champion_team_id === t && csIds.has(c.id))
            .map((c) => ({
              id: c.id,
              label:
                `${c.competition?.name_ar ?? ''} ${c.season?.label ?? ''}`.trim(),
            })),
        }
      })
      // Club stints in date order (national teams run alongside, so skip them).
      const timeline = [
        ...mine.map((e) => ({ date: e.date, teamId: e.teamId, name: '' })),
        ...otherApps
          .filter(
            (x) =>
              x.player_id === player.id &&
              !teams.includes(x.team_id) &&
              x.team?.team_type === 'club' &&
              x.participation !== 'squad_only' &&
              x.match &&
              !x.match.deleted_at,
          )
          .map((x) => ({
            date: x.match!.match_date,
            teamId: x.team_id,
            name: x.team!.name_ar,
          })),
      ].sort((x, y) => x.date.localeCompare(y.date))
      const stints: {
        teamId: string
        name: string
        first: string
        last: string
      }[] = []
      for (const t of timeline) {
        const cur = stints[stints.length - 1]
        if (cur && cur.teamId === t.teamId) cur.last = t.date
        else
          stints.push({
            teamId: t.teamId,
            name: t.name,
            first: t.date,
            last: t.date,
          })
      }
      const moves: Move[] = []
      let lastAB: number | null = null
      stints.forEach((s, i) => {
        if (!teams.includes(s.teamId)) return
        if (lastAB != null && stints[lastAB].teamId !== s.teamId) {
          const between = stints.slice(lastAB + 1, i)
          moves.push({
            from: stints[lastAB].teamId,
            to: s.teamId,
            lastDate: stints[lastAB].last,
            firstDate: s.first,
            direct: between.length === 0,
            via: [...new Set(between.map((x) => x.name))],
          })
        }
        lastAB = i
      })
      return {
        player,
        spells,
        moves,
        affiliations: affs
          .filter((x) => x.player_id === player.id)
          .map((x) => ({
            teamId: x.team_id,
            // As documented: a date, a month or a year (Phase 2 §3.11).
            start: periodText(x, 'start'),
            end: periodText(x, 'end'),
            type: x.transfer_type,
          })),
      }
    })
    players.sort((x, y) => {
      const n = (p: BothPlayer) => p.spells.reduce((s, c) => s + c.matches, 0)
      return (
        n(y) - n(x) || x.player.name_ar.localeCompare(y.player.name_ar, 'ar')
      )
    })
  }

  // ---- coaches: led A and B at some point ---------------------------------
  const coachMap = new Map<
    string,
    { name: string; photo: string | null; per: Map<string, string[]> }
  >()
  const coachNames = new Map<string, { name: string; photo: string | null }>()
  for (const s of stints)
    if (s.coach)
      coachNames.set(s.coach_id, {
        name: s.coach.name_ar,
        photo: s.coach.photo_url,
      })
  const addCoach = (cid: string | null, team: string, date: string | null) => {
    if (!cid || !teams.includes(team)) return
    const c = coachMap.get(cid) ?? { name: '', photo: null, per: new Map() }
    const list = c.per.get(team) ?? []
    if (date) list.push(date)
    c.per.set(team, list)
    coachMap.set(cid, c)
  }
  for (const m of matches) {
    addCoach(m.home_coach_id, m.home_team_id, m.match_date)
    addCoach(m.away_coach_id, m.away_team_id, m.match_date)
  }
  for (const s of stints) addCoach(s.coach_id, s.team_id, null)
  const bothCoachIds = [...coachMap.entries()]
    .filter(([, c]) => c.per.size === 2)
    .map(([id]) => id)
  if (bothCoachIds.length) {
    const { data } = await supabase
      .from('coaches')
      .select('id, name_ar, photo_url')
      .in('id', bothCoachIds)
    for (const c of (data ?? []) as {
      id: string
      name_ar: string
      photo_url: string | null
    }[])
      coachNames.set(c.id, { name: c.name_ar, photo: c.photo_url })
  }
  const coaches: BothCoach[] = bothCoachIds.map((id) => {
    const c = coachMap.get(id)!
    return {
      coachId: id,
      name: coachNames.get(id)?.name ?? '—',
      photo: coachNames.get(id)?.photo ?? null,
      spells: teams.map((t) => {
        const ds = (c.per.get(t) ?? []).sort()
        const st = stints.filter((s) => s.coach_id === id && s.team_id === t)
        return {
          teamId: t,
          matches: ds.length,
          first: ds[0] ?? st[0]?.start_date ?? null,
          last: ds[ds.length - 1] ?? st[0]?.end_date ?? null,
        }
      }),
    }
  })
  return { players, coaches }
}
