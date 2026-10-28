import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'
import { Card, EmptyState, Input, Select, Spinner } from '@/components/ui'
import { PublicList } from './pages'
import { Score } from '@/components/Score'
import { Crest } from '@/components/Crest'

const matchSelect =
  'id, match_date, status, home_score, away_score, home:home_team_id(name_ar, logo_url), away:away_team_id(name_ar, logo_url)'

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
