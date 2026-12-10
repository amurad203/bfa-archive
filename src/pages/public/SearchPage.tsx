import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'
import { EmptyState, Spinner } from '@/components/ui'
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
  /** Tab this group belongs to (parent tab; sub-groups share it). */
  tab: TabLabel
  title: string
  emoji: string
  hits: Hit[]
}

async function searchTable<T extends Record<string, unknown>>(
  table: string,
  cols: string,
  term: string,
): Promise<T[]> {
  const { data, error } = await supabase
    .from(table)
    .select(cols)
    .ilike('name_ar_normalized', `%${term}%`)
    .limit(50)
  if (error) return []
  const rows = (data ?? []) as unknown as T[]
  // Alternative names / spellings (players, coaches, referees; brief §12).
  if (['players', 'coaches', 'referees'].includes(table)) {
    const alt = await supabase
      .from(table)
      .select(`${cols}, alt_names`)
      .neq('alt_names', '{}')
      .limit(1000)
    if (!alt.error) {
      const seen = new Set(rows.map((r) => r.id))
      for (const r of (alt.data ?? []) as unknown as (T & {
        alt_names: string[]
      })[])
        if (
          !seen.has(r.id) &&
          r.alt_names.some((n) => normalizeAr(n).includes(term))
        )
          rows.push(r)
    }
  }
  return rows
}

// Fixed set of tab labels — sub-groups (بحريني / أجنبي) roll up to the parent
// tab so the tab strip stays short.
const TAB_LABELS = [
  'الكل',
  'الأندية',
  'المنتخبات',
  'اللاعبون',
  'المدربون',
  'الملاعب',
  'البطولات',
] as const
type TabLabel = (typeof TAB_LABELS)[number]

/** True when the row is Bahraini — null country counts as Bahraini. */
function isBh(c: string | null | undefined) {
  return !c || c === 'BH'
}

export function SearchPage() {
  const [params] = useSearchParams()
  const q = params.get('q')?.trim() ?? ''
  const nq = normalizeAr(q)
  const [tab, setTab] = useState<TabLabel>('الكل')

  const { data, isLoading } = useQuery({
    queryKey: ['search', nq],
    enabled: nq.length > 0,
    queryFn: async (): Promise<Group[]> => {
      const [teams, players, coaches, stadiums, competitions] =
        await Promise.all([
          searchTable<any>(
            'teams',
            'id, name_ar, name_en, team_type, country_code, logo_url',
            nq,
          ),
          searchTable<any>(
            'players',
            'id, name_ar, name_en, nationality_country_code, photo_url',
            nq,
          ),
          searchTable<any>(
            'coaches',
            'id, name_ar, name_en, nationality_country_code, photo_url',
            nq,
          ),
          searchTable<any>('stadiums', 'id, name_ar, city, country_code', nq),
          searchTable<any>('competitions', 'id, name_ar, logo_url', nq),
        ])

      // Build hits per source
      const clubs = teams.filter((t) => t.team_type !== 'national_team')
      const nationals = teams.filter((t) => t.team_type === 'national_team')

      const teamHit = (r: any): Hit => ({
        id: r.id,
        label: r.name_ar,
        sub: r.name_en ?? null,
        photo: r.logo_url ?? null,
        to: `/clubs/${r.id}`,
      })
      const playerHit = (r: any): Hit => ({
        id: r.id,
        label: r.name_ar,
        sub: r.name_en ?? null,
        photo: r.photo_url ?? null,
        to: `/players/${r.id}`,
      })
      const coachHit = (r: any): Hit => ({
        id: r.id,
        label: r.name_ar,
        sub: r.name_en ?? null,
        photo: r.photo_url ?? null,
        to: `/coaches/${r.id}`,
      })
      const stadiumHit = (r: any): Hit => ({
        id: r.id,
        label: r.name_ar,
        sub: r.city ?? null,
        to: `/stadiums/${r.id}`,
      })
      const compHit = (r: any): Hit => ({
        id: r.id,
        label: r.name_ar,
        photo: r.logo_url ?? null,
        to: '#',
      })

      // Split into Bahraini vs foreign groups where relevant.
      const split = <T,>(
        rows: T[],
        countryOf: (r: T) => string | null | undefined,
      ) => {
        const bh: T[] = []
        const fg: T[] = []
        for (const r of rows) (isBh(countryOf(r)) ? bh : fg).push(r)
        return { bh, fg }
      }

      const clubsSplit = split(clubs, (r: any) => r.country_code)
      const playersSplit = split(
        players,
        (r: any) => r.nationality_country_code,
      )
      const coachesSplit = split(
        coaches,
        (r: any) => r.nationality_country_code,
      )
      const stadiumsSplit = split(stadiums, (r: any) => r.country_code)

      const groups: Group[] = []
      const push = (
        key: string,
        tab: TabLabel,
        title: string,
        emoji: string,
        rows: any[],
        toHit: (r: any) => Hit,
      ) => {
        if (rows.length > 0)
          groups.push({ key, tab, title, emoji, hits: rows.map(toHit) })
      }

      push('clubs-bh', 'الأندية', 'أندية بحرينية', '🛡️', clubsSplit.bh, teamHit)
      push('clubs-fg', 'الأندية', 'أندية أجنبية', '🛡️', clubsSplit.fg, teamHit)
      push('nationals', 'المنتخبات', 'المنتخبات', '🇧🇭', nationals, teamHit)
      push(
        'players-bh',
        'اللاعبون',
        'لاعبون بحرينيون',
        '👤',
        playersSplit.bh,
        playerHit,
      )
      push(
        'players-fg',
        'اللاعبون',
        'لاعبون أجانب',
        '👤',
        playersSplit.fg,
        playerHit,
      )
      push(
        'coaches-bh',
        'المدربون',
        'مدربون بحرينيون',
        '🎯',
        coachesSplit.bh,
        coachHit,
      )
      push(
        'coaches-fg',
        'المدربون',
        'مدربون أجانب',
        '🎯',
        coachesSplit.fg,
        coachHit,
      )
      push(
        'stadiums-bh',
        'الملاعب',
        'ملاعب بحرينية',
        '🏟️',
        stadiumsSplit.bh,
        stadiumHit,
      )
      push(
        'stadiums-fg',
        'الملاعب',
        'ملاعب أجنبية',
        '🏟️',
        stadiumsSplit.fg,
        stadiumHit,
      )
      push('competitions', 'البطولات', 'البطولات', '🏆', competitions, compHit)

      return groups
    },
  })

  const all = data ?? []
  const total = all.reduce((n, g) => n + g.hits.length, 0)
  const visible = tab === 'الكل' ? all : all.filter((g) => g.tab === tab)
  const parentTabs: TabLabel[] = [
    ...new Set(all.map((g) => g.tab)),
  ] as TabLabel[]

  return (
    <div className="flex flex-col gap-5">
      {/* Hero band */}
      <section className="rounded-2xl border border-line bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-ink-soft">نتائج البحث عن</p>
          <Link
            to="/search/advanced"
            className="text-xs font-medium text-brand-700 hover:underline"
          >
            البحث الإحصائي المتقدم ←
          </Link>
        </div>
        <h1 className="ltr-nums mt-1 text-2xl font-extrabold text-ink">
          «{q || '…'}»
        </h1>
        {nq && !isLoading && (
          <p className="mt-1 text-sm text-ink-soft">
            <span className="ltr-nums font-semibold text-ink">{total}</span>{' '}
            نتيجة عبر{' '}
            <span className="ltr-nums font-semibold text-ink">
              {parentTabs.length}
            </span>{' '}
            أقسام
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
          {/* Section tabs (parent tabs only; بحريني/أجنبي split shows inside) */}
          <div className="flex flex-wrap gap-1 border-b border-line">
            {['الكل' as TabLabel, ...parentTabs].map((t) => {
              const count =
                t === 'الكل'
                  ? total
                  : all
                      .filter((g) => g.tab === t)
                      .reduce((n, g) => n + g.hits.length, 0)
              const active = tab === t
              return (
                <button
                  key={t}
                  onClick={() => setTab(t)}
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
    <section>
      {/* Section header */}
      <div className="mb-2 flex items-center gap-2">
        <span className="text-base">{group.emoji}</span>
        <h2 className="text-sm font-bold text-ink">{group.title}</h2>
        <span className="ltr-nums rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">
          {group.hits.length}
        </span>
        <span className="h-px flex-1 bg-line" />
      </div>
      {/* Auto-fit grid: tiles fill the width without leaving awkward gaps */}
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {group.hits.map((h) => (
          <li key={h.id}>
            {h.to === '#' ? (
              <span className="flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 opacity-60">
                <Crest value={h.photo} name={h.label} size={28} />
                <span className="flex min-w-0 flex-1 flex-col">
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
                className="group flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 transition-colors hover:border-brand-500 hover:bg-brand-50/40"
              >
                <Crest value={h.photo} name={h.label} size={28} />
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
                <span className="shrink-0 text-ink-soft group-hover:text-brand-500">
                  ←
                </span>
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
