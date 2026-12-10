// Team hub (clubs and national teams): overview with record per competition,
// latest/upcoming, current coach and participation; plus matches, tournaments,
// every opponent, all players, latest squad and coaches.
import { BIRTH, formatPartial, readPartial } from '@/lib/partialDate'
import { ShareButton } from '@/components/ShareCard'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'
import {
  MATCH_COLS,
  byDateAsc,
  byDateDesc,
  competitionLabel,
  daysBetween,
  fetchAll,
  goalsFor,
  isPlayed,
  recordOf,
  resultFor,
  seasonLabel,
  signed,
  type MatchRow,
  type Result,
} from '@/lib/stats'
import {
  loadTeamMatches,
  standingsOf,
  tablesFor,
  type TeamMatch,
} from '@/lib/teamData'
import { Card, EmptyState, Input, Select, Spinner } from '@/components/ui'
import { StoredImage } from '@/components/StoredImage'
import { EditLinkSolid } from '@/components/EditLink'
import { Crest } from '@/components/Crest'
import { Tabs } from '@/components/Tabs'
import {
  BreakdownTable,
  CompetitionBreakdown,
  MatchList,
  RecordBar,
  Section,
} from '@/components/stats'
import { StandingsTable } from '@/components/StandingsTable'
import { CoachTimeline } from './coach'
import {
  ClubRecordsTab,
  HistoryTab,
  RegisterTab,
  SeasonsTab,
  TrophiesTab,
} from './clubTabs'
import { RankingChart } from '@/components/RankingChart'
import { loadRankings, movements, releaseLabel } from '@/lib/rankings'

const AGE_LABEL: Record<string, string> = {
  senior: 'الأول',
  olympic: 'الأولمبي',
  u23: 'تحت 23',
  u20: 'تحت 20',
  u17: 'تحت 17',
  u15: 'تحت 15',
  other: 'أخرى',
}
const POS_LABEL: Record<string, string> = {
  GK: 'حراسة المرمى',
  DF: 'الدفاع',
  MF: 'الوسط',
  FW: 'الهجوم',
}

interface PlayerRef {
  id: string
  name_ar: string
  photo_url: string | null
  position: string | null
  date_of_birth: string | null
  birth_precision?: string | null
  birth_year?: number | null
  birth_month?: number | null
  birth_year_to?: number | null
}
interface PlayerAgg {
  p: PlayerRef
  matches: Set<string>
  starts: number
  minutes: number
  goals: number
  pens: number
  first: MatchRow
  last: MatchRow
}

function useTeamData(id: string) {
  return useQuery({
    queryKey: ['team-hub', id],
    queryFn: async () => {
      const PLAYER =
        'id, name_ar, photo_url, position, date_of_birth, birth_precision, birth_year, birth_month, birth_year_to'
      const [{ data: team }, matches, apps, goals] = await Promise.all([
        supabase
          .from('teams')
          .select(
            '*, stadium:home_stadium_id(id, name_ar), country:country_code(code, name_ar, flag_emoji)',
          )
          .eq('id', id)
          .single(),
        loadTeamMatches(id),
        fetchAll<{
          player_id: string
          match_id: string
          is_starter: boolean
          minutes_played: number | null
          player: PlayerRef | null
        }>(() =>
          supabase
            .from('appearances')
            .select(
              `player_id, match_id, is_starter, minutes_played, player:player_id(${PLAYER})`,
            )
            .eq('team_id', id)
            .is('deleted_at', null),
        ),
        fetchAll<{
          scorer_player_id: string | null
          match_id: string
          is_penalty: boolean
          scorer: PlayerRef | null
        }>(() =>
          supabase
            .from('goals')
            .select(
              `scorer_player_id, match_id, is_penalty, scorer:scorer_player_id(${PLAYER})`,
            )
            .eq('team_id', id)
            .eq('is_own_goal', false)
            .is('deleted_at', null),
        ),
      ])
      const byId = new Map(matches.map((m) => [m.id, m]))

      // Players: lineup rows ∪ matches they scored in.
      const players = new Map<string, PlayerAgg>()
      const touch = (p: PlayerRef, m: MatchRow) => {
        let a = players.get(p.id)
        if (!a) {
          a = {
            p,
            matches: new Set(),
            starts: 0,
            minutes: 0,
            goals: 0,
            pens: 0,
            first: m,
            last: m,
          }
          players.set(p.id, a)
        }
        a.matches.add(m.id)
        if (m.match_date < a.first.match_date) a.first = m
        if (m.match_date > a.last.match_date) a.last = m
        return a
      }
      for (const a of apps) {
        const m = byId.get(a.match_id)
        if (!m || !a.player) continue
        const agg = touch(a.player, m)
        if (a.is_starter) agg.starts++
        agg.minutes += a.minutes_played ?? 0
      }
      for (const g of goals) {
        const m = byId.get(g.match_id)
        if (!m || !g.scorer) continue
        const agg = touch(g.scorer, m)
        agg.goals++
        if (g.is_penalty) agg.pens++
      }
      return {
        team: team as any,
        matches: matches.sort(byDateDesc),
        players: [...players.values()],
        appMatchIds: new Set(apps.map((a) => a.match_id)),
      }
    },
  })
}

type Venue = 'home' | 'away' | 'neutral'
function venueOf(m: MatchRow, id: string): Venue {
  if (m.is_neutral_venue) return 'neutral'
  return m.home_team_id === id ? 'home' : 'away'
}

export function TeamDetail() {
  const { id } = useParams()
  const { data, isLoading } = useTeamData(id!)
  if (isLoading) return <Spinner />
  if (!data?.team)
    return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  const t = data.team
  const national = t.team_type === 'national_team'
  const played = data.matches.filter(isPlayed)
  const record = recordOf(played, () => id!)

  return (
    <div className="flex flex-col gap-5">
      {/* Hero */}
      <div
        className="relative overflow-hidden rounded-2xl text-white shadow-sm"
        style={{
          background:
            'linear-gradient(135deg, var(--color-brand-900), var(--color-brand-700) 60%, var(--color-brand-500))',
        }}
      >
        <div className="absolute end-3 top-3 z-10">
          <EditLinkSolid to={`/admin/teams/${id}/edit`} />
        </div>
        <div className="grid grid-cols-1 gap-5 p-5 sm:grid-cols-[auto_1fr_auto] sm:items-center sm:p-6">
          <span className="flex size-20 items-center justify-center rounded-2xl bg-white p-2">
            <StoredImage
              value={t.logo_url}
              alt={t.name_ar}
              className="size-full object-contain"
            />
          </span>
          <div>
            <p className="text-xs text-white/70">
              {national
                ? `منتخب ${AGE_LABEL[t.age_category] ?? ''}`.trim()
                : 'نادٍ'}
              {t.country
                ? ` · ${t.country.flag_emoji ?? ''} ${t.country.name_ar}`
                : ''}
            </p>
            <h1 className="text-2xl font-extrabold sm:text-3xl">{t.name_ar}</h1>
            {t.name_en && <p className="text-sm text-white/70">{t.name_en}</p>}
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/90">
              {t.founded_year && (
                <span>
                  التأسيس: <span className="ltr-nums">{t.founded_year}</span>
                </span>
              )}
              {t.stadium && (
                <Link
                  to={`/stadiums/${t.stadium.id}`}
                  className="hover:underline"
                >
                  🏟 {t.stadium.name_ar}
                </Link>
              )}
              <Link to={`/head-to-head?a=${id}`} className="hover:underline">
                المواجهات المباشرة ←
              </Link>
              <Link to={`/records?team=${id}`} className="hover:underline">
                الأرقام القياسية ←
              </Link>
              <ShareButton
                className="bg-white/15 text-white hover:bg-white/25"
                content={() => ({
                  kicker: t.team_type === 'national' ? 'منتخب' : 'نادٍ',
                  title: t.name_ar,
                  rows: [
                    {
                      label: 'المباريات الموثقة',
                      value: String(record.played),
                    },
                    { label: 'فوز', value: String(record.w) },
                    { label: 'تعادل', value: String(record.d) },
                    { label: 'خسارة', value: String(record.l) },
                    { label: 'أهداف له', value: String(record.gf) },
                    { label: 'أهداف عليه', value: String(record.ga) },
                  ],
                  path: `/clubs/${id}`,
                  shareText: `${t.name_ar}: ${record.played} مباراة موثقة — ${record.w} فوز، ${record.d} تعادل، ${record.l} خسارة`,
                  filename: 'bfa-team.png',
                })}
              />
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center sm:min-w-[300px]">
            {[
              ['مباريات', record.played],
              ['فوز', record.w],
              ['تعادل', record.d],
              ['خسارة', record.l],
            ].map(([label, v]) => (
              <div
                key={label}
                className="rounded-xl bg-white/10 p-2.5 backdrop-blur-sm"
              >
                <p className="ltr-nums text-lg font-extrabold">{v}</p>
                <p className="text-[11px] text-white/70">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {data.matches.length === 0 ? (
        <EmptyState title="لا مباريات مسجّلة لهذا الفريق بعد" />
      ) : (
        <Tabs
          items={[
            {
              id: 'overview',
              label: 'نظرة عامة',
              render: () => <Overview id={id!} data={data} />,
            },
            {
              id: 'matches',
              label: 'المباريات',
              render: () => <MatchesTab id={id!} matches={data.matches} />,
            },
            {
              id: 'trophies',
              label: 'خزانة البطولات',
              render: () => <TrophiesTab id={id!} matches={data.matches} />,
            },
            {
              id: 'tournaments',
              label: 'المشاركات',
              render: () => <TournamentsTab id={id!} matches={data.matches} />,
            },
            {
              id: 'seasons',
              label: 'المواسم',
              render: () => <SeasonsTab id={id!} matches={data.matches} />,
            },
            {
              id: 'opponents',
              label: 'المنافسون',
              render: () => <OpponentsTab id={id!} matches={data.matches} />,
            },
            {
              id: 'players',
              label: 'اللاعبون',
              render: () => (
                <RegisterTab
                  id={id!}
                  matches={data.matches}
                  club={!national}
                  homeCountry={t.country?.code ?? null}
                />
              ),
            },
            {
              id: 'squad',
              label: 'التشكيلة الأخيرة',
              render: () => <SquadTab id={id!} data={data} />,
            },
            {
              id: 'coaches',
              label: 'المدربون',
              render: () => <CoachTimeline fixedTeam={id!} />,
            },
            {
              id: 'history',
              label: 'التاريخ',
              render: () => (
                <HistoryTab id={id!} team={t} matches={data.matches} />
              ),
            },
            {
              id: 'records',
              label: 'الأرقام القياسية',
              render: () => <ClubRecordsTab id={id!} matches={data.matches} />,
            },
            ...(national
              ? [
                  {
                    id: 'ranking',
                    label: 'تصنيف الفيفا',
                    render: () => <RankingTab id={id!} />,
                  },
                ]
              : []),
          ]}
        />
      )}
    </div>
  )
}

type TeamData = NonNullable<ReturnType<typeof useTeamData>['data']>

// ---------------------------------------------------------------------------
function Overview({ id, data }: { id: string; data: TeamData }) {
  const played = data.matches.filter(isPlayed)
  const today = new Date().toISOString().slice(0, 10)
  const upcoming = data.matches
    .filter((m) => m.status === 'scheduled' && m.match_date >= today)
    .sort(byDateAsc)
    .slice(0, 5)
  const latest = played.slice(0, 5)
  const coachMatch = data.matches.find(
    (m) => (m.home_team_id === id ? m.home_coach : m.away_coach) != null,
  ) as TeamMatch | undefined
  const coach = coachMatch
    ? coachMatch.home_team_id === id
      ? coachMatch.home_coach
      : coachMatch.away_coach
    : null
  const mostCaps = [...data.players].sort(
    (a, b) => b.matches.size - a.matches.size,
  )[0]
  const topScorer = [...data.players].sort((a, b) => b.goals - a.goals)[0]

  // Venue split.
  const split = (['home', 'away', 'neutral'] as Venue[]).map((v) => ({
    v,
    r: recordOf(
      played.filter((m) => venueOf(m, id) === v),
      () => id,
    ),
  }))
  const venueLabel = {
    home: 'على أرضه',
    away: 'خارج أرضه',
    neutral: 'أرض محايدة',
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <RecordBar r={recordOf(played, () => id)} />
      </Card>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {coach && (
          <PersonCard
            label="المدرب الحالي"
            to={`/coaches/${coach.id}`}
            name={coach.name_ar}
            photo={coach.photo_url}
            note={
              coach.country
                ? `${coach.country.flag_emoji ?? ''} ${coach.country.name_ar}`
                : ''
            }
          />
        )}
        {mostCaps && mostCaps.matches.size > 0 && (
          <PersonCard
            label="الأكثر مشاركة"
            to={`/players/${mostCaps.p.id}`}
            name={mostCaps.p.name_ar}
            photo={mostCaps.p.photo_url}
            note={`${mostCaps.matches.size} مباراة`}
          />
        )}
        {topScorer && topScorer.goals > 0 && (
          <PersonCard
            label="الهدّاف التاريخي"
            to={`/players/${topScorer.p.id}`}
            name={topScorer.p.name_ar}
            photo={topScorer.p.photo_url}
            note={`${topScorer.goals} هدف`}
          />
        )}
      </div>

      <CurrentParticipation id={id} matches={data.matches} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section title="آخر النتائج">
          <MatchList matches={latest} perspective={() => id} />
        </Section>
        <Section title="المباريات القادمة">
          <MatchList
            matches={upcoming}
            perspective={() => id}
            empty="لا مباريات قادمة مجدولة"
          />
        </Section>
      </div>

      <Section title="المشاركات حسب البطولة">
        <CompetitionBreakdown matches={played} teamOf={() => id} />
      </Section>

      <Section title="حسب الملعب">
        <BreakdownTable
          head={['', 'لعب', 'فاز', 'تعادل', 'خسر', 'له', 'عليه', 'الفارق']}
          rows={split
            .filter((s) => s.r.played > 0)
            .map(({ v, r }) => ({
              key: v,
              cells: [
                venueLabel[v],
                r.played,
                r.w,
                r.d,
                r.l,
                r.gf,
                r.ga,
                signed(r.gf - r.ga),
              ],
            }))}
        />
      </Section>
    </div>
  )
}

function PersonCard({
  label,
  to,
  name,
  photo,
  note,
}: {
  label: string
  to: string
  name: string
  photo: string | null
  note: string
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 rounded-xl border border-line bg-white p-3 hover:border-brand-400"
    >
      <StoredImage
        value={photo}
        alt={name}
        className="size-12 shrink-0 rounded-full bg-ground object-cover"
      />
      <span className="min-w-0">
        <span className="block text-[11px] text-ink-soft">{label}</span>
        <span className="block truncate font-bold text-ink">{name}</span>
        <span className="block text-xs text-ink-soft">{note}</span>
      </span>
    </Link>
  )
}

/** The team's most recent competition, with its group / league table. */
function CurrentParticipation({
  id,
  matches,
}: {
  id: string
  matches: TeamMatch[]
}) {
  const latestComp = matches.find((m) => m.cs?.id)
  const csId = latestComp?.cs?.id
  const { data, isLoading } = useQuery({
    queryKey: ['team-current-cs', csId],
    enabled: !!csId,
    queryFn: async () =>
      fetchAll<MatchRow>(() =>
        supabase
          .from('matches')
          .select(MATCH_COLS)
          .eq('competition_season_id', csId!)
          .is('deleted_at', null),
      ),
  })
  if (!latestComp) return null
  const all = data ?? []
  // The table to show: the league / round-robin, or this team's group.
  const table = tablesFor(all, all[0]?.cs?.competition?.competition_type).find(
    (t) =>
      t.matches.some((m) => m.home_team_id === id || m.away_team_id === id),
  )
  const mine = all
    .filter((m) => m.home_team_id === id || m.away_team_id === id)
    .sort(byDateAsc)
  return (
    <Section
      title="المشاركة الأخيرة"
      action={
        <Link
          to={`/competition-seasons/${csId}`}
          className="text-xs text-brand-700 hover:underline"
        >
          {competitionLabel(latestComp)} ←
        </Link>
      }
    >
      {isLoading ? (
        <Spinner />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {table && (
            <StandingsTable
              title={table.title}
              rows={standingsOf(table.matches)}
              highlight={id}
              compact
            />
          )}
          <MatchList matches={mine} perspective={() => id} />
        </div>
      )}
    </Section>
  )
}

// ---------------------------------------------------------------------------
function MatchesTab({ id, matches }: { id: string; matches: TeamMatch[] }) {
  const [comp, setComp] = useState('')
  const [season, setSeason] = useState('')
  const [venue, setVenue] = useState('')
  const [res, setRes] = useState<'' | Result>('')
  const comps = useMemo(() => {
    const m = new Map<string, string>()
    for (const x of matches)
      m.set(
        x.cs?.competition?.id ?? 'friendly',
        x.cs?.competition?.name_ar ?? 'مباريات ودية',
      )
    return [...m.entries()]
  }, [matches])
  const seasons = useMemo(
    () =>
      [
        ...new Set(matches.map((m) => seasonLabel(m)).filter(Boolean)),
      ] as string[],
    [matches],
  )
  const list = matches.filter(
    (m) =>
      (!comp || (m.cs?.competition?.id ?? 'friendly') === comp) &&
      (!season || seasonLabel(m) === season) &&
      (!venue || venueOf(m, id) === venue) &&
      (!res || resultFor(m, id) === res),
  )
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Select
          value={comp}
          onChange={(e) => setComp(e.target.value)}
          aria-label="البطولة"
        >
          <option value="">كل البطولات</option>
          {comps.map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
        <Select
          value={season}
          onChange={(e) => setSeason(e.target.value)}
          aria-label="الموسم"
        >
          <option value="">كل المواسم</option>
          {seasons.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        <Select
          value={venue}
          onChange={(e) => setVenue(e.target.value)}
          aria-label="الملعب"
        >
          <option value="">كل الملاعب</option>
          <option value="home">على أرضه</option>
          <option value="away">خارج أرضه</option>
          <option value="neutral">أرض محايدة</option>
        </Select>
        <Select
          value={res}
          onChange={(e) => setRes(e.target.value as '' | Result)}
          aria-label="النتيجة"
        >
          <option value="">كل النتائج</option>
          <option value="W">فوز</option>
          <option value="D">تعادل</option>
          <option value="L">خسارة</option>
        </Select>
      </div>
      <Card>
        <RecordBar r={recordOf(list, () => id)} />
      </Card>
      <MatchList matches={list} perspective={() => id} numbered />
    </div>
  )
}

// ---------------------------------------------------------------------------
function TournamentsTab({ id, matches }: { id: string; matches: TeamMatch[] }) {
  const groups = useMemo(() => {
    const map = new Map<string, TeamMatch[]>()
    for (const m of matches) {
      if (!m.cs?.id) continue
      map.set(m.cs.id, [...(map.get(m.cs.id) ?? []), m])
    }
    return [...map.entries()]
      .map(([cs, list]) => ({ cs, list: list.sort(byDateAsc) }))
      .sort((a, b) => byDateDesc(a.list[0], b.list[0]))
  }, [matches])
  if (groups.length === 0)
    return <EmptyState title="لا مشاركات في بطولات بعد" />
  return (
    <BreakdownTable
      head={[
        'البطولة',
        'لعب',
        'فاز',
        'تعادل',
        'خسر',
        'له',
        'عليه',
        'الفارق',
        'آخر مرحلة',
      ]}
      rows={groups.map(({ cs, list }) => {
        const r = recordOf(list, () => id)
        const last = list[list.length - 1]
        return {
          key: cs,
          cells: [
            <Link
              key="c"
              to={`/competition-seasons/${cs}`}
              className="flex items-center gap-2 text-ink hover:text-brand-700"
            >
              <Crest
                value={last.cs?.competition?.logo_url}
                name={last.cs?.competition?.name_ar}
                size={20}
              />
              {competitionLabel(last)}
            </Link>,
            r.played,
            r.w,
            r.d,
            r.l,
            r.gf,
            r.ga,
            signed(r.gf - r.ga),
            <span key="s" className="text-xs text-ink-soft">
              {last.stage ?? '—'}
            </span>,
          ],
        }
      })}
    />
  )
}

// ---------------------------------------------------------------------------
function OpponentsTab({ id, matches }: { id: string; matches: TeamMatch[] }) {
  const [q, setQ] = useState('')
  const rows = useMemo(() => {
    const map = new Map<string, { opp: MatchRow['home']; list: MatchRow[] }>()
    for (const m of matches.filter(isPlayed)) {
      const opp = m.home_team_id === id ? m.away : m.home
      if (!opp) continue
      const cur = map.get(opp.id) ?? { opp, list: [] }
      cur.list.push(m)
      map.set(opp.id, cur)
    }
    return [...map.entries()]
      .map(([oid, v]) => ({ oid, ...v, r: recordOf(v.list, () => id) }))
      .sort((a, b) => b.r.played - a.r.played || b.r.w - a.r.w)
  }, [matches, id])
  const nq = normalizeAr(q)
  const shown = rows.filter(
    (r) => !nq || normalizeAr(r.opp?.name_ar ?? '').includes(nq),
  )
  const total = recordOf(matches.filter(isPlayed), () => id)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Input
          placeholder="بحث عن منافس…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <span className="ltr-nums shrink-0 text-sm text-ink-soft">
          {rows.length} منافس
        </span>
      </div>
      <BreakdownTable
        head={[
          'المنافس',
          'لعب',
          'فاز',
          'تعادل',
          'خسر',
          'له',
          'عليه',
          'الفارق',
          'آخر مواجهة',
        ]}
        rows={[
          ...shown.map(({ oid, opp, list, r }) => {
            const last = [...list].sort(byDateDesc)[0]
            const [gf, ga] = goalsFor(last, id)
            return {
              key: oid,
              cells: [
                <Link
                  key="o"
                  to={`/head-to-head?a=${id}&b=${oid}`}
                  className="flex items-center gap-2 text-ink hover:text-brand-700"
                >
                  <Crest value={opp?.logo_url} name={opp?.name_ar} size={20} />
                  {opp?.name_ar}
                </Link>,
                r.played,
                r.w,
                r.d,
                r.l,
                r.gf,
                r.ga,
                signed(r.gf - r.ga),
                <Link
                  key="l"
                  to={`/matches/${last.id}`}
                  className="text-xs text-ink-soft hover:text-brand-700"
                >
                  <span className="ltr-nums">
                    ({gf} - {ga}) {last.match_date.slice(0, 4)}
                  </span>
                </Link>,
              ],
            }
          }),
          ...(nq
            ? []
            : [
                {
                  key: '__total',
                  total: true,
                  cells: [
                    'المجموع',
                    total.played,
                    total.w,
                    total.d,
                    total.l,
                    total.gf,
                    total.ga,
                    signed(total.gf - total.ga),
                    '',
                  ],
                },
              ]),
        ]}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
/** Players used in the 12 months up to the team's latest match, by line. */
function SquadTab({ id, data }: { id: string; data: TeamData }) {
  const latest = data.matches.find(isPlayed)
  if (!latest) return <EmptyState title="لا مباريات بعد" />
  const window = data.matches.filter(
    (m) => isPlayed(m) && daysBetween(m.match_date, latest.match_date) <= 365,
  )
  const ids = new Set(window.map((m) => m.id))
  const squad = data.players.filter((p) =>
    [...p.matches].some((mid) => ids.has(mid)),
  )
  if (squad.length === 0)
    return (
      <EmptyState
        title="لا تشكيلات موثّقة في آخر 12 شهرًا"
        hint="تُبنى من اللاعبين المسجّلين في مباريات الفريق الأخيرة."
      />
    )
  const lines = ['GK', 'DF', 'MF', 'FW', ''].map((pos) => ({
    pos,
    list: squad
      .filter((p) => (p.p.position ?? '') === pos)
      .sort((a, b) => b.matches.size - a.matches.size),
  }))
  const brief = (m: MatchRow) => {
    const [gf, ga] = goalsFor(m, id)
    const opp = m.home_team_id === id ? m.away : m.home
    return (
      <Link to={`/matches/${m.id}`} className="hover:text-brand-700">
        {opp?.name_ar}{' '}
        <span className="ltr-nums">
          ({gf} - {ga})
        </span>{' '}
        <span className="ltr-nums">{m.match_date}</span>
      </Link>
    )
  }
  return (
    <div className="flex flex-col gap-5">
      <p className="text-xs text-ink-soft">
        اللاعبون الذين شاركوا في مباريات الفريق خلال آخر 12 شهرًا (حتى{' '}
        <span className="ltr-nums">{latest.match_date}</span>) —{' '}
        <span className="ltr-nums">{squad.length}</span> لاعبًا. الأرقام تشمل كل
        مسيرتهم مع الفريق.
      </p>
      {lines
        .filter((l) => l.list.length > 0)
        .map((l) => (
          <Section
            key={l.pos || 'x'}
            title={POS_LABEL[l.pos] ?? 'مركز غير محدد'}
            count={l.list.length}
          >
            <BreakdownTable
              head={[
                'اللاعب',
                'الميلاد',
                'مباريات',
                'أهداف',
                'أول مباراة',
                'آخر مباراة',
              ]}
              rows={l.list.map((a) => ({
                key: a.p.id,
                cells: [
                  <Link
                    key="p"
                    to={`/players/${a.p.id}`}
                    className="flex items-center gap-2 font-medium text-ink hover:text-brand-700"
                  >
                    <Crest value={a.p.photo_url} name={a.p.name_ar} size={26} />
                    {a.p.name_ar}
                  </Link>,
                  <span key="d" className="text-xs text-ink-soft">
                    {formatPartial(readPartial(a.p, BIRTH)) ?? '—'}
                  </span>,
                  a.matches.size,
                  <b key="g" className="text-brand-600">
                    {a.goals}
                  </b>,
                  <span key="f" className="text-xs">
                    {brief(a.first)}
                  </span>,
                  <span key="l" className="text-xs">
                    {brief(a.last)}
                  </span>,
                ],
              }))}
            />
          </Section>
        ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
function RankingTab({ id }: { id: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['rankings', id],
    queryFn: () => loadRankings(id),
    retry: false,
  })
  if (isLoading) return <Spinner />
  const rows = data ?? []
  if (rows.length === 0)
    return (
      <EmptyState
        title="لا بيانات تصنيف بعد"
        hint="تُضاف إصدارات تصنيف الفيفا من لوحة الإدارة ← تصنيف الفيفا."
      />
    )
  const moves = movements(rows)
  const cur = rows[rows.length - 1]
  const change = moves[moves.length - 1].change
  const best = [...rows].sort(
    (a, b) =>
      a.world_rank - b.world_rank ||
      a.ranking_date.localeCompare(b.ranking_date),
  )[0]
  const worst = [...rows].sort(
    (a, b) =>
      b.world_rank - a.world_rank ||
      a.ranking_date.localeCompare(b.ranking_date),
  )[0]
  const rise = moves
    .filter((m) => m.change != null)
    .sort((a, b) => b.change! - a.change!)[0]
  const drop = moves
    .filter((m) => m.change != null)
    .sort((a, b) => a.change! - b.change!)[0]
  const tile = (label: string, value: React.ReactNode, sub?: string) => (
    <div className="rounded-xl border border-line bg-white p-3 text-center">
      <p className="ltr-nums text-xl font-extrabold text-ink">{value}</p>
      <p className="text-[11px] text-ink-soft">{label}</p>
      {sub && <p className="text-[10px] text-ink-soft">{sub}</p>}
    </div>
  )
  const changeText = (c: number | null) =>
    c == null ? '—' : c > 0 ? `▲ ${c}` : c < 0 ? `▼ ${-c}` : '='
  const changeCls = (c: number | null) =>
    c == null || c === 0
      ? 'text-ink-soft'
      : c > 0
        ? 'text-emerald-600'
        : 'text-red-600'
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {tile('التصنيف الحالي', cur.world_rank, releaseLabel(cur.ranking_date))}
        {tile(
          'التغيّر',
          <span className={changeCls(change)}>{changeText(change)}</span>,
          'عن الإصدار السابق',
        )}
        {tile('النقاط', cur.points ?? '—')}
        {tile('أفضل تصنيف', best.world_rank, releaseLabel(best.ranking_date))}
        {tile('أسوأ تصنيف', worst.world_rank, releaseLabel(worst.ranking_date))}
        {tile(
          'آسيويًا / عربيًا',
          `${cur.confederation_rank ?? '—'} / ${cur.arab_rank ?? '—'}`,
          'في الإصدار الحالي',
        )}
      </div>
      {rows.length > 1 && (
        <Section title="تطوّر التصنيف العالمي">
          <Card>
            <RankingChart rows={rows} />
            {(rise?.change ?? 0) > 0 && (
              <p className="mt-2 text-[11px] text-ink-soft">
                أكبر صعود:{' '}
                <span className="ltr-nums text-emerald-600">
                  +{rise.change}
                </span>{' '}
                ({releaseLabel(rise.r.ranking_date)})
                {(drop?.change ?? 0) < 0 && (
                  <>
                    {' '}
                    · أكبر هبوط:{' '}
                    <span className="ltr-nums text-red-600">
                      {drop.change}
                    </span>{' '}
                    ({releaseLabel(drop.r.ranking_date)})
                  </>
                )}
              </p>
            )}
          </Card>
        </Section>
      )}
      <Section title="جميع الإصدارات" count={rows.length}>
        <BreakdownTable
          head={[
            'الإصدار',
            'العالمي',
            'التغيّر',
            'النقاط',
            'آسيويًا',
            'عربيًا',
          ]}
          rows={[...moves].reverse().map(({ r, change: c }) => ({
            key: r.id,
            cells: [
              <span key="d" className="text-ink">
                {releaseLabel(r.ranking_date)}
              </span>,
              <b key="w">{r.world_rank}</b>,
              <span key="c" className={`ltr-nums ${changeCls(c)}`}>
                {changeText(c)}
              </span>,
              r.points ?? '—',
              r.confederation_rank ?? '—',
              r.arab_rank ?? '—',
            ],
          }))}
        />
      </Section>
    </div>
  )
}
