// Tournaments: competitions index, a competition's history across editions,
// and one edition (competition season) with matches by stage, tables,
// scorers, team squads and edition statistics.
import { BracketTab, EditionGroupsTab } from '@/components/EditionGroupsPublic'
import { knockoutGames, useEditionGroups } from '@/lib/editionGroups'
import { buildBracket } from '@/lib/bracket'
import { CompetitionRecordsTab, EditionInfoTab } from './competitionTabs'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useTeams } from '@/lib/refData'
import {
  MATCH_COLS,
  byDateAsc,
  byDateDesc,
  fetchAll,
  fetchIn,
  isPlayed,
  pct,
  recordOf,
  type MatchRow,
} from '@/lib/stats'
import {
  groupByStage,
  loadAdjustments,
  standingsOf,
  tablesFor,
} from '@/lib/teamData'
import { Card, EmptyState, Select, Spinner } from '@/components/ui'
import { Crest } from '@/components/Crest'
import { Score } from '@/components/Score'
import { Tabs } from '@/components/Tabs'
import {
  BreakdownTable,
  MatchList,
  RecordBar,
  Section,
  StatTile,
  TileGrid,
} from '@/components/stats'
import { StandingsTable } from '@/components/StandingsTable'
import {
  cardTotalsAll,
  isSendingOff,
  isYellow,
  loadCards,
  type CardRecord,
  type CardTotal,
} from '@/lib/cards'

const SCOPE_LABEL: Record<string, string> = {
  local: 'البطولات المحلية',
  gulf: 'البطولات الخليجية',
  arab: 'البطولات العربية',
  asian: 'البطولات الآسيوية',
  world: 'البطولات العالمية',
  friendly: 'البطولات الودية',
}
const SCOPE_ORDER = ['local', 'gulf', 'arab', 'asian', 'world', 'friendly']
const TYPE_LABEL: Record<string, string> = {
  league: 'دوري',
  cup: 'كأس',
  super_cup: 'سوبر',
  tournament: 'بطولة',
  qualifier: 'تصفيات',
  friendly: 'ودية',
}

type TeamRef = { id: string; name_ar: string; logo_url: string | null }

/** Winner of a decided match (pens break a draw); null if still level. */
function winnerOf(
  m: MatchRow,
): { w: TeamRef | null; l: TeamRef | null } | null {
  if (!isPlayed(m)) return null
  let h = m.home_score!
  let a = m.away_score!
  if (h === a && m.home_pens != null && m.away_pens != null) {
    h = m.home_pens
    a = m.away_pens
  }
  if (h === a) return null
  return h > a ? { w: m.home, l: m.away } : { w: m.away, l: m.home }
}

/** Champion/runner-up: stored on the edition, else the final, else the league leader. */
function honours(
  cs: any,
  matches: MatchRow[],
): { champ: TeamRef | null; runner: TeamRef | null; note: string | null } {
  if (cs.champion)
    return { champ: cs.champion, runner: cs.runner_up ?? null, note: null }
  const finals = matches
    .filter(
      (m) =>
        m.stage &&
        /^\s*(ال)?نهائي|final/i.test(m.stage) &&
        !/نصف|ربع|semi|quarter/i.test(m.stage),
    )
    .sort(byDateDesc)
  // Two-legged final ("النهائي - ذهاب" / "- إياب"): decide on aggregate,
  // with the second leg's shootout breaking a level aggregate.
  const legs = finals.filter((m) => /ذهاب|إياب/.test(m.stage ?? ''))
  if (legs.length === 2 && legs.every(isPlayed)) {
    const second = legs[0]
    const a = second.home
    const b = second.away
    if (a && b) {
      const goals = (t: string) =>
        legs.reduce(
          (n, m) => n + (m.home_team_id === t ? m.home_score! : m.away_score!),
          0,
        )
      let ga = goals(a.id)
      let gb = goals(b.id)
      if (ga === gb && second.home_pens != null && second.away_pens != null) {
        ga = second.home_pens
        gb = second.away_pens
      }
      if (ga !== gb)
        return ga > gb
          ? { champ: a, runner: b, note: 'من مجموع مباراتي النهائي' }
          : { champ: b, runner: a, note: 'من مجموع مباراتي النهائي' }
    }
  }
  const fw = finals[0] && winnerOf(finals[0])
  if (fw) return { champ: fw.w, runner: fw.l, note: 'من نتيجة النهائي' }
  if (cs.competition?.competition_type === 'league' && matches.length > 0) {
    const done = matches.every((m) => m.status !== 'scheduled')
    const t = standingsOf(matches)
    if (t[0])
      return {
        champ: { id: t[0].teamId, name_ar: t[0].name, logo_url: t[0].logo },
        runner: t[1]
          ? { id: t[1].teamId, name_ar: t[1].name, logo_url: t[1].logo }
          : null,
        note: done ? 'من جدول الترتيب' : 'المتصدر حاليًا',
      }
  }
  return { champ: null, runner: null, note: null }
}

// ---------------------------------------------------------------------------
// Competitions index
// ---------------------------------------------------------------------------
export function CompetitionsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['competitions-index'],
    queryFn: async () => {
      const [comps, editions, matches] = await Promise.all([
        fetchAll<any>(() =>
          supabase
            .from('competitions')
            .select('id, name_ar, logo_url, scope, competition_type')
            .order('name_ar'),
        ),
        fetchAll<any>(() =>
          supabase
            .from('competition_seasons')
            .select('id, competition_id, season:season_id(label)'),
        ),
        fetchAll<{ competition_season_id: string | null }>(() =>
          supabase
            .from('matches')
            .select('competition_season_id')
            .is('deleted_at', null)
            .not('competition_season_id', 'is', null),
        ),
      ])
      const perCs = new Map<string, number>()
      for (const m of matches)
        perCs.set(
          m.competition_season_id!,
          (perCs.get(m.competition_season_id!) ?? 0) + 1,
        )
      return comps.map((c) => {
        const eds = editions
          .filter(
            (e) => e.competition_id === c.id && (perCs.get(e.id) ?? 0) > 0,
          )
          .sort((a, b) =>
            (b.season?.label ?? '').localeCompare(a.season?.label ?? ''),
          )
        return {
          ...c,
          editions: eds,
          matches: eds.reduce((n, e) => n + (perCs.get(e.id) ?? 0), 0),
        }
      })
    },
  })
  const groups = SCOPE_ORDER.map((scope) => ({
    scope,
    list: (data ?? []).filter((c) => c.scope === scope),
  })).filter((g) => g.list.length > 0)
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-bold text-zinc-800">البطولات</h1>
      {isLoading ? (
        <Spinner />
      ) : groups.length === 0 ? (
        <EmptyState title="لا بطولات بعد" />
      ) : (
        groups.map((g) => (
          <Section
            key={g.scope}
            title={SCOPE_LABEL[g.scope] ?? g.scope}
            count={g.list.length}
          >
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.list.map((c) => (
                <li key={c.id}>
                  <Card className="flex h-full flex-col gap-3">
                    <Link
                      to={`/competitions/${c.id}`}
                      className="flex items-center gap-3 hover:text-brand-700"
                    >
                      <Crest value={c.logo_url} name={c.name_ar} size={40} />
                      <span className="min-w-0">
                        <span className="block truncate font-bold text-ink">
                          {c.name_ar}
                        </span>
                        <span className="block text-xs text-ink-soft">
                          {TYPE_LABEL[c.competition_type] ?? ''} ·{' '}
                          <span className="ltr-nums">{c.editions.length}</span>{' '}
                          نسخة · <span className="ltr-nums">{c.matches}</span>{' '}
                          مباراة
                        </span>
                      </span>
                    </Link>
                    {c.editions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {c.editions.slice(0, 6).map((e: any) => (
                          <Link
                            key={e.id}
                            to={`/competition-seasons/${e.id}`}
                            className="ltr-nums rounded-full border border-line bg-ground px-2 py-0.5 text-[11px] text-ink hover:border-brand-500"
                          >
                            {e.season?.label ?? '—'}
                          </Link>
                        ))}
                        {c.editions.length > 6 && (
                          <Link
                            to={`/competitions/${c.id}`}
                            className="px-1 text-[11px] text-ink-soft hover:text-brand-700"
                          >
                            +{c.editions.length - 6}
                          </Link>
                        )}
                      </div>
                    )}
                  </Card>
                </li>
              ))}
            </ul>
          </Section>
        ))
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// One competition across all editions
// ---------------------------------------------------------------------------
export function CompetitionDetail() {
  const { id } = useParams()
  const teams = useTeams()
  const [teamId, setTeamId] = useState('')
  const { data, isLoading } = useQuery({
    queryKey: ['competition-history', id],
    queryFn: async () => {
      const [{ data: comp }, editions] = await Promise.all([
        supabase.from('competitions').select('*').eq('id', id!).single(),
        fetchAll<any>(() =>
          supabase
            .from('competition_seasons')
            .select(
              `id, format, season:season_id(label), competition:competition_id(competition_type),
               champion:champion_team_id(id, name_ar, logo_url), runner_up:runner_up_team_id(id, name_ar, logo_url)`,
            )
            .eq('competition_id', id!),
        ),
      ])
      const matches = editions.length
        ? await fetchIn<MatchRow>(
            'matches',
            MATCH_COLS,
            'competition_season_id',
            editions.map((e) => e.id),
            (q) => q.is('deleted_at', null),
          )
        : []
      const goals = matches.length
        ? await fetchIn<any>(
            'goals',
            'scorer_player_id, team_id, is_penalty, scorer:scorer_player_id(id, name_ar, photo_url)',
            'match_id',
            matches.map((m) => m.id),
            (q) =>
              q
                .is('deleted_at', null)
                .eq('is_own_goal', false)
                .not('scorer_player_id', 'is', null),
          )
        : []
      return { comp: comp as any, editions, matches, goals }
    },
  })
  const rows = useMemo(() => {
    if (!data) return []
    return (
      data.editions
        .map((e) => {
          const ms = data.matches.filter((m) => m.cs?.id === e.id)
          return { e, ms, h: honours(e, ms) }
        })
        // Editions with a recorded champion show even before their matches.
        .filter((r) => r.ms.length > 0 || r.e.champion)
        .sort((a, b) =>
          (b.e.season?.label ?? '').localeCompare(a.e.season?.label ?? ''),
        )
    )
  }, [data])
  if (isLoading) return <Spinner />
  if (!data?.comp)
    return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  const c = data.comp
  const titles = new Map<string, { t: TeamRef; n: number }>()
  for (const r of rows)
    if (r.h.champ) {
      const cur = titles.get(r.h.champ.id) ?? { t: r.h.champ, n: 0 }
      cur.n++
      titles.set(r.h.champ.id, cur)
    }
  const scorers = new Map<string, { p: any; n: number; pens: number }>()
  for (const g of data.goals) {
    const cur = scorers.get(g.scorer_player_id) ?? {
      p: g.scorer,
      n: 0,
      pens: 0,
    }
    cur.n++
    if (g.is_penalty) cur.pens++
    scorers.set(g.scorer_player_id, cur)
  }
  // Teams for the participation picker, Bahrain's senior side first.
  const inComp = new Set(
    data.matches.flatMap((m) => [m.home_team_id, m.away_team_id]),
  )
  const teamOpts = (teams.data ?? []).filter((t) => inComp.has(t.id))
  const bh = teamOpts.find(
    (t) =>
      t.team_type === 'national_team' &&
      t.age_category === 'senior' &&
      (!t.country_code || t.country_code === 'BH'),
  )
  const team = teamId || bh?.id || teamOpts[0]?.id || ''

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex items-center gap-4">
        <Crest value={c.logo_url} name={c.name_ar} size={56} />
        <div>
          <h1 className="text-2xl font-extrabold text-zinc-800">{c.name_ar}</h1>
          {(c.former_names ?? []).length > 0 && (
            <p className="text-xs text-ink-soft">
              أسماء سابقة: {c.former_names.join('، ')}
            </p>
          )}
          <p className="text-sm text-ink-soft">
            {TYPE_LABEL[c.competition_type] ?? ''}
            {c.tier ? ` · الدرجة ${c.tier}` : ''}
            {c.founded_year ? ` · منذ ${c.founded_year}` : ''}
            {c.organizer ? ` · ${c.organizer}` : ''} ·{' '}
            <span className="ltr-nums">{rows.length}</span> نسخة ·{' '}
            <span className="ltr-nums">{data.matches.length}</span> مباراة
          </p>
        </div>
      </Card>
      <Tabs
        items={[
          {
            id: 'editions',
            label: 'النسخ',
            render: () => (
              <div className="flex flex-col gap-5">
                {titles.size > 0 && (
                  <Section title="الأكثر تتويجًا">
                    <div className="flex flex-wrap gap-2">
                      {[...titles.values()]
                        .sort((a, b) => b.n - a.n)
                        .map(({ t, n }) => (
                          <Link
                            key={t.id}
                            to={`/clubs/${t.id}`}
                            className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm hover:border-brand-500"
                          >
                            <Crest
                              value={t.logo_url}
                              name={t.name_ar}
                              size={22}
                            />
                            <span className="font-medium text-ink">
                              {t.name_ar}
                            </span>
                            <span className="ltr-nums rounded-full bg-amber-100 px-2 text-xs font-bold text-amber-800">
                              🏆 {n}
                            </span>
                          </Link>
                        ))}
                    </div>
                  </Section>
                )}
                <BreakdownTable
                  head={['النسخة', 'البطل', 'الوصيف', 'مباريات', 'أهداف']}
                  rows={rows.map(({ e, ms, h }) => ({
                    key: e.id,
                    cells: [
                      <Link
                        key="s"
                        to={`/competition-seasons/${e.id}`}
                        className="ltr-nums font-medium text-ink hover:text-brand-700"
                      >
                        {e.season?.label ?? '—'}
                      </Link>,
                      h.champ ? <TeamCell key="c" t={h.champ} /> : '—',
                      h.runner ? <TeamCell key="r" t={h.runner} /> : '—',
                      ms.length,
                      ms
                        .filter(isPlayed)
                        .reduce((n, m) => n + m.home_score! + m.away_score!, 0),
                    ],
                  }))}
                />
              </div>
            ),
          },
          {
            id: 'table',
            label: 'الجدول التاريخي',
            render: () => (
              <StandingsTable
                rows={standingsOf(data.matches.filter(isPlayed))}
              />
            ),
          },
          {
            id: 'scorers',
            label: 'الهدافون التاريخيون',
            render: () => (
              <ScorerTable
                rows={[...scorers.entries()].map(([pid, s]) => ({
                  pid,
                  p: s.p,
                  n: s.n,
                  pens: s.pens,
                  team: null,
                }))}
              />
            ),
          },
          {
            id: 'records',
            label: 'السجلات والأرقام',
            render: () => (
              <CompetitionRecordsTab
                id={id!}
                editions={data.editions}
                matches={data.matches}
              />
            ),
          },
          {
            id: 'team',
            label: 'مشاركات فريق',
            render: () => (
              <div className="flex flex-col gap-4">
                <Select
                  value={team}
                  onChange={(e) => setTeamId(e.target.value)}
                  className="sm:w-72"
                  aria-label="الفريق"
                >
                  {teamOpts.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name_ar}
                    </option>
                  ))}
                </Select>
                <Card>
                  <RecordBar
                    r={recordOf(
                      data.matches.filter(
                        (m) =>
                          m.home_team_id === team || m.away_team_id === team,
                      ),
                      () => team,
                    )}
                  />
                </Card>
                <BreakdownTable
                  head={[
                    'النسخة',
                    'لعب',
                    'فاز',
                    'تعادل',
                    'خسر',
                    'له',
                    'عليه',
                    'آخر مرحلة',
                    'النتيجة',
                  ]}
                  rows={rows
                    .map(({ e, ms, h }) => ({
                      e,
                      h,
                      mine: ms
                        .filter(
                          (m) =>
                            m.home_team_id === team || m.away_team_id === team,
                        )
                        .sort(byDateAsc),
                    }))
                    .filter((x) => x.mine.length > 0)
                    .map(({ e, h, mine }) => {
                      const r = recordOf(mine, () => team)
                      return {
                        key: e.id,
                        cells: [
                          <Link
                            key="s"
                            to={`/competition-seasons/${e.id}`}
                            className="ltr-nums text-ink hover:text-brand-700"
                          >
                            {e.season?.label}
                          </Link>,
                          r.played,
                          r.w,
                          r.d,
                          r.l,
                          r.gf,
                          r.ga,
                          <span key="st" className="text-xs text-ink-soft">
                            {mine[mine.length - 1].stage ?? '—'}
                          </span>,
                          h.champ?.id === team
                            ? '🏆 البطل'
                            : h.runner?.id === team
                              ? 'الوصيف'
                              : '',
                        ],
                      }
                    })}
                />
              </div>
            ),
          },
        ]}
      />
    </div>
  )
}

function TeamCell({ t }: { t: TeamRef }) {
  return (
    <Link
      to={`/clubs/${t.id}`}
      className="inline-flex items-center gap-1.5 text-ink hover:text-brand-700"
    >
      <Crest value={t.logo_url} name={t.name_ar} size={18} />
      {t.name_ar}
    </Link>
  )
}

function ScorerTable({
  rows,
}: {
  rows: { pid: string; p: any; n: number; pens: number; team: TeamRef | null }[]
}) {
  if (rows.length === 0) return <EmptyState title="لا هدّافون موثّقون" />
  const sorted = [...rows].sort((a, b) => b.n - a.n || a.pens - b.pens)
  return (
    <BreakdownTable
      head={['#', 'اللاعب', 'الفريق', 'أهداف', 'منها جزاء']}
      rows={sorted.map((r, i) => ({
        key: r.pid,
        cells: [
          i + 1,
          <Link
            key="p"
            to={`/players/${r.pid}`}
            className="flex items-center gap-2 text-ink hover:text-brand-700"
          >
            <Crest value={r.p?.photo_url} name={r.p?.name_ar} size={24} />
            {r.p?.name_ar ?? '—'}
          </Link>,
          r.team ? <TeamCell key="t" t={r.team} /> : '—',
          <b key="n" className="text-brand-600">
            {r.n}
          </b>,
          r.pens,
        ],
      }))}
    />
  )
}

// ---------------------------------------------------------------------------
// One edition
// ---------------------------------------------------------------------------
type EditionMatch = MatchRow & {
  stadium: { id: string; name_ar: string; city: string | null } | null
}
interface EdGoal {
  match_id: string
  team_id: string
  minute: number | null
  stoppage_minute: number | null
  is_penalty: boolean
  is_own_goal: boolean
  scorer_player_id: string | null
  scorer: { id: string; name_ar: string; photo_url: string | null } | null
}
interface EdApp {
  match_id: string
  team_id: string
  player_id: string
  is_starter: boolean
  minutes_played: number | null
  player: {
    id: string
    name_ar: string
    photo_url: string | null
    position: string | null
  } | null
}

export function CompetitionSeasonDetail() {
  const { id } = useParams()
  const editionGroups = useEditionGroups(id)
  const { data, isLoading } = useQuery({
    queryKey: ['edition', id],
    queryFn: async () => {
      const [{ data: cs }, matches, adj] = await Promise.all([
        supabase
          .from('competition_seasons')
          .select(
            `id, format, notes, competition:competition_id(id, name_ar, logo_url, competition_type), season:season_id(label),
             champion:champion_team_id(id, name_ar, logo_url), runner_up:runner_up_team_id(id, name_ar, logo_url)`,
          )
          .eq('id', id!)
          .single(),
        fetchAll<EditionMatch>(() =>
          supabase
            .from('matches')
            .select(`${MATCH_COLS}, stadium:stadium_id(id, name_ar, city)`)
            .eq('competition_season_id', id!)
            .is('deleted_at', null),
        ),
        loadAdjustments(id!),
      ])
      const ids = matches.map((m) => m.id)
      const [goals, apps, cardData] = ids.length
        ? await Promise.all([
            fetchIn<EdGoal>(
              'goals',
              'match_id, team_id, minute, stoppage_minute, is_penalty, is_own_goal, scorer_player_id, scorer:scorer_player_id(id, name_ar, photo_url)',
              'match_id',
              ids,
              (q) => q.is('deleted_at', null),
            ),
            fetchIn<EdApp>(
              'appearances',
              'match_id, team_id, player_id, is_starter, minutes_played, player:player_id(id, name_ar, photo_url, position)',
              'match_id',
              ids,
              (q) => q.is('deleted_at', null),
            ),
            loadCards(ids),
          ])
        : [[], [], { cards: [], totals: [] }]
      return {
        cs: cs as any,
        matches: matches.sort(byDateAsc),
        goals,
        apps,
        cards: cardData.cards,
        cardTotals: cardData.totals,
        adj,
      }
    },
  })
  if (isLoading) return <Spinner />
  if (!data?.cs)
    return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  const { cs, matches } = data
  const stages = groupByStage(matches)
  const tables = tablesFor(matches, cs.competition?.competition_type)
  const ed = editionGroups.data
  const hasGroups = (ed?.groups.length ?? 0) > 0
  const hasBracket = ed ? buildBracket(knockoutGames(ed)).length > 0 : false
  const h = honours(cs, matches)
  const played = matches.filter(isPlayed)
  const goals = played.reduce((n, m) => n + m.home_score! + m.away_score!, 0)
  const teamsById = new Map<string, TeamRef>()
  for (const m of matches) {
    if (m.home) teamsById.set(m.home.id, m.home)
    if (m.away) teamsById.set(m.away.id, m.away)
  }

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <Crest
            value={cs.competition?.logo_url}
            name={cs.competition?.name_ar}
            size={56}
          />
          <div className="min-w-0">
            <Link
              to={`/competitions/${cs.competition?.id}`}
              className="text-xl font-extrabold text-ink hover:text-brand-700"
            >
              {cs.competition?.name_ar}
            </Link>
            <p className="text-sm text-ink-soft">
              {cs.season && (
                <>
                  موسم <span className="ltr-nums">{cs.season.label}</span>{' '}
                  ·{' '}
                </>
              )}
              <span className="ltr-nums">{matches.length}</span> مباراة ·{' '}
              <span className="ltr-nums">{teamsById.size}</span> فريق ·{' '}
              <span className="ltr-nums">{goals}</span> هدف
            </p>
          </div>
        </div>
        {(h.champ || h.runner) && (
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3 text-sm">
            {h.champ && (
              <span className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-1.5">
                🏆 <span className="text-xs text-amber-800">البطل</span>
                <TeamCell t={h.champ} />
              </span>
            )}
            {h.runner && (
              <span className="flex items-center gap-2 rounded-xl bg-ground px-3 py-1.5">
                🥈 <span className="text-xs text-ink-soft">الوصيف</span>
                <TeamCell t={h.runner} />
              </span>
            )}
            {h.note && (
              <span className="text-[11px] text-ink-soft">({h.note})</span>
            )}
          </div>
        )}
      </Card>

      {matches.length === 0 ? (
        <>
          <EmptyState title="لا مباريات بعد" />
          <EditionInfoTab csId={id!} format={cs.format} matches={matches} />
        </>
      ) : (
        <Tabs
          items={[
            {
              id: 'matches',
              label: 'المباريات',
              render: () => (
                <div className="flex flex-col gap-5">
                  {stages.map((s) => (
                    <Section
                      key={s.stage || '_'}
                      title={s.stage || 'المباريات'}
                      count={s.matches.length}
                    >
                      <MatchList
                        matches={s.matches}
                        extra={(m) => {
                          const st = (m as EditionMatch).stadium
                          return st ? (
                            <span>{st.city ?? st.name_ar}</span>
                          ) : null
                        }}
                      />
                    </Section>
                  ))}
                </div>
              ),
            },
            ...(hasGroups
              ? [
                  {
                    id: 'groups',
                    label: 'المجموعات',
                    render: () => <EditionGroupsTab d={ed!} />,
                  },
                ]
              : []),
            ...(hasBracket
              ? [
                  {
                    id: 'bracket',
                    label: 'شجرة البطولة',
                    render: () => <BracketTab d={ed!} />,
                  },
                ]
              : []),
            // Recorded groups replace the tables worked out from stage text.
            ...(tables.length > 0 && !hasGroups
              ? [
                  {
                    id: 'table',
                    label: 'الترتيب',
                    render: () =>
                      tables.length === 1 ? (
                        <StandingsTable
                          rows={standingsOf(tables[0].matches, data.adj)}
                        />
                      ) : (
                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                          {tables.map((g) => (
                            <StandingsTable
                              key={g.title}
                              title={g.title}
                              rows={standingsOf(g.matches, data.adj)}
                              compact
                            />
                          ))}
                        </div>
                      ),
                  },
                ]
              : []),
            {
              id: 'scorers',
              label: 'الهدافون',
              render: () => (
                <EditionScorers goals={data.goals} teams={teamsById} />
              ),
            },
            {
              id: 'squads',
              label: 'الفرق واللاعبون',
              render: () => <EditionSquads data={data} teams={teamsById} />,
            },
            {
              id: 'stats',
              label: 'الإحصائيات',
              render: () => <EditionStats data={data} />,
            },
            {
              id: 'info',
              label: 'النظام والقوانين',
              render: () => (
                <EditionInfoTab
                  csId={id!}
                  format={cs.format}
                  matches={matches}
                />
              ),
            },
          ]}
        />
      )}
    </div>
  )
}

function EditionScorers({
  goals,
  teams,
}: {
  goals: EdGoal[]
  teams: Map<string, TeamRef>
}) {
  const map = new Map<
    string,
    { p: any; n: number; pens: number; team: TeamRef | null }
  >()
  for (const g of goals) {
    if (g.is_own_goal || !g.scorer_player_id) continue
    const cur = map.get(g.scorer_player_id) ?? {
      p: g.scorer,
      n: 0,
      pens: 0,
      team: teams.get(g.team_id) ?? null,
    }
    cur.n++
    if (g.is_penalty) cur.pens++
    map.set(g.scorer_player_id, cur)
  }
  return (
    <ScorerTable rows={[...map.entries()].map(([pid, v]) => ({ pid, ...v }))} />
  )
}

function EditionSquads({
  data,
  teams,
}: {
  data: {
    matches: EditionMatch[]
    goals: EdGoal[]
    apps: EdApp[]
    cards: CardRecord[]
    cardTotals: CardTotal[]
  }
  teams: Map<string, TeamRef>
}) {
  const ref = useTeams()
  const bh = (ref.data ?? []).find(
    (t) =>
      teams.has(t.id) &&
      t.team_type === 'national_team' &&
      t.age_category === 'senior' &&
      (!t.country_code || t.country_code === 'BH'),
  )
  const counts = new Map<string, number>()
  for (const m of data.matches) {
    counts.set(m.home_team_id, (counts.get(m.home_team_id) ?? 0) + 1)
    counts.set(m.away_team_id, (counts.get(m.away_team_id) ?? 0) + 1)
  }
  const ordered = [...teams.values()].sort(
    (a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0),
  )
  const [pick, setPick] = useState('')
  const team = pick || bh?.id || ordered[0]?.id || ''
  const mine = data.matches.filter(
    (m) => m.home_team_id === team || m.away_team_id === team,
  )
  const players = new Map<
    string,
    {
      p: EdApp['player']
      apps: number
      starts: number
      minutes: number
      goals: number
      y: number
      r: number
    }
  >()
  for (const a of data.apps) {
    if (a.team_id !== team || !a.player) continue
    const cur = players.get(a.player_id) ?? {
      p: a.player,
      apps: 0,
      starts: 0,
      minutes: 0,
      goals: 0,
      y: 0,
      r: 0,
    }
    cur.apps++
    if (a.is_starter) cur.starts++
    cur.minutes += a.minutes_played ?? 0
    players.set(a.player_id, cur)
  }
  // Cards count for the player even without a lineup row for that match.
  for (const c of data.cards) {
    if (c.team_id !== team || !c.player_id) continue
    const cur = players.get(c.player_id) ?? {
      p: c.player
        ? { ...c.player, photo_url: c.player.photo_url ?? null, position: null }
        : null,
      apps: 0,
      starts: 0,
      minutes: 0,
      goals: 0,
      y: 0,
      r: 0,
    }
    if (isYellow(c)) cur.y++
    if (isSendingOff(c)) cur.r++
    players.set(c.player_id, cur)
  }
  for (const g of data.goals) {
    if (g.team_id !== team || g.is_own_goal || !g.scorer_player_id) continue
    const cur = players.get(g.scorer_player_id)
    if (cur) cur.goals++
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-1.5">
        {ordered.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setPick(t.id)}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
              t.id === team
                ? 'border-brand-600 bg-brand-600 text-white'
                : 'border-line bg-white text-ink hover:border-brand-400'
            }`}
          >
            <Crest value={t.logo_url} name={t.name_ar} size={16} />
            {t.name_ar}
          </button>
        ))}
      </div>
      <Card>
        <RecordBar r={recordOf(mine, () => team)} />
      </Card>
      {players.size === 0 ? (
        <EmptyState title="لا تشكيلات موثّقة لهذا الفريق في هذه النسخة" />
      ) : (
        <BreakdownTable
          head={[
            'اللاعب',
            'مباريات',
            'أساسي',
            'دقائق',
            'أهداف',
            'إنذار',
            'طرد',
          ]}
          rows={[...players.entries()]
            .sort(
              (a, b) => b[1].minutes - a[1].minutes || b[1].apps - a[1].apps,
            )
            .map(([pid, r]) => ({
              key: pid,
              cells: [
                <Link
                  key="p"
                  to={`/players/${pid}`}
                  className="flex items-center gap-2 text-ink hover:text-brand-700"
                >
                  <Crest value={r.p?.photo_url} name={r.p?.name_ar} size={24} />
                  {r.p?.name_ar}
                </Link>,
                r.apps,
                r.starts,
                r.minutes,
                <b key="g" className="text-brand-600">
                  {r.goals}
                </b>,
                r.y,
                r.r,
              ],
            }))}
        />
      )}
      <Section
        title={`مباريات ${teams.get(team)?.name_ar ?? ''}`}
        count={mine.length}
      >
        <MatchList matches={mine} perspective={() => team} />
      </Section>
    </div>
  )
}

function EditionStats({
  data,
}: {
  data: {
    matches: EditionMatch[]
    goals: EdGoal[]
    apps: EdApp[]
    cards: CardRecord[]
    cardTotals: CardTotal[]
  }
}) {
  const played = data.matches.filter(isPlayed)
  const goals = played.reduce((n, m) => n + m.home_score! + m.away_score!, 0)
  const homeW = played.filter((m) => m.home_score! > m.away_score!).length
  const draws = played.filter((m) => m.home_score === m.away_score).length
  const pens = data.goals.filter((g) => g.is_penalty).length
  const own = data.goals.filter((g) => g.is_own_goal).length
  const { yellows, reds } = cardTotalsAll(data.cards, data.cardTotals)
  const crowd = data.matches.filter((m) => m.attendance != null)
  const crowdTotal = crowd.reduce((n, m) => n + m.attendance!, 0)
  const byId = new Map(data.matches.map((m) => [m.id, m]))
  const timed = data.goals.filter(
    (g) => g.minute != null && byId.has(g.match_id),
  )
  const fastest = [...timed].sort(
    (a, b) =>
      a.minute! - b.minute! ||
      (a.stoppage_minute ?? 0) - (b.stoppage_minute ?? 0),
  )[0]
  const biggest = [...played].sort(
    (a, b) =>
      Math.abs(b.home_score! - b.away_score!) -
      Math.abs(a.home_score! - a.away_score!),
  )[0]
  const most = [...played].sort(
    (a, b) => b.home_score! + b.away_score! - (a.home_score! + a.away_score!),
  )[0]
  // Hat-tricks: 3+ goals by one player in one match.
  const per = new Map<string, { g: EdGoal; n: number }>()
  for (const g of data.goals) {
    if (g.is_own_goal || !g.scorer_player_id) continue
    const k = `${g.match_id}:${g.scorer_player_id}`
    const cur = per.get(k) ?? { g, n: 0 }
    cur.n++
    per.set(k, cur)
  }
  const hatTricks = [...per.values()]
    .filter((x) => x.n >= 3)
    .sort((a, b) => b.n - a.n)

  return (
    <div className="flex flex-col gap-6">
      <TileGrid>
        <StatTile label="مباريات أقيمت" value={played.length} tone="brand" />
        <StatTile label="أهداف" value={goals} />
        <StatTile
          label="معدل الأهداف"
          value={played.length ? (goals / played.length).toFixed(2) : '—'}
        />
        <StatTile
          label="فوز صاحب الأرض"
          value={`${pct(homeW, played.length)}%`}
          sub={`${homeW}`}
          tone="good"
        />
        <StatTile
          label="تعادل"
          value={`${pct(draws, played.length)}%`}
          sub={`${draws}`}
        />
        <StatTile
          label="فوز الضيف"
          value={`${pct(played.length - homeW - draws, played.length)}%`}
          sub={`${played.length - homeW - draws}`}
          tone="bad"
        />
        <StatTile label="أهداف جزاء" value={pens} />
        <StatTile label="أهداف عكسية" value={own} />
        <StatTile label="إنذارات" value={yellows} tone="warn" />
        <StatTile label="حالات طرد" value={reds} tone="bad" />
        <StatTile
          label="مجموع الحضور"
          value={crowdTotal ? crowdTotal.toLocaleString('en') : '—'}
        />
        <StatTile
          label="معدل الحضور"
          value={
            crowd.length
              ? Math.round(crowdTotal / crowd.length).toLocaleString('en')
              : '—'
          }
          sub={crowd.length ? `${crowd.length} مباراة` : undefined}
        />
      </TileGrid>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {fastest && (
          <Fact
            label="أسرع هدف"
            value={`الدقيقة ${fastest.minute}${fastest.stoppage_minute ? `+${fastest.stoppage_minute}` : ''}`}
            who={fastest.scorer?.name_ar}
            m={byId.get(fastest.match_id)!}
          />
        )}
        {biggest && <Fact label="أكبر فارق" m={biggest} />}
        {most && (
          <Fact
            label="أكثر مباراة أهدافًا"
            value={`${most.home_score! + most.away_score!} أهداف`}
            m={most}
          />
        )}
      </div>
      {hatTricks.length > 0 && (
        <Section title="الهاتريك" count={hatTricks.length}>
          <ul className="flex flex-col gap-1.5">
            {hatTricks.map(({ g, n }) => {
              const m = byId.get(g.match_id)!
              return (
                <li key={`${g.match_id}-${g.scorer_player_id}`}>
                  <Link
                    to={`/matches/${m.id}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-line bg-white px-3 py-2 text-sm hover:border-brand-400"
                  >
                    <span className="font-medium text-ink">
                      {g.scorer?.name_ar}{' '}
                      <span className="ltr-nums text-brand-600">({n})</span>
                    </span>
                    <span className="text-xs text-ink-soft">
                      {m.home?.name_ar}{' '}
                      <Score home={m.home_score} away={m.away_score} />{' '}
                      {m.away?.name_ar}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </Section>
      )}
    </div>
  )
}

function Fact({
  label,
  value,
  who,
  m,
}: {
  label: string
  value?: string
  who?: string
  m: MatchRow
}) {
  return (
    <Link
      to={`/matches/${m.id}`}
      className="rounded-xl border border-line bg-white p-3 hover:border-brand-400"
    >
      <p className="text-[11px] text-ink-soft">
        {label}
        {value ? ` · ${value}` : ''}
      </p>
      {who && <p className="mt-1 font-bold text-ink">{who}</p>}
      <p className="mt-1 truncate text-sm text-ink">
        {m.home?.name_ar}{' '}
        <Score
          home={m.home_score}
          away={m.away_score}
          className="font-bold text-brand-700"
        />{' '}
        {m.away?.name_ar}
      </p>
      <p className="ltr-nums mt-0.5 text-[11px] text-ink-soft">
        {m.match_date}
      </p>
    </Link>
  )
}
