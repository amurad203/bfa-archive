// Archive completeness (admin brief §26): every data type measured on its own,
// for the whole site, by competition / season / club, and per match.
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useArchive } from '@/lib/archive'
import { useAuth } from '@/lib/auth'
import { fetchAll } from '@/lib/stats'
import {
  TYPES,
  groupSummaries,
  matchLevels,
  summarise,
  type Summary,
  type TypeId,
} from '@/lib/completeness'
import { Card, EmptyState, Spinner } from '@/components/ui'
import { Section } from '@/components/stats'

const pctOf = (c: { done: number; expected: number }) =>
  c.expected ? Math.round((c.done / c.expected) * 100) : null
const tone = (p: number | null) =>
  p == null
    ? 'bg-ground text-ink-soft'
    : p >= 90
      ? 'bg-emerald-50 text-emerald-800'
      : p >= 50
        ? 'bg-amber-50 text-amber-800'
        : 'bg-red-50 text-red-700'

export function CompletenessPage() {
  const { isEditor } = useAuth()
  const archive = useArchive()
  const sources = useQuery({
    queryKey: ['match-sources-set'],
    queryFn: async () => {
      const rows = await fetchAll<{ entity_id: string }>(() =>
        supabase
          .from('source_links')
          .select('entity_id')
          .eq('entity_type', 'match'),
      ).catch(() => [])
      return new Set(rows.map((r) => r.entity_id))
    },
  })
  const [params, setParams] = useSearchParams()
  const by =
    (params.get('by') as 'competition' | 'season' | 'club' | 'round') ||
    'competition'
  const [missing, setMissing] = useState<TypeId | ''>('')
  const levels = useMemo(
    () =>
      archive.data && sources.data
        ? matchLevels(archive.data, sources.data)
        : null,
    [archive.data, sources.data],
  )
  const overall = useMemo(
    () =>
      archive.data && levels
        ? summarise(archive.data.matches, levels, 'all', 'الأرشيف كله')
        : null,
    [archive.data, levels],
  )
  const groups = useMemo(
    () =>
      archive.data && levels ? groupSummaries(archive.data, levels, by) : [],
    [archive.data, levels, by],
  )
  if (!overall || !levels || !archive.data)
    return <Spinner label="جارٍ قياس اكتمال الأرشيف…" />
  const missingList = missing
    ? archive.data.matches
        .filter((m) => levels.get(m.id)?.[missing] === 0)
        .sort((x, y) => y.match_date.localeCompare(x.match_date))
    : []
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-bold text-ink">اكتمال الأرشيف</h1>
        <p className="text-xs leading-relaxed text-ink-soft">
          كل نوع من البيانات يُقاس مستقلًا: عدد المباريات التي توفرت فيها
          المعلومة مقارنة بالمباريات التي يُفترض توفرها فيها. الإحصائيات في
          الموقع مبنية على ما هو موثق فقط، ولا تمثل سجلًا تاريخيًا مكتملًا حيث
          تكون النسب منخفضة.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {TYPES.map((t) => {
          const c = overall.cells[t.id]
          const p = pctOf(c)
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setMissing(missing === t.id ? '' : t.id)}
              aria-pressed={missing === t.id}
              className={`flex flex-col gap-1 rounded-xl border p-3 text-start ${missing === t.id ? 'border-brand-500 ring-2 ring-brand-100' : 'border-line'} bg-white`}
            >
              <span className="text-xs text-ink-soft">{t.label}</span>
              <span className="ltr-nums text-xl font-extrabold text-ink">
                {p == null ? '—' : `${p}%`}
              </span>
              <span className="h-1.5 rounded-full bg-ground">
                <span
                  className="block h-1.5 rounded-full bg-brand-600"
                  style={{ width: `${p ?? 0}%` }}
                />
              </span>
              <span className="text-[10px] text-ink-soft">
                <span className="ltr-nums">{c.done}</span> من{' '}
                <span className="ltr-nums">{c.expected}</span>
                {c.partial > 0 && (
                  <>
                    {' '}
                    · جزئي <span className="ltr-nums">{c.partial}</span>
                  </>
                )}
              </span>
            </button>
          )
        })}
      </div>
      {missing && (
        <Section
          title={`مباريات تنقصها: ${TYPES.find((t) => t.id === missing)?.label}`}
          count={missingList.length}
        >
          {missingList.length === 0 ? (
            <EmptyState title="لا مباريات ناقصة" />
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
              {missingList.slice(0, 200).map((m) => (
                <li key={m.id} className="flex items-center">
                  <Link
                    to={`/matches/${m.id}`}
                    className="flex flex-1 items-center gap-3 px-3 py-2 text-sm hover:bg-ground"
                  >
                    <span className="ltr-nums text-xs text-ink-soft">
                      {m.match_date}
                    </span>
                    <span className="text-ink">
                      {m.home?.name_ar} × {m.away?.name_ar}
                    </span>
                    <span className="text-xs text-ink-soft">
                      {m.cs?.competition?.name_ar ?? 'ودية'}
                      {m.stage ? ` · ${m.stage}` : ''}
                    </span>
                  </Link>
                  {isEditor && (
                    <Link
                      to={`/admin/matches/${m.id}/edit`}
                      className="shrink-0 px-3 text-xs font-medium text-brand-700 hover:underline"
                    >
                      استكمال ←
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
      <Section
        title="حسب"
        action={
          <div className="flex gap-1">
            {(
              [
                ['competition', 'البطولة'],
                ['season', 'الموسم'],
                ['club', 'الفريق'],
                ['round', 'الجولة'],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                onClick={() => setParams({ by: k }, { replace: true })}
                aria-pressed={by === k}
                className={`min-h-8 rounded-md px-3 text-xs ${by === k ? 'bg-brand-600 text-white' : 'bg-ground text-ink-soft'}`}
              >
                {l}
              </button>
            ))}
          </div>
        }
      >
        <GroupTable rows={groups} />
      </Section>
      <Card className="!p-3 text-[11px] text-ink-soft">
        ✓ موثق · ◐ جزئي · — غير مطلوب. الإنذارات والتبديلات «موثقة» حين تُحدد
        حالتها مكتملة أو «لا توجد أحداث (مؤكد)» في المباراة، و«جزئية» حين تُسجل
        أحداث دون تأكيد اكتمالها. طريقة الحسم مطلوبة فقط في المباريات التي
        احتاجت أكثر من الوقت الأصلي. لكل مباراة: صفحة المباراة تعرض حالة كل نوع.
      </Card>
    </div>
  )
}

function GroupTable({ rows }: { rows: Summary[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-white">
      <table className="w-full min-w-[900px] text-xs">
        <thead className="sticky top-0 bg-ground/90">
          <tr className="text-ink-soft">
            <th className="px-2 py-2 text-start font-medium">العنصر</th>
            <th className="px-2 py-2 font-medium">مباريات</th>
            {TYPES.map((t) => (
              <th key={t.id} className="px-2 py-2 font-medium">
                {t.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-line">
              <td className="px-2 py-1.5 text-start">
                {r.to ? (
                  <Link to={r.to} className="text-ink hover:text-brand-700">
                    {r.label}
                  </Link>
                ) : (
                  <span className="ltr-nums text-ink">{r.label}</span>
                )}
              </td>
              <td className="px-2 py-1.5 text-center">
                <span className="ltr-nums">{r.matches}</span>
              </td>
              {TYPES.map((t) => {
                const p = pctOf(r.cells[t.id])
                return (
                  <td key={t.id} className="px-1 py-1.5 text-center">
                    <span
                      className={`ltr-nums inline-block min-w-11 rounded px-1 py-0.5 ${tone(p)}`}
                      title={`${r.cells[t.id].done} من ${r.cells[t.id].expected}`}
                    >
                      {p == null ? '—' : `${p}%`}
                    </span>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
