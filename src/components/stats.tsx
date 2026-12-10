// Shared building blocks for profile / records pages.
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Crest } from './Crest'
import { Score } from './Score'
import { EmptyState } from './ui'
import {
  competitionLabel,
  pct,
  recordOf,
  resultFor,
  signed,
  type MatchRow,
  type Result,
  type TeamRecord,
} from '@/lib/stats'

/** A KPI tile. Clickable tiles act as filters for a drill-down list. */
export function StatTile({
  label,
  value,
  sub,
  active,
  onClick,
  tone,
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  active?: boolean
  onClick?: () => void
  tone?: 'brand' | 'good' | 'bad' | 'warn'
}) {
  const toneCls = {
    brand: 'text-brand-600',
    good: 'text-emerald-600',
    bad: 'text-red-600',
    warn: 'text-amber-600',
  }[tone ?? 'brand']
  const cls = `flex min-h-20 flex-col items-center justify-center rounded-xl border p-3 text-center transition-colors ${
    active
      ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-100'
      : 'border-line bg-white'
  } ${onClick ? 'cursor-pointer hover:border-brand-400' : ''}`
  const body = (
    <>
      <span
        className={`ltr-nums text-xl font-extrabold ${tone ? toneCls : 'text-ink'}`}
      >
        {value}
      </span>
      <span className="mt-0.5 text-[11px] leading-tight text-ink-soft">
        {label}
      </span>
      {sub && (
        <span className="ltr-nums mt-0.5 text-[10px] text-ink-soft">{sub}</span>
      )}
    </>
  )
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cls}
    >
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

export function TileGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
      {children}
    </div>
  )
}

/** Win / draw / loss stacked bar with percentages and goal totals. */
export function RecordBar({ r }: { r: TeamRecord }) {
  if (r.played === 0)
    return <p className="text-sm text-ink-soft">لا مباريات بنتيجة مسجّلة.</p>
  const parts = [
    { key: 'w', n: r.w, label: 'فوز', cls: 'bg-emerald-500' },
    { key: 'd', n: r.d, label: 'تعادل', cls: 'bg-zinc-400' },
    { key: 'l', n: r.l, label: 'خسارة', cls: 'bg-red-500' },
  ]
  return (
    <div className="flex flex-col gap-3">
      <div className="flex h-3 overflow-hidden rounded-full bg-ground">
        {parts.map(
          (p) =>
            p.n > 0 && (
              <span
                key={p.key}
                className={p.cls}
                style={{ width: `${(p.n / r.played) * 100}%` }}
              />
            ),
        )}
      </div>
      <div className="grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-6">
        {parts.map((p) => (
          <div key={p.key}>
            <p className="ltr-nums text-lg font-extrabold text-ink">{p.n}</p>
            <p className="text-ink-soft">
              {p.label}{' '}
              <span className="ltr-nums">({pct(p.n, r.played)}%)</span>
            </p>
          </div>
        ))}
        <div>
          <p className="ltr-nums text-lg font-extrabold text-ink">{r.gf}</p>
          <p className="text-ink-soft">له</p>
        </div>
        <div>
          <p className="ltr-nums text-lg font-extrabold text-ink">{r.ga}</p>
          <p className="text-ink-soft">عليه</p>
        </div>
        <div>
          <p
            className={`ltr-nums text-lg font-extrabold ${
              r.gf - r.ga > 0
                ? 'text-emerald-600'
                : r.gf - r.ga < 0
                  ? 'text-red-600'
                  : 'text-ink'
            }`}
          >
            {signed(r.gf - r.ga)}
          </p>
          <p className="text-ink-soft">الفارق</p>
        </div>
      </div>
    </div>
  )
}

export function ResultChip({ r }: { r: Result | null }) {
  if (!r) return <span className="w-6" />
  const map = {
    W: ['ف', 'bg-emerald-100 text-emerald-700', 'فوز'],
    D: ['ت', 'bg-zinc-100 text-zinc-600', 'تعادل'],
    L: ['خ', 'bg-red-100 text-red-700', 'خسارة'],
  } as const
  const [t, cls, title] = map[r]
  return (
    <span
      title={title}
      className={`flex size-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold ${cls}`}
    >
      {t}
    </span>
  )
}

/**
 * Match list. `perspective` (team id per match) adds a W/D/L chip and bolds
 * that team; `extra` renders a trailing cell (minutes, role, minute…).
 */
export function MatchList({
  matches,
  perspective,
  extra,
  empty = 'لا مباريات',
  numbered,
}: {
  matches: MatchRow[]
  perspective?: (m: MatchRow) => string | null
  extra?: (m: MatchRow) => ReactNode
  empty?: string
  numbered?: boolean
}) {
  if (matches.length === 0) return <EmptyState title={empty} />
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
      {matches.map((m, i) => {
        const team = perspective?.(m) ?? null
        const played = m.status === 'played'
        return (
          <li key={`${m.id}-${i}`}>
            <Link
              to={`/matches/${m.id}`}
              className="flex min-h-14 items-center gap-3 px-3 py-2 text-sm hover:bg-ground sm:px-4"
            >
              {numbered && (
                <span className="ltr-nums w-6 shrink-0 text-center text-xs text-ink-soft">
                  {i + 1}
                </span>
              )}
              {perspective && (
                <ResultChip r={team ? resultFor(m, team) : null} />
              )}
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center justify-center gap-2 text-ink">
                  <span className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
                    <span
                      className={`truncate ${team === m.home_team_id ? 'font-bold' : ''}`}
                    >
                      {m.home?.name_ar ?? '—'}
                    </span>
                    <Crest
                      value={m.home?.logo_url}
                      name={m.home?.name_ar}
                      size={20}
                    />
                  </span>
                  {played ? (
                    <Score
                      home={m.home_score}
                      away={m.away_score}
                      className="shrink-0 rounded-md bg-brand-50 px-2 py-0.5 font-bold text-brand-700"
                    />
                  ) : (
                    <span className="shrink-0 text-xs text-ink-soft">ضد</span>
                  )}
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <Crest
                      value={m.away?.logo_url}
                      name={m.away?.name_ar}
                      size={20}
                    />
                    <span
                      className={`truncate ${team === m.away_team_id ? 'font-bold' : ''}`}
                    >
                      {m.away?.name_ar ?? '—'}
                    </span>
                  </span>
                </span>
                <span className="flex items-center justify-center gap-2 text-[11px] text-ink-soft">
                  <span className="ltr-nums">{m.match_date}</span>
                  <span>·</span>
                  <span className="truncate">{competitionLabel(m)}</span>
                  {m.home_pens != null && m.away_pens != null && (
                    <>
                      <span>·</span>
                      <span>
                        ترجيح <Score home={m.home_pens} away={m.away_pens} />
                      </span>
                    </>
                  )}
                </span>
              </span>
              {extra && (
                <span className="shrink-0 text-end text-[11px] text-ink-soft">
                  {extra(m)}
                </span>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

/** Card with a title row and optional count / action. */
export function Section({
  title,
  count,
  action,
  children,
}: {
  title: string
  count?: number
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 className="font-bold text-ink">{title}</h2>
        {count != null && (
          <span className="ltr-nums rounded-full bg-ground px-2 py-0.5 text-[11px] text-ink-soft">
            {count}
          </span>
        )}
        <span className="h-px flex-1 bg-line" />
        {action}
      </div>
      {children}
    </section>
  )
}

function isNumeric(c: ReactNode): boolean {
  return (
    typeof c === 'number' ||
    (typeof c === 'string' && /^[+-]?[\d.,%]+$/.test(c))
  )
}

/** Compact table for breakdowns (by team, competition, opponent…). */
export function BreakdownTable({
  head,
  rows,
}: {
  head: string[]
  /** `total` marks a bold summary row. */
  rows: { key: string; cells: ReactNode[]; total?: boolean }[]
}) {
  if (rows.length === 0) return null
  return (
    <div
      className={`overflow-x-auto rounded-xl border border-line bg-white ${rows.length > 15 ? 'max-h-[70vh] overflow-y-auto' : ''}`}
    >
      <table className="w-full text-sm">
        <thead className="sticky top-0 z-[1]">
          <tr className="bg-ground text-[11px] text-ink-soft">
            {head.map((h, i) => (
              <th
                key={h}
                className={`px-3 py-2 font-medium ${i === 0 ? 'text-start' : 'text-center'}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.key}
              className={`border-t border-line ${r.total ? 'bg-ground/60 font-bold' : ''}`}
            >
              {r.cells.map((c, i) => (
                <td
                  key={i}
                  className={`px-3 py-2 ${i === 0 ? 'text-start' : 'text-center tabular-nums'}`}
                >
                  {/* Isolate plain numbers (+3, 45.5) so signs stay put in RTL.
                      Never put ltr-nums on the <td>: it's inline-block and
                      breaks the table layout. */}
                  {i > 0 && isNumeric(c) ? (
                    <span className="ltr-nums">{c}</span>
                  ) : (
                    c
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** W/D/L per competition with a totals row. */
export function CompetitionBreakdown({
  matches,
  teamOf,
}: {
  matches: MatchRow[]
  teamOf: (m: MatchRow) => string | null
}) {
  const groups = new Map<string, { label: React.ReactNode; list: MatchRow[] }>()
  for (const m of matches) {
    const key = m.cs?.competition?.id ?? 'friendly'
    const g = groups.get(key) ?? {
      label: m.cs?.competition?.name_ar ?? 'مباريات ودية',
      list: [],
    }
    g.list.push(m)
    groups.set(key, g)
  }
  const rows = [...groups.entries()]
    .map(([key, g]) => ({ key, g, r: recordOf(g.list, teamOf) }))
    .sort((a, b) => b.r.played - a.r.played)
  return (
    <BreakdownTable
      head={['البطولة', 'لعب', 'فاز', 'تعادل', 'خسر', 'له', 'عليه', 'الفارق']}
      rows={[
        ...rows.map(({ key, g, r }) => ({
          key,
          cells: [
            <span key="n" className="text-ink">
              {g.label}
            </span>,
            r.played,
            r.w,
            r.d,
            r.l,
            r.gf,
            r.ga,
            signed(r.gf - r.ga),
          ],
        })),
        (() => {
          const t = recordOf(matches, teamOf)
          return {
            key: '__total',
            total: true,
            cells: [
              'المجموع',
              t.played,
              t.w,
              t.d,
              t.l,
              t.gf,
              t.ga,
              signed(t.gf - t.ga),
            ],
          }
        })(),
      ]}
    />
  )
}
