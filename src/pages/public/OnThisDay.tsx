// "On this day" (admin brief §11) with share cards: pick any day and month;
// defaults to today. Each item can be turned into an image card carrying the
// site's logo and the source of the information.
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useArchive } from '@/lib/archive'
import {
  KIND_LABEL,
  MONTHS,
  dayTitle,
  onThisDay,
  usePeopleDates,
  type DayItem,
} from '@/lib/onThisDay'
import { EmptyState, Spinner } from '@/components/ui'
import { ShareCardDialog } from '@/components/ShareCard'
import { Section } from '@/components/stats'

const pad = (n: number) => String(n).padStart(2, '0')
const todayMd = () => {
  const d = new Date()
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const shift = (md: string, by: number) => {
  const d = new Date(`2000-${md}T12:00:00`) // 2000 is a leap year: 29 Feb works
  d.setDate(d.getDate() + by)
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const ORDER: DayItem['kind'][] = [
  'title',
  'goal',
  'match',
  'debut',
  'firstGoal',
  'birth',
  'death',
]

export function OnThisDayPage() {
  const [params, setParams] = useSearchParams()
  const md = params.get('d') ?? todayMd()
  const archive = useArchive()
  const people = usePeopleDates()
  const items = useMemo(
    () =>
      archive.data && people.data
        ? onThisDay(archive.data, people.data, md)
        : null,
    [archive.data, people.data, md],
  )
  const [share, setShare] = useState<DayItem | null>(null)
  const [m, d] = md.split('-').map(Number)
  const go = (next: string) => setParams({ d: next }, { replace: true })
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">في مثل هذا اليوم</h1>
          <p className="text-xs text-ink-soft">
            كل ما وثقه الأرشيف في {dayTitle(md)} عبر السنين.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => go(shift(md, -1))}
            className="min-h-9 rounded-lg border border-line px-3 text-sm hover:border-brand-400"
            aria-label="اليوم السابق"
          >
            →
          </button>
          <select
            value={d}
            onChange={(e) => go(`${pad(m)}-${pad(Number(e.target.value))}`)}
            className="min-h-9 rounded-lg border border-line bg-white px-2 text-sm"
            aria-label="اليوم"
          >
            {Array.from({ length: 31 }, (_, i) => i + 1).map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
          <select
            value={m}
            onChange={(e) => go(`${pad(Number(e.target.value))}-${pad(d)}`)}
            className="min-h-9 rounded-lg border border-line bg-white px-2 text-sm"
            aria-label="الشهر"
          >
            {MONTHS.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => go(shift(md, 1))}
            className="min-h-9 rounded-lg border border-line px-3 text-sm hover:border-brand-400"
            aria-label="اليوم التالي"
          >
            ←
          </button>
          <button
            type="button"
            onClick={() => go(todayMd())}
            className="min-h-9 rounded-lg px-3 text-xs font-medium text-brand-700 hover:underline"
          >
            اليوم
          </button>
        </div>
      </div>
      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState
          title={`لا أحداث موثقة في ${dayTitle(md)} بعد`}
          hint="جرّب يومًا آخر."
        />
      ) : (
        ORDER.filter((k) => items.some((x) => x.kind === k)).map((k) => (
          <Section
            key={k}
            title={KIND_LABEL[k]}
            count={items.filter((x) => x.kind === k).length}
          >
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
              {items
                .filter((x) => x.kind === k)
                .map((x) => (
                  <li
                    key={x.key}
                    className="flex items-center gap-3 px-3 py-2 text-sm"
                  >
                    <span className="ltr-nums w-12 shrink-0 text-center font-extrabold text-brand-700">
                      {x.year}
                    </span>
                    <Link
                      to={x.to}
                      className="min-w-0 flex-1 text-ink hover:text-brand-700"
                    >
                      {x.text}
                    </Link>
                    <button
                      type="button"
                      onClick={() => setShare(x)}
                      className="shrink-0 rounded-md px-2 py-1 text-xs text-ink-soft hover:bg-ground hover:text-brand-700"
                      aria-label="بطاقة مشاركة"
                    >
                      مشاركة
                    </button>
                  </li>
                ))}
            </ul>
          </Section>
        ))
      )}
      {share && (
        <ShareCardDialog
          content={{
            kicker: 'في مثل هذا اليوم',
            title: `${dayTitle(md)} ${share.year}`,
            text: share.text,
            path: share.to,
            shareText: share.text,
            filename: 'bfa-on-this-day.png',
          }}
          onClose={() => setShare(null)}
        />
      )}
    </div>
  )
}
