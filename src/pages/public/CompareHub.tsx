// Comparison centre (admin brief §24): one page for clubs, national teams,
// goalkeepers, referees, seasons and competitions (players and coaches have
// their own pages). Filters and selections live in the URL.
import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useArchive } from '@/lib/archive'
import { useTeams } from '@/lib/refData'
import {
  ARENA_METRICS,
  KEEPER_METRICS,
  REFEREE_METRICS,
  TEAM_METRICS,
  competitionEntity,
  keeperEntity,
  keeperOptions,
  refereeEntity,
  seasonEntity,
  teamEntity,
  type CompareFilters,
  type CompareType,
  type Entity,
  type Metric,
} from '@/lib/compare'
import { Combobox } from '@/components/Combobox'
import { Crest } from '@/components/Crest'
import { Card, EmptyState, Spinner } from '@/components/ui'

const MAX = 4
const TYPES: {
  id: CompareType | 'players' | 'coaches'
  label: string
  to?: string
}[] = [
  { id: 'players', label: 'اللاعبون', to: '/players/compare' },
  { id: 'coaches', label: 'المدربون', to: '/coaches/compare' },
  { id: 'clubs', label: 'الأندية' },
  { id: 'national', label: 'المنتخبات' },
  { id: 'keepers', label: 'حراس المرمى' },
  { id: 'referees', label: 'الحكام' },
  { id: 'seasons', label: 'المواسم' },
  { id: 'competitions', label: 'البطولات' },
]
const selectCls =
  'min-h-9 rounded-lg border border-line bg-white px-2 text-xs text-ink outline-none focus:border-brand-500'

function fmt(v: number | null, m: Metric) {
  if (v == null) return '—'
  if (m.pct) return `${Math.round(v * 1000) / 10}%`
  if (m.decimals)
    return (Math.round(v * 10 ** m.decimals) / 10 ** m.decimals).toFixed(
      m.decimals,
    )
  return v.toLocaleString('en')
}

export function CompareHub() {
  const [params, setParams] = useSearchParams()
  const type = (params.get('type') as CompareType) || 'clubs'
  const ids = useMemo(
    () => (params.get('ids') ?? '').split(',').filter(Boolean).slice(0, MAX),
    [params],
  )
  const f: CompareFilters = {
    comp: params.get('comp') ?? undefined,
    season: params.get('season') ?? undefined,
    from: params.get('from') ?? undefined,
    to: params.get('to') ?? undefined,
  }
  const fKey = JSON.stringify(f)
  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes))
      if (v) next.set(k, v)
      else next.delete(k)
    setParams(next, { replace: true })
  }
  const archive = useArchive()
  const teams = useTeams()

  const options = useMemo(() => {
    const a = archive.data
    if (type === 'clubs' || type === 'national')
      return (teams.data ?? [])
        .filter((t) =>
          type === 'clubs'
            ? t.team_type === 'club'
            : t.team_type === 'national_team',
        )
        .map((t) => ({ id: t.id, label: t.name_ar }))
    if (!a) return []
    if (type === 'keepers') return keeperOptions(a)
    if (type === 'referees') {
      const m = new Map<string, string>()
      for (const o of a.officials)
        if (o.referee) m.set(o.referee.id, o.referee.name_ar)
      return [...m.entries()].map(([id, label]) => ({ id, label }))
    }
    if (type === 'seasons') {
      const s = new Set<string>()
      for (const m of a.matches) {
        const l = m.cs?.season?.label ?? m.season?.label
        if (l) s.add(l)
      }
      return [...s]
        .sort()
        .reverse()
        .map((l) => ({ id: l, label: l }))
    }
    const c = new Map<string, string>()
    for (const m of a.matches)
      c.set(
        m.cs?.competition?.id ?? 'friendly',
        m.cs?.competition?.name_ar ?? 'مباريات ودية',
      )
    return [...c.entries()].map(([id, label]) => ({ id, label }))
  }, [archive.data, teams.data, type])

  const filterOpts = useMemo(() => {
    const comps = new Map<string, string>()
    const seasons = new Set<string>()
    for (const m of archive.data?.matches ?? []) {
      comps.set(
        m.cs?.competition?.id ?? 'friendly',
        m.cs?.competition?.name_ar ?? 'مباريات ودية',
      )
      const s = m.cs?.season?.label ?? m.season?.label
      if (s) seasons.add(s)
    }
    return {
      comps: [...comps.entries()],
      seasons: [...seasons].sort().reverse(),
    }
  }, [archive.data])

  const { metrics, entities } = useMemo(() => {
    const a = archive.data
    const filters = JSON.parse(fKey) as CompareFilters
    if (!a || ids.length === 0)
      return { metrics: [] as Metric[], entities: [] as Entity[] }
    switch (type) {
      case 'keepers':
        return {
          metrics: KEEPER_METRICS,
          entities: ids.map((id) => keeperEntity(a, id, filters)),
        }
      case 'referees':
        return {
          metrics: REFEREE_METRICS,
          entities: ids.map((id) => refereeEntity(a, id, filters)),
        }
      case 'seasons':
        return {
          metrics: ARENA_METRICS,
          entities: ids.map((id) => seasonEntity(a, id, filters)),
        }
      case 'competitions':
        return {
          metrics: ARENA_METRICS,
          entities: ids.map((id) => competitionEntity(a, id, filters)),
        }
      default:
        return {
          metrics: TEAM_METRICS,
          entities: ids.map((id) => teamEntity(a, id, filters)),
        }
    }
  }, [archive.data, type, ids, fKey])

  const setIds = (next: string[]) =>
    set({ ids: next.filter(Boolean).join(',') || null })
  const hideComp = type === 'competitions'
  const hideSeason = type === 'seasons'

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-bold text-ink">المقارنات</h1>
        <p className="text-xs text-ink-soft">
          قارن حتى أربعة عناصر. تُظهر صفوف «التغطية» مدى اكتمال البيانات حتى
          تكون المقارنة عادلة.
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {TYPES.map((t) =>
          t.to ? (
            <Link
              key={t.id}
              to={t.to}
              className="min-h-9 rounded-full border border-line bg-white px-3 py-2 text-xs font-medium text-ink-soft hover:text-ink"
            >
              {t.label} ↗
            </Link>
          ) : (
            <button
              key={t.id}
              type="button"
              onClick={() => set({ type: t.id, ids: null })}
              aria-pressed={type === t.id}
              className={`min-h-9 rounded-full border px-3 text-xs font-medium ${type === t.id ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line bg-white text-ink-soft hover:text-ink'}`}
            >
              {t.label}
            </button>
          ),
        )}
      </div>
      <Card className="flex flex-col gap-3 !p-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[...ids, ...(ids.length < MAX ? [''] : [])].map((id, i) => (
            <Combobox
              key={`${type}-${i}-${id}`}
              options={options.filter(
                (o) => o.id === id || !ids.includes(o.id),
              )}
              value={id || null}
              onChange={(v) => {
                const next = [...ids]
                if (v) next[i] = v
                else next.splice(i, 1)
                setIds(next)
              }}
              placeholder={`اختيار ${i + 1}…`}
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {!hideComp && (
            <select
              className={selectCls}
              value={f.comp ?? ''}
              onChange={(e) => set({ comp: e.target.value || null })}
              aria-label="البطولة"
            >
              <option value="">كل البطولات</option>
              {filterOpts.comps.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          )}
          {!hideSeason && (
            <select
              className={selectCls}
              value={f.season ?? ''}
              onChange={(e) => set({ season: e.target.value || null })}
              aria-label="الموسم"
            >
              <option value="">كل المواسم</option>
              {filterOpts.seasons.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
          <input
            type="date"
            dir="ltr"
            aria-label="من تاريخ"
            className={selectCls}
            value={f.from ?? ''}
            onChange={(e) => set({ from: e.target.value || null })}
          />
          <input
            type="date"
            dir="ltr"
            aria-label="إلى تاريخ"
            className={selectCls}
            value={f.to ?? ''}
            onChange={(e) => set({ to: e.target.value || null })}
          />
        </div>
      </Card>
      {archive.isLoading ? (
        <Spinner label="جارٍ تحميل الأرشيف…" />
      ) : entities.length < 2 ? (
        <EmptyState title="اختر عنصرين على الأقل للمقارنة" />
      ) : (
        <CompareTable metrics={metrics} entities={entities} />
      )}
    </div>
  )
}

function CompareTable({
  metrics,
  entities,
}: {
  metrics: Metric[]
  entities: Entity[]
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-white">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-line">
            <th className="w-44 px-3 py-3" />
            {entities.map((e) => (
              <th key={e.id} className="px-3 py-3 text-center font-medium">
                {e.to ? (
                  <Link
                    to={e.to}
                    className="flex flex-col items-center gap-1 hover:text-brand-700"
                  >
                    {e.photo !== undefined && (
                      <Crest value={e.photo} name={e.label} size={40} />
                    )}
                    <span className="text-sm font-bold text-ink">
                      {e.label}
                    </span>
                  </Link>
                ) : (
                  <span className="text-sm font-bold text-ink">{e.label}</span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {metrics.map((m, i) => {
            const vals = entities.map((e) => e.values[i])
            const nums = vals.filter((v): v is number => v != null)
            const max = Math.max(0, ...nums)
            const best =
              !m.coverage && nums.length > 1
                ? m.low
                  ? Math.min(...nums)
                  : Math.max(...nums)
                : null
            const unique =
              best != null &&
              vals.filter((v) => v === best).length < vals.length
            return (
              <tr
                key={m.label}
                className={`border-t border-line ${m.coverage ? 'bg-ground/50' : ''}`}
              >
                <td className="px-3 py-2 text-ink">
                  {m.label}
                  {m.coverage && (
                    <span className="block text-[10px] text-ink-soft">
                      تغطية البيانات
                    </span>
                  )}
                </td>
                {vals.map((v, j) => (
                  <td key={entities[j].id} className="px-3 py-2">
                    <div className="flex flex-col items-center gap-1">
                      <span
                        className={`ltr-nums rounded-md px-2 py-0.5 ${unique && v === best ? 'bg-emerald-50 font-bold text-emerald-700' : 'text-ink'}`}
                      >
                        {fmt(v, m)}
                      </span>
                      {v != null && max > 0 && (
                        <span
                          className="h-1.5 w-full max-w-24 rounded-full bg-ground"
                          aria-hidden
                        >
                          <span
                            className={`block h-1.5 rounded-full ${m.coverage ? 'bg-zinc-400' : 'bg-brand-500'}`}
                            style={{ width: `${(v / max) * 100}%` }}
                          />
                        </span>
                      )}
                    </div>
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
