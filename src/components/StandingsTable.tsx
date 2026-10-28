import { Link } from 'react-router-dom'
import { Crest } from './Crest'
import { signed } from '@/lib/stats'
import type { StandingRow } from '@/lib/teamData'

/**
 * League / group table. Numbers sit in LTR-isolated spans inside the cells
 * (never `ltr-nums` on the <td> itself — it's inline-block and breaks tables).
 */
export function StandingsTable({
  title,
  rows,
  highlight,
  compact,
}: {
  title?: string
  rows: StandingRow[]
  highlight?: string
  compact?: boolean
}) {
  const N = ({ v, cls = '' }: { v: number | string; cls?: string }) => (
    <td className={`px-1.5 py-2 text-center tabular-nums ${cls}`}>
      <span className="ltr-nums">{v}</span>
    </td>
  )
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white">
      {title && (
        <div className="border-b border-line bg-ground/60 px-4 py-2.5 text-sm font-bold text-ink">
          {title}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] text-ink-soft">
              <th className="w-8 px-2 py-2 text-center font-medium">#</th>
              <th className="px-3 py-2 text-start font-medium">الفريق</th>
              <th className="px-1.5 py-2 text-center font-medium">لعب</th>
              <th className="px-1.5 py-2 text-center font-medium">ف</th>
              <th className="px-1.5 py-2 text-center font-medium">ت</th>
              <th className="px-1.5 py-2 text-center font-medium">خ</th>
              {!compact && (
                <>
                  <th className="px-1.5 py-2 text-center font-medium">له</th>
                  <th className="px-1.5 py-2 text-center font-medium">عليه</th>
                </>
              )}
              <th className="px-1.5 py-2 text-center font-medium">±</th>
              <th className="px-2 py-2 text-center font-bold text-brand-700">
                نقاط
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr
                key={r.teamId}
                className={`border-t border-line ${
                  r.teamId === highlight ? 'bg-brand-50/70 font-bold' : ''
                }`}
              >
                <N v={i + 1} cls="text-ink-soft" />
                <td className="px-3 py-2">
                  <Link
                    to={`/clubs/${r.teamId}`}
                    className="flex items-center gap-2 text-ink hover:text-brand-700"
                  >
                    <Crest value={r.logo} name={r.name} size={20} />
                    <span className="truncate">{r.name}</span>
                    {r.adj !== 0 && (
                      <span
                        className="shrink-0 text-[10px] text-red-600"
                        title="تعديل في النقاط"
                      >
                        (<span className="ltr-nums">{signed(r.adj)}</span>)
                      </span>
                    )}
                  </Link>
                </td>
                <N v={r.p} />
                <N v={r.w} />
                <N v={r.d} />
                <N v={r.l} />
                {!compact && (
                  <>
                    <N v={r.gf} />
                    <N v={r.ga} />
                  </>
                )}
                <N v={signed(r.gf - r.ga)} />
                <N v={r.pts} cls="font-bold text-brand-600" />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-4 py-1.5 text-[10px] text-ink-soft">
        محسوب من المباريات المسجّلة في الأرشيف (3 نقاط للفوز).
      </p>
    </div>
  )
}
