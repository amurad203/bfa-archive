// Homepage (admin brief §29): search, on this day, archive size and
// completeness, a per-season chart, latest additions, record highlights,
// featured derbies, encyclopedia links and latest photos — all live from the
// database.
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useArchive } from '@/lib/archive'
import { computeGlobalRecords } from '@/lib/globalRecords'
import { dayTitle, onThisDay, usePeopleDates } from '@/lib/onThisDay'
import { isPlayed } from '@/lib/stats'
import { Score } from '@/components/Score'
import { Crest } from '@/components/Crest'
import { StoredImage } from '@/components/StoredImage'

const ENCYCLOPEDIAS = [
  { to: '/encyclopedia/records', emoji: '🏅', title: 'الأرقام القياسية' },
  {
    to: '/encyclopedia/all-time-table',
    emoji: '📊',
    title: 'الترتيب التاريخي',
  },
  { to: '/encyclopedia/finals', emoji: '🏆', title: 'النهائيات' },
  { to: '/encyclopedia/derbies', emoji: '⚔️', title: 'الديربيات' },
  { to: '/encyclopedia/events', emoji: '⚡', title: 'الأحداث المميزة' },
  { to: '/encyclopedia/transfers', emoji: '🔁', title: 'الانتقالات' },
  { to: '/head-to-head', emoji: '🆚', title: 'المواجهات المباشرة' },
  { to: '/compare', emoji: '⚖️', title: 'المقارنات' },
]
const COUNTS: { table: string; label: string; filter?: [string, string] }[] = [
  { table: 'matches', label: 'مباراة' },
  { table: 'players', label: 'لاعب' },
  { table: 'teams', label: 'نادٍ', filter: ['team_type', 'club'] },
  { table: 'teams', label: 'منتخب', filter: ['team_type', 'national_team'] },
  { table: 'coaches', label: 'مدرب' },
  { table: 'referees', label: 'حكم' },
  { table: 'stadiums', label: 'ملعب' },
  { table: 'competitions', label: 'بطولة' },
  { table: 'seasons', label: 'موسم' },
]
const pad = (n: number) => String(n).padStart(2, '0')

export function Home() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const overview = useQuery({
    queryKey: ['home-overview-v2'],
    queryFn: async () => {
      const counts = await Promise.all(
        COUNTS.map((c) => {
          let x = supabase
            .from(c.table)
            .select('*', { count: 'exact', head: true })
          if (c.filter) x = x.eq(c.filter[0], c.filter[1])
          return x.then((r) => r.count ?? 0)
        }),
      )
      const MATCH =
        'id, match_date, status, home_score, away_score, photo_url, created_at, home:home_team_id(name_ar, logo_url), away:away_team_id(name_ar, logo_url), cs:competition_season_id(competition:competition_id(name_ar, logo_url))'
      const [added, photos, rivalries] = await Promise.all([
        supabase
          .from('matches')
          .select(MATCH)
          .is('deleted_at', null)
          .order('created_at', { ascending: false })
          .limit(6),
        supabase
          .from('matches')
          .select(MATCH)
          .is('deleted_at', null)
          .not('photo_url', 'is', null)
          .order('updated_at', { ascending: false })
          .limit(4),
        supabase
          .from('rivalries')
          .select(
            'id, name_ar, a:team_a_id(name_ar, logo_url), b:team_b_id(name_ar, logo_url)',
          )
          .order('sort_order', { nullsFirst: false })
          .limit(4),
      ])
      return {
        counts,
        added: (added.data ?? []) as any[],
        photos: (photos.data ?? []) as any[],
        rivalries: (rivalries.error ? [] : (rivalries.data ?? [])) as any[],
      }
    },
  })
  const archive = useArchive()
  const people = usePeopleDates()
  const d = new Date()
  const md = `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const today = useMemo(
    () =>
      archive.data && people.data
        ? onThisDay(archive.data, people.data, md)
        : null,
    [archive.data, people.data, md],
  )
  const highlights = useMemo(() => {
    if (!archive.data) return null
    const recs = computeGlobalRecords(archive.data, {})
    return ['scorers', 'apps', 'biggest', 'win-run', 'titles', 'highest']
      .map((id) => recs.find((r) => r.id === id))
      .filter((r) => r && r.items.length)
  }, [archive.data])
  const coverage = useMemo(() => {
    const a = archive.data
    if (!a) return null
    const n = a.matches.length || 1
    const lineup = new Set(
      a.apps
        .filter((x) => x.participation !== 'squad_only')
        .map((x) => x.match_id),
    ).size
    const played = a.matches.filter(isPlayed)
    const goals =
      played.reduce((s, m) => s + m.home_score! + m.away_score!, 0) || 1
    const named = a.goals.filter(
      (g) => g.scorer_player_id || g.is_own_goal,
    ).length
    const refs = new Set(
      a.officials.filter((o) => o.role === 'referee').map((o) => o.match_id),
    )
    const withRef = a.matches.filter(
      (m) => refs.has(m.id) || m.referee_name?.trim(),
    ).length
    const withStadium = a.matches.filter((m) => m.stadium_id).length
    return [
      { label: 'المباريات بتشكيلة', v: lineup / n },
      { label: 'الأهداف بهداف معروف', v: Math.min(1, named / goals) },
      { label: 'المباريات بحكم معروف', v: withRef / n },
      { label: 'المباريات بملعب معروف', v: withStadium / n },
    ]
  }, [archive.data])
  const perSeason = useMemo(() => {
    const a = archive.data
    if (!a) return []
    const map = new Map<string, { matches: number; goals: number }>()
    for (const m of a.matches) {
      const s = m.cs?.season?.label ?? m.season?.label
      if (!s) continue
      const cur = map.get(s) ?? { matches: 0, goals: 0 }
      cur.matches++
      if (isPlayed(m)) cur.goals += m.home_score! + m.away_score!
      map.set(s, cur)
    }
    return [...map.entries()]
      .sort((x, y) => x[0].localeCompare(y[0]))
      .slice(-15)
  }, [archive.data])
  const maxMatches = Math.max(1, ...perSeason.map(([, x]) => x.matches))

  return (
    <div className="flex flex-col gap-6">
      {/* Hero + search */}
      <section
        className="overflow-hidden rounded-2xl text-white shadow-sm"
        style={{
          background:
            'linear-gradient(135deg, var(--color-brand-900), var(--color-brand-700) 65%, var(--color-brand-500))',
        }}
      >
        <div className="flex flex-col gap-4 p-6 sm:p-8">
          <h1 className="text-2xl font-extrabold sm:text-3xl">
            ذاكرة كرة القدم البحرينية — بيانات موثّقة بمصادرها
          </h1>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (q.trim())
                navigate(`/search?q=${encodeURIComponent(q.trim())}`)
            }}
            className="flex max-w-2xl gap-2"
          >
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ابحث عن لاعب، نادٍ، مدرب، حكم، ملعب، بطولة…"
              className="min-h-11 flex-1 rounded-xl border-0 bg-white px-4 text-sm text-ink outline-none"
              aria-label="البحث"
            />
            <button
              type="submit"
              className="min-h-11 rounded-xl bg-white/15 px-4 text-sm font-medium hover:bg-white/25"
            >
              بحث
            </button>
          </form>
          <Link
            to="/search/advanced"
            className="text-xs text-white/85 hover:underline"
          >
            البحث الإحصائي المتقدم ←
          </Link>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-9">
            {COUNTS.map((c, i) => (
              <div
                key={`${c.table}-${c.label}`}
                className="rounded-xl bg-white/10 p-2 text-center"
              >
                <p className="ltr-nums text-lg font-extrabold">
                  {overview.data?.counts[i] ?? '…'}
                </p>
                <p className="text-[10px] text-white/75">{c.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        {/* On this day */}
        <section className="rounded-2xl border border-line bg-white p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-bold text-ink">
              في مثل هذا اليوم — {dayTitle(md)}
            </h2>
            <Link
              to="/on-this-day"
              className="text-xs font-medium text-brand-700 hover:underline"
            >
              المزيد ←
            </Link>
          </div>
          {!today ? (
            <p className="text-xs text-ink-soft">جارٍ التحميل…</p>
          ) : today.length === 0 ? (
            <p className="text-sm text-ink-soft">
              لا أحداث موثقة في هذا اليوم بعد.
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {today.slice(0, 6).map((x) => (
                <li key={x.key} className="flex gap-2 text-sm">
                  <span className="ltr-nums w-10 shrink-0 font-bold text-brand-700">
                    {x.year}
                  </span>
                  <Link to={x.to} className="text-ink hover:text-brand-700">
                    {x.text}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        {/* Completeness */}
        <section className="rounded-2xl border border-line bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold text-ink">اكتمال الأرشيف</h2>
            <Link
              to="/completeness"
              className="text-xs font-medium text-brand-700 hover:underline"
            >
              التفاصيل ←
            </Link>
          </div>
          {!coverage ? (
            <p className="text-xs text-ink-soft">جارٍ الحساب…</p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {coverage.map((c) => (
                <div key={c.label}>
                  <div className="flex justify-between text-xs">
                    <span className="text-ink">{c.label}</span>
                    <span className="ltr-nums font-bold text-ink">
                      {Math.round(c.v * 100)}%
                    </span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-ground">
                    <div
                      className="h-2 rounded-full bg-brand-600"
                      style={{ width: `${c.v * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Records highlights */}
      {highlights && highlights.length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold text-ink">أبرز الأرقام القياسية</h2>
            <Link
              to="/encyclopedia/records"
              className="text-xs font-medium text-brand-700 hover:underline"
            >
              كل الأرقام ←
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {highlights.map((r) => {
              const top = r!.items[0]
              return (
                <Link
                  key={r!.id}
                  to={top.to ?? '/encyclopedia/records'}
                  className="rounded-xl border border-line bg-white p-3 hover:border-brand-300"
                >
                  <p className="text-[11px] text-ink-soft">{r!.title}</p>
                  <p className="truncate text-sm font-bold text-ink">
                    {top.label}
                  </p>
                  <p className="ltr-nums text-lg font-extrabold text-brand-700">
                    {top.display ?? top.value}{' '}
                    <span className="text-[10px] font-normal text-ink-soft">
                      {r!.unit}
                    </span>
                  </p>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      {/* Chart: documented matches and goals per season */}
      {perSeason.length > 1 && (
        <section className="rounded-2xl border border-line bg-white p-4">
          <h2 className="mb-1 font-bold text-ink">
            المباريات الموثقة حسب الموسم
          </h2>
          <p className="mb-3 text-[11px] text-ink-soft">
            العمود عدد المباريات، والرقم فوقه عدد الأهداف.
          </p>
          <div
            className="flex h-40 items-end gap-1.5 overflow-x-auto"
            role="img"
            aria-label="رسم بياني للمباريات حسب الموسم"
          >
            {perSeason.map(([s, x]) => (
              <Link
                key={s}
                to="/seasons"
                className="group flex min-w-10 flex-1 flex-col items-center gap-1"
                title={`${s}: ${x.matches} مباراة، ${x.goals} هدف`}
              >
                <span className="ltr-nums text-[10px] text-ink-soft">
                  {x.goals}
                </span>
                <span
                  className="w-full rounded-t-md bg-brand-500 group-hover:bg-brand-700"
                  style={{ height: `${(x.matches / maxMatches) * 110}px` }}
                />
                <span className="ltr-nums text-[10px] text-ink">
                  {x.matches}
                </span>
                <span className="ltr-nums max-w-full truncate text-[9px] text-ink-soft">
                  {s}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Latest added matches */}
      {(overview.data?.added ?? []).length > 0 && (
        <section>
          <h2 className="mb-3 font-bold text-ink">
            أحدث المباريات المضافة إلى الأرشيف
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {overview.data!.added.map((m) => (
              <Link
                key={m.id}
                to={`/matches/${m.id}`}
                className="rounded-xl border border-line bg-white p-3 hover:border-brand-300"
              >
                <div className="mb-2 flex items-center justify-between text-[11px] text-ink-soft">
                  <span className="flex items-center gap-1.5">
                    <Crest
                      value={m.cs?.competition?.logo_url}
                      name={m.cs?.competition?.name_ar ?? 'ودية'}
                      size={16}
                    />
                    {m.cs?.competition?.name_ar ?? 'ودية'}
                  </span>
                  <span className="ltr-nums">{m.match_date}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="flex min-w-0 items-center gap-2 font-medium text-ink">
                    <Crest
                      value={m.home?.logo_url}
                      name={m.home?.name_ar}
                      size={22}
                    />
                    <span className="truncate">{m.home?.name_ar ?? '—'}</span>
                  </span>
                  {m.status === 'played' ? (
                    <Score
                      home={m.home_score}
                      away={m.away_score}
                      className="mx-3 shrink-0 rounded-md bg-brand-50 px-2 py-0.5 font-extrabold text-brand-700"
                    />
                  ) : (
                    <span className="mx-3 text-xs text-ink-soft">ضد</span>
                  )}
                  <span className="flex min-w-0 items-center justify-end gap-2 font-medium text-ink">
                    <span className="truncate">{m.away?.name_ar ?? '—'}</span>
                    <Crest
                      value={m.away?.logo_url}
                      name={m.away?.name_ar}
                      size={22}
                    />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Derbies */}
        <section className="rounded-2xl border border-line bg-white p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-bold text-ink">أبرز المواجهات التاريخية</h2>
            <Link
              to="/encyclopedia/derbies"
              className="text-xs font-medium text-brand-700 hover:underline"
            >
              الكل ←
            </Link>
          </div>
          {(overview.data?.rivalries ?? []).length === 0 ? (
            <p className="text-sm text-ink-soft">لم تُحدد ديربيات بعد.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {overview.data!.rivalries.map((r) => (
                <li key={r.id}>
                  <Link
                    to={`/encyclopedia/derbies/${r.id}`}
                    className="flex items-center gap-2 text-sm hover:text-brand-700"
                  >
                    <Crest
                      value={r.a?.logo_url}
                      name={r.a?.name_ar}
                      size={22}
                    />
                    <Crest
                      value={r.b?.logo_url}
                      name={r.b?.name_ar}
                      size={22}
                    />
                    <span className="font-medium text-ink">{r.name_ar}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        {/* Encyclopedias */}
        <section className="rounded-2xl border border-line bg-white p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-bold text-ink">الموسوعات الإحصائية</h2>
            <Link
              to="/encyclopedia"
              className="text-xs font-medium text-brand-700 hover:underline"
            >
              الكل ←
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ENCYCLOPEDIAS.map((e) => (
              <Link
                key={e.to}
                to={e.to}
                className="flex flex-col items-center gap-1 rounded-xl bg-ground/60 p-2 text-center text-xs text-ink hover:bg-brand-50"
              >
                <span className="text-xl" aria-hidden>
                  {e.emoji}
                </span>
                {e.title}
              </Link>
            ))}
          </div>
        </section>
      </div>

      {/* Latest photos */}
      {(overview.data?.photos ?? []).length > 0 && (
        <section>
          <h2 className="mb-3 font-bold text-ink">أحدث الصور التاريخية</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {overview.data!.photos.map((m) => (
              <Link
                key={m.id}
                to={`/matches/${m.id}`}
                className="overflow-hidden rounded-xl border border-line bg-white hover:border-brand-300"
              >
                <StoredImage
                  value={m.photo_url}
                  alt={`${m.home?.name_ar} × ${m.away?.name_ar}`}
                  className="aspect-video w-full object-cover"
                />
                <p className="truncate px-2 py-1.5 text-[11px] text-ink">
                  {m.home?.name_ar} × {m.away?.name_ar} ·{' '}
                  <span className="ltr-nums">{m.match_date.slice(0, 4)}</span>
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
