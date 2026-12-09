// Coach comparison and coach-vs-coach head-to-head (admin brief §3).
import { useMemo, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQueries, useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useCoaches } from '@/lib/refData'
import { Combobox } from '@/components/Combobox'
import { Crest } from '@/components/Crest'
import { Card, EmptyState, Spinner } from '@/components/ui'
import { MatchList, Section } from '@/components/stats'
import { byDateAsc, byDateDesc, isPlayed, pct, recordOf } from '@/lib/stats'
import { coachFacts, loadCoachCareer } from '@/lib/coachInsights'

const MAX = 4
type Career = Awaited<ReturnType<typeof loadCoachCareer>>

interface Metric {
  label: string
  value: (c: Career) => number | null
  show?: (c: Career, v: number | null) => ReactNode
  low?: boolean
}
const rec = (c: Career) => recordOf(c.matches, c.teamOf)
const facts = (c: Career) =>
  coachFacts(c.id, c.matches, c.teamOf, c.teamMatches)
const per = (n: number, d: number) =>
  d ? Math.round((n / d) * 100) / 100 : null

const METRICS: Metric[] = [
  { label: 'المباريات', value: (c) => c.matches.filter(isPlayed).length },
  { label: 'فوز', value: (c) => rec(c).w },
  { label: 'تعادل', value: (c) => rec(c).d },
  { label: 'خسارة', value: (c) => rec(c).l, low: true },
  {
    label: 'نسبة الفوز',
    value: (c) => (rec(c).played ? rec(c).w / rec(c).played : null),
    show: (c) => `${pct(rec(c).w, rec(c).played)}%`,
  },
  { label: 'أهداف له / مباراة', value: (c) => per(rec(c).gf, rec(c).played) },
  {
    label: 'أهداف عليه / مباراة',
    value: (c) => per(rec(c).ga, rec(c).played),
    low: true,
  },
  {
    label: 'البطولات',
    value: (c) => facts(c).titles.filter((t) => !t.runnerUp).length,
  },
  { label: 'النهائيات', value: (c) => facts(c).finals.length },
  { label: 'أطول سلسلة انتصارات', value: (c) => facts(c).winRun?.len ?? 0 },
  {
    label: 'أطول سلسلة دون خسارة',
    value: (c) => facts(c).unbeatenRun?.len ?? 0,
  },
  { label: 'الفرق التي دربها', value: (c) => c.teamMatches.length },
  {
    label: 'أول مباراة',
    value: () => null,
    show: (c) => [...c.matches].sort(byDateAsc)[0]?.match_date ?? '—',
  },
  {
    label: 'آخر مباراة',
    value: () => null,
    show: (c) => [...c.matches].sort(byDateDesc)[0]?.match_date ?? '—',
  },
]

export function CoachCompare() {
  const [params, setParams] = useSearchParams()
  const ids = useMemo(
    () => (params.get('ids') ?? '').split(',').filter(Boolean).slice(0, MAX),
    [params],
  )
  const coaches = useCoaches()
  const options = useMemo(
    () =>
      (coaches.data ?? []).map((c: any) => ({ id: c.id, label: c.name_ar })),
    [coaches.data],
  )
  const setIds = (next: string[]) => {
    const p = new URLSearchParams(params)
    if (next.length) p.set('ids', next.join(','))
    else p.delete('ids')
    setParams(p, { replace: true })
  }
  const info = useQuery({
    queryKey: ['compare-coaches', ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from('coaches')
        .select(
          'id, name_ar, photo_url, country:nationality_country_code(name_ar, flag_emoji)',
        )
        .in('id', ids)
      return new Map(((data ?? []) as any[]).map((c) => [c.id, c]))
    },
  })
  const careers = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['coach-career', id],
      queryFn: () => loadCoachCareer(id),
    })),
  })
  const loading = careers.some((q) => q.isLoading) || info.isLoading
  const data = careers.map((q) => q.data ?? null)
  // Direct meetings between the first two coaches.
  const duel = useMemo(() => {
    const [a, b] = data
    if (!a || !b) return null
    const list = a.matches
      .filter(
        (m) =>
          (m.home_coach_id === a.id && m.away_coach_id === b.id) ||
          (m.home_coach_id === b.id && m.away_coach_id === a.id),
      )
      .sort(byDateDesc)
    return { list, rec: recordOf(list, a.teamOf) }
  }, [data])
  const name = (id: string) => info.data?.get(id)?.name_ar ?? '—'

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-bold text-ink">مقارنة المدربين</h1>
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
              placeholder={`المدرب ${i + 1}…`}
            />
          ))}
        </div>
        <p className="text-[11px] text-ink-soft">
          حتى أربعة مدربين. تظهر المواجهات المباشرة بين أول مدربين.
        </p>
      </Card>

      {ids.length < 2 ? (
        <EmptyState title="اختر مدربين اثنين على الأقل للمقارنة" />
      ) : loading ? (
        <Spinner label="جارٍ تحميل المسيرات…" />
      ) : (
        <>
          {duel && (
            <Section
              title={`المواجهات المباشرة: ${name(ids[0])} × ${name(ids[1])}`}
              count={duel.list.length}
            >
              {duel.list.length === 0 ? (
                <p className="text-sm text-ink-soft">
                  لم يتواجها في أي مباراة موثقة.
                </p>
              ) : (
                <>
                  <Card className="grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="ltr-nums text-2xl font-extrabold text-brand-700">
                        {duel.rec.w}
                      </p>
                      <p className="text-xs text-ink-soft">
                        فوز {name(ids[0])}
                      </p>
                    </div>
                    <div>
                      <p className="ltr-nums text-2xl font-extrabold text-ink-soft">
                        {duel.rec.d}
                      </p>
                      <p className="text-xs text-ink-soft">تعادل</p>
                    </div>
                    <div>
                      <p className="ltr-nums text-2xl font-extrabold text-slate-700">
                        {duel.rec.l}
                      </p>
                      <p className="text-xs text-ink-soft">
                        فوز {name(ids[1])}
                      </p>
                    </div>
                  </Card>
                  <MatchList
                    matches={duel.list}
                    perspective={data[0]!.teamOf}
                  />
                </>
              )}
            </Section>
          )}
          <div className="overflow-x-auto rounded-xl border border-line bg-white">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th className="w-40 px-3 py-3" />
                  {ids.map((id) => {
                    const c = info.data?.get(id)
                    return (
                      <th
                        key={id}
                        className="px-3 py-3 text-center font-medium"
                      >
                        <Link
                          to={`/coaches/${id}`}
                          className="flex flex-col items-center gap-1 hover:text-brand-700"
                        >
                          <Crest
                            value={c?.photo_url}
                            name={c?.name_ar}
                            size={44}
                          />
                          <span className="text-sm font-bold text-ink">
                            {c?.name_ar ?? '—'}
                          </span>
                          {c?.country && (
                            <span className="text-[11px] text-ink-soft">
                              {c.country.flag_emoji} {c.country.name_ar}
                            </span>
                          )}
                        </Link>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {METRICS.map((r) => {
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
                      <td className="px-3 py-2 text-ink">{r.label}</td>
                      {data.map((c, i) => (
                        <td key={ids[i]} className="px-3 py-2 text-center">
                          <span
                            className={`ltr-nums inline-block rounded-md px-2 py-0.5 ${unique && vals[i] === best ? 'bg-emerald-50 font-bold text-emerald-700' : 'text-ink'}`}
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
            </table>
          </div>
        </>
      )}
    </div>
  )
}
