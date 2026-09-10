import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'
import { Card, EmptyState, Spinner } from '@/components/ui'
import { Crest } from '@/components/Crest'

interface Hit {
  id: string
  label: string
  sub?: string | null
  photo?: string | null
  to: string
}

interface Group {
  key: string
  title: string
  emoji: string
  hits: Hit[]
}

async function searchTable(
  table: string,
  cols: string,
  term: string,
  toHit: (r: Record<string, unknown>) => Hit,
): Promise<Hit[]> {
  const { data, error } = await supabase
    .from(table)
    .select(cols)
    .ilike('name_ar_normalized', `%${term}%`)
    .limit(50)
  if (error) return []
  return (data as unknown as Record<string, unknown>[]).map(toHit)
}

const GROUP_META: Record<string, { title: string; emoji: string }> = {
  clubs: { title: 'الأندية', emoji: '🛡️' },
  nationals: { title: 'المنتخبات', emoji: '🇧🇭' },
  players: { title: 'اللاعبون', emoji: '👤' },
  coaches: { title: 'المدربون', emoji: '🎯' },
  stadiums: { title: 'الملاعب', emoji: '🏟️' },
  competitions: { title: 'البطولات', emoji: '🏆' },
}

const ALL_TABS = [
  'الكل',
  ...Object.values(GROUP_META).map((m) => m.title),
] as const

export function SearchPage() {
  const [params] = useSearchParams()
  const q = params.get('q')?.trim() ?? ''
  const nq = normalizeAr(q)
  const [tab, setTab] = useState<(typeof ALL_TABS)[number]>('الكل')

  const { data, isLoading } = useQuery({
    queryKey: ['search', nq],
    enabled: nq.length > 0,
    queryFn: async (): Promise<Group[]> => {
      const [teams, players, coaches, stadiums, competitions] =
        await Promise.all([
          searchTable(
            'teams',
            'id, name_ar, name_en, team_type, logo_url',
            nq,
            (r) => ({
              id: r.id as string,
              label: r.name_ar as string,
              sub: (r.name_en as string) ?? null,
              photo: (r.logo_url as string) ?? null,
              to: `/clubs/${r.id}`,
            }),
          ),
          searchTable(
            'players',
            'id, name_ar, name_en, photo_url',
            nq,
            (r) => ({
              id: r.id as string,
              label: r.name_ar as string,
              sub: (r.name_en as string) ?? null,
              photo: (r.photo_url as string) ?? null,
              to: `/players/${r.id}`,
            }),
          ),
          searchTable(
            'coaches',
            'id, name_ar, name_en, photo_url',
            nq,
            (r) => ({
              id: r.id as string,
              label: r.name_ar as string,
              sub: (r.name_en as string) ?? null,
              photo: (r.photo_url as string) ?? null,
              to: `/coaches/${r.id}`,
            }),
          ),
          searchTable('stadiums', 'id, name_ar, city', nq, (r) => ({
            id: r.id as string,
            label: r.name_ar as string,
            sub: (r.city as string) ?? null,
            to: `/stadiums/${r.id}`,
          })),
          searchTable('competitions', 'id, name_ar, logo_url', nq, (r) => ({
            id: r.id as string,
            label: r.name_ar as string,
            photo: (r.logo_url as string) ?? null,
            to: '#',
          })),
        ])
      const groups: Group[] = [
        { key: 'clubs', ...GROUP_META.clubs, hits: teams },
        { key: 'players', ...GROUP_META.players, hits: players },
        { key: 'coaches', ...GROUP_META.coaches, hits: coaches },
        { key: 'stadiums', ...GROUP_META.stadiums, hits: stadiums },
        {
          key: 'competitions',
          ...GROUP_META.competitions,
          hits: competitions,
        },
      ]
      return groups.filter((g) => g.hits.length > 0)
    },
  })

  const all = data ?? []
  const total = all.reduce((n, g) => n + g.hits.length, 0)
  const visible = tab === 'الكل' ? all : all.filter((g) => g.title === tab)

  return (
    <div className="flex flex-col gap-5">
      {/* Hero band */}
      <section className="rounded-2xl border border-line bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <p className="text-xs font-medium text-ink-soft">نتائج البحث عن</p>
        <h1 className="ltr-nums mt-1 text-2xl font-extrabold text-ink">
          «{q || '…'}»
        </h1>
        {nq && !isLoading && (
          <p className="mt-1 text-sm text-ink-soft">
            <span className="ltr-nums font-semibold text-ink">{total}</span>{' '}
            نتيجة عبر {all.length} أقسام
          </p>
        )}
      </section>

      {!nq ? (
        <EmptyState title="اكتب كلمة في شريط البحث للبدء" />
      ) : isLoading ? (
        <Spinner />
      ) : total === 0 ? (
        <EmptyState
          title="لا نتائج"
          hint={`لم يُعثر على أي شيء يطابق «${q}» — جرّب كلمة أخرى.`}
        />
      ) : (
        <>
          {/* Section tabs */}
          <div className="flex flex-wrap gap-1 border-b border-line">
            {(['الكل', ...all.map((g) => g.title)] as const).map((t) => {
              const count =
                t === 'الكل'
                  ? total
                  : (all.find((g) => g.title === t)?.hits.length ?? 0)
              const active = tab === t
              return (
                <button
                  key={t}
                  onClick={() => setTab(t as (typeof ALL_TABS)[number])}
                  className={`flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? 'border-brand-600 text-brand-700'
                      : 'border-transparent text-ink-soft hover:text-ink'
                  }`}
                >
                  {t}
                  <span
                    className={`ltr-nums rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active
                        ? 'bg-brand-100 text-brand-700'
                        : 'bg-ground text-ink-soft'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Grouped results */}
          <div className="flex flex-col gap-5">
            {visible.map((g) => (
              <ResultGroup key={g.key} group={g} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function ResultGroup({ group }: { group: Group }) {
  return (
    <Card className="!p-0 overflow-hidden">
      <div className="flex items-center justify-between border-b border-line bg-ground/50 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-base">{group.emoji}</span>
          <h2 className="text-sm font-bold text-ink">{group.title}</h2>
        </div>
        <span className="ltr-nums rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">
          {group.hits.length}
        </span>
      </div>
      <ul className="grid grid-cols-1 sm:grid-cols-2">
        {group.hits.map((h, i) => (
          <li
            key={h.id}
            className={[
              'border-b border-line',
              // Add a vertical divider between the two columns on sm+.
              // Since we're RTL, "border-s" draws on the RIGHT column's left edge.
              i % 2 === 0 ? 'sm:border-s sm:border-line' : '',
            ].join(' ')}
          >
            {h.to === '#' ? (
              <span className="flex min-h-14 items-center gap-3 px-4 py-2 opacity-60">
                <Crest value={h.photo} name={h.label} size={32} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm text-ink">{h.label}</span>
                  {h.sub && (
                    <span className="truncate text-xs text-ink-soft">
                      {h.sub}
                    </span>
                  )}
                </span>
              </span>
            ) : (
              <Link
                to={h.to}
                className="group flex min-h-14 items-center gap-3 px-4 py-2 transition-colors hover:bg-ground"
              >
                <Crest value={h.photo} name={h.label} size={32} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium text-ink group-hover:text-brand-700">
                    {h.label}
                  </span>
                  {h.sub && (
                    <span className="truncate text-xs text-ink-soft">
                      {h.sub}
                    </span>
                  )}
                </span>
                <span className="text-ink-soft group-hover:text-brand-500">
                  ←
                </span>
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}
