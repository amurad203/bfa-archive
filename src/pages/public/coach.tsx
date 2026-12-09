// Coaches: chronological spells per team (numbered, with tenure) and a full
// coach profile — record, spells, players used, scorers.
import { useMemo } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useTeams } from '@/lib/refData'
import { coachSpells, loadTeamMatches, type TeamMatch } from '@/lib/teamData'
import {
  MATCH_COLS,
  byDateAsc,
  byDateDesc,
  competitionLabel,
  durationText,
  fetchAll,
  fetchIn,
  pct,
  recordOf,
  signed,
  type MatchRow,
} from '@/lib/stats'
import { Card, EmptyState, Select, Spinner } from '@/components/ui'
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
  StatTile,
  TileGrid,
} from '@/components/stats'
import { PublicList } from './pages'
import { AchievementsTab, OpponentsTab } from './coachTabs'
import { loadStints, useCoachFacts } from '@/lib/coachInsights'

/** "Opponent (gf - ga) year" from the team's side; a link unless nested. */
function matchBrief(m: MatchRow, teamId: string, asLink = true) {
  const opp = m.home_team_id === teamId ? m.away : m.home
  const [gf, ga] =
    m.home_team_id === teamId
      ? [m.home_score, m.away_score]
      : [m.away_score, m.home_score]
  const body = (
    <>
      {opp?.name_ar ?? '—'}{' '}
      <span className="ltr-nums">
        ({gf ?? '-'} - {ga ?? '-'})
      </span>{' '}
      <span className="ltr-nums">{m.match_date.slice(0, 4)}</span>
    </>
  )
  return asLink ? (
    <Link to={`/matches/${m.id}`} className="hover:text-brand-700">
      {body}
    </Link>
  ) : (
    body
  )
}

// ---------------------------------------------------------------------------
// Coaches index
// ---------------------------------------------------------------------------
export function CoachesPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-zinc-800">المدربون</h1>
      <Tabs
        items={[
          {
            id: 'timeline',
            label: 'التسلسل الزمني',
            render: () => <CoachTimeline />,
          },
          {
            id: 'all',
            label: 'جميع المدربين',
            render: () => (
              <PublicList
                title=""
                table="coaches"
                detail={(id) => `/coaches/${id}`}
                countryField="nationality_country_code"
                logoField="photo_url"
              />
            ),
          },
        ]}
      />
    </div>
  )
}

/** Numbered coach spells for a team. With `fixedTeam` the picker is hidden. */
export function CoachTimeline({ fixedTeam }: { fixedTeam?: string } = {}) {
  const teams = useTeams()
  const [params, setParams] = useSearchParams()
  const defaultTeam = useMemo(
    () =>
      (teams.data ?? []).find(
        (t) =>
          t.team_type === 'national_team' &&
          t.age_category === 'senior' &&
          (!t.country_code || t.country_code === 'BH'),
      )?.id ?? teams.data?.[0]?.id,
    [teams.data],
  )
  const teamId = fixedTeam ?? params.get('team') ?? defaultTeam ?? ''
  const { data, isLoading } = useQuery({
    queryKey: ['coach-timeline', teamId],
    enabled: !!teamId,
    queryFn: () => loadTeamMatches(teamId),
  })
  const spells = useMemo(
    () => (data ? coachSpells(data, teamId).reverse() : []),
    [data, teamId],
  )
  const latest = data?.length ? [...data].sort(byDateDesc)[0].id : null
  const national = (teams.data ?? []).filter(
    (t) => t.team_type === 'national_team',
  )
  const clubs = (teams.data ?? []).filter(
    (t) =>
      t.team_type === 'club' && (!t.country_code || t.country_code === 'BH'),
  )

  return (
    <div className="flex flex-col gap-4">
      {!fixedTeam && (
        <Select
          value={teamId}
          onChange={(e) => setParams({ team: e.target.value })}
          className="sm:w-72"
          aria-label="الفريق"
        >
          <optgroup label="المنتخبات">
            {national.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name_ar}
              </option>
            ))}
          </optgroup>
          <optgroup label="الأندية">
            {clubs.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name_ar}
              </option>
            ))}
          </optgroup>
        </Select>
      )}
      {isLoading || teams.isLoading ? (
        <Spinner />
      ) : spells.length === 0 ? (
        <EmptyState
          title="لا مدربين مسجّلين لهذا الفريق"
          hint="يُحدَّد المدرب في نموذج كل مباراة."
        />
      ) : (
        <ol className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {spells.map((s, i) => {
            const first = s.matches[0]
            const last = s.matches[s.matches.length - 1]
            const current = last.id === latest
            const r = recordOf(s.matches, () => s.teamId)
            return (
              <li key={`${s.coach.id}-${first.id}`}>
                <Card className="flex h-full flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <span className="ltr-nums flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-extrabold text-brand-700">
                      {spells.length - i}
                    </span>
                    <StoredImage
                      value={s.coach.photo_url}
                      alt={s.coach.name_ar}
                      className="size-11 shrink-0 rounded-full bg-ground object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/coaches/${s.coach.id}`}
                        className="block truncate font-bold text-ink hover:text-brand-700"
                      >
                        {s.coach.name_ar}
                      </Link>
                      <p className="text-xs text-ink-soft">
                        {s.coach.country?.flag_emoji} {s.coach.country?.name_ar}
                      </p>
                    </div>
                    {current && (
                      <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        الحالي
                      </span>
                    )}
                  </div>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                    <dt className="text-ink-soft">المباريات</dt>
                    <dd className="ltr-nums text-end font-medium text-ink">
                      {s.matches.length}
                    </dd>
                    <dt className="text-ink-soft">مدة الفترة</dt>
                    <dd className="text-end font-medium text-ink">
                      {durationText(first.match_date, last.match_date)}
                    </dd>
                    <dt className="text-ink-soft">من مباراة</dt>
                    <dd className="truncate text-end text-ink">
                      {matchBrief(first, s.teamId)}
                    </dd>
                    <dt className="text-ink-soft">إلى مباراة</dt>
                    <dd className="truncate text-end text-ink">
                      {current ? 'حتى الآن' : matchBrief(last, s.teamId)}
                    </dd>
                  </dl>
                  <div className="mt-auto flex items-center gap-2 text-[11px]">
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">
                      ف <span className="ltr-nums">{r.w}</span>
                    </span>
                    <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-zinc-600">
                      ت <span className="ltr-nums">{r.d}</span>
                    </span>
                    <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-700">
                      خ <span className="ltr-nums">{r.l}</span>
                    </span>
                    <span className="ms-auto text-ink-soft">
                      نسبة الفوز{' '}
                      <span className="ltr-nums font-bold text-ink">
                        {pct(r.w, r.played)}%
                      </span>
                    </span>
                  </div>
                </Card>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Coach profile
// ---------------------------------------------------------------------------
interface AppRow {
  player_id: string
  team_id: string
  match_id: string
  is_starter: boolean
  minutes_played: number | null
  player: { id: string; name_ar: string; photo_url: string | null } | null
}
interface GoalRow {
  scorer_player_id: string | null
  team_id: string
  match_id: string
  is_penalty: boolean
  scorer: { id: string; name_ar: string; photo_url: string | null } | null
}

const NO_MATCHES: MatchRow[] = []
const NO_TEAM = () => ''
const NO_TEAM_MATCHES: { teamId: string; rows: TeamMatch[] }[] = []

export function CoachDetail() {
  const { id } = useParams()
  const { data, isLoading } = useQuery({
    queryKey: ['coach-profile', id],
    queryFn: async () => {
      const [{ data: coach }, matches] = await Promise.all([
        supabase
          .from('coaches')
          .select('*, country:nationality_country_code(name_ar, flag_emoji)')
          .eq('id', id!)
          .single(),
        fetchAll<MatchRow>(() =>
          supabase
            .from('matches')
            .select(MATCH_COLS)
            .or(`home_coach_id.eq.${id},away_coach_id.eq.${id}`)
            .is('deleted_at', null),
        ),
      ])
      const teamOf = (m: MatchRow) =>
        m.home_coach_id === id ? m.home_team_id : m.away_team_id
      const ids = matches.map((m) => m.id)
      const teamByMatch = new Map(matches.map((m) => [m.id, teamOf(m)]))
      const [apps, goals, teamMatches, stints] = await Promise.all([
        fetchIn<AppRow>(
          'appearances',
          'player_id, team_id, match_id, is_starter, minutes_played, player:player_id(id, name_ar, photo_url)',
          'match_id',
          ids,
          (q) => q.is('deleted_at', null),
        ),
        fetchIn<GoalRow>(
          'goals',
          'scorer_player_id, team_id, match_id, is_penalty, scorer:scorer_player_id(id, name_ar, photo_url)',
          'match_id',
          ids,
          (q) => q.is('deleted_at', null).eq('is_own_goal', false),
        ),
        // Every team he coached, to find where his spells start and end.
        Promise.all(
          [...new Set(matches.map(teamOf))].map(async (t) => ({
            teamId: t,
            rows: await loadTeamMatches(t),
          })),
        ),
        loadStints(id!),
      ])
      const spells = teamMatches
        .flatMap(({ teamId, rows }) => coachSpells(rows, teamId))
        .filter((s) => s.coach.id === id)
        .sort((a, b) => byDateAsc(a.matches[0], b.matches[0]))
      return {
        coach: coach as any,
        matches: matches.sort(byDateDesc),
        teamOf,
        apps: apps.filter((a) => teamByMatch.get(a.match_id) === a.team_id),
        goals: goals.filter((g) => teamByMatch.get(g.match_id) === g.team_id),
        spells,
        teamMatches,
        stints,
      }
    },
  })
  const { facts, names } = useCoachFacts(
    id!,
    data?.matches ?? NO_MATCHES,
    data?.teamOf ?? NO_TEAM,
    data?.teamMatches ?? NO_TEAM_MATCHES,
  )
  if (isLoading) return <Spinner />
  if (!data?.coach)
    return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  const c = data.coach
  const r = recordOf(data.matches, data.teamOf)
  const asc = [...data.matches].sort(byDateAsc)

  return (
    <div className="flex flex-col gap-5">
      <Card className="relative">
        <div className="absolute end-3 top-3">
          <EditLinkSolid to={`/admin/coaches/${id}/edit`} />
        </div>
        <div className="flex items-center gap-4">
          <StoredImage
            value={c.photo_url}
            alt={c.name_ar}
            className="size-20 shrink-0 rounded-full bg-ground object-cover"
          />
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold text-zinc-800">
              {c.name_ar}
            </h1>
            {(c.alt_names ?? []).length > 0 && (
              <p className="text-xs text-ink-soft">
                يُكتب أيضًا: {c.alt_names.join('، ')}
              </p>
            )}
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-500">
              {c.country && (
                <span>
                  {c.country.flag_emoji} {c.country.name_ar}
                </span>
              )}
              {(c.date_of_birth || c.birth_place) && (
                <span>
                  الميلاد:{' '}
                  {c.date_of_birth && (
                    <span className="ltr-nums">{c.date_of_birth}</span>
                  )}
                  {c.date_of_birth && c.birth_place && ' — '}
                  {c.birth_place}
                </span>
              )}
              {c.death_date && (
                <span>
                  الوفاة: <span className="ltr-nums">{c.death_date}</span>
                </span>
              )}
              {c.player_id && (
                <Link
                  to={`/players/${c.player_id}`}
                  className="font-medium text-brand-700 hover:underline"
                >
                  صفحته كلاعب
                </Link>
              )}
              <Link
                to={`/coaches/compare?ids=${id}`}
                className="font-medium text-brand-700 hover:underline"
              >
                قارن
              </Link>
              {asc.length > 0 && (
                <span>
                  {durationText(
                    asc[0].match_date,
                    asc[asc.length - 1].match_date,
                  )}{' '}
                  بين أول وآخر مباراة
                </span>
              )}
            </div>
          </div>
        </div>
      </Card>

      {data.matches.length === 0 ? (
        <EmptyState title="لا مباريات مسجّلة لهذا المدرب" />
      ) : (
        <Tabs
          items={[
            {
              id: 'overview',
              label: 'الإحصائيات',
              render: () => (
                <div className="flex flex-col gap-6">
                  <TileGrid>
                    <StatTile
                      label="مباريات"
                      value={data.matches.length}
                      tone="brand"
                    />
                    <StatTile
                      label="نسبة الفوز"
                      value={`${pct(r.w, r.played)}%`}
                      sub={`${r.w} مباراة`}
                      tone="good"
                    />
                    <StatTile
                      label="نسبة التعادل"
                      value={`${pct(r.d, r.played)}%`}
                      sub={`${r.d} مباراة`}
                    />
                    <StatTile
                      label="نسبة الخسارة"
                      value={`${pct(r.l, r.played)}%`}
                      sub={`${r.l} مباراة`}
                      tone="bad"
                    />
                    <StatTile
                      label="أهداف مسجّلة"
                      value={r.gf}
                      sub={
                        r.played
                          ? `${(r.gf / r.played).toFixed(2)} /مباراة`
                          : undefined
                      }
                    />
                    <StatTile
                      label="أهداف مستقبلة"
                      value={r.ga}
                      sub={
                        r.played
                          ? `${(r.ga / r.played).toFixed(2)} /مباراة`
                          : undefined
                      }
                    />
                  </TileGrid>
                  <Card>
                    <RecordBar r={r} />
                  </Card>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <FirstLast
                      label="أول مباراة"
                      m={asc[0]}
                      teamId={data.teamOf(asc[0])}
                    />
                    <FirstLast
                      label="آخر مباراة"
                      m={asc[asc.length - 1]}
                      teamId={data.teamOf(asc[asc.length - 1])}
                    />
                  </div>
                  <Section title="الفترات" count={data.spells.length}>
                    <BreakdownTable
                      head={[
                        'الفريق',
                        'من',
                        'إلى',
                        'المدة',
                        'لعب',
                        'فاز',
                        'تعادل',
                        'خسر',
                        'له',
                        'عليه',
                        'الفارق',
                      ]}
                      rows={data.spells.map((s) => {
                        const sr = recordOf(s.matches, () => s.teamId)
                        const f = s.matches[0]
                        const l = s.matches[s.matches.length - 1]
                        const team =
                          f.home_team_id === s.teamId ? f.home : f.away
                        return {
                          key: `${s.teamId}-${f.id}`,
                          cells: [
                            <span
                              key="t"
                              className="flex flex-wrap items-center gap-1.5"
                            >
                              <Link
                                to={`/clubs/${s.teamId}`}
                                className="flex items-center gap-1.5 font-medium text-ink hover:text-brand-700"
                              >
                                <Crest
                                  value={team?.logo_url}
                                  name={team?.name_ar}
                                  size={18}
                                />
                                {team?.name_ar}
                              </Link>
                              {isInterim(
                                data.stints,
                                s.teamId,
                                f.match_date,
                                l.match_date,
                              ) && (
                                <span className="rounded-full bg-amber-50 px-1.5 text-[10px] font-medium text-amber-700">
                                  مؤقت
                                </span>
                              )}
                            </span>,
                            <span key="f" className="text-xs">
                              {matchBrief(f, s.teamId)}
                            </span>,
                            <span key="l" className="text-xs">
                              {matchBrief(l, s.teamId)}
                            </span>,
                            <span key="d" className="text-xs">
                              {durationText(f.match_date, l.match_date)}
                            </span>,
                            sr.played,
                            sr.w,
                            sr.d,
                            sr.l,
                            sr.gf,
                            sr.ga,
                            signed(sr.gf - sr.ga),
                          ],
                        }
                      })}
                    />
                  </Section>
                  <Section title="حسب البطولة">
                    <CompetitionBreakdown
                      matches={data.matches}
                      teamOf={data.teamOf}
                    />
                  </Section>
                </div>
              ),
            },
            {
              id: 'matches',
              label: 'المباريات',
              render: () => (
                <MatchList
                  matches={data.matches}
                  perspective={data.teamOf}
                  numbered
                />
              ),
            },
            {
              id: 'achievements',
              label: 'الإنجازات والأرقام',
              render: () => <AchievementsTab facts={facts} />,
            },
            {
              id: 'opponents',
              label: 'المنافسون والمدربون',
              render: () => (
                <OpponentsTab id={id!} facts={facts} names={names} />
              ),
            },
            {
              id: 'players',
              label: 'اللاعبون',
              render: () => <PlayersUsed apps={data.apps} goals={data.goals} />,
            },
            {
              id: 'scorers',
              label: 'الهدّافون',
              render: () => <Scorers goals={data.goals} />,
            },
          ]}
        />
      )}
    </div>
  )
}

function FirstLast({
  label,
  m,
  teamId,
}: {
  label: string
  m: MatchRow
  teamId: string
}) {
  return (
    <Link
      to={`/matches/${m.id}`}
      className="rounded-xl border border-line bg-white p-3 hover:border-brand-400"
    >
      <p className="text-[11px] text-ink-soft">{label}</p>
      <p className="mt-1 text-sm font-medium text-ink">
        {matchBrief(m, teamId, false)}
      </p>
      <p className="mt-0.5 text-[11px] text-ink-soft">
        <span className="ltr-nums">{m.match_date}</span> · {competitionLabel(m)}
      </p>
    </Link>
  )
}

function PlayersUsed({ apps, goals }: { apps: AppRow[]; goals: GoalRow[] }) {
  const rows = useMemo(() => {
    const map = new Map<
      string,
      {
        p: AppRow['player']
        apps: number
        starts: number
        minutes: number
        timed: number
        goals: number
      }
    >()
    for (const a of apps) {
      const cur = map.get(a.player_id) ?? {
        p: a.player,
        apps: 0,
        starts: 0,
        minutes: 0,
        timed: 0,
        goals: 0,
      }
      cur.apps++
      if (a.is_starter) cur.starts++
      // Minutes only where recorded — never counted as 0 (brief §32).
      if (a.minutes_played != null) {
        cur.minutes += a.minutes_played
        cur.timed++
      }
      map.set(a.player_id, cur)
    }
    for (const g of goals) {
      if (!g.scorer_player_id) continue
      const cur = map.get(g.scorer_player_id)
      if (cur) cur.goals++
    }
    return [...map.entries()].sort(
      (a, b) => b[1].apps - a[1].apps || b[1].minutes - a[1].minutes,
    )
  }, [apps, goals])
  if (rows.length === 0)
    return <EmptyState title="لا تشكيلات موثّقة في مبارياته" />
  return (
    <BreakdownTable
      head={['#', 'اللاعب', 'مباريات', 'أساسي', 'دقائق', 'أهداف']}
      rows={rows.map(([pid, r], i) => ({
        key: pid,
        cells: [
          <span key="i" className="ltr-nums text-ink-soft">
            {i + 1}
          </span>,
          <Link
            key="p"
            to={`/players/${pid}`}
            className="flex items-center gap-2 text-ink hover:text-brand-700"
          >
            <Crest value={r.p?.photo_url} name={r.p?.name_ar} size={22} />
            {r.p?.name_ar ?? '—'}
          </Link>,
          r.apps,
          r.starts,
          r.timed ? r.minutes : '—',
          r.goals,
        ],
      }))}
    />
  )
}

function Scorers({ goals }: { goals: GoalRow[] }) {
  const rows = useMemo(() => {
    const map = new Map<
      string,
      { p: GoalRow['scorer']; n: number; pens: number }
    >()
    for (const g of goals) {
      if (!g.scorer_player_id) continue
      const cur = map.get(g.scorer_player_id) ?? { p: g.scorer, n: 0, pens: 0 }
      cur.n++
      if (g.is_penalty) cur.pens++
      map.set(g.scorer_player_id, cur)
    }
    return [...map.entries()].sort((a, b) => b[1].n - a[1].n)
  }, [goals])
  if (rows.length === 0) return <EmptyState title="لا هدّافون موثّقون" />
  return (
    <BreakdownTable
      head={['#', 'اللاعب', 'أهداف', 'منها جزاء']}
      rows={rows.map(([pid, r], i) => ({
        key: pid,
        cells: [
          <span key="i" className="ltr-nums text-ink-soft">
            {i + 1}
          </span>,
          <Link
            key="p"
            to={`/players/${pid}`}
            className="flex items-center gap-2 text-ink hover:text-brand-700"
          >
            <Crest value={r.p?.photo_url} name={r.p?.name_ar} size={22} />
            {r.p?.name_ar ?? '—'}
          </Link>,
          <b key="n" className="text-brand-600">
            {r.n}
          </b>,
          r.pens,
        ],
      }))}
    />
  )
}

/** A spell counts as interim when a recorded interim/caretaker stint covers it. */
function isInterim(
  stints: {
    team_id: string
    start_date: string | null
    end_date: string | null
    role: string
  }[],
  teamId: string,
  from: string,
  to: string,
) {
  return stints.some(
    (x) =>
      x.team_id === teamId &&
      (x.role === 'interim' || x.role === 'caretaker') &&
      (!x.start_date || x.start_date <= to) &&
      (!x.end_date || x.end_date >= from),
  )
}
