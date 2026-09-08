import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'
import { Card, EmptyState, Input, Spinner } from '@/components/ui'
import { StoredImage } from '@/components/StoredImage'

// ---------------------------------------------------------------------------
// Shared: a searchable public list linking to detail pages.
// ---------------------------------------------------------------------------
function PublicList({
  title,
  table,
  filter,
  detail,
}: {
  title: string
  table: string
  filter?: (q: any) => any
  detail: (id: string) => string
}) {
  const [q, setQ] = useState('')
  const { data, isLoading } = useQuery({
    queryKey: ['public-list', table],
    queryFn: async () => {
      let query = supabase
        .from(table)
        .select('id, name_ar, name_en')
        .order('name_ar')
      if (filter) query = filter(query)
      const { data, error } = await query
      if (error) throw error
      return data as { id: string; name_ar: string; name_en: string | null }[]
    },
  })
  const nq = normalizeAr(q)
  const items = (data ?? []).filter(
    (r) => !nq || normalizeAr(r.name_ar).includes(nq),
  )
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-zinc-800">{title}</h1>
      <Input
        placeholder="بحث…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {isLoading ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState title="لا توجد نتائج" />
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((r) => (
            <li key={r.id}>
              <Link
                to={detail(r.id)}
                className="flex min-h-12 items-center rounded-lg border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-800 hover:border-brand-300"
              >
                {r.name_ar}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function ClubsPage() {
  return (
    <PublicList
      title="الأندية"
      table="teams"
      filter={(q) => q.eq('team_type', 'club')}
      detail={(id) => `/clubs/${id}`}
    />
  )
}
export function PlayersPage() {
  return (
    <PublicList
      title="اللاعبون"
      table="players"
      detail={(id) => `/players/${id}`}
    />
  )
}
export function NationalTeamsPage() {
  return (
    <PublicList
      title="المنتخبات الوطنية"
      table="teams"
      filter={(q) => q.eq('team_type', 'national_team')}
      detail={(id) => `/clubs/${id}`}
    />
  )
}

// ---------------------------------------------------------------------------
// Club detail: info + match history.
// ---------------------------------------------------------------------------
export function ClubDetail() {
  const { id } = useParams()
  const { data, isLoading } = useQuery({
    queryKey: ['public-club', id],
    queryFn: async () => {
      const { data: team } = await supabase
        .from('teams')
        .select('*, stadium:home_stadium_id(name_ar)')
        .eq('id', id!)
        .single()
      const { data: matches } = await supabase
        .from('matches')
        .select(
          'id, match_date, status, home_score, away_score, home:home_team_id(id, name_ar), away:away_team_id(id, name_ar)',
        )
        .or(`home_team_id.eq.${id},away_team_id.eq.${id}`)
        .order('match_date', { ascending: false })
        .limit(50)
      return { team: team as any, matches: (matches ?? []) as any[] }
    },
  })
  if (isLoading) return <Spinner />
  if (!data?.team)
    return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  const t = data.team
  return (
    <div className="flex flex-col gap-5">
      <Card>
        <div className="flex items-center gap-4">
          <StoredImage
            value={t.logo_url}
            alt={t.name_ar}
            className="size-16 rounded-lg object-contain"
          />
          <div>
            <h1 className="text-2xl font-extrabold text-zinc-800">
              {t.name_ar}
            </h1>
            {t.name_en && <p className="text-sm text-zinc-400">{t.name_en}</p>}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-4 text-sm text-zinc-600">
          {t.founded_year && (
            <span className="ltr-nums">تأسّس {t.founded_year}</span>
          )}
          {t.stadium && <span>{t.stadium.name_ar}</span>}
        </div>
      </Card>
      <MatchHistory matches={data.matches} highlightId={id!} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Player detail: info + career totals.
// ---------------------------------------------------------------------------
export function PlayerDetail() {
  const { id } = useParams()
  const { data, isLoading } = useQuery({
    queryKey: ['public-player', id],
    queryFn: async () => {
      const { data: player } = await supabase
        .from('players')
        .select('*, country:nationality_country_code(name_ar, flag_emoji)')
        .eq('id', id!)
        .single()
      const { data: totals } = await supabase
        .from('mv_player_career_totals')
        .select('*')
        .eq('player_id', id!)
        .maybeSingle()
      return { player: player as any, totals: totals as any }
    },
  })
  if (isLoading) return <Spinner />
  if (!data?.player)
    return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  const p = data.player
  const tt = data.totals
  return (
    <div className="flex flex-col gap-5">
      <Card>
        <div className="flex items-center gap-4">
          <StoredImage
            value={p.photo_url}
            alt={p.name_ar}
            className="size-20 rounded-full object-cover"
          />
          <div>
            <h1 className="text-2xl font-extrabold text-zinc-800">
              {p.name_ar}
            </h1>
            {p.known_as && (
              <p className="text-sm text-zinc-500">{p.known_as}</p>
            )}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-4 text-sm text-zinc-600">
          {p.country && (
            <span>
              {p.country.flag_emoji} {p.country.name_ar}
            </span>
          )}
          {p.position && <span>{p.position}</span>}
        </div>
      </Card>
      <Card>
        <h2 className="mb-3 font-bold text-zinc-700">إحصائيات المسيرة</h2>
        <div className="grid grid-cols-3 gap-3 text-center sm:grid-cols-4">
          <Stat label="مباريات" value={tt?.appearances ?? 0} />
          <Stat label="أساسي" value={tt?.starts ?? 0} />
          <Stat label="أهداف" value={tt?.goals ?? 0} />
          <Stat label="دقائق" value={tt?.minutes ?? 0} />
        </div>
        {!tt && (
          <p className="mt-3 text-xs text-zinc-400">
            لا إحصائيات بعد (قد تحتاج المواد الأولية للتحديث).
          </p>
        )}
      </Card>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="ltr-nums text-2xl font-extrabold text-brand-700">{value}</p>
      <p className="text-xs text-zinc-500">{label}</p>
    </div>
  )
}

function MatchHistory({
  matches,
  highlightId,
}: {
  matches: any[]
  highlightId: string
}) {
  if (matches.length === 0) return <EmptyState title="لا مباريات مسجّلة بعد" />
  return (
    <ul className="divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 bg-white">
      {matches.map((m) => {
        const homeIsThis = m.home?.id === highlightId
        return (
          <li key={m.id}>
            <Link
              to={`/matches/${m.id}`}
              className="flex min-h-12 items-center justify-between px-4 text-sm hover:bg-zinc-50"
            >
              <span className="ltr-nums text-xs text-zinc-400">
                {m.match_date}
              </span>
              <span className="text-zinc-800">
                <span className={homeIsThis ? 'font-bold' : ''}>
                  {m.home?.name_ar}
                </span>
                {m.status === 'played' ? (
                  <span className="ltr-nums mx-2 font-bold text-brand-700">
                    {m.home_score} : {m.away_score}
                  </span>
                ) : (
                  <span className="mx-2 text-zinc-400">ضد</span>
                )}
                <span className={!homeIsThis ? 'font-bold' : ''}>
                  {m.away?.name_ar}
                </span>
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
