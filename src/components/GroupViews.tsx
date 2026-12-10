// Group table and results matrix (Phase 2 brief §2.6–§2.8), shared by the
// admin groups page and the public edition page.
import { Link } from 'react-router-dom'
import {
  TIEBREAKER_LABELS,
  DEFAULT_TIEBREAKERS,
  cellText,
  matrix,
  type GResult,
  type TableRow,
  type Tiebreaker,
} from '@/lib/groupTable'
import type { OfficialRow, TeamRef } from '@/lib/editionGroups'

const isBahraini = (t?: TeamRef) => t?.country_code === 'BH'

export function GroupTable({
  rows,
  teams,
  official,
  qualify,
  pointsDocumented,
  tiebreakers,
  supplementaryCount,
}: {
  rows: TableRow[]
  teams: Map<string, TeamRef>
  official: OfficialRow[]
  qualify: number | null
  pointsDocumented: boolean
  tiebreakers: Tiebreaker[] | null
  supplementaryCount: number
}) {
  const off = new Map(official.map((o) => [o.team_id, o]))
  const diff = (a: number, b: number | null | undefined) =>
    b != null && Number(b) !== a
  const anyDiff = rows.some((r) => {
    const o = off.get(r.team)
    return (
      o &&
      (diff(r.position, o.position) ||
        diff(r.p, o.played) ||
        diff(r.pts, o.points))
    )
  })
  return (
    <div className="flex flex-col gap-1.5">
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-xs">
          <thead className="bg-ground text-ink-soft">
            <tr>
              {[
                '#',
                'الفريق',
                'لعب',
                'فاز',
                'تعادل',
                'خسر',
                'له',
                'عليه',
                'الفارق',
                'النقاط',
              ].map((h) => (
                <th key={h} className="px-2 py-1.5 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const t = teams.get(r.team)
              const o = off.get(r.team)
              const q = qualify != null && r.position <= qualify
              return (
                <tr
                  key={r.team}
                  className={`border-t border-line ${isBahraini(t) ? 'bg-brand-50/60' : ''}`}
                >
                  <td className="px-2 py-1.5">
                    <span className="ltr-nums">{r.position}</span>
                    {r.tied && (
                      <span title="متساوٍ بعد كل المعايير الموثقة"> =</span>
                    )}
                    {q && (
                      <span className="text-emerald-700" title="متأهل">
                        {' '}
                        ▲
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-1.5 font-medium text-ink">
                    {t ? (
                      <Link
                        to={`/clubs/${t.id}`}
                        className="hover:text-brand-700"
                      >
                        {t.name_ar}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </td>
                  {[r.p, r.w, r.d, r.l, r.gf, r.ga, r.gf - r.ga].map((v, i) => (
                    <td key={i} className="px-2 py-1.5">
                      <span className="ltr-nums">{v}</span>
                    </td>
                  ))}
                  <td className="px-2 py-1.5 font-bold">
                    <span className="ltr-nums">{r.pts}</span>
                    {r.adj !== 0 && (
                      <span className="ltr-nums text-[10px] text-red-700">
                        {' '}
                        ({r.adj})
                      </span>
                    )}
                    {o && diff(r.pts, o.points) && (
                      <span className="block text-[10px] font-normal text-amber-700">
                        الرسمي: <span className="ltr-nums">{o.points}</span>
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-ink-soft">
        محسوب من النتائج الموثقة
        {supplementaryCount > 0 &&
          `، منها ${supplementaryCount} نتيجة تكميلية لا تُحتسب في إحصائيات الأرشيف البحريني`}
        .{' '}
        {pointsDocumented
          ? ''
          : 'نظام النقاط غير موثق لهذه النسخة (يُعرض 3-1-0). '}
        كسر التعادل:{' '}
        {(tiebreakers ?? DEFAULT_TIEBREAKERS)
          .map((t) => TIEBREAKER_LABELS[t])
          .join('، ')}
        {tiebreakers ? '' : ' (افتراضي — غير موثق لهذه النسخة)'}.
      </p>
      {anyDiff && (
        <div className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
          يختلف الجدول المحسوب عن الجدول الرسمي الموثق.
          {official
            .filter((o) => o.difference_note)
            .map((o) => (
              <span key={o.id} className="block">
                {teams.get(o.team_id)?.name_ar}: {o.difference_note}
              </span>
            ))}
        </div>
      )}
    </div>
  )
}

export function ResultsMatrix({
  teamIds,
  teams,
  results,
}: {
  teamIds: string[]
  teams: Map<string, TeamRef>
  results: GResult[]
}) {
  const m = matrix(results)
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="text-xs">
        <thead className="bg-ground text-ink-soft">
          <tr>
            <th className="px-2 py-1.5 text-start font-medium">
              المضيف ↓ / الضيف ←
            </th>
            {teamIds.map((t) => (
              <th key={t} className="px-2 py-1.5 font-medium">
                {teams.get(t)?.name_ar ?? '—'}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {teamIds.map((h) => (
            <tr key={h} className="border-t border-line">
              <th className="px-2 py-1.5 text-start font-medium text-ink">
                {teams.get(h)?.name_ar ?? '—'}
              </th>
              {teamIds.map((a) => {
                if (a === h)
                  return <td key={a} className="bg-ground/70" aria-label="—" />
                const list = m.get(`${h}|${a}`) ?? []
                return (
                  <td key={a} className="px-2 py-1.5 text-center">
                    {list.length === 0 ? (
                      <span className="text-ink-soft/60">·</span>
                    ) : (
                      list.map((r) => (
                        <span key={r.id} className="block">
                          {r.kind === 'archive' ? (
                            <Link
                              to={`/matches/${r.id}`}
                              className="ltr-nums font-medium text-brand-700 hover:underline"
                            >
                              {cellText(r)}
                            </Link>
                          ) : (
                            <span
                              className="ltr-nums text-ink"
                              title="نتيجة تكميلية"
                            >
                              {cellText(r)}
                              <sup className="text-ink-soft">*</sup>
                            </span>
                          )}
                        </span>
                      ))
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-2 py-1 text-[10px] text-ink-soft">
        النتيجة المرتبطة مباراة في الأرشيف · * نتيجة تكميلية · ؟ نتيجة غير
        معروفة
      </p>
    </div>
  )
}
