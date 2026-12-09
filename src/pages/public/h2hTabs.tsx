// Head-to-head tab panels (admin brief §1.1–§1.12). Pure presentation: every
// number comes from lib/h2h.ts, computed over the filtered matches.
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Crest } from '@/components/Crest'
import { Score } from '@/components/Score'
import { Card, EmptyState, Spinner } from '@/components/ui'
import {
  BreakdownTable,
  MatchList,
  ResultChip,
  Section,
  StatTile,
  TileGrid,
} from '@/components/stats'
import { competitionLabel, pct, resultFor } from '@/lib/stats'
import { ageText } from '@/lib/records'
import { officialRoleLabel } from '@/lib/labels'
import { CARD_LABEL } from '@/lib/cards'
import {
  coaches,
  deciders,
  discipline,
  general,
  keepers,
  methodLabel,
  methodOf,
  penalties,
  playerRecords,
  referees,
  scorers,
  specialGoals,
  stadiums,
  stageKey,
  type BreakRow,
  type GoalRef,
  type HMatch,
  type Part,
  type RunInfo,
  type View,
} from '@/lib/h2h'
import { loadCareer } from '@/lib/h2hCareer'

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------
const fmt = (n: number | null | undefined, d = 2) =>
  n == null || !Number.isFinite(n)
    ? '—'
    : String(Math.round(n * 10 ** d) / 10 ** d)

function Num({ children }: { children: ReactNode }) {
  return <span className="ltr-nums">{children}</span>
}

/** Team identity: A in brand red, B in slate — always with the name. */
export function TeamTag({ v, t }: { v: View; t: string | null }) {
  if (!t) return <span className="text-ink-soft">—</span>
  const cls =
    t === v.a
      ? 'bg-brand-50 text-brand-700 ring-brand-100'
      : 'bg-slate-100 text-slate-700 ring-slate-200'
  return (
    <span
      className={`inline-block max-w-32 truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ${cls}`}
    >
      {v.name(t)}
    </span>
  )
}

function PlayerName({
  v,
  id,
  sub,
}: {
  v: View
  id: string | null
  sub?: ReactNode
}) {
  const p = v.player(id)
  if (!p) return <span className="text-ink-soft">لاعب غير معروف</span>
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Crest value={p.photo_url} name={p.name_ar} size={26} />
      <span className="flex min-w-0 flex-col">
        <Link
          to={`/players/${p.id}`}
          className="truncate font-medium text-ink hover:text-brand-700 hover:underline"
        >
          {p.name_ar}
        </Link>
        {sub && <span className="text-[11px] text-ink-soft">{sub}</span>}
      </span>
    </span>
  )
}

function MatchRef({
  m,
  plain,
}: {
  m: HMatch | null | undefined
  plain?: boolean
}) {
  if (!m) return <span className="text-ink-soft">—</span>
  return (
    <Link
      to={`/matches/${m.id}`}
      className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] text-ink hover:text-brand-700 hover:underline"
    >
      <Num>{m.match_date}</Num>
      {!plain && m.home_score != null && (
        <>
          <span className="text-ink-soft">·</span>
          <span className="max-w-24 truncate text-ink-soft">
            {m.home?.name_ar}
          </span>
          <Score
            home={m.home_score}
            away={m.away_score}
            className="font-bold"
          />
          <span className="max-w-24 truncate text-ink-soft">
            {m.away?.name_ar}
          </span>
        </>
      )}
    </Link>
  )
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg bg-ground/70 px-3 py-2 text-[12px] leading-relaxed text-ink-soft">
      {children}
    </p>
  )
}

/** Team filter used by the player-centred tabs. */
function TeamChips({
  v,
  value,
  onChange,
}: {
  v: View
  value: string
  onChange: (t: string) => void
}) {
  const opts = [
    { id: '', label: 'الفريقان' },
    { id: v.a, label: v.name(v.a) },
    { id: v.b, label: v.name(v.b) },
  ]
  return (
    <div className="flex flex-wrap gap-1.5">
      {opts.map((o) => (
        <button
          key={o.id || 'all'}
          type="button"
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={`min-h-9 rounded-full border px-3 text-xs font-medium ${
            value === o.id
              ? 'border-brand-500 bg-brand-50 text-brand-700'
              : 'border-line bg-white text-ink-soft hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sortable table
// ---------------------------------------------------------------------------
export interface Col<T> {
  id: string
  label: string
  title?: string
  /** Sort value; omit for a non-sortable column. */
  value?: (r: T) => number | string | null
  render: (r: T) => ReactNode
}
function SortTable<T>({
  rows,
  cols,
  rowKey,
  initial,
  limit = 25,
  empty = 'لا بيانات موثقة',
}: {
  rows: T[]
  cols: Col<T>[]
  rowKey: (r: T) => string
  initial?: string
  limit?: number
  empty?: string
}) {
  const [sort, setSort] = useState<{ id: string | null; dir: 1 | -1 }>({
    id: initial ?? null,
    dir: -1,
  })
  const [all, setAll] = useState(false)
  const sorted = useMemo(() => {
    const col = cols.find((c) => c.id === sort.id)
    if (!col?.value) return rows
    return [...rows].sort((x, y) => {
      const a = col.value!(x)
      const b = col.value!(y)
      if (a == null && b == null) return 0
      if (a == null) return 1
      if (b == null) return -1
      const c =
        typeof a === 'number' && typeof b === 'number'
          ? a - b
          : String(a).localeCompare(String(b), 'ar')
      return c * sort.dir
    })
  }, [rows, cols, sort])
  if (rows.length === 0) return <EmptyState title={empty} />
  const shown = all ? sorted : sorted.slice(0, limit)
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-xl border border-line bg-white">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-ground/60 text-[11px] text-ink-soft">
              <th className="w-8 px-2 py-2 font-medium">#</th>
              {cols.map((c, i) => (
                <th
                  key={c.id}
                  title={c.title}
                  className={`px-2 py-2 font-medium ${i === 0 ? 'text-start' : 'text-center'}`}
                >
                  {c.value ? (
                    <button
                      type="button"
                      onClick={() =>
                        setSort((s) => ({
                          id: c.id,
                          dir: s.id === c.id ? (s.dir === -1 ? 1 : -1) : -1,
                        }))
                      }
                      className={`inline-flex items-center gap-0.5 whitespace-nowrap hover:text-ink ${sort.id === c.id ? 'font-bold text-brand-700' : ''}`}
                    >
                      {c.label}
                      {sort.id === c.id && (
                        <span aria-hidden>{sort.dir === -1 ? '▼' : '▲'}</span>
                      )}
                    </button>
                  ) : (
                    <span className="whitespace-nowrap">{c.label}</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={rowKey(r)} className="border-t border-line">
                <td className="px-2 py-2 text-center text-[11px] text-ink-soft">
                  <Num>{i + 1}</Num>
                </td>
                {cols.map((c, j) => {
                  const body = c.render(r)
                  return (
                    <td
                      key={c.id}
                      className={`px-2 py-2 ${j === 0 ? 'min-w-40 text-start' : 'text-center tabular-nums'}`}
                    >
                      {typeof body === 'number' ? <Num>{body}</Num> : body}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > limit && (
        <button
          type="button"
          onClick={() => setAll((x) => !x)}
          className="self-center text-xs font-medium text-brand-700 hover:underline"
        >
          {all ? 'عرض أقل' : `عرض الكل (${rows.length})`}
        </button>
      )}
    </div>
  )
}

/** W/D/L table from A's side for any grouping. */
function RecTable({
  v,
  rows,
  head,
}: {
  v: View
  rows: BreakRow[]
  head: string
}) {
  return (
    <BreakdownTable
      head={[
        head,
        'لعب',
        `فوز ${v.name(v.a)}`,
        'تعادل',
        `فوز ${v.name(v.b)}`,
        `أهداف ${v.name(v.a)}`,
        `أهداف ${v.name(v.b)}`,
      ]}
      rows={rows.map((r) => ({
        key: r.key,
        cells: [
          r.to ? (
            <Link key="l" to={r.to} className="text-ink hover:underline">
              {r.label}
            </Link>
          ) : (
            r.label
          ),
          r.rec.n,
          r.rec.aw,
          r.rec.d,
          r.rec.bw,
          r.rec.ag,
          r.rec.bg,
        ],
      }))}
    />
  )
}

const minuteText = (g: {
  minute: number | null
  stoppage_minute: number | null
}) =>
  g.minute == null
    ? '؟'
    : `${g.minute}${g.stoppage_minute ? `+${g.stoppage_minute}` : ''}'`

function GoalList({
  v,
  list,
  empty,
}: {
  v: View
  list: GoalRef[]
  empty: string
}) {
  if (list.length === 0) return <p className="text-xs text-ink-soft">{empty}</p>
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
      {list.map(({ goal: g, match: m }) => (
        <li
          key={g.id}
          className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm"
        >
          <span className="ltr-nums w-12 shrink-0 text-center text-xs font-bold text-brand-700">
            {minuteText(g)}
          </span>
          <span className="min-w-0 flex-1">
            <PlayerName
              v={v}
              id={g.scorer_player_id}
              sub={
                [
                  g.is_own_goal && 'هدف عكسي',
                  g.is_penalty && 'ركلة جزاء',
                  g.decisive === 'golden' && 'هدف ذهبي',
                  g.decisive === 'silver' && 'هدف فضي',
                ]
                  .filter(Boolean)
                  .join(' · ') || undefined
              }
            />
          </span>
          <span className="text-[11px] text-ink-soft">لصالح</span>
          <TeamTag v={v} t={g.team_id} />
          <MatchRef m={m} />
        </li>
      ))}
    </ul>
  )
}

function RunCell({ r }: { r: RunInfo | null }) {
  if (!r) return <span className="text-ink-soft">—</span>
  return (
    <span className="flex flex-col items-center">
      <span className="ltr-nums text-base font-extrabold text-ink">
        {r.len}
      </span>
      <span className="ltr-nums text-[10px] text-ink-soft">
        {r.from.match_date}
        {r.len > 1 ? ` → ${r.to.match_date}` : ''}
      </span>
    </span>
  )
}

// ---------------------------------------------------------------------------
// §1.1 General
// ---------------------------------------------------------------------------
export function GeneralTab({ v }: { v: View }) {
  const g = useMemo(() => general(v), [v])
  const [lastN, setLastN] = useState<5 | 10 | 20>(5)
  const r = g.rec
  const last = lastN === 5 ? g.last5 : lastN === 10 ? g.last10 : g.last20
  const A = v.name(v.a)
  const B = v.name(v.b)
  return (
    <div className="flex flex-col gap-6">
      <TileGrid>
        <StatTile
          label="مباريات بنتيجة"
          value={r.n}
          sub={
            g.notPlayed.length ? `+${g.notPlayed.length} دون نتيجة` : undefined
          }
        />
        <StatTile
          label={`فوز ${A}`}
          value={r.aw}
          sub={`${pct(r.aw, r.n)}%`}
          tone="good"
        />
        <StatTile label="تعادل" value={r.d} sub={`${pct(r.d, r.n)}%`} />
        <StatTile
          label={`فوز ${B}`}
          value={r.bw}
          sub={`${pct(r.bw, r.n)}%`}
          tone="bad"
        />
        <StatTile label={`أهداف ${A}`} value={r.ag} />
        <StatTile label={`أهداف ${B}`} value={r.bg} />
        <StatTile label="متوسط الأهداف للمباراة" value={fmt(g.avgGoals)} />
        <StatTile label="انتهت دون أهداف" value={g.goalless.length} />
        <StatTile label="سجّل فيها الفريقان" value={g.btts.length} />
        <StatTile label="حُسمت بركلات الترجيح" value={g.pens.length} />
        <StatTile
          label="حُسمت بالهدف الذهبي"
          value={g.golden.length}
          tone={g.golden.length ? 'warn' : undefined}
        />
        <StatTile label="حُسمت بالهدف الفضي" value={g.silver.length} />
      </TileGrid>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[
          { t: 'أول مواجهة موثقة', m: g.first },
          { t: 'آخر مواجهة موثقة', m: g.last },
          { t: 'المباراة الأكثر أهدافًا', m: g.topScoring },
          { t: `أكبر فوز: ${A} (أثقل خسارة: ${B})`, m: g.biggestWin.a },
          { t: `أكبر فوز: ${B} (أثقل خسارة: ${A})`, m: g.biggestWin.b },
        ].map((x) => (
          <Card key={x.t} className="flex flex-col gap-2 !p-4">
            <p className="text-xs text-ink-soft">{x.t}</p>
            {x.m ? (
              <MatchRef m={x.m} />
            ) : (
              <span className="text-sm text-ink-soft">لا يوجد</span>
            )}
            {x.m && (
              <span className="truncate text-[11px] text-ink-soft">
                {competitionLabel(x.m)}
              </span>
            )}
          </Card>
        ))}
      </div>

      <Section title="السلاسل">
        <BreakdownTable
          head={['السلسلة', A, B]}
          rows={[
            {
              key: 'w',
              cells: [
                'أطول سلسلة انتصارات متتالية',
                <RunCell key="a" r={g.streaks.a.wins} />,
                <RunCell key="b" r={g.streaks.b.wins} />,
              ],
            },
            {
              key: 'u',
              cells: [
                'أطول سلسلة دون خسارة',
                <RunCell key="a" r={g.streaks.a.unbeaten} />,
                <RunCell key="b" r={g.streaks.b.unbeaten} />,
              ],
            },
            {
              key: 's',
              cells: [
                'أطول سلسلة تسجيل أهداف',
                <RunCell key="a" r={g.streaks.a.scoring} />,
                <RunCell key="b" r={g.streaks.b.scoring} />,
              ],
            },
            {
              key: 'c',
              cells: [
                'أطول سلسلة شباك نظيفة',
                <RunCell key="a" r={g.streaks.a.clean} />,
                <RunCell key="b" r={g.streaks.b.clean} />,
              ],
            },
          ]}
        />
        <p className="text-xs text-ink-soft">
          أطول سلسلة تعادلات: <RunInline r={g.streaks.draws} />
        </p>
      </Section>

      <Section
        title={`آخر ${lastN} مواجهات`}
        action={
          <div className="flex gap-1">
            {([5, 10, 20] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setLastN(n)}
                aria-pressed={lastN === n}
                className={`ltr-nums min-h-8 rounded-md px-2.5 text-xs ${lastN === n ? 'bg-brand-600 text-white' : 'bg-ground text-ink-soft hover:text-ink'}`}
              >
                {n}
              </button>
            ))}
          </div>
        }
      >
        {last.list.length === 0 ? (
          <p className="text-sm text-ink-soft">لا مباريات بنتيجة.</p>
        ) : (
          <div className="flex flex-col gap-3">
            <div
              className="flex flex-wrap items-center gap-1"
              aria-label={`النتائج من جهة ${A}، الأحدث أولًا`}
            >
              {last.list.map((m) => (
                <Link
                  key={m.id}
                  to={`/matches/${m.id}`}
                  title={`${m.match_date}`}
                >
                  <ResultChip r={resultFor(m, v.a)} />
                </Link>
              ))}
              <span className="ms-2 text-[11px] text-ink-soft">
                من جهة {A}، الأحدث أولًا
              </span>
            </div>
            <p className="text-sm text-ink">
              {A} <Num>{last.rec.aw}</Num> فوز · <Num>{last.rec.d}</Num> تعادل ·{' '}
              {B} <Num>{last.rec.bw}</Num> فوز — الأهداف{' '}
              <Score
                home={last.rec.ag}
                away={last.rec.bg}
                className="font-bold"
              />
            </p>
          </div>
        )}
      </Section>

      <Section title="حسب البطولة">
        <RecTable v={v} rows={g.byComp} head="البطولة" />
      </Section>
      <Section title="حسب الموسم">
        <RecTable v={v} rows={g.bySeason} head="الموسم" />
      </Section>
      <Section title="حسب العقد الزمني">
        <RecTable v={v} rows={g.byDecade} head="العقد" />
      </Section>
      <Section title="حسب الأرض">
        <RecTable v={v} rows={g.byVenue} head="الأرض" />
      </Section>

      <Note>
        تُحتسب المباراة المحسومة بركلات الترجيح تعادلًا في السجل، ولا تدخل ركلات
        الترجيح ضمن الأهداف. المباريات الملغاة أو المؤجلة أو التي لا تُعرف
        نتيجتها لا تُحتسب في النتائج
        {g.awarded.length > 0 &&
          `، وتشمل النتائج ${g.awarded.length} نتيجة اعتبارية`}
        .
      </Note>
    </div>
  )
}
function RunInline({ r }: { r: RunInfo | null }) {
  if (!r) return <span>—</span>
  return (
    <span>
      <Num>{r.len}</Num> مباريات (<Num>{r.from.match_date}</Num>
      {r.len > 1 && (
        <>
          {' ← '}
          <Num>{r.to.match_date}</Num>
        </>
      )}
      )
    </span>
  )
}

// ---------------------------------------------------------------------------
// Matches
// ---------------------------------------------------------------------------
export function MatchesTab({ v }: { v: View }) {
  const list = useMemo(() => [...v.ms].reverse(), [v])
  return (
    <MatchList
      matches={list}
      perspective={() => v.a}
      empty="لا مباريات ضمن الفلاتر"
      extra={(m) => {
        const meth = methodOf(m as HMatch)
        const st = stageKey(m as HMatch)
        return (
          <span className="flex flex-col items-end gap-0.5">
            {st && <span>{st}</span>}
            {meth && meth !== 'regulation' && (
              <span className="text-amber-700">{methodLabel(meth)}</span>
            )}
          </span>
        )
      }}
    />
  )
}

// ---------------------------------------------------------------------------
// §1.2 Scorers
// ---------------------------------------------------------------------------
export function ScorersTab({ v }: { v: View }) {
  const s = useMemo(() => scorers(v), [v])
  const [team, setTeam] = useState('')
  const rows = team ? s.list.filter((r) => r.teamId === team) : s.list
  type R = (typeof s.list)[number]
  const cols: Col<R>[] = [
    {
      id: 'p',
      label: 'اللاعب',
      value: (r) => v.player(r.playerId)?.name_ar ?? '',
      render: (r) => (
        <PlayerName
          v={v}
          id={r.playerId}
          sub={<TeamTag v={v} t={r.teamId} />}
        />
      ),
    },
    {
      id: 'g',
      label: 'الأهداف',
      value: (r) => r.goals,
      render: (r) => <b className="ltr-nums">{r.goals}</b>,
    },
    {
      id: 'apps',
      label: 'مباريات',
      title: 'المشاركات الموثقة في المواجهات',
      value: (r) => r.apps,
      render: (r) => r.apps,
    },
    {
      id: 'rate',
      label: 'المعدل',
      title: 'الأهداف ÷ المشاركات الموثقة',
      value: (r) => (r.apps ? r.goals / r.apps : null),
      render: (r) => <Num>{r.apps ? fmt(r.goals / r.apps) : '—'}</Num>,
    },
    {
      id: 'ms',
      label: 'سجّل في',
      title: 'عدد المباريات التي سجل فيها',
      value: (r) => r.matchesScored,
      render: (r) => r.matchesScored,
    },
    { id: 'pen', label: 'جزاء', value: (r) => r.pens, render: (r) => r.pens },
    {
      id: 'np',
      label: 'دون جزاء',
      value: (r) => r.nonPens,
      render: (r) => r.nonPens,
    },
    {
      id: 'gold',
      label: 'ذهبي',
      value: (r) => r.golden,
      render: (r) => r.golden || '—',
    },
    {
      id: 'silv',
      label: 'فضي',
      value: (r) => r.silver,
      render: (r) => r.silver || '—',
    },
    {
      id: 'br',
      label: 'ثنائية',
      value: (r) => r.braces,
      render: (r) => r.braces || '—',
    },
    {
      id: 'ht',
      label: 'هاتريك',
      title: '3 أهداف في مباراة',
      value: (r) => r.hatTricks,
      render: (r) => r.hatTricks || '—',
    },
    {
      id: 'fp',
      label: '4+',
      title: '4 أهداف أو أكثر في مباراة',
      value: (r) => r.fourPlus,
      render: (r) => r.fourPlus || '—',
    },
    {
      id: 'first',
      label: 'أول هدف',
      value: (r) => r.first.match_date,
      render: (r) => <MatchRef m={r.first} plain />,
    },
    {
      id: 'last',
      label: 'آخر هدف',
      value: (r) => r.last.match_date,
      render: (r) => <MatchRef m={r.last} plain />,
    },
  ]
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-2">
        {([v.a, v.b] as const).map((t, i) => {
          const top = i === 0 ? s.top.a : s.top.b
          return (
            <Card key={t} className="flex flex-col gap-2 !p-4">
              <p className="text-xs text-ink-soft">
                الهداف التاريخي في المواجهات — {v.name(t)}
              </p>
              {top.length === 0 ? (
                <span className="text-sm text-ink-soft">
                  لا أهداف موثقة الهداف
                </span>
              ) : (
                top.map((r) => (
                  <div
                    key={r.key}
                    className="flex items-center justify-between gap-2"
                  >
                    <PlayerName v={v} id={r.playerId} />
                    <span className="ltr-nums text-lg font-extrabold text-brand-700">
                      {r.goals}
                    </span>
                  </div>
                ))
              )}
            </Card>
          )
        })}
      </div>
      <Section
        title="ترتيب الهدافين"
        count={rows.length}
        action={<TeamChips v={v} value={team} onChange={setTeam} />}
      >
        <SortTable
          rows={rows}
          cols={cols}
          rowKey={(r) => r.key}
          initial="g"
          empty="لا أهداف موثقة الهداف"
        />
      </Section>
      {s.scoredForBoth.length > 0 && (
        <Section title="لاعبون سجلوا لصالح الفريقين في المواجهات">
          <ul className="flex flex-col gap-2">
            {s.scoredForBoth.map((x) => (
              <li
                key={x.playerId}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-white px-3 py-2 text-sm"
              >
                <PlayerName v={v} id={x.playerId} />
                {x.rows.map((r) => (
                  <span key={r.key} className="flex items-center gap-1">
                    <TeamTag v={v} t={r.teamId} />
                    <Num>{r.goals}</Num>
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Note>
        تُحتسب جميع الأهداف الموثقة حتى عند غياب التشكيلة. الهدف العكسي لا يُحسب
        للاعب، وركلات الترجيح لا تُعد أهدافًا. المعدل محسوب على المشاركات
        الموثقة فقط، وقد تكون المشاركات الفعلية أكثر في المباريات التي لا تتوفر
        تشكيلتها.
        {(s.unknown.a > 0 || s.unknown.b > 0) &&
          ` أهداف دون هداف معروف: ${v.name(v.a)} ${s.unknown.a}، ${v.name(v.b)} ${s.unknown.b}.`}
      </Note>
    </div>
  )
}

// ---------------------------------------------------------------------------
// §1.3 Players
// ---------------------------------------------------------------------------
export function PlayersTab({ v }: { v: View }) {
  const p = useMemo(() => playerRecords(v), [v])
  const [team, setTeam] = useState('')
  const rows = team ? p.list.filter((r) => r.teamId === team) : p.list
  type R = (typeof p.list)[number]
  const cols: Col<R>[] = [
    {
      id: 'p',
      label: 'اللاعب',
      value: (r) => v.player(r.playerId)?.name_ar ?? '',
      render: (r) => (
        <PlayerName
          v={v}
          id={r.playerId}
          sub={<TeamTag v={v} t={r.teamId} />}
        />
      ),
    },
    {
      id: 'apps',
      label: 'مشاركات',
      value: (r) => r.apps,
      render: (r) => <b className="ltr-nums">{r.apps}</b>,
    },
    {
      id: 'st',
      label: 'أساسي',
      value: (r) => r.starts,
      render: (r) => r.starts,
    },
    { id: 'sub', label: 'بديل', value: (r) => r.subs, render: (r) => r.subs },
    {
      id: 'unk',
      label: 'صفة غير معروفة',
      title: 'مشاركة مؤكدة دون معرفة إن كان أساسيًا أو بديلًا',
      value: (r) => r.unknownRole,
      render: (r) => r.unknownRole || '—',
    },
    {
      id: 'min',
      label: 'الدقائق الموثقة',
      value: (r) => (r.minutesKnownIn ? r.minutes : null),
      render: (r) =>
        r.minutesKnownIn ? (
          <span title={`في ${r.minutesKnownIn} من ${r.apps} مشاركة`}>
            <Num>{r.minutes}</Num>
            {r.minutesKnownIn < r.apps && (
              <span className="text-[10px] text-ink-soft">
                {' '}
                ({r.minutesKnownIn}/{r.apps})
              </span>
            )}
          </span>
        ) : (
          <span className="text-ink-soft">—</span>
        ),
    },
    {
      id: 'w',
      label: 'ف',
      title: 'فوز',
      value: (r) => r.w,
      render: (r) => r.w,
    },
    {
      id: 'd',
      label: 'ت',
      title: 'تعادل',
      value: (r) => r.d,
      render: (r) => r.d,
    },
    {
      id: 'l',
      label: 'خ',
      title: 'خسارة',
      value: (r) => r.l,
      render: (r) => r.l,
    },
    {
      id: 'g',
      label: 'أهداف',
      value: (r) => r.goals,
      render: (r) => r.goals || '—',
    },
    {
      id: 'y',
      label: 'إنذارات',
      value: (r) => r.yellows,
      render: (r) => r.yellows || '—',
    },
    {
      id: 'r',
      label: 'طرد',
      value: (r) => r.reds,
      render: (r) => r.reds || '—',
    },
    {
      id: 'first',
      label: 'أول مشاركة',
      value: (r) => r.first.match_date,
      render: (r) => <MatchRef m={r.first} plain />,
    },
    {
      id: 'last',
      label: 'آخر مشاركة',
      value: (r) => r.last.match_date,
      render: (r) => <MatchRef m={r.last} plain />,
    },
  ]
  const ageList = (list: typeof p.youngest, title: string) => (
    <Card className="flex flex-col gap-2 !p-4">
      <p className="text-xs font-bold text-ink">{title}</p>
      {list.length === 0 ? (
        <span className="text-xs text-ink-soft">لا تواريخ ميلاد مسجلة</span>
      ) : (
        list.map((x) => (
          <div
            key={`${x.playerId}-${x.match.id}`}
            className="flex flex-wrap items-center justify-between gap-2 text-sm"
          >
            <PlayerName
              v={v}
              id={x.playerId}
              sub={<TeamTag v={v} t={x.teamId} />}
            />
            <span className="flex flex-col items-end">
              <span className="text-xs font-medium text-ink">
                {ageText(
                  v.player(x.playerId)!.date_of_birth!,
                  x.match.match_date,
                )}
              </span>
              <MatchRef m={x.match} plain />
            </span>
          </div>
        ))
      )}
    </Card>
  )
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-2">
        {[v.a, v.b].map((t) => (
          <Card key={t} className="flex flex-col gap-2 !p-4">
            <p className="text-xs text-ink-soft">
              الأكثر مشاركة مع {v.name(t)}
            </p>
            {p.topFor(t).length === 0 ? (
              <span className="text-sm text-ink-soft">لا مشاركات موثقة</span>
            ) : (
              p.topFor(t).map((r) => (
                <div
                  key={r.key}
                  className="flex items-center justify-between gap-2"
                >
                  <PlayerName v={v} id={r.playerId} />
                  <span className="ltr-nums font-bold text-ink">{r.apps}</span>
                </div>
              ))
            )}
          </Card>
        ))}
      </div>
      <Section
        title="سجل المشاركات"
        count={rows.length}
        action={<TeamChips v={v} value={team} onChange={setTeam} />}
      >
        <SortTable
          rows={rows}
          cols={cols}
          rowKey={(r) => r.key}
          initial="apps"
          empty="لا مشاركات موثقة"
        />
      </Section>
      <div className="grid gap-3 sm:grid-cols-2">
        {ageList(p.youngest, 'أصغر اللاعبين مشاركة')}
        {ageList(p.oldest, 'أكبر اللاعبين مشاركة')}
      </div>
      <Note>
        تثبت المشاركة بوجود اللاعب في التشكيلة (وليس في قائمة الاحتياط فقط) أو
        بحدث موثق داخل الملعب: هدف أو هدف عكسي أو تبديل أو بطاقة وهو داخل
        الملعب. الدقائق تظهر فقط حيث سُجلت، ولا تُفترض أي دقائق.
      </Note>
    </div>
  )
}

// ---------------------------------------------------------------------------
// §1.4 Stadiums
// ---------------------------------------------------------------------------
export function StadiumsTab({ v }: { v: View }) {
  const s = useMemo(() => stadiums(v), [v])
  if (s.list.length === 0)
    return <EmptyState title="لا ملاعب مسجلة لهذه المواجهات" />
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 md:grid-cols-2">
        {s.list.map((x) => (
          <Card key={x.stadium.id} className="flex flex-col gap-3 !p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Link
                  to={`/stadiums/${x.stadium.id}`}
                  className="font-bold text-ink hover:text-brand-700 hover:underline"
                >
                  {x.stadium.name_ar}
                </Link>
                <p className="text-[11px] text-ink-soft">
                  {[x.stadium.city, x.stadium.country?.name_ar]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <span className="rounded-full bg-ground px-2 py-0.5 text-[11px] text-ink-soft">
                استضاف <Num>{Math.round(x.share * 100)}%</Num> من المواجهات
                معروفة الملعب
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                ['مباريات', x.matches],
                [`فوز ${v.name(v.a)}`, x.rec.aw],
                ['تعادل', x.rec.d],
                [`فوز ${v.name(v.b)}`, x.rec.bw],
              ].map(([l, n]) => (
                <div
                  key={l as string}
                  className="rounded-lg bg-ground/60 py-1.5"
                >
                  <p className="ltr-nums font-extrabold text-ink">{n}</p>
                  <p className="truncate px-1 text-[10px] text-ink-soft">{l}</p>
                </div>
              ))}
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[12px]">
              <dt className="text-ink-soft">الأهداف</dt>
              <dd>
                <Num>{x.goals}</Num> (متوسط <Num>{fmt(x.avg)}</Num>)
              </dd>
              <dt className="text-ink-soft">أول مواجهة</dt>
              <dd>
                <MatchRef m={x.first} />
              </dd>
              <dt className="text-ink-soft">آخر مواجهة</dt>
              <dd>
                <MatchRef m={x.last} />
              </dd>
              <dt className="text-ink-soft">أكبر نتيجة</dt>
              <dd>
                <MatchRef m={x.biggest} />
              </dd>
              <dt className="text-ink-soft">أكثر الهدافين</dt>
              <dd className="flex flex-wrap gap-2">
                {x.topScorers.length === 0
                  ? '—'
                  : x.topScorers.map((t) => (
                      <span
                        key={t.playerId}
                        className="flex items-center gap-1"
                      >
                        <PlayerName v={v} id={t.playerId} /> <Num>({t.n})</Num>
                      </span>
                    ))}
              </dd>
              <dt className="text-ink-soft">أعلى حضور</dt>
              <dd>
                {x.topAttendance ? (
                  <>
                    <Num>
                      {x.topAttendance.attendance!.toLocaleString('en')}
                    </Num>{' '}
                    — <MatchRef m={x.topAttendance} plain />
                  </>
                ) : (
                  'غير موثق'
                )}
              </dd>
            </dl>
          </Card>
        ))}
      </div>
      {s.unknownCount > 0 && (
        <Note>
          {s.unknownCount} مواجهة دون ملعب مسجل، ولا تدخل في نسب الملاعب.
        </Note>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// §1.5 Coaches
// ---------------------------------------------------------------------------
export function CoachesTab({ v }: { v: View }) {
  const c = useMemo(() => coaches(v), [v])
  const career = useQuery({
    queryKey: ['h2h-career', v.a, v.b],
    queryFn: () => loadCareer(v.a, v.b),
  })
  type R = (typeof c.perTeam)[number]
  const rows = [...c.perTeam, ...c.totals]
  const cols: Col<R>[] = [
    {
      id: 'c',
      label: 'المدرب',
      value: (r) => r.name,
      render: (r) => (
        <span className="flex items-center gap-2">
          <Crest value={r.photo} name={r.name} size={26} />
          <span className="flex flex-col">
            <Link
              to={`/coaches/${r.coachId}`}
              className="font-medium text-ink hover:underline"
            >
              {r.name}
            </Link>
            {r.teamId ? (
              <TeamTag v={v} t={r.teamId} />
            ) : (
              <span className="text-[11px] font-bold text-amber-700">
                المجموع مع الفريقين
              </span>
            )}
          </span>
        </span>
      ),
    },
    {
      id: 'n',
      label: 'مباريات',
      value: (r) => r.n,
      render: (r) => <b className="ltr-nums">{r.n}</b>,
    },
    { id: 'w', label: 'فوز', value: (r) => r.w, render: (r) => r.w },
    { id: 'd', label: 'تعادل', value: (r) => r.d, render: (r) => r.d },
    { id: 'l', label: 'خسارة', value: (r) => r.l, render: (r) => r.l },
    { id: 'gf', label: 'له', value: (r) => r.gf, render: (r) => r.gf },
    { id: 'ga', label: 'عليه', value: (r) => r.ga, render: (r) => r.ga },
    {
      id: 'pct',
      label: 'نسبة الفوز',
      value: (r) => (r.n ? r.w / r.n : null),
      render: (r) => <Num>{r.n ? `${pct(r.w, r.n)}%` : '—'}</Num>,
    },
    {
      id: 'first',
      label: 'أول مواجهة',
      value: (r) => r.first.match_date,
      render: (r) => <MatchRef m={r.first} plain />,
    },
    {
      id: 'last',
      label: 'آخر مواجهة',
      value: (r) => r.last.match_date,
      render: (r) => <MatchRef m={r.last} plain />,
    },
    { id: 'bw', label: 'أكبر فوز', render: (r) => <MatchRef m={r.bestWin} /> },
    {
      id: 'wl',
      label: 'أثقل خسارة',
      render: (r) => <MatchRef m={r.worstLoss} />,
    },
  ]
  return (
    <div className="flex flex-col gap-6">
      <Section title="سجل المدربين في المواجهات" count={c.perTeam.length}>
        <SortTable
          rows={rows}
          cols={cols}
          rowKey={(r) => r.key}
          initial="n"
          empty="لا مدربين مسجلين لهذه المواجهات"
        />
      </Section>
      {c.duels.length > 0 && (
        <Section title="المواجهات المباشرة بين المدربين">
          <BreakdownTable
            head={[
              `مدرب ${v.name(v.a)} × مدرب ${v.name(v.b)}`,
              'لعب',
              `فوز ${v.name(v.a)}`,
              'تعادل',
              `فوز ${v.name(v.b)}`,
              'الأهداف',
            ]}
            rows={c.duels.map((d) => ({
              key: d.key,
              cells: [
                `${d.aCoach} × ${d.bCoach}`,
                d.rec.n,
                d.rec.aw,
                d.rec.d,
                d.rec.bw,
                <Score key="s" home={d.rec.ag} away={d.rec.bg} />,
              ],
            }))}
          />
        </Section>
      )}
      <Section title="مدربون قادوا الفريقين (عبر مسيرتهم)">
        {career.isLoading ? (
          <Spinner />
        ) : (career.data?.coaches ?? []).length === 0 ? (
          <p className="text-sm text-ink-soft">
            لا يوجد في الأرشيف مدرب قاد الفريقين.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {career.data!.coaches.map((x) => (
              <li
                key={x.coachId}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-white px-3 py-2 text-sm"
              >
                <Crest value={x.photo} name={x.name} size={26} />
                <Link
                  to={`/coaches/${x.coachId}`}
                  className="font-medium text-ink hover:underline"
                >
                  {x.name}
                </Link>
                {x.spells.map((s) => (
                  <span
                    key={s.teamId}
                    className="flex items-center gap-1 text-[12px] text-ink-soft"
                  >
                    <TeamTag v={v} t={s.teamId} />
                    مباريات: <Num>{s.matches}</Num>
                    {s.first && (
                      <>
                        {' '}
                        (<Num>{s.first.slice(0, 4)}</Num>
                        {s.last &&
                          s.last.slice(0, 4) !== s.first.slice(0, 4) && (
                            <>
                              –<Num>{s.last.slice(0, 4)}</Num>
                            </>
                          )}
                        )
                      </>
                    )}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        )}
      </Section>
      {c.unknown > 0 && (
        <Note>
          {c.unknown} مواجهة لا يُعرف فيها مدرب أحد الفريقين على الأقل.
        </Note>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// §1.6 Referees
// ---------------------------------------------------------------------------
export function RefereesTab({ v }: { v: View }) {
  const r = useMemo(() => referees(v), [v])
  type R = (typeof r.list)[number]
  const cols: Col<R>[] = [
    {
      id: 'r',
      label: 'الحكم',
      value: (x) => x.ref.name_ar,
      render: (x) => (
        <span className="flex items-center gap-2">
          <Crest value={x.ref.photo_url} name={x.ref.name_ar} size={26} />
          <span className="flex flex-col">
            <Link
              to={`/referees/${x.ref.id}`}
              className="font-medium text-ink hover:underline"
            >
              {x.ref.name_ar}
            </Link>
            <span className="text-[11px] text-ink-soft">
              {x.roles
                .map(([role, n]) => `${officialRoleLabel[role] ?? role} (${n})`)
                .join('، ')}
            </span>
          </span>
        </span>
      ),
    },
    {
      id: 'n',
      label: 'مباريات',
      title: 'بأي دور',
      value: (x) => x.matches,
      render: (x) => <b className="ltr-nums">{x.matches}</b>,
    },
    {
      id: 'main',
      label: 'حكم ساحة',
      value: (x) => x.main.length,
      render: (x) => x.main.length,
    },
    {
      id: 'aw',
      label: `فوز ${v.name(v.a)}`,
      value: (x) => x.rec.aw,
      render: (x) => x.rec.aw,
    },
    { id: 'd', label: 'تعادل', value: (x) => x.rec.d, render: (x) => x.rec.d },
    {
      id: 'bw',
      label: `فوز ${v.name(v.b)}`,
      value: (x) => x.rec.bw,
      render: (x) => x.rec.bw,
    },
    {
      id: 'y',
      label: 'إنذارات',
      value: (x) => x.yellows,
      render: (x) => x.yellows,
    },
    { id: 'red', label: 'طرد', value: (x) => x.reds, render: (x) => x.reds },
    {
      id: 'pen',
      label: 'ركلات جزاء',
      value: (x) => x.pens,
      render: (x) => x.pens,
    },
    {
      id: 'fin',
      label: 'نهائيات',
      value: (x) => x.finals.length,
      render: (x) =>
        x.finals.length
          ? x.finals.map((m) => <MatchRef key={m.id} m={m} plain />)
          : '—',
    },
    {
      id: 'first',
      label: 'أول مواجهة',
      value: (x) => x.first.match_date,
      render: (x) => <MatchRef m={x.first} plain />,
    },
    {
      id: 'last',
      label: 'آخر مواجهة',
      value: (x) => x.last.match_date,
      render: (x) => <MatchRef m={x.last} plain />,
    },
  ]
  return (
    <div className="flex flex-col gap-6">
      <SortTable
        rows={r.list}
        cols={cols}
        rowKey={(x) => x.ref.id}
        initial="n"
        empty="لا حكام مرتبطين بهذه المواجهات"
      />
      {r.textOnly.length > 0 && (
        <Section title="حكام مسجلون بالاسم فقط">
          <ul className="flex flex-col gap-1 text-sm">
            {r.textOnly.map((x) => (
              <li key={x.name} className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-ink">{x.name}</span>
                <span className="text-ink-soft">—</span>
                {x.ms.map((m) => (
                  <MatchRef key={m.id} m={m} plain />
                ))}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Note>
        النتائج والبطاقات وركلات الجزاء محسوبة في المباريات التي أدارها الحكم
        حكمًا للساحة. الأسماء المسجلة نصًا فقط غير مرتبطة بصفحة حكم بعد.
        {r.unknown > 0 && ` ${r.unknown} مواجهة دون حكم مسجل.`}
      </Note>
    </div>
  )
}

// ---------------------------------------------------------------------------
// §1.8 Goalkeepers
// ---------------------------------------------------------------------------
export function KeepersTab({ v }: { v: View }) {
  const list = useMemo(() => keepers(v), [v])
  type R = (typeof list)[number]
  const cols: Col<R>[] = [
    {
      id: 'p',
      label: 'الحارس',
      value: (r) => v.player(r.playerId)?.name_ar ?? '',
      render: (r) => (
        <PlayerName
          v={v}
          id={r.playerId}
          sub={<TeamTag v={v} t={r.teamId} />}
        />
      ),
    },
    {
      id: 'apps',
      label: 'مشاركات',
      value: (r) => r.apps,
      render: (r) => <b className="ltr-nums">{r.apps}</b>,
    },
    {
      id: 'cs',
      label: 'شباك نظيفة',
      title: 'مؤكدة: لعب المباراة كاملة ولم تهتز شباكه',
      value: (r) => r.cleanSheets,
      render: (r) => r.cleanSheets,
    },
    {
      id: 'uz',
      label: 'دون أهداف (غير مؤكد)',
      title: 'لم يستقبل فريقه أهدافًا لكن لم يُتحقق من بقائه حتى النهاية',
      value: (r) => r.unverifiedZero,
      render: (r) => r.unverifiedZero || '—',
    },
    {
      id: 'ga',
      label: 'أهداف مستقبلة',
      value: (r) => (r.concededIn ? r.conceded : null),
      render: (r) =>
        r.concededIn ? (
          <span title={`في ${r.concededIn} مباراة مؤكدة`}>
            <Num>{r.conceded}</Num>{' '}
            <span className="text-[10px] text-ink-soft">({r.concededIn})</span>
          </span>
        ) : (
          '—'
        ),
    },
    {
      id: 'avg',
      label: 'المتوسط',
      value: (r) => (r.concededIn ? r.conceded / r.concededIn : null),
      render: (r) => (
        <Num>{r.concededIn ? fmt(r.conceded / r.concededIn) : '—'}</Num>
      ),
    },
    {
      id: 'ps',
      label: 'تصدى لجزاء',
      value: (r) => r.pensSaved,
      render: (r) => r.pensSaved || '—',
    },
    {
      id: 'run',
      label: 'أطول سلسلة نظيفة',
      value: (r) => r.bestCleanRun,
      render: (r) => r.bestCleanRun || '—',
    },
    {
      id: 'first',
      label: 'أول مشاركة',
      value: (r) => r.first.match_date,
      render: (r) => <MatchRef m={r.first} plain />,
    },
    {
      id: 'last',
      label: 'آخر مشاركة',
      value: (r) => r.last.match_date,
      render: (r) => <MatchRef m={r.last} plain />,
    },
  ]
  return (
    <div className="flex flex-col gap-4">
      <SortTable
        rows={list}
        cols={cols}
        rowKey={(r) => r.key}
        initial="apps"
        empty="لا حراس مرمى موثقين في هذه المواجهات"
      />
      <Note>
        يُعرف الحارس من مركزه في تشكيلة المباراة، أو من مركزه المسجل إن لم يُحدد
        في التشكيلة. لا تُنسب شباك نظيفة أو أهداف مستقبلة للحارس من النتيجة
        وحدها: تُحتسب فقط حين يثبت أنه لعب المباراة كاملة (أساسي، وخروجه المسجل
        عند نهاية المباراة).
      </Note>
    </div>
  )
}

// ---------------------------------------------------------------------------
// §1.9 Cards
// ---------------------------------------------------------------------------
export function CardsTab({ v }: { v: View }) {
  const c = useMemo(() => discipline(v), [v])
  const rankList = (list: typeof c.yellows, title: string) => (
    <Card className="flex flex-col gap-2 !p-4">
      <p className="text-xs font-bold text-ink">{title}</p>
      {list.length === 0 ? (
        <span className="text-xs text-ink-soft">لا يوجد</span>
      ) : (
        list.slice(0, 8).map((x) => (
          <div
            key={`${x.playerId}|${x.teamId}`}
            className="flex items-center justify-between gap-2"
          >
            <PlayerName
              v={v}
              id={x.playerId}
              sub={<TeamTag v={v} t={x.teamId} />}
            />
            <span className="ltr-nums font-bold text-ink">{x.n}</span>
          </div>
        ))
      )}
    </Card>
  )
  return (
    <div className="flex flex-col gap-6">
      <TileGrid>
        <StatTile label={`إنذارات ${v.name(v.a)}`} value={c.a.y} tone="warn" />
        <StatTile label={`طرد ${v.name(v.a)}`} value={c.a.r} tone="bad" />
        <StatTile label={`إنذارات ${v.name(v.b)}`} value={c.b.y} tone="warn" />
        <StatTile label={`طرد ${v.name(v.b)}`} value={c.b.r} tone="bad" />
        <StatTile label="طرد مباشر" value={c.straightReds} />
        <StatTile label="طرد بإنذار ثانٍ" value={c.secondYellows} />
        <StatTile label="بطاقات لأساسيين" value={c.byRole.starter} />
        <StatTile label="بطاقات لبدلاء" value={c.byRole.substitute} />
        <StatTile label="على دكة الاحتياط" value={c.byRole.bench} />
        <StatTile label="صفة غير معروفة" value={c.byRole.unknown} />
        <StatTile label="للاعب غير معروف" value={c.unknownPlayer} />
        <StatTile label="للأجهزة الفنية" value={c.staff.length} />
      </TileGrid>
      <div className="grid gap-3 sm:grid-cols-2">
        {rankList(c.yellows, 'أكثر اللاعبين إنذارًا')}
        {rankList(c.sendingsOff, 'أكثر اللاعبين طردًا')}
      </div>
      {c.perMatch.length > 0 && (
        <Section title="المباريات الأكثر بطاقات">
          <BreakdownTable
            head={['المباراة', 'إنذارات', 'طرد']}
            rows={c.perMatch.map((x) => ({
              key: x.m.id,
              cells: [<MatchRef key="m" m={x.m} />, x.y, x.r],
            }))}
          />
        </Section>
      )}
      {c.staff.length > 0 && (
        <Section title="بطاقات الأجهزة الفنية">
          <ul className="flex flex-col gap-1 text-sm">
            {c.staff.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2">
                {x.coach ? (
                  <Link
                    to={`/coaches/${x.coach.id}`}
                    className="font-medium text-ink hover:underline"
                  >
                    {x.coach.name_ar}
                  </Link>
                ) : (
                  <span className="text-ink-soft">عضو جهاز فني</span>
                )}
                <TeamTag v={v} t={x.team_id} />
                <span className="text-ink-soft">{CARD_LABEL[x.card_type]}</span>
                <MatchRef m={v.ms.find((m) => m.id === x.match_id)} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Note>
        تُحتسب جميع البطاقات الموثقة حتى دون تشكيلة. الإنذار الثاني يُحسب
        إنذارًا وطردًا معًا. بطاقات الأجهزة الفنية منفصلة عن اللاعبين.
        {c.hasDocumentedTotals &&
          ' حيث يذكر المصدر عدد البطاقات دون الأسماء يُعتمد ذلك العدد لإجمالي الفريق.'}{' '}
        بيانات البطاقات مؤكدة الاكتمال في {c.complete} من {v.ms.length} مواجهة.
      </Note>
    </div>
  )
}

// ---------------------------------------------------------------------------
// §1.10 Penalties
// ---------------------------------------------------------------------------
export function PenaltiesTab({ v }: { v: View }) {
  const p = useMemo(() => penalties(v), [v])
  type T = (typeof p.takers)[number]
  const takerCols = (scoredLabel: string): Col<T>[] => [
    {
      id: 'p',
      label: 'اللاعب',
      value: (r) => v.player(r.playerId)?.name_ar ?? '',
      render: (r) => (
        <PlayerName
          v={v}
          id={r.playerId}
          sub={<TeamTag v={v} t={r.teamId} />}
        />
      ),
    },
    {
      id: 't',
      label: 'سدد',
      value: (r) => r.scored + r.missed,
      render: (r) => <b className="ltr-nums">{r.scored + r.missed}</b>,
    },
    {
      id: 's',
      label: scoredLabel,
      value: (r) => r.scored,
      render: (r) => r.scored,
    },
    { id: 'm', label: 'أهدر', value: (r) => r.missed, render: (r) => r.missed },
    {
      id: 'pct',
      label: 'النجاح',
      value: (r) => r.scored / (r.scored + r.missed),
      render: (r) => <Num>{pct(r.scored, r.scored + r.missed)}%</Num>,
    },
  ]
  const team = (t: string, x: typeof p.a) => (
    <Card key={t} className="flex flex-col gap-2 !p-4">
      <p className="text-sm font-bold text-ink">{v.name(t)}</p>
      <div className="grid grid-cols-4 gap-2 text-center">
        {[
          ['محتسبة', x.awarded],
          ['سجل', x.scored],
          ['أهدر', x.missed],
          ['النجاح', x.awarded ? `${pct(x.scored, x.awarded)}%` : '—'],
        ].map(([l, n]) => (
          <div key={l as string} className="rounded-lg bg-ground/60 py-1.5">
            <p className="ltr-nums font-extrabold text-ink">{n}</p>
            <p className="text-[10px] text-ink-soft">{l}</p>
          </div>
        ))}
      </div>
      {x.saved > 0 && (
        <p className="text-[11px] text-ink-soft">
          منها <Num>{x.saved}</Num> تصدى لها الحارس
        </p>
      )}
    </Card>
  )
  return (
    <div className="flex flex-col gap-6">
      <Section title="ركلات الجزاء أثناء المباراة">
        <div className="grid gap-3 sm:grid-cols-2">
          {team(v.a, p.a)}
          {team(v.b, p.b)}
        </div>
        <SortTable
          rows={p.takers}
          cols={takerCols('سجل')}
          rowKey={(r) => `${r.playerId}|${r.teamId}`}
          initial="t"
          empty="لا ركلات جزاء موثقة المسدد"
        />
        {p.keeperSaves.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className="text-xs font-bold text-ink">الحراس الأكثر تصديًا</p>
            {p.keeperSaves.map((k) => (
              <div
                key={k.key}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <PlayerName
                  v={v}
                  id={k.playerId}
                  sub={<TeamTag v={v} t={k.teamId} />}
                />
                <Num>{k.pensSaved}</Num>
              </div>
            ))}
          </div>
        )}
        {p.savesUnattributed > 0 &&
          p.keeperSaves.reduce((n, k) => n + k.pensSaved, 0) <
            p.savesUnattributed && (
            <Note>
              بعض الركلات المتصدى لها لا يُعرف حارسها لأن وجوده في الملعب لحظة
              الركلة غير موثق.
            </Note>
          )}
      </Section>
      <Section title="ركلات الترجيح" count={p.shootouts.length}>
        {p.shootouts.length === 0 ? (
          <p className="text-sm text-ink-soft">
            لم تُحسم أي مواجهة بركلات الترجيح.
          </p>
        ) : (
          <>
            <BreakdownTable
              head={['الفريق', 'فاز', 'خسر', 'ركلات موثقة', 'سُجلت']}
              rows={[
                {
                  key: 'a',
                  cells: [
                    v.name(v.a),
                    p.shootA.won,
                    p.shootA.lost,
                    p.shootA.kicks,
                    p.shootA.kicksScored,
                  ],
                },
                {
                  key: 'b',
                  cells: [
                    v.name(v.b),
                    p.shootB.won,
                    p.shootB.lost,
                    p.shootB.kicks,
                    p.shootB.kicksScored,
                  ],
                },
              ]}
            />
            <MatchList
              matches={[...p.shootouts].reverse()}
              perspective={() => v.a}
            />
            {p.kickers.length > 0 && (
              <SortTable
                rows={p.kickers}
                cols={takerCols('سجل')}
                rowKey={(r) => `k${r.playerId}|${r.teamId}`}
                initial="t"
              />
            )}
          </>
        )}
      </Section>
      <Note>
        ركلات الجزاء أثناء المباراة منفصلة تمامًا عن ركلات الترجيح، وركلات
        الترجيح لا تُحسب أهدافًا للاعبين.
      </Note>
    </div>
  )
}

// ---------------------------------------------------------------------------
// §1.11 Special goals
// ---------------------------------------------------------------------------
export function SpecialTab({ v }: { v: View }) {
  const s = useMemo(() => specialGoals(v), [v])
  const multi = (list: typeof s.hatTricks, empty: string) =>
    list.length === 0 ? (
      <p className="text-xs text-ink-soft">{empty}</p>
    ) : (
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
        {list.map((x) => (
          <li
            key={`${x.playerId}-${x.match.id}`}
            className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm"
          >
            <span className="ltr-nums w-8 text-center font-extrabold text-brand-700">
              {x.n}
            </span>
            <span className="min-w-0 flex-1">
              <PlayerName v={v} id={x.playerId} />
            </span>
            <TeamTag v={v} t={x.teamId} />
            <MatchRef m={x.match} />
          </li>
        ))}
      </ul>
    )
  return (
    <div className="flex flex-col gap-6">
      <Section title="الهاتريك (3 أهداف)" count={s.hatTricks.length}>
        {multi(s.hatTricks, 'لا يوجد')}
      </Section>
      <Section title="4 أهداف أو أكثر" count={s.fourPlus.length}>
        {multi(s.fourPlus, 'لا يوجد')}
      </Section>
      <Section title="أسرع الأهداف">
        <GoalList v={v} list={s.fastest} empty="لا أهداف بدقائق مسجلة" />
      </Section>
      <Section title="الأهداف الذهبية" count={s.golden.length}>
        <GoalList v={v} list={s.golden} empty="لا يوجد" />
      </Section>
      <Section title="الأهداف الفضية" count={s.silver.length}>
        <GoalList v={v} list={s.silver} empty="لا يوجد" />
      </Section>
      <Section title="أهداف الفوز" count={s.decisive.length}>
        <GoalList v={v} list={s.decisive} empty="لا يوجد" />
      </Section>
      <Section
        title="أهداف فوز متأخرة (الدقيقة 80 فما بعد)"
        count={s.lateWinners.length}
      >
        <GoalList v={v} list={s.lateWinners} empty="لا يوجد" />
      </Section>
      <Section
        title="أهداف تعادل متأخرة (الدقيقة 80 فما بعد)"
        count={s.lateEqualisers.length}
      >
        <GoalList v={v} list={s.lateEqualisers} empty="لا يوجد" />
      </Section>
      <Section title="أهداف الوقت بدل الضائع" count={s.stoppage.length}>
        <GoalList v={v} list={s.stoppage} empty="لا يوجد" />
      </Section>
      <Section title="أهداف الأشواط الإضافية" count={s.extraTime.length}>
        <GoalList v={v} list={s.extraTime} empty="لا يوجد" />
      </Section>
      <Section title="الأهداف العكسية" count={s.ownGoals.length}>
        <GoalList v={v} list={s.ownGoals} empty="لا يوجد" />
      </Section>
      <Note>
        هدف الفوز هو الهدف الذي منح الفائز التقدم النهائي. أهداف الفوز والتعادل
        المتأخرة تُحسب فقط في المباريات التي سُجلت جميع أهدافها بدقائقها.
      </Note>
    </div>
  )
}

// ---------------------------------------------------------------------------
// §1.12 Finals and deciding matches
// ---------------------------------------------------------------------------
export function FinalsTab({ v }: { v: View }) {
  const f = useMemo(() => deciders(v), [v])
  const groups = f.groups.filter((g) => g.list.length > 0)
  if (groups.length === 0)
    return (
      <EmptyState title="لا نهائيات أو مباريات حاسمة بين الفريقين ضمن الفلاتر" />
    )
  return (
    <div className="flex flex-col gap-6">
      {f.groups[0].list.length > 0 && (
        <TileGrid>
          <StatTile label="نهائيات" value={f.groups[0].list.length} />
          <StatTile
            label={`ألقاب ${v.name(v.a)}`}
            value={f.titles.a}
            tone="good"
          />
          <StatTile
            label={`ألقاب ${v.name(v.b)}`}
            value={f.titles.b}
            tone="good"
          />
        </TileGrid>
      )}
      {groups.map((g) => (
        <Section key={g.id} title={g.label} count={g.list.length}>
          <BreakdownTable
            head={[
              'البطولة',
              'المرحلة',
              'النتيجة',
              'طريقة الحسم',
              'المتوج / المتأهل',
            ]}
            rows={[...g.list].reverse().map((m) => {
              const o = f.outcome(m)
              return {
                key: m.id,
                cells: [
                  <span key="c" className="flex flex-col">
                    <span className="text-ink">{competitionLabel(m)}</span>
                    <MatchRef m={m} plain />
                  </span>,
                  m.stage ?? '—',
                  <Link
                    key="s"
                    to={`/matches/${m.id}`}
                    className="inline-flex flex-col items-center hover:underline"
                  >
                    <span className="text-[11px] text-ink-soft">
                      {m.home?.name_ar} – {m.away?.name_ar}
                    </span>
                    <Score
                      home={m.home_score}
                      away={m.away_score}
                      className="font-bold"
                    />
                    {m.home_pens != null && (
                      <span className="text-[10px] text-ink-soft">
                        ترجيح <Score home={m.home_pens} away={m.away_pens} />
                      </span>
                    )}
                  </Link>,
                  methodLabel(methodOf(m)),
                  o.team ? (
                    <span
                      key="o"
                      className="flex flex-col items-center gap-0.5"
                    >
                      <TeamTag v={v} t={o.team} />
                      <span className="text-[10px] text-ink-soft">
                        {o.label}
                      </span>
                    </span>
                  ) : (
                    <span key="o" className="text-ink-soft">
                      —
                    </span>
                  ),
                ],
              }
            })}
          />
        </Section>
      ))}
      <Note>
        في مواجهات الذهاب والإياب يُحدد المتأهل من مجموع المباراتين المسجل، ولا
        يُستنتج من مباراة واحدة. المتوج في النهائي يُؤخذ من بطل البطولة المسجل
        في ذلك الموسم.
      </Note>
    </div>
  )
}

// ---------------------------------------------------------------------------
// §1.7 Players who represented both clubs (clubs only)
// ---------------------------------------------------------------------------
export function BothClubsTab({ v, allParts }: { v: View; allParts: Part[] }) {
  const career = useQuery({
    queryKey: ['h2h-career', v.a, v.b],
    queryFn: () => loadCareer(v.a, v.b),
  })
  if (career.isLoading) return <Spinner label="جارٍ تحليل مسيرة اللاعبين…" />
  const players = career.data?.players ?? []
  // Shirts worn in the head-to-heads themselves (all meetings, not filtered).
  const h2hFor = (pid: string, t: string) =>
    new Set(
      allParts
        .filter((p) => p.playerId === pid && p.teamId === t)
        .map((p) => p.matchId),
    ).size
  const mById = new Map(v.d.matches.map((m) => [m.id, m]))
  const scoredForBoth = players.filter((x) =>
    [v.a, v.b].every((t) =>
      v.d.goals.some(
        (g) =>
          g.scorer_player_id === x.player.id &&
          !g.is_own_goal &&
          g.team_id === t,
      ),
    ),
  )
  // Goals in head-to-heads against a club he had played for earlier.
  const againstFormer = players.flatMap((x) =>
    v.d.goals
      .filter((g) => g.scorer_player_id === x.player.id && !g.is_own_goal)
      .filter((g) => {
        const m = mById.get(g.match_id)
        const opp =
          m && (m.home_team_id === g.team_id ? m.away_team_id : m.home_team_id)
        const sp = x.spells.find((s) => s.teamId === opp)
        return !!m && !!sp && sp.matches > 0 && sp.first < m.match_date
      })
      .map((g) => ({ goal: g, match: mById.get(g.match_id)! })),
  )
  if (players.length === 0)
    return (
      <EmptyState
        title="لا يوجد في الأرشيف لاعب موثق تمثيله للناديين"
        hint="يُعتمد على المشاركات والأحداث الموثقة لكل نادٍ."
      />
    )
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        {players.map((x) => {
          const inBoth = [v.a, v.b].every((t) => h2hFor(x.player.id, t) > 0)
          return (
            <Card key={x.player.id} className="flex flex-col gap-3 !p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <PlayerName
                  v={v}
                  id={x.player.id}
                  sub={
                    [
                      x.player.country
                        ? `${x.player.country.flag_emoji ?? ''} ${x.player.country.name_ar}`
                        : null,
                      x.player.position ? POS[x.player.position] : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || undefined
                  }
                />
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${inBoth ? 'bg-emerald-50 text-emerald-700' : 'bg-ground text-ink-soft'}`}
                >
                  {inBoth
                    ? 'شارك بقميص الفريقين في المواجهات'
                    : 'مثّل الناديين خلال مسيرته'}
                </span>
              </div>
              <BreakdownTable
                head={[
                  'النادي',
                  'مباريات',
                  'أهداف',
                  'مواجهات مباشرة',
                  'المواسم',
                  'البطولات',
                ]}
                rows={x.spells.map((s) => ({
                  key: s.teamId,
                  cells: [
                    <TeamTag key="t" v={v} t={s.teamId} />,
                    s.matches,
                    s.goals,
                    h2hFor(x.player.id, s.teamId),
                    s.seasons.length
                      ? s.seasons.join('، ')
                      : s.first
                        ? s.first.slice(0, 4) === s.last.slice(0, 4)
                          ? s.first.slice(0, 4)
                          : `${s.first.slice(0, 4)}–${s.last.slice(0, 4)}`
                        : '—',
                    s.titles.length
                      ? s.titles.map((t) => t.label).join('، ')
                      : '—',
                  ],
                }))}
              />
              {x.moves.map((mv, i) => (
                <p key={i} className="text-[12px] text-ink">
                  انتقال {mv.direct ? 'مباشر' : 'غير مباشر'} من{' '}
                  <TeamTag v={v} t={mv.from} /> إلى <TeamTag v={v} t={mv.to} />{' '}
                  — آخر مباراة موثقة مع الأول <Num>{mv.lastDate}</Num>، وأول
                  مباراة موثقة مع الثاني <Num>{mv.firstDate}</Num>
                  {!mv.direct &&
                    mv.via.length > 0 &&
                    ` (مرورًا بـ${mv.via.join('، ')})`}
                </p>
              ))}
              {x.affiliations.length > 0 && (
                <p className="text-[12px] text-ink-soft">
                  فترات التسجيل الموثقة:{' '}
                  {x.affiliations.map((a, i) => (
                    <span key={i}>
                      {v.name(a.teamId)} <Num>{a.start ?? '؟'}</Num> –{' '}
                      <Num>{a.end ?? '؟'}</Num>
                      {i < x.affiliations.length - 1 ? '، ' : ''}
                    </span>
                  ))}
                </p>
              )}
            </Card>
          )
        })}
      </div>
      {scoredForBoth.length > 0 && (
        <Section title="سجلوا لصالح الفريقين في المواجهات المباشرة">
          <div className="flex flex-wrap gap-3">
            {scoredForBoth.map((x) => (
              <PlayerName key={x.player.id} v={v} id={x.player.id} />
            ))}
          </div>
        </Section>
      )}
      <Section
        title="أهداف في مرمى أنديتهم السابقة"
        count={againstFormer.length}
      >
        <GoalList v={v} list={againstFormer} empty="لا يوجد" />
      </Section>
      <Note>
        يعتمد هذا القسم على كامل الأرشيف وليس على الفلاتر. تواريخ الانتقال
        تقريبية من آخر وأول مباراة موثقة لكل نادٍ، والانتقال «غير مباشر» إذا
        وُثقت له مباريات مع نادٍ آخر بينهما.
      </Note>
    </div>
  )
}
const POS: Record<string, string> = {
  GK: 'حارس مرمى',
  DF: 'مدافع',
  MF: 'لاعب وسط',
  FW: 'مهاجم',
}
