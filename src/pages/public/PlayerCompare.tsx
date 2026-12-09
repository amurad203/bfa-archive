// Player comparison (admin brief §2): up to four players side by side —
// career span, matches, goals, rates, titles — from documented matches only.
import { useMemo, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQueries, useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { usePlayers } from '@/lib/refData'
import { Combobox } from '@/components/Combobox'
import { Crest } from '@/components/Crest'
import { Card, EmptyState, Spinner } from '@/components/ui'
import { byDateAsc, pct, recordOf } from '@/lib/stats'
import { loadPlayerCareer, type PlayerCareer } from '@/lib/playerCareer'
import { career, isNational } from '@/lib/playerInsights'

const MAX = 4

interface Metric {
  label: string
  /** Numeric value used to pick the best; null = not available. */
  value: (c: PlayerCareer) => number | null
  show?: (c: PlayerCareer, v: number | null) => ReactNode
  /** Lower is better (e.g. minutes per goal). */
  low?: boolean
  note?: string
}

const sum = (
  c: PlayerCareer,
  f: (e: PlayerCareer['entries'][number]) => number,
) => c.entries.reduce((n, e) => n + f(e), 0)
const goals = (c: PlayerCareer) => sum(c, (e) => e.goals.length)
const timed = (c: PlayerCareer) =>
  c.entries.filter((e) => e.app?.minutes_played != null)
const minutes = (c: PlayerCareer) =>
  timed(c).reduce((n, e) => n + e.app!.minutes_played!, 0)
const rec = (c: PlayerCareer) => {
  const team = new Map(c.entries.map((e) => [e.match.id, e.teamId]))
  return recordOf(
    c.entries.map((e) => e.match),
    (m) => team.get(m.id) ?? null,
  )
}
const fix2 = (n: number | null) =>
  n == null ? '—' : String(Math.round(n * 100) / 100)

const METRICS: { group: string; rows: Metric[] }[] = [
  {
    group: 'المشاركات',
    rows: [
      { label: 'المباريات', value: (c) => c.entries.length },
      {
        label: 'أساسي',
        value: (c) => c.entries.filter((e) => e.app?.is_starter).length,
      },
      {
        label: 'دخل بديلًا',
        value: (c) =>
          c.entries.filter((e) => e.app && !e.app.is_starter).length,
      },
      {
        label: 'مشاركات دون تشكيلة',
        value: (c) => c.entries.filter((e) => !e.app).length,
        note: 'ثبتت من حدث موثق',
      },
      {
        label: 'الدقائق الموثقة',
        value: (c) => (timed(c).length ? minutes(c) : null),
        show: (c, v) =>
          v == null ? '—' : `${v.toLocaleString('en')} (${timed(c).length} م)`,
      },
      {
        label: 'المباريات الدولية',
        value: (c) => c.entries.filter(isNational).length,
      },
      {
        label: 'قائد الفريق',
        value: (c) => c.entries.filter((e) => e.app?.is_captain).length,
      },
    ],
  },
  {
    group: 'الأهداف',
    rows: [
      { label: 'الأهداف', value: goals },
      {
        label: 'معدل الأهداف للمباراة',
        value: (c) => (c.entries.length ? goals(c) / c.entries.length : null),
        show: (_c, v) => fix2(v),
      },
      {
        label: 'دقيقة لكل هدف',
        value: (c) => {
          // Only over matches whose minutes are known, never assumed.
          const t = timed(c)
          const g = t.reduce((n, e) => n + e.goals.length, 0)
          return g ? minutes(c) / g : null
        },
        show: (_c, v) => (v == null ? '—' : String(Math.round(v))),
        low: true,
        note: 'في المباريات معروفة الدقائق',
      },
      {
        label: 'من ضربات جزاء',
        value: (c) => sum(c, (e) => e.goals.filter((g) => g.is_penalty).length),
      },
      {
        label: 'جزاء مهدرة',
        value: (c) => sum(c, (e) => e.missedPens),
        low: true,
      },
      { label: 'تمريرات حاسمة', value: (c) => sum(c, (e) => e.assists) },
      {
        label: 'الأهداف الدولية',
        value: (c) => sum(c, (e) => (isNational(e) ? e.goals.length : 0)),
      },
      {
        label: 'هاتريك',
        value: (c) => c.entries.filter((e) => e.goals.length >= 3).length,
      },
      {
        label: 'أهداف ذهبية / فضية',
        value: (c) => sum(c, (e) => e.goals.filter((g) => g.decisive).length),
      },
    ],
  },
  {
    group: 'النتائج والانضباط',
    rows: [
      { label: 'فوز', value: (c) => rec(c).w },
      { label: 'تعادل', value: (c) => rec(c).d },
      { label: 'خسارة', value: (c) => rec(c).l, low: true },
      {
        label: 'نسبة الفوز',
        value: (c) => (rec(c).played ? rec(c).w / rec(c).played : null),
        show: (c) => `${pct(rec(c).w, rec(c).played)}%`,
      },
      {
        label: 'إنذارات',
        value: (c) => c.cards.filter((x) => x.card_type !== 'red').length,
        low: true,
      },
      {
        label: 'طرد',
        value: (c) => c.cards.filter((x) => x.card_type !== 'yellow').length,
        low: true,
      },
    ],
  },
  {
    group: 'المسيرة',
    rows: [
      {
        label: 'البطولات',
        value: (c) =>
          career(c.entries).titles.filter((t) => !t.runnerUp).length,
      },
      {
        label: 'الأندية',
        value: (c) =>
          new Set(career(c.entries).clubStints.map((s) => s.teamId)).size,
      },
      {
        label: 'أول مباراة موثقة',
        value: () => null,
        show: (c) =>
          [...c.entries].sort((a, b) => byDateAsc(a.match, b.match))[0]?.match
            .match_date ?? '—',
      },
      {
        label: 'آخر مباراة موثقة',
        value: () => null,
        show: (c) =>
          [...c.entries].sort((a, b) => byDateAsc(b.match, a.match))[0]?.match
            .match_date ?? '—',
      },
    ],
  },
]

export function PlayerCompare() {
  const [params, setParams] = useSearchParams()
  const ids = useMemo(
    () => (params.get('ids') ?? '').split(',').filter(Boolean).slice(0, MAX),
    [params],
  )
  const players = usePlayers()
  const options = useMemo(
    () =>
      (players.data ?? []).map((p: any) => ({ id: p.id, label: p.name_ar })),
    [players.data],
  )
  const setIds = (next: string[]) => {
    const p = new URLSearchParams(params)
    if (next.length) p.set('ids', next.join(','))
    else p.delete('ids')
    setParams(p, { replace: true })
  }
  const info = useQuery({
    queryKey: ['compare-players', ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from('players')
        .select(
          'id, name_ar, photo_url, position, country:nationality_country_code(name_ar, flag_emoji)',
        )
        .in('id', ids)
      return new Map(((data ?? []) as any[]).map((p) => [p.id, p]))
    },
  })
  const careers = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['player-career', id],
      queryFn: () => loadPlayerCareer(id),
    })),
  })
  const loading = careers.some((q) => q.isLoading) || info.isLoading
  const data = careers.map((q) => q.data ?? null)

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-bold text-ink">مقارنة اللاعبين</h1>
      <Card className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[...ids, ...(ids.length < MAX ? [''] : [])].map((id, i) => (
            <Combobox
              key={`${i}-${id}`}
              options={options.filter(
                (o) => o.id === id || !ids.includes(o.id),
              )}
              value={id || null}
              onChange={(v) => {
                const next = [...ids]
                if (v) next[i] = v
                else next.splice(i, 1)
                setIds(next.filter(Boolean))
              }}
              placeholder={`اللاعب ${i + 1}…`}
            />
          ))}
        </div>
        <p className="text-[11px] text-ink-soft">
          حتى أربعة لاعبين. الأرقام من المباريات الموثقة فقط، والأفضل في كل صف
          بلون مميز.
        </p>
      </Card>

      {ids.length < 2 ? (
        <EmptyState title="اختر لاعبين اثنين على الأقل للمقارنة" />
      ) : loading ? (
        <Spinner label="جارٍ تحميل المسيرات…" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-white">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="border-b border-line">
                <th className="w-40 px-3 py-3" />
                {ids.map((id) => {
                  const p = info.data?.get(id)
                  return (
                    <th key={id} className="px-3 py-3 text-center font-medium">
                      <Link
                        to={`/players/${id}`}
                        className="flex flex-col items-center gap-1 hover:text-brand-700"
                      >
                        <Crest
                          value={p?.photo_url}
                          name={p?.name_ar}
                          size={44}
                        />
                        <span className="text-sm font-bold text-ink">
                          {p?.name_ar ?? '—'}
                        </span>
                        {p?.country && (
                          <span className="text-[11px] text-ink-soft">
                            {p.country.flag_emoji} {p.country.name_ar}
                          </span>
                        )}
                      </Link>
                    </th>
                  )
                })}
              </tr>
            </thead>
            {METRICS.map((g) => (
              <tbody key={g.group}>
                <tr>
                  <td
                    colSpan={ids.length + 1}
                    className="bg-ground/70 px-3 py-1.5 text-xs font-bold text-ink-soft"
                  >
                    {g.group}
                  </td>
                </tr>
                {g.rows.map((r) => {
                  const vals = data.map((c) => (c ? r.value(c) : null))
                  const nums = vals.filter((v): v is number => v != null)
                  const best =
                    nums.length > 1
                      ? r.low
                        ? Math.min(...nums)
                        : Math.max(...nums)
                      : null
                  const unique =
                    best != null &&
                    vals.filter((v) => v === best).length < vals.length
                  return (
                    <tr key={r.label} className="border-t border-line">
                      <td className="px-3 py-2 text-ink">
                        {r.label}
                        {r.note && (
                          <span className="block text-[10px] text-ink-soft">
                            {r.note}
                          </span>
                        )}
                      </td>
                      {data.map((c, i) => (
                        <td key={ids[i]} className="px-3 py-2 text-center">
                          <span
                            className={`ltr-nums inline-block rounded-md px-2 py-0.5 ${
                              unique && vals[i] === best
                                ? 'bg-emerald-50 font-bold text-emerald-700'
                                : 'text-ink'
                            }`}
                          >
                            {c
                              ? r.show
                                ? r.show(c, vals[i])
                                : (vals[i] ?? '—')
                              : '—'}
                          </span>
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </div>
  )
}
