import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'
import { bahrainiFirst } from '@/lib/sort'
import { Card, EmptyState, Input, Select, Spinner } from '@/components/ui'
import { StoredImage } from '@/components/StoredImage'
import { Crest } from '@/components/Crest'
import { EditLinkSolid } from '@/components/EditLink'
import { Tabs } from '@/components/Tabs'
import { Score } from '@/components/Score'

// ---------------------------------------------------------------------------
// Shared: a searchable public list linking to detail pages.
// ---------------------------------------------------------------------------
export function PublicList({
  title,
  table,
  filter,
  detail,
  countryField,
  logoField,
}: {
  title: string
  table: string
  filter?: (q: any) => any
  detail: (id: string) => string
  /** Column holding the country code, to enable a بحريني/أجنبي filter. */
  countryField?: string
  /** Column holding the logo/photo path — renders a crest on each tile. */
  logoField?: string
}) {
  const [q, setQ] = useState('')
  const [nat, setNat] = useState<'' | 'bh' | 'foreign'>('')
  const { data, isLoading } = useQuery({
    queryKey: ['public-list', table, countryField ?? '', logoField ?? ''],
    queryFn: async () => {
      const extras = [countryField, logoField].filter(Boolean).join(', ')
      const cols = 'id, name_ar, name_en' + (extras ? `, ${extras}` : '')
      let query = supabase.from(table).select(cols).order('name_ar')
      if (filter) query = filter(query)
      const { data, error } = await query
      if (error) throw error
      return data as unknown as Array<{
        id: string
        name_ar: string
        name_en: string | null
        [k: string]: unknown
      }>
    },
  })
  type Row = {
    id: string
    name_ar: string
    name_en: string | null
    [k: string]: unknown
  }
  // Null country is treated as Bahraini — matches the ordering helper.
  const isBhRow = (r: Row) => {
    if (!countryField) return true
    const c = r[countryField] as string | null | undefined
    return !c || c === 'BH'
  }
  const nq = normalizeAr(q)
  let items = (data ?? []).filter((r) => {
    if (nq && !normalizeAr(r.name_ar).includes(nq)) return false
    if (countryField && nat) {
      const bh = isBhRow(r)
      if (nat === 'bh' && !bh) return false
      if (nat === 'foreign' && bh) return false
    }
    return true
  })
  if (countryField) {
    items = bahrainiFirst(
      items,
      (r) => r[countryField] as string | null,
      (r) => r.name_ar,
    )
  }
  const bhItems = countryField ? items.filter(isBhRow) : items
  const foreignItems = countryField ? items.filter((r) => !isBhRow(r)) : []

  const grid = (list: typeof items) => (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {list.map((r) => {
        const foreign = countryField && !isBhRow(r)
        const logo = logoField ? (r[logoField] as string | null) : null
        return (
          <li key={r.id}>
            <Link
              to={detail(r.id)}
              className="flex min-h-12 items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 text-sm font-medium text-ink hover:border-brand-500"
            >
              <span className="flex min-w-0 items-center gap-2">
                {logoField && <Crest value={logo} name={r.name_ar} size={22} />}
                <span className="truncate">{r.name_ar}</span>
              </span>
              {foreign && (
                <span className="shrink-0 rounded-full bg-ground px-1.5 py-0.5 text-[10px] text-ink-soft">
                  أجنبي
                </span>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )

  const groupHeader = (label: string, count: number) => (
    <div className="mt-1 flex items-center gap-2">
      <h2 className="text-sm font-bold text-zinc-500">{label}</h2>
      <span className="ltr-nums text-xs text-zinc-400">({count})</span>
      <span className="h-px flex-1 bg-zinc-200" />
    </div>
  )

  return (
    <div className="flex flex-col gap-4">
      {title && <h1 className="text-xl font-bold text-zinc-800">{title}</h1>}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          placeholder="بحث…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {countryField && (
          <Select
            value={nat}
            onChange={(e) => setNat(e.target.value as '' | 'bh' | 'foreign')}
            className="sm:w-48"
          >
            <option value="">الجميع</option>
            <option value="bh">بحريني فقط</option>
            <option value="foreign">أجنبي فقط</option>
          </Select>
        )}
      </div>
      {isLoading ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState title="لا توجد نتائج" />
      ) : countryField &&
        !nat &&
        bhItems.length > 0 &&
        foreignItems.length > 0 ? (
        // Grouped view: Bahraini section, then foreign section.
        <div className="flex flex-col gap-3">
          {groupHeader('بحريني', bhItems.length)}
          {grid(bhItems)}
          {groupHeader('أجنبي', foreignItems.length)}
          {grid(foreignItems)}
        </div>
      ) : (
        grid(items)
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
      countryField="country_code"
      logoField="logo_url"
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
      logoField="logo_url"
    />
  )
}

// ---------------------------------------------------------------------------
// Club detail: info + match history.
// ---------------------------------------------------------------------------
function useClubMatches(id: string) {
  return useQuery({
    queryKey: ['club-matches', id],
    queryFn: async () => {
      const { data } = await supabase
        .from('matches')
        .select(
          'id, match_date, status, home_team_id, away_team_id, home_score, away_score, home:home_team_id(id, name_ar, logo_url), away:away_team_id(id, name_ar, logo_url)',
        )
        .or(`home_team_id.eq.${id},away_team_id.eq.${id}`)
        .order('match_date', { ascending: false })
        .limit(200)
      return (data ?? []) as any[]
    },
  })
}

function ClubOverviewTab({ id }: { id: string }) {
  const { data, isLoading } = useClubMatches(id)
  if (isLoading) return <Spinner />
  const rec = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 }
  for (const m of data ?? []) {
    if (m.status !== 'played' || m.home_score == null) continue
    const home = m.home_team_id === id
    const gf = (home ? m.home_score : m.away_score) ?? 0
    const ga = (home ? m.away_score : m.home_score) ?? 0
    rec.p++
    rec.gf += gf
    rec.ga += ga
    if (gf > ga) rec.w++
    else if (gf < ga) rec.l++
    else rec.d++
  }
  return (
    <Card>
      <div className="grid grid-cols-3 gap-3 text-center sm:grid-cols-6">
        <Stat label="مباريات" value={rec.p} />
        <Stat label="فوز" value={rec.w} />
        <Stat label="تعادل" value={rec.d} />
        <Stat label="خسارة" value={rec.l} />
        <Stat label="له" value={rec.gf} />
        <Stat label="عليه" value={rec.ga} />
      </div>
    </Card>
  )
}

function ClubMatchesTab({ id }: { id: string }) {
  const { data, isLoading } = useClubMatches(id)
  if (isLoading) return <Spinner />
  return <MatchHistory matches={data ?? []} highlightId={id} />
}

function ClubScorersTab({ id }: { id: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['club-scorers', id],
    queryFn: async () => {
      const { data } = await supabase
        .from('goals')
        .select('scorer_player_id, scorer:scorer_player_id(name_ar, photo_url)')
        .eq('team_id', id)
        .eq('is_own_goal', false)
        .is('deleted_at', null)
        .not('scorer_player_id', 'is', null)
      const counts = new Map<
        string,
        { name: string; photo: string | null; goals: number }
      >()
      for (const g of (data ?? []) as any[]) {
        const pid = g.scorer_player_id as string
        const cur = counts.get(pid) ?? {
          name: g.scorer?.name_ar ?? '—',
          photo: g.scorer?.photo_url ?? null,
          goals: 0,
        }
        cur.goals++
        counts.set(pid, cur)
      }
      return [...counts.entries()]
        .map(([pid, v]) => ({ pid, ...v }))
        .sort((a, b) => b.goals - a.goals)
    },
  })
  if (isLoading) return <Spinner />
  if ((data ?? []).length === 0)
    return <EmptyState title="لا هدّافون موثّقون بعد" />
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
      {(data ?? []).map((s, i) => (
        <li key={s.pid}>
          <Link
            to={`/players/${s.pid}`}
            className="flex min-h-12 items-center justify-between gap-3 px-4 text-sm hover:bg-ground"
          >
            <span className="flex min-w-0 items-center gap-2 text-ink">
              <span className="ltr-nums shrink-0 text-zinc-400">{i + 1}.</span>
              <Crest value={s.photo} name={s.name} size={22} />
              <span className="truncate">{s.name}</span>
            </span>
            <span className="ltr-nums shrink-0 rounded-md bg-brand-50 px-2 py-0.5 font-bold text-brand-700">
              {s.goals}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function ClubDetail() {
  const { id } = useParams()
  const { data: t, isLoading } = useQuery({
    queryKey: ['public-club', id],
    queryFn: async () => {
      const { data } = await supabase
        .from('teams')
        .select('*, stadium:home_stadium_id(name_ar)')
        .eq('id', id!)
        .single()
      return data as any
    },
  })
  if (isLoading) return <Spinner />
  if (!t) return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  return (
    <div className="flex flex-col gap-5">
      <Card className="relative">
        <div className="absolute end-3 top-3">
          <EditLinkSolid to={`/admin/teams/${id}/edit`} />
        </div>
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
        <div className="mt-2 flex flex-wrap items-center gap-4 text-sm text-zinc-600">
          {t.founded_year && (
            <span className="ltr-nums">تأسّس {t.founded_year}</span>
          )}
          {t.stadium && <span>{t.stadium.name_ar}</span>}
          <Link
            to={`/head-to-head?a=${id}`}
            className="text-brand-700 hover:underline"
          >
            المواجهات المباشرة
          </Link>
        </div>
      </Card>
      <Tabs
        items={[
          {
            id: 'overview',
            label: 'نظرة عامة',
            render: () => <ClubOverviewTab id={id!} />,
          },
          {
            id: 'matches',
            label: 'المباريات',
            render: () => <ClubMatchesTab id={id!} />,
          },
          {
            id: 'scorers',
            label: 'الهدّافون',
            render: () => <ClubScorersTab id={id!} />,
          },
        ]}
      />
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
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
      {matches.map((m) => {
        const homeIsThis = m.home?.id === highlightId
        return (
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
                  <span className={`truncate ${homeIsThis ? 'font-bold' : ''}`}>
                    {m.home?.name_ar}
                  </span>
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
                  <span
                    className={`truncate ${!homeIsThis ? 'font-bold' : ''}`}
                  >
                    {m.away?.name_ar}
                  </span>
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
        )
      })}
    </ul>
  )
}
