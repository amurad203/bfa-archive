// Venues: stadium, city and country pages share one view — neutral numbers for
// everything played there, plus any team's record at that venue.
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
import { Score } from '@/components/Score'
import { Card, EmptyState, Select, Spinner } from '@/components/ui'
import { EditLinkSolid } from '@/components/EditLink'
import { StoredImage } from '@/components/StoredImage'
import { Tabs } from '@/components/Tabs'
import { useStadiumExtras } from '@/lib/stadiumInsights'
import { StadiumRecordsTab } from './stadiumTabs'
import {
  MatchList,
  RecordBar,
  Section,
  StatTile,
  TileGrid,
} from '@/components/stats'

function VenueView({ matches }: { matches: MatchRow[] }) {
  const played = matches.filter(isPlayed)
  const goals = played.reduce(
    (n, m) => n + (m.home_score ?? 0) + (m.away_score ?? 0),
    0,
  )
  const homeW = played.filter((m) => m.home_score! > m.away_score!).length
  const draws = played.filter((m) => m.home_score === m.away_score).length
  const awayW = played.length - homeW - draws
  const crowd = [...matches]
    .filter((m) => m.attendance != null)
    .sort((a, b) => b.attendance! - a.attendance!)[0]
  const biggest = [...played].sort(
    (a, b) =>
      Math.abs(b.home_score! - b.away_score!) -
        Math.abs(a.home_score! - a.away_score!) ||
      b.home_score! + b.away_score! - (a.home_score! + a.away_score!),
  )[0]
  const asc = [...matches].sort(byDateAsc)

  // Teams seen here, most frequent first; Bahrain's senior side preferred.
  const teams = useMemo(() => {
    const map = new Map<string, { name: string; n: number }>()
    for (const m of matches)
      for (const t of [m.home, m.away]) {
        if (!t) continue
        const cur = map.get(t.id) ?? { name: t.name_ar, n: 0 }
        cur.n++
        map.set(t.id, cur)
      }
    return [...map.entries()].sort((a, b) => b[1].n - a[1].n)
  }, [matches])
  const refTeams = useTeams()
  const bhSenior = (refTeams.data ?? []).find(
    (t) =>
      t.team_type === 'national_team' &&
      t.age_category === 'senior' &&
      (!t.country_code || t.country_code === 'BH'),
  )?.id
  const [teamId, setTeamId] = useState<string>('')
  const team =
    teamId ||
    (bhSenior && teams.some(([id]) => id === bhSenior) ? bhSenior : '') ||
    teams[0]?.[0] ||
    ''
  const teamMatches = matches.filter(
    (m) => m.home_team_id === team || m.away_team_id === team,
  )

  if (matches.length === 0)
    return <EmptyState title="لا مباريات مسجّلة هنا بعد" />
  return (
    <div className="flex flex-col gap-6">
      <TileGrid>
        <StatTile label="مباريات" value={matches.length} tone="brand" />
        <StatTile label="أهداف" value={goals} />
        <StatTile
          label="معدل الأهداف"
          value={played.length ? (goals / played.length).toFixed(2) : '—'}
        />
        <StatTile
          label="فوز صاحب الأرض"
          value={`${pct(homeW, played.length)}%`}
          sub={`${homeW} مباراة`}
          tone="good"
        />
        <StatTile
          label="تعادل"
          value={`${pct(draws, played.length)}%`}
          sub={`${draws} مباراة`}
        />
        <StatTile
          label="فوز الضيف"
          value={`${pct(awayW, played.length)}%`}
          sub={`${awayW} مباراة`}
          tone="bad"
        />
      </TileGrid>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Highlight label="أول مباراة" m={asc[0]} />
        <Highlight label="آخر مباراة" m={asc[asc.length - 1]} />
        {biggest && <Highlight label="أكبر فارق" m={biggest} />}
        {crowd && (
          <Highlight
            label="أعلى حضور"
            m={crowd}
            note={`${crowd.attendance!.toLocaleString('en')} متفرج`}
          />
        )}
      </div>

      <Section
        title="سجل فريق هنا"
        action={
          <Select
            value={team}
            onChange={(e) => setTeamId(e.target.value)}
            className="!min-h-9 !w-56 !text-sm"
            aria-label="الفريق"
          >
            {teams.map(([id, t]) => (
              <option key={id} value={id}>
                {t.name} ({t.n})
              </option>
            ))}
          </Select>
        }
      >
        <Card>
          <RecordBar r={recordOf(teamMatches, () => team)} />
        </Card>
        <MatchList
          matches={[...teamMatches].sort(byDateDesc)}
          perspective={() => team}
        />
      </Section>

      <Section title="جميع المباريات" count={matches.length}>
        <MatchList matches={[...matches].sort(byDateDesc)} />
      </Section>
    </div>
  )
}

function Highlight({
  label,
  m,
  note,
}: {
  label: string
  m: MatchRow
  note?: string
}) {
  return (
    <Link
      to={`/matches/${m.id}`}
      className="rounded-xl border border-line bg-white p-3 hover:border-brand-400"
    >
      <p className="text-[11px] text-ink-soft">
        {label}
        {note ? ` · ${note}` : ''}
      </p>
      <p className="mt-1 truncate text-sm font-medium text-ink">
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

function StadiumChips({
  stadiums,
  counts,
}: {
  stadiums: { id: string; name_ar: string; city: string | null }[]
  counts: Map<string, number>
}) {
  if (stadiums.length === 0) return null
  return (
    <Section title="الملاعب" count={stadiums.length}>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {[...stadiums]
          .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0))
          .map((s) => (
            <li key={s.id}>
              <Link
                to={`/stadiums/${s.id}`}
                className="flex min-h-12 items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 text-sm hover:border-brand-500"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink">
                    {s.name_ar}
                  </span>
                  {s.city && (
                    <span className="block text-[11px] text-ink-soft">
                      {s.city}
                    </span>
                  )}
                </span>
                <span className="ltr-nums shrink-0 rounded-full bg-ground px-2 py-0.5 text-[11px] text-ink-soft">
                  {counts.get(s.id) ?? 0}
                </span>
              </Link>
            </li>
          ))}
      </ul>
    </Section>
  )
}

async function matchesAt(stadiumIds: string[]) {
  return fetchIn<MatchRow>(
    'matches',
    MATCH_COLS,
    'stadium_id',
    stadiumIds,
    (q) => q.is('deleted_at', null),
  )
}

function countByStadium(matches: MatchRow[]) {
  const c = new Map<string, number>()
  for (const m of matches)
    if (m.stadium_id) c.set(m.stadium_id, (c.get(m.stadium_id) ?? 0) + 1)
  return c
}

// ---------------------------------------------------------------------------
const STATUS: Record<string, { label: string; cls: string }> = {
  active: { label: 'قيد الاستخدام', cls: 'bg-emerald-50 text-emerald-700' },
  renovation: { label: 'قيد التجديد', cls: 'bg-amber-50 text-amber-700' },
  closed: { label: 'مغلق', cls: 'bg-zinc-100 text-zinc-600' },
  demolished: { label: 'مهدوم', cls: 'bg-red-50 text-red-700' },
}

export function StadiumDetail() {
  const { id } = useParams()
  const extras = useStadiumExtras(id!)
  const { data, isLoading } = useQuery({
    queryKey: ['venue-stadium', id],
    queryFn: async () => {
      const [{ data: stadium }, matches] = await Promise.all([
        supabase
          .from('stadiums')
          .select('*, country:country_code(code, name_ar, flag_emoji)')
          .eq('id', id!)
          .single(),
        matchesAt([id!]),
      ])
      return { s: stadium as any, matches }
    },
  })
  if (isLoading) return <Spinner />
  if (!data?.s)
    return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  const s = data.s
  const surface: Record<string, string> = {
    grass: 'عشب طبيعي',
    turf: 'عشب صناعي',
  }
  return (
    <div className="flex flex-col gap-5">
      <Card className="relative">
        <div className="absolute end-3 top-3">
          <EditLinkSolid to={`/admin/stadiums/${id}/edit`} />
        </div>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <StoredImage
            value={s.photo_url}
            alt={s.name_ar}
            className="h-32 w-full rounded-xl object-cover sm:w-56"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-extrabold text-zinc-800">
                🏟 {s.name_ar}
              </h1>
              {s.status && STATUS[s.status] && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS[s.status].cls}`}
                >
                  {STATUS[s.status].label}
                  {s.closed_year ? ` (${s.closed_year})` : ''}
                </span>
              )}
            </div>
            {s.name_en && <p className="text-sm text-zinc-400">{s.name_en}</p>}
            {(s.former_names ?? []).length > 0 && (
              <p className="mt-1 text-xs text-ink-soft">
                أسماء سابقة: {s.former_names.join('، ')}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-600">
              {s.city && (
                <Link
                  to={`/cities/${encodeURIComponent(s.city)}`}
                  className="hover:text-brand-700"
                >
                  المدينة: {s.city}
                </Link>
              )}
              {s.country && (
                <Link
                  to={`/countries/${s.country.code}`}
                  className="hover:text-brand-700"
                >
                  {s.country.flag_emoji} {s.country.name_ar}
                </Link>
              )}
              {s.opened_year && (
                <span>
                  الافتتاح: <span className="ltr-nums">{s.opened_year}</span>
                </span>
              )}
              {s.capacity && (
                <span>
                  السعة:{' '}
                  <span className="ltr-nums">
                    {s.capacity.toLocaleString('en')}
                  </span>
                </span>
              )}
              {s.surface && <span>{surface[s.surface] ?? s.surface}</span>}
              {s.latitude != null && s.longitude != null && (
                <a
                  href={`https://www.openstreetmap.org/?mlat=${s.latitude}&mlon=${s.longitude}#map=16/${s.latitude}/${s.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-brand-700 hover:underline"
                >
                  📍 الموقع على الخريطة
                </a>
              )}
            </div>
            {(extras.data?.capacities ?? []).length > 0 && (
              <p className="mt-2 text-xs text-ink-soft">
                تغيّر السعة:{' '}
                {extras.data!.capacities.map((c, i) => (
                  <span key={c.id}>
                    {c.from_year ? (
                      <span className="ltr-nums">{c.from_year}</span>
                    ) : (
                      'قبل ذلك'
                    )}
                    :{' '}
                    <span className="ltr-nums">
                      {c.capacity.toLocaleString('en')}
                    </span>
                    {c.notes ? ` (${c.notes})` : ''}
                    {i < extras.data!.capacities.length - 1 ? ' ← ' : ''}
                  </span>
                ))}
              </p>
            )}
          </div>
        </div>
      </Card>
      <Tabs
        items={[
          {
            id: 'overview',
            label: 'نظرة عامة',
            render: () => <VenueView matches={data.matches} />,
          },
          {
            id: 'records',
            label: 'السجلات والأرقام',
            render: () => <StadiumRecordsTab id={id!} />,
          },
        ]}
      />
    </div>
  )
}

export function CityDetail() {
  const { name } = useParams()
  const city = decodeURIComponent(name ?? '')
  const { data, isLoading } = useQuery({
    queryKey: ['venue-city', city],
    queryFn: async () => {
      const { data: stadiums } = await supabase
        .from('stadiums')
        .select(
          'id, name_ar, city, country:country_code(code, name_ar, flag_emoji)',
        )
        .eq('city', city)
      const list = (stadiums ?? []) as any[]
      const matches = list.length ? await matchesAt(list.map((s) => s.id)) : []
      return { stadiums: list, matches }
    },
  })
  if (isLoading) return <Spinner />
  const country = data?.stadiums[0]?.country
  return (
    <div className="flex flex-col gap-5">
      <Card>
        <p className="text-xs text-ink-soft">مدينة</p>
        <h1 className="text-2xl font-extrabold text-zinc-800">{city}</h1>
        {country && (
          <Link
            to={`/countries/${country.code}`}
            className="mt-1 inline-block text-sm text-zinc-600 hover:text-brand-700"
          >
            {country.flag_emoji} {country.name_ar}
          </Link>
        )}
      </Card>
      <StadiumChips
        stadiums={data?.stadiums ?? []}
        counts={countByStadium(data?.matches ?? [])}
      />
      <VenueView matches={data?.matches ?? []} />
    </div>
  )
}

export function CountryDetail() {
  const { code } = useParams()
  const { data, isLoading } = useQuery({
    queryKey: ['venue-country', code],
    queryFn: async () => {
      const [
        { data: country },
        { data: stadiums },
        { data: teams },
        { count: players },
      ] = await Promise.all([
        supabase.from('countries').select('*').eq('code', code!).single(),
        supabase
          .from('stadiums')
          .select('id, name_ar, city')
          .eq('country_code', code!),
        supabase
          .from('teams')
          .select('id, name_ar, logo_url, team_type')
          .eq('country_code', code!)
          .order('name_ar'),
        supabase
          .from('players')
          .select('id', { count: 'exact', head: true })
          .eq('nationality_country_code', code!),
      ])
      const list = (stadiums ?? []) as any[]
      const matches = list.length ? await matchesAt(list.map((s) => s.id)) : []
      return {
        country: country as any,
        stadiums: list,
        teams: (teams ?? []) as any[],
        players: players ?? 0,
        matches,
      }
    },
  })
  if (isLoading) return <Spinner />
  if (!data?.country)
    return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  const c = data.country
  const cities = [
    ...new Set(data.stadiums.map((s) => s.city).filter(Boolean)),
  ] as string[]
  return (
    <div className="flex flex-col gap-5">
      <Card>
        <p className="text-xs text-ink-soft">دولة</p>
        <h1 className="text-2xl font-extrabold text-zinc-800">
          {c.flag_emoji} {c.name_ar}
        </h1>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-600">
          <span>
            الفرق: <span className="ltr-nums">{data.teams.length}</span>
          </span>
          <span>
            اللاعبون: <span className="ltr-nums">{data.players}</span>
          </span>
          <span>
            الملاعب: <span className="ltr-nums">{data.stadiums.length}</span>
          </span>
        </div>
        {cities.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {cities.map((city) => (
              <Link
                key={city}
                to={`/cities/${encodeURIComponent(city)}`}
                className="rounded-full border border-line bg-ground px-2.5 py-1 text-xs text-ink hover:border-brand-500"
              >
                {city}
              </Link>
            ))}
          </div>
        )}
      </Card>
      {data.teams.length > 0 && (
        <Section title="الفرق" count={data.teams.length}>
          <div className="flex flex-wrap gap-1.5">
            {data.teams.map((t) => (
              <Link
                key={t.id}
                to={`/clubs/${t.id}`}
                className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs text-ink hover:border-brand-500"
              >
                {t.name_ar}
              </Link>
            ))}
          </div>
        </Section>
      )}
      <StadiumChips
        stadiums={data.stadiums}
        counts={countByStadium(data.matches)}
      />
      <VenueView matches={data.matches} />
    </div>
  )
}

export function CountriesPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['countries-index'],
    queryFn: async () => {
      const [{ data: countries }, stadiums, teams, matches] = await Promise.all(
        [
          supabase
            .from('countries')
            .select('code, name_ar, flag_emoji')
            .order('name_ar'),
          fetchAll<{ id: string; country_code: string | null }>(() =>
            supabase.from('stadiums').select('id, country_code'),
          ),
          fetchAll<{ id: string; country_code: string | null }>(() =>
            supabase.from('teams').select('id, country_code'),
          ),
          fetchAll<{ stadium_id: string | null }>(() =>
            supabase
              .from('matches')
              .select('stadium_id')
              .is('deleted_at', null),
          ),
        ],
      )
      const stadiumCountry = new Map(
        stadiums.map((s) => [s.id, s.country_code]),
      )
      const m = new Map<string, number>()
      for (const r of matches) {
        const c = r.stadium_id ? stadiumCountry.get(r.stadium_id) : null
        if (c) m.set(c, (m.get(c) ?? 0) + 1)
      }
      const t = new Map<string, number>()
      for (const r of teams)
        if (r.country_code)
          t.set(r.country_code, (t.get(r.country_code) ?? 0) + 1)
      return ((countries ?? []) as any[])
        .map((c) => ({
          ...c,
          matches: m.get(c.code) ?? 0,
          teams: t.get(c.code) ?? 0,
        }))
        .filter((c) => c.matches > 0 || c.teams > 0)
        .sort((a, b) => b.matches - a.matches || b.teams - a.teams)
    },
  })
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-zinc-800">الدول</h1>
      {isLoading ? (
        <Spinner />
      ) : (data ?? []).length === 0 ? (
        <EmptyState title="لا بيانات بعد" />
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(data ?? []).map((c) => (
            <li key={c.code}>
              <Link
                to={`/countries/${c.code}`}
                className="flex min-h-14 items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 text-sm hover:border-brand-500"
              >
                <span className="font-medium text-ink">
                  {c.flag_emoji} {c.name_ar}
                </span>
                <span className="flex gap-2 text-[11px] text-ink-soft">
                  <span>
                    <span className="ltr-nums">{c.matches}</span> مباراة
                  </span>
                  <span>
                    <span className="ltr-nums">{c.teams}</span> فريق
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
