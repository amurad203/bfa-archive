import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'
import { Card, EmptyState, Input, Select, Spinner } from '@/components/ui'
import { PublicList } from './pages'
import { Score } from '@/components/Score'
import { Crest } from '@/components/Crest'
import { EditLinkSolid } from '@/components/EditLink'
import { officialRoleLabel } from '@/lib/labels'

// Shared compact match-row list.
function MatchRows({ matches }: { matches: any[] }) {
  if (matches.length === 0) return <EmptyState title="لا مباريات مسجّلة بعد" />
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
      {matches.map((m) => (
        <li key={m.id}>
          <Link
            to={`/matches/${m.id}`}
            className="grid min-h-12 grid-cols-[auto_1fr_auto] items-center gap-3 px-4 py-2 text-sm hover:bg-ground"
          >
            <span className="ltr-nums shrink-0 text-xs text-ink-soft">
              {m.match_date}
            </span>
            <span className="flex items-center justify-center gap-2 text-ink">
              <span className="flex min-w-0 items-center gap-1.5">
                <Crest
                  value={m.home?.logo_url}
                  name={m.home?.name_ar}
                  size={20}
                />
                <span className="truncate">{m.home?.name_ar}</span>
              </span>
              {m.status === 'played' ? (
                <Score
                  home={m.home_score}
                  away={m.away_score}
                  className="shrink-0 rounded-md bg-brand-50 px-2 py-0.5 font-bold text-brand-700"
                />
              ) : (
                <span className="shrink-0 text-ink-soft">ضد</span>
              )}
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate">{m.away?.name_ar}</span>
                <Crest
                  value={m.away?.logo_url}
                  name={m.away?.name_ar}
                  size={20}
                />
              </span>
            </span>
            <span className="shrink-0" />
          </Link>
        </li>
      ))}
    </ul>
  )
}

const matchSelect =
  'id, match_date, status, home_score, away_score, home:home_team_id(name_ar, logo_url), away:away_team_id(name_ar, logo_url)'

/**
 * Bidi-safe numeric span for use inside RTL cells. Renders as an
 * LTR-isolated inline-block with tabular figures, so `text-center` on the
 * parent actually centers the digit instead of letting it drift to the edge.
 */
function Num({ children }: { children: React.ReactNode }) {
  return (
    <span
      dir="ltr"
      className="inline-block tabular-nums"
      style={{ unicodeBidi: 'isolate' }}
    >
      {children}
    </span>
  )
}

function StatRow({ items }: { items: { label: string; value: number }[] }) {
  return (
    <Card>
      <div className="grid grid-cols-3 gap-3 text-center sm:grid-cols-6">
        {items.map((s) => (
          <div key={s.label}>
            <p className="ltr-nums text-2xl font-extrabold text-brand-700">
              {s.value}
            </p>
            <p className="text-xs text-zinc-500">{s.label}</p>
          </div>
        ))}
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Coaches
// ---------------------------------------------------------------------------
export function CoachesPage() {
  return (
    <PublicList
      title="المدربون"
      table="coaches"
      detail={(id) => `/coaches/${id}`}
    />
  )
}

export function CoachDetail() {
  const { id } = useParams()
  const { data, isLoading } = useQuery({
    queryKey: ['public-coach', id],
    queryFn: async () => {
      const [{ data: coach }, { data: stats }, { data: matches }] =
        await Promise.all([
          supabase
            .from('coaches')
            .select('*, country:nationality_country_code(name_ar, flag_emoji)')
            .eq('id', id!)
            .single(),
          supabase.from('v_coach_stats').select('*').eq('coach_id', id!),
          supabase
            .from('matches')
            .select(matchSelect)
            .or(`home_coach_id.eq.${id},away_coach_id.eq.${id}`)
            .order('match_date', { ascending: false })
            .limit(200),
        ])
      return {
        coach: coach as any,
        stats: (stats ?? []) as any[],
        matches: (matches ?? []) as any[],
      }
    },
  })
  if (isLoading) return <Spinner />
  if (!data?.coach)
    return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  const c = data.coach
  const agg = data.stats.reduce(
    (a, s) => ({
      matches: a.matches + (s.matches ?? 0),
      wins: a.wins + (s.wins ?? 0),
      draws: a.draws + (s.draws ?? 0),
      losses: a.losses + (s.losses ?? 0),
    }),
    { matches: 0, wins: 0, draws: 0, losses: 0 },
  )
  return (
    <div className="flex flex-col gap-5">
      <Card className="relative">
        <div className="absolute end-3 top-3">
          <EditLinkSolid to={`/admin/coaches/${id}/edit`} />
        </div>
        <h1 className="text-2xl font-extrabold text-zinc-800">{c.name_ar}</h1>
        {c.country && (
          <p className="mt-1 text-sm text-zinc-500">
            {c.country.flag_emoji} {c.country.name_ar}
          </p>
        )}
      </Card>
      <StatRow
        items={[
          { label: 'مباريات', value: agg.matches },
          { label: 'فوز', value: agg.wins },
          { label: 'تعادل', value: agg.draws },
          { label: 'خسارة', value: agg.losses },
        ]}
      />
      <MatchRows matches={data.matches} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Referees
// ---------------------------------------------------------------------------
export function RefereesPage() {
  return (
    <PublicList
      title="الحكام"
      table="referees"
      detail={(id) => `/referees/${id}`}
    />
  )
}

export function RefereeDetail() {
  const { id } = useParams()
  const { data, isLoading } = useQuery({
    queryKey: ['public-referee', id],
    queryFn: async () => {
      const [{ data: ref }, { data: rows }] = await Promise.all([
        supabase
          .from('referees')
          .select('*, country:nationality_country_code(name_ar, flag_emoji)')
          .eq('id', id!)
          .single(),
        supabase
          .from('match_officials')
          .select(`role, match:match_id(${matchSelect})`)
          .eq('referee_id', id!),
      ])
      const list = ((rows ?? []) as any[])
        .filter((r) => r.match)
        .sort((a, b) =>
          (b.match.match_date ?? '').localeCompare(a.match.match_date ?? ''),
        )
      return { ref: ref as any, rows: list }
    },
  })
  if (isLoading) return <Spinner />
  if (!data?.ref)
    return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  const r = data.ref
  const count = (role: string) =>
    data.rows.filter((x) => x.role === role).length
  return (
    <div className="flex flex-col gap-5">
      <Card className="relative">
        <div className="absolute end-3 top-3">
          <EditLinkSolid to={`/admin/referees/${id}/edit`} />
        </div>
        <h1 className="text-2xl font-extrabold text-zinc-800">{r.name_ar}</h1>
        <div className="mt-1 flex flex-wrap gap-4 text-sm text-zinc-500">
          {r.country && (
            <span>
              {r.country.flag_emoji} {r.country.name_ar}
            </span>
          )}
          {r.date_of_birth && (
            <span className="ltr-nums">{r.date_of_birth}</span>
          )}
        </div>
      </Card>
      <StatRow
        items={[
          { label: 'مباريات', value: data.rows.length },
          { label: 'حكم ساحة', value: count('referee') },
          {
            label: 'حكم مساعد',
            value: count('assistant_1') + count('assistant_2'),
          },
          { label: 'حكم رابع', value: count('fourth') },
          { label: 'حكم فيديو', value: count('var') + count('avar') },
        ]}
      />
      {data.rows.length === 0 ? (
        <EmptyState title="لا مباريات مسجّلة بعد" />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
          {data.rows.map((x) => (
            <li key={`${x.match.id}-${x.role}`}>
              <Link
                to={`/matches/${x.match.id}`}
                className="grid min-h-12 grid-cols-[auto_1fr_auto] items-center gap-3 px-4 py-2 text-sm hover:bg-ground"
              >
                <span className="ltr-nums shrink-0 text-xs text-ink-soft">
                  {x.match.match_date}
                </span>
                <span className="flex items-center justify-center gap-2 text-ink">
                  <span className="truncate">{x.match.home?.name_ar}</span>
                  {x.match.status === 'played' ? (
                    <Score
                      home={x.match.home_score}
                      away={x.match.away_score}
                      className="shrink-0 rounded-md bg-brand-50 px-2 py-0.5 font-bold text-brand-700"
                    />
                  ) : (
                    <span className="shrink-0 text-ink-soft">ضد</span>
                  )}
                  <span className="truncate">{x.match.away?.name_ar}</span>
                </span>
                <span className="shrink-0 rounded-full bg-ground px-2 py-0.5 text-[11px] text-ink-soft">
                  {officialRoleLabel[x.role] ?? x.role}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Stadiums
// ---------------------------------------------------------------------------
export function StadiumsPage() {
  return (
    <PublicList
      title="الملاعب"
      table="stadiums"
      detail={(id) => `/stadiums/${id}`}
    />
  )
}

export function StadiumDetail() {
  const { id } = useParams()
  const { data, isLoading } = useQuery({
    queryKey: ['public-stadium', id],
    queryFn: async () => {
      const [{ data: stadium }, { data: matches }] = await Promise.all([
        supabase
          .from('stadiums')
          .select('*, country:country_code(name_ar, flag_emoji)')
          .eq('id', id!)
          .single(),
        supabase
          .from('matches')
          .select(matchSelect)
          .eq('stadium_id', id!)
          .order('match_date', { ascending: false })
          .limit(200),
      ])
      return { stadium: stadium as any, matches: (matches ?? []) as any[] }
    },
  })
  if (isLoading) return <Spinner />
  if (!data?.stadium)
    return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  const s = data.stadium
  const played = data.matches.filter(
    (m) => m.status === 'played' && m.home_score != null,
  )
  const goals = played.reduce(
    (n, m) => n + (m.home_score ?? 0) + (m.away_score ?? 0),
    0,
  )
  return (
    <div className="flex flex-col gap-5">
      <Card className="relative">
        <div className="absolute end-3 top-3">
          <EditLinkSolid to={`/admin/stadiums/${id}/edit`} />
        </div>
        <h1 className="text-2xl font-extrabold text-zinc-800">{s.name_ar}</h1>
        <div className="mt-1 flex flex-wrap gap-4 text-sm text-zinc-500">
          {s.city && <span>{s.city}</span>}
          {s.country && (
            <span>
              {s.country.flag_emoji} {s.country.name_ar}
            </span>
          )}
          {s.capacity && <span className="ltr-nums">سعة {s.capacity}</span>}
        </div>
      </Card>
      <StatRow
        items={[
          { label: 'مباريات', value: data.matches.length },
          { label: 'أهداف', value: goals },
        ]}
      />
      <MatchRows matches={data.matches} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Seasons
// ---------------------------------------------------------------------------
interface SeasonRow {
  id: string
  label: string
  comps: number
  matches: number
}

function decadeOf(label: string): number {
  // "2001-2002" → 2000
  const start = parseInt(label.slice(0, 4), 10)
  return Number.isNaN(start) ? 0 : Math.floor(start / 10) * 10
}

export function SeasonsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['public-seasons-rich'],
    queryFn: async () => {
      const [{ data: seasons }, { data: cs }, { data: matches }] =
        await Promise.all([
          supabase
            .from('seasons')
            .select('id, label')
            .order('label', { ascending: false }),
          supabase.from('competition_seasons').select('season_id'),
          supabase.from('matches').select('season_id'),
        ])
      const compCounts = new Map<string, number>()
      for (const row of (cs ?? []) as any[]) {
        compCounts.set(row.season_id, (compCounts.get(row.season_id) ?? 0) + 1)
      }
      const matchCounts = new Map<string, number>()
      for (const row of (matches ?? []) as any[]) {
        if (!row.season_id) continue
        matchCounts.set(
          row.season_id,
          (matchCounts.get(row.season_id) ?? 0) + 1,
        )
      }
      return ((seasons ?? []) as any[]).map((s): SeasonRow => ({
        id: s.id,
        label: s.label,
        comps: compCounts.get(s.id) ?? 0,
        matches: matchCounts.get(s.id) ?? 0,
      }))
    },
  })

  // Group seasons by decade (newest era first).
  const grouped = useMemo(() => {
    const m = new Map<number, SeasonRow[]>()
    for (const s of data ?? []) {
      const d = decadeOf(s.label)
      const list = m.get(d) ?? []
      list.push(s)
      m.set(d, list)
    }
    return [...m.entries()].sort((a, b) => b[0] - a[0])
  }, [data])

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold text-ink">المواسم</h1>
        <p className="text-sm text-ink-soft">
          كل موسم في صفحة مستقلة، مع بطولاته ومبارياته
        </p>
      </div>

      {isLoading ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-8">
          {grouped.map(([decade, seasons]) => (
            <section key={decade}>
              <div className="mb-3 flex items-center gap-3">
                <h2 className="ltr-nums text-lg font-extrabold text-brand-700">
                  {decade}s
                </h2>
                <span className="h-px flex-1 bg-line" />
              </div>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {seasons.map((s) => (
                  <li key={s.id}>
                    <Link
                      to={`/seasons/${s.id}`}
                      className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-white p-3 transition-colors hover:border-brand-500 hover:bg-brand-50/30"
                    >
                      <div>
                        <p className="ltr-nums text-base font-extrabold text-ink group-hover:text-brand-700">
                          {s.label}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-ink-soft">
                          <span>
                            <span className="ltr-nums font-semibold text-ink">
                              {s.comps}
                            </span>{' '}
                            بطولة
                          </span>
                          <span>
                            <span className="ltr-nums font-semibold text-ink">
                              {s.matches}
                            </span>{' '}
                            مباراة
                          </span>
                        </div>
                      </div>
                      <span className="text-ink-soft group-hover:text-brand-500">
                        ←
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

const compTypeLabels: Record<string, string> = {
  league: 'دوري',
  cup: 'كأس',
  super_cup: 'سوبر',
  tournament: 'بطولة',
  qualifier: 'تصفيات',
  friendly: 'ودية',
}

export function SeasonDetail() {
  const { id } = useParams()
  const { data, isLoading } = useQuery({
    queryKey: ['public-season', id],
    queryFn: async () => {
      const [{ data: season }, { data: comps }, { count: friendlies }] =
        await Promise.all([
          supabase.from('seasons').select('label').eq('id', id!).single(),
          supabase
            .from('competition_seasons')
            .select(
              'id, competition:competition_id(name_ar, competition_type, scope, logo_url)',
            )
            .eq('season_id', id!),
          supabase
            .from('matches')
            .select('*', { count: 'exact', head: true })
            .eq('season_id', id!)
            .is('competition_season_id', null),
        ])
      return {
        season: season as any,
        comps: (comps ?? []) as any[],
        friendlies: friendlies ?? 0,
      }
    },
  })
  if (isLoading) return <Spinner />
  if (!data?.season)
    return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  return (
    <div className="flex flex-col gap-4">
      <h1 className="ltr-nums text-xl font-bold text-zinc-800">
        موسم {data.season.label}
      </h1>
      <p className="text-sm text-zinc-500">
        اختر بطولة لعرض مبارياتها وترتيبها
      </p>
      {data.comps.length === 0 ? (
        <EmptyState title="لا بطولات موثّقة في هذا الموسم بعد" />
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {data.comps.map((c) => (
            <li key={c.id}>
              <Link
                to={`/competition-seasons/${c.id}`}
                className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-line bg-white px-4 hover:border-brand-500"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Crest
                    value={c.competition?.logo_url}
                    name={c.competition?.name_ar}
                    size={28}
                  />
                  <span className="truncate font-medium text-ink">
                    {c.competition?.name_ar}
                  </span>
                </span>
                <span className="shrink-0 rounded-full bg-ground px-2 py-0.5 text-xs text-ink-soft">
                  {compTypeLabels[c.competition?.competition_type] ?? ''}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Competition-season: fixtures + standings (league) or by-stage (knockout).
// ---------------------------------------------------------------------------
interface TableRow {
  teamId: string
  name: string
  p: number
  w: number
  d: number
  l: number
  gf: number
  ga: number
  pts: number
}

export function CompetitionSeasonDetail() {
  const { id } = useParams()
  const { data, isLoading } = useQuery({
    queryKey: ['public-comp-season', id],
    queryFn: async () => {
      const { data: cs } = await supabase
        .from('competition_seasons')
        .select(
          'id, competition:competition_id(name_ar, competition_type, logo_url), season:season_id(label)',
        )
        .eq('id', id!)
        .single()
      const { data: matches } = await supabase
        .from('matches')
        .select(
          `id, match_date, stage, status, home_team_id, away_team_id, home_score, away_score,
           home:home_team_id(name_ar, logo_url), away:away_team_id(name_ar, logo_url)`,
        )
        .eq('competition_season_id', id!)
        .order('match_date', { ascending: true })
      return { cs: cs as any, matches: (matches ?? []) as any[] }
    },
  })

  const table = useMemo<TableRow[]>(() => {
    const rows = new Map<string, TableRow>()
    const ensure = (tid: string, name: string) => {
      let r = rows.get(tid)
      if (!r) {
        r = { teamId: tid, name, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }
        rows.set(tid, r)
      }
      return r
    }
    for (const m of data?.matches ?? []) {
      if (m.status !== 'played' || m.home_score == null || m.away_score == null)
        continue
      const h = ensure(m.home_team_id, m.home?.name_ar ?? '—')
      const a = ensure(m.away_team_id, m.away?.name_ar ?? '—')
      h.p++
      a.p++
      h.gf += m.home_score
      h.ga += m.away_score
      a.gf += m.away_score
      a.ga += m.home_score
      if (m.home_score > m.away_score) {
        h.w++
        h.pts += 3
        a.l++
      } else if (m.home_score < m.away_score) {
        a.w++
        a.pts += 3
        h.l++
      } else {
        h.d++
        a.d++
        h.pts++
        a.pts++
      }
    }
    return [...rows.values()].sort(
      (x, y) => y.pts - x.pts || y.gf - y.ga - (x.gf - x.ga) || y.gf - x.gf,
    )
  }, [data?.matches])

  if (isLoading) return <Spinner />
  if (!data?.cs)
    return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  const isLeague = data.cs.competition?.competition_type === 'league'

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <Crest
          value={data.cs.competition?.logo_url}
          name={data.cs.competition?.name_ar}
          size={48}
        />
        <div>
          <h1 className="text-xl font-bold text-ink">
            {data.cs.competition?.name_ar}
          </h1>
          {data.cs.season && (
            <p className="ltr-nums text-sm text-ink-soft">
              موسم {data.cs.season.label}
            </p>
          )}
        </div>
      </div>

      {isLeague && table.length > 0 && (
        <Card className="!p-0">
          <div className="border-b border-line px-4 py-3">
            <h2 className="text-sm font-bold text-ink">جدول الترتيب</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="mx-auto w-full max-w-2xl text-sm">
              <thead>
                <tr className="text-[11px] uppercase text-ink-soft">
                  <th className="w-10 px-2 py-2 text-center font-medium">#</th>
                  <th className="w-64 px-3 py-2 text-start font-medium">
                    الفريق
                  </th>
                  <th className="w-12 px-1 py-2 text-center font-medium">
                    لعب
                  </th>
                  <th className="w-12 px-1 py-2 text-center font-medium">ف</th>
                  <th className="w-12 px-1 py-2 text-center font-medium">ت</th>
                  <th className="w-12 px-1 py-2 text-center font-medium">خ</th>
                  <th className="w-12 px-1 py-2 text-center font-medium">له</th>
                  <th className="w-12 px-1 py-2 text-center font-medium">
                    عليه
                  </th>
                  <th className="w-14 px-2 py-2 text-center font-bold text-brand-700">
                    نقاط
                  </th>
                </tr>
              </thead>
              <tbody>
                {table.map((r, i) => (
                  <tr
                    key={r.teamId}
                    className="border-t border-line hover:bg-ground"
                  >
                    <td className="w-10 px-2 py-2 text-center text-ink-soft">
                      <Num>{i + 1}</Num>
                    </td>
                    <td className="px-3 py-2 font-medium text-ink">{r.name}</td>
                    <td className="w-12 px-1 py-2 text-center">
                      <Num>{r.p}</Num>
                    </td>
                    <td className="w-12 px-1 py-2 text-center">
                      <Num>{r.w}</Num>
                    </td>
                    <td className="w-12 px-1 py-2 text-center">
                      <Num>{r.d}</Num>
                    </td>
                    <td className="w-12 px-1 py-2 text-center">
                      <Num>{r.l}</Num>
                    </td>
                    <td className="w-12 px-1 py-2 text-center">
                      <Num>{r.gf}</Num>
                    </td>
                    <td className="w-12 px-1 py-2 text-center">
                      <Num>{r.ga}</Num>
                    </td>
                    <td className="w-14 px-2 py-2 text-center font-bold text-brand-600">
                      <Num>{r.pts}</Num>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card>
        <h2 className="mb-3 font-bold text-zinc-700">المباريات</h2>
        {data.matches.length === 0 ? (
          <p className="text-xs text-zinc-400">لا مباريات بعد.</p>
        ) : (
          <MatchRows matches={data.matches} />
        )}
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------
const sourceTypeLabels: Record<string, string> = {
  newspaper: 'صحيفة',
  book: 'كتاب',
  photo: 'صورة',
  archive_photo: 'صورة أرشيفية',
  website: 'موقع',
  link: 'رابط',
  pdf: 'PDF',
  video: 'فيديو',
  document: 'وثيقة',
  interview: 'مقابلة',
}

export function SourcesPage() {
  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const { data, isLoading } = useQuery({
    queryKey: ['public-sources'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('sources')
        .select('id, title, author, publication, source_type, url')
        .order('title')
      if (error) throw error
      return data as any[]
    },
  })
  const nq = normalizeAr(q)
  const items = (data ?? []).filter((s) => {
    if (type && s.source_type !== type) return false
    return !nq || normalizeAr(s.title).includes(nq)
  })
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-zinc-800">المصادر</h1>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          placeholder="بحث…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="sm:w-48"
        >
          <option value="">كل الأنواع</option>
          {Object.entries(sourceTypeLabels).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
      </div>
      {isLoading ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState title="لا توجد مصادر" />
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((s) => (
            <li key={s.id}>
              <Card>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-zinc-800">{s.title}</p>
                    <p className="text-xs text-zinc-500">
                      {[s.author, s.publication].filter(Boolean).join(' · ')}
                    </p>
                    {s.url && (
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noreferrer"
                        dir="ltr"
                        className="text-xs text-brand-700 hover:underline"
                      >
                        {s.url}
                      </a>
                    )}
                  </div>
                  <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">
                    {sourceTypeLabels[s.source_type] ?? s.source_type}
                  </span>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// External participations — matches in non-local competitions.
// ---------------------------------------------------------------------------
export function ExternalPage() {
  const [scope, setScope] = useState('')
  const { data, isLoading } = useQuery({
    queryKey: ['public-external'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('matches')
        .select(
          `${matchSelect}, cs:competition_season_id(competition:competition_id(name_ar, scope, logo_url))`,
        )
        .order('match_date', { ascending: false })
        .limit(300)
      if (error) throw error
      // Keep only matches whose competition is not local/friendly.
      return (data as any[]).filter((m) => {
        const s = m.cs?.competition?.scope
        return s && s !== 'local' && s !== 'friendly'
      })
    },
  })
  const scopeLabels: Record<string, string> = {
    gulf: 'خليجي',
    arab: 'عربي',
    asian: 'آسيوي',
    world: 'عالمي',
  }
  const items = useMemo(
    () =>
      (data ?? []).filter((m) => !scope || m.cs?.competition?.scope === scope),
    [data, scope],
  )
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-zinc-800">المشاركات الخارجية</h1>
      <Select
        value={scope}
        onChange={(e) => setScope(e.target.value)}
        className="sm:w-48"
      >
        <option value="">كل النطاقات</option>
        {Object.entries(scopeLabels).map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </Select>
      {isLoading ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState
          title="لا مشاركات خارجية بعد"
          hint="ستظهر هنا مباريات الأندية والمنتخبات في البطولات الخليجية والعربية والآسيوية"
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((m) => (
            <li key={m.id}>
              <Link to={`/matches/${m.id}`}>
                <Card className="hover:border-brand-300">
                  <p className="mb-1 flex items-center gap-1.5 text-xs text-ink-soft">
                    <Crest
                      value={m.cs?.competition?.logo_url}
                      name={m.cs?.competition?.name_ar}
                      size={16}
                    />
                    {m.cs?.competition?.name_ar}
                  </p>
                  <p className="text-sm text-zinc-800">
                    {m.home?.name_ar}
                    {m.status === 'played' ? (
                      <Score
                        home={m.home_score}
                        away={m.away_score}
                        className="mx-2 font-bold text-brand-700"
                      />
                    ) : (
                      <span className="mx-2 text-zinc-400">ضد</span>
                    )}
                    {m.away?.name_ar}
                    <span className="ltr-nums ms-2 text-xs text-zinc-400">
                      {m.match_date}
                    </span>
                  </p>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
