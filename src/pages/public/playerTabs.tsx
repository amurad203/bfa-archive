// Player profile tabs added for the admin brief §2: career, goal facts and
// connections (teammates, opponents, coaches, stadiums).
import { periodText } from '@/lib/partialDate'
import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Crest } from '@/components/Crest'
import { Score } from '@/components/Score'
import { Card, EmptyState, Spinner } from '@/components/ui'
import { BreakdownTable, Section } from '@/components/stats'
import { competitionLabel, pct, type MatchRow } from '@/lib/stats'
import type { Entry } from '@/lib/playerCareer'
import {
  career,
  connections,
  goalFacts,
  opponents,
  usePlayerEvents,
  usePlayerExtras,
} from '@/lib/playerInsights'

const TRANSFER_LABEL: Record<string, string> = {
  permanent: 'انتقال',
  transfer: 'انتقال',
  loan: 'إعارة',
  free: 'انتقال حر',
  return: 'عودة من إعارة',
  youth: 'من الفئات السنية',
}

function Num({ children }: { children: ReactNode }) {
  return <span className="ltr-nums">{children}</span>
}

function MatchLine({ m, note }: { m: MatchRow; note?: ReactNode }) {
  return (
    <Link
      to={`/matches/${m.id}`}
      className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg px-2 py-1.5 text-sm hover:bg-ground"
    >
      <Num>{m.match_date}</Num>
      <span className="text-ink">{m.home?.name_ar}</span>
      <Score
        home={m.home_score}
        away={m.away_score}
        className="font-bold text-brand-700"
      />
      <span className="text-ink">{m.away?.name_ar}</span>
      <span className="text-[11px] text-ink-soft">{competitionLabel(m)}</span>
      {note && <span className="ms-auto text-xs text-ink-soft">{note}</span>}
    </Link>
  )
}

function MatchBox({
  title,
  list,
  empty,
  note,
}: {
  title: string
  list: Entry[]
  empty: string
  note?: (e: Entry) => ReactNode
}) {
  return (
    <Section title={title} count={list.length}>
      {list.length === 0 ? (
        <p className="text-xs text-ink-soft">{empty}</p>
      ) : (
        <div className="flex flex-col rounded-xl border border-line bg-white p-1">
          {[...list].reverse().map((e) => (
            <MatchLine key={e.match.id} m={e.match} note={note?.(e)} />
          ))}
        </div>
      )}
    </Section>
  )
}

const years = (a: string, b: string) =>
  a.slice(0, 4) === b.slice(0, 4)
    ? a.slice(0, 4)
    : `${a.slice(0, 4)}–${b.slice(0, 4)}`

// ---------------------------------------------------------------------------
// Career
// ---------------------------------------------------------------------------
export function CareerTab({ id, entries }: { id: string; entries: Entry[] }) {
  const c = useMemo(() => career(entries), [entries])
  const extras = usePlayerExtras(id)
  const all = [...c.clubStints, ...c.national]
  const start = all.length
    ? Math.min(...all.map((s) => Number(s.first.slice(0, 4))))
    : 0
  const end = all.length
    ? Math.max(...all.map((s) => Number(s.last.slice(0, 4))))
    : 0
  const span = Math.max(1, end - start + 1)
  const pos = (from: string, to: string) => {
    const a = Number(from.slice(0, 4)) - start
    const b = Number(to.slice(0, 4)) - start + 1
    return {
      insetInlineStart: `${(a / span) * 100}%`,
      width: `${Math.max(((b - a) / span) * 100, 2)}%`,
    }
  }
  return (
    <div className="flex flex-col gap-6">
      {all.length > 0 && (
        <Section title="الخط الزمني للمسيرة">
          <Card className="flex flex-col gap-2 !p-4">
            {all.map((s, i) => (
              <div
                key={`${s.teamId}-${i}`}
                className="grid grid-cols-[7rem_1fr] items-center gap-3 sm:grid-cols-[10rem_1fr]"
              >
                <Link
                  to={`/clubs/${s.teamId}`}
                  className="truncate text-xs font-medium text-ink hover:text-brand-700"
                >
                  {s.name}
                </Link>
                <div className="relative h-5 rounded-md bg-ground">
                  <span
                    className={`absolute top-0 flex h-5 items-center justify-center rounded-md text-[10px] font-bold text-white ${s.national ? 'bg-slate-600' : 'bg-brand-600'}`}
                    style={pos(s.first, s.last)}
                    title={`${years(s.first, s.last)} · ${s.matches} مباراة`}
                  >
                    <Num>{s.matches}</Num>
                  </span>
                </div>
              </div>
            ))}
            <div className="grid grid-cols-[7rem_1fr] gap-3 text-[10px] text-ink-soft sm:grid-cols-[10rem_1fr]">
              <span />
              <span className="flex justify-between">
                <Num>{start}</Num>
                <Num>{end}</Num>
              </span>
            </div>
            <p className="text-[11px] text-ink-soft">
              الأحمر للأندية والرمادي للمنتخبات، والرقم عدد المباريات الموثقة.
              الفترات مبنية على المباريات المسجلة في الأرشيف.
            </p>
          </Card>
        </Section>
      )}

      <Section title="الأندية" count={c.clubStints.length}>
        {c.clubStints.length === 0 ? (
          <p className="text-xs text-ink-soft">لا مباريات موثقة مع الأندية.</p>
        ) : (
          <BreakdownTable
            head={['النادي', 'الفترة', 'مباريات', 'أهداف', 'المواسم']}
            rows={c.clubStints.map((s, i) => ({
              key: `${s.teamId}-${i}`,
              cells: [
                <Link
                  key="t"
                  to={`/clubs/${s.teamId}`}
                  className="font-medium text-ink hover:text-brand-700"
                >
                  {s.name}
                </Link>,
                <Num key="y">{years(s.first, s.last)}</Num>,
                s.matches,
                s.goals,
                <span key="s" className="text-xs text-ink-soft">
                  {s.seasons.join('، ') || '—'}
                </span>,
              ],
            }))}
          />
        )}
      </Section>

      <Section title="المسيرة الدولية" count={c.national.length}>
        {c.national.length === 0 ? (
          <p className="text-xs text-ink-soft">لا مشاركات دولية موثقة.</p>
        ) : (
          <div className="flex flex-col gap-3">
            <BreakdownTable
              head={['المنتخب', 'الفترة', 'مباريات', 'أهداف']}
              rows={c.national.map((s) => ({
                key: s.teamId,
                cells: [
                  <Link
                    key="t"
                    to={`/clubs/${s.teamId}`}
                    className="font-medium text-ink hover:text-brand-700"
                  >
                    {s.name}
                  </Link>,
                  <Num key="y">{years(s.first, s.last)}</Num>,
                  s.matches,
                  s.goals,
                ],
              }))}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                ['أول مشاركة دولية', c.intl.first],
                ['آخر مشاركة دولية', c.intl.last],
                ['أول هدف دولي', c.intl.firstGoal],
                ['آخر هدف دولي', c.intl.lastGoal],
              ].map(([label, e]) => (
                <Card key={label as string} className="!p-3">
                  <p className="text-[11px] text-ink-soft">{label as string}</p>
                  {e ? (
                    <MatchLine m={(e as Entry).match} />
                  ) : (
                    <p className="text-sm text-ink-soft">—</p>
                  )}
                </Card>
              ))}
            </div>
          </div>
        )}
      </Section>

      <Section title="الانتقالات والإعارات">
        {extras.isLoading ? (
          <Spinner />
        ) : (extras.data?.affiliations ?? []).length === 0 ? (
          <p className="text-xs text-ink-soft">
            لا انتقالات مسجلة بعد. تُضاف من صفحة الإدارة.
          </p>
        ) : (
          <BreakdownTable
            head={['الفريق', 'النوع', 'من', 'إلى', 'القميص']}
            rows={extras.data!.affiliations.map((a) => ({
              key: a.id,
              cells: [
                <Link
                  key="t"
                  to={`/clubs/${a.team?.id}`}
                  className="font-medium text-ink hover:text-brand-700"
                >
                  {a.team?.name_ar}
                </Link>,
                a.transfer_type
                  ? (TRANSFER_LABEL[a.transfer_type] ?? a.transfer_type)
                  : '—',
                <span key="f">{periodText(a, 'start') ?? '؟'}</span>,
                <span key="e">{periodText(a, 'end') ?? '…'}</span>,
                a.shirt_number ?? '—',
              ],
            }))}
          />
        )}
      </Section>

      <Section title="أرقام القمصان" count={c.shirts.length}>
        {c.shirts.length === 0 ? (
          <p className="text-xs text-ink-soft">
            لا أرقام قمصان مسجلة في التشكيلات.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {c.shirts.map((s) => (
              <div
                key={`${s.teamId}-${s.number}`}
                className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2"
              >
                <span className="ltr-nums flex size-9 items-center justify-center rounded-lg bg-brand-600 text-sm font-extrabold text-white">
                  {s.number}
                </span>
                <span className="flex flex-col text-xs">
                  <span className="font-medium text-ink">{s.name}</span>
                  <span className="text-ink-soft">
                    <Num>{years(s.from, s.to)}</Num> · <Num>{s.n}</Num> مباراة
                  </span>
                </span>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section
        title="البطولات"
        count={c.titles.filter((t) => !t.runnerUp).length}
      >
        {c.titles.length === 0 ? (
          <p className="text-xs text-ink-soft">لا ألقاب موثقة شارك فيها.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {c.titles
              .sort((a, b) => Number(a.runnerUp) - Number(b.runnerUp))
              .map((t) => (
                <li
                  key={`${t.csId}-${t.teamId}`}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm"
                >
                  <span aria-hidden>{t.runnerUp ? '🥈' : '🏆'}</span>
                  <Link
                    to={`/competition-seasons/${t.csId}`}
                    className="font-medium text-ink hover:text-brand-700"
                  >
                    {t.label}
                  </Link>
                  <span className="text-xs text-ink-soft">
                    {t.runnerUp ? 'وصيف' : 'بطل'} مع {t.teamName}
                  </span>
                </li>
              ))}
          </ul>
        )}
        <p className="text-[11px] text-ink-soft">
          تُنسب البطولة للاعب إذا ثبتت مشاركته مع الفريق البطل في تلك النسخة.
        </p>
      </Section>

      <Section title="الجوائز الفردية" count={extras.data?.awards.length}>
        {(extras.data?.awards ?? []).length === 0 ? (
          <p className="text-xs text-ink-soft">لا جوائز فردية مسجلة.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {extras.data!.awards.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm"
              >
                <span aria-hidden>🎖️</span>
                <span className="font-medium text-ink">{a.title}</span>
                <span className="text-xs text-ink-soft">
                  {[
                    a.competition?.name_ar,
                    a.season?.label ?? a.year,
                    a.awarded_by,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Goal facts (added to the goals tab)
// ---------------------------------------------------------------------------
export function GoalFacts({ id, entries }: { id: string; entries: Entry[] }) {
  const f = useMemo(() => goalFacts(entries), [entries])
  const ev = usePlayerEvents(id, entries, true)
  const conn = useMemo(
    () => (ev.data ? connections(id, entries, ev.data) : null),
    [ev.data, id, entries],
  )
  const n = (e: Entry) => `${e.goals.length} أهداف`
  return (
    <div className="flex flex-col gap-6">
      <MatchBox
        title="الهاتريك (3 أهداف أو أكثر)"
        list={f.hatTricks}
        empty="لا يوجد"
        note={n}
      />
      <MatchBox title="الثنائيات" list={f.braces} empty="لا يوجد" />
      <MatchBox
        title="أهداف في النهائيات"
        list={f.finals}
        empty="لا يوجد"
        note={n}
      />
      <MatchBox
        title="أهداف أمام أنديته السابقة"
        list={f.formerClubGoals}
        empty="لا يوجد"
        note={n}
      />
      <Section title="أهداف الفوز" count={conn?.winners.length}>
        {!conn ? (
          <Spinner />
        ) : conn.winners.length === 0 ? (
          <p className="text-xs text-ink-soft">
            لا يوجد في المباريات المكتملة الأهداف.
          </p>
        ) : (
          <div className="flex flex-col rounded-xl border border-line bg-white p-1">
            {conn.winners.map((w) => (
              <MatchLine
                key={w.match.id}
                m={w.match}
                note={w.minute != null ? <Num>{w.minute}'</Num> : undefined}
              />
            ))}
          </div>
        )}
        <p className="text-[11px] text-ink-soft">
          هدف الفوز هو الهدف الذي منح فريقه التقدم النهائي، ويُحسب فقط حين تُسجل
          جميع أهداف المباراة بدقائقها.
        </p>
      </Section>
      <Section
        title="التمريرات الحاسمة"
        count={f.assists.reduce((s, e) => s + e.assists, 0)}
      >
        {f.assists.length === 0 ? (
          <p className="text-xs text-ink-soft">لا تمريرات حاسمة مسجلة.</p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col rounded-xl border border-line bg-white p-1">
              {[...f.assists].reverse().map((e) => (
                <MatchLine
                  key={e.match.id}
                  m={e.match}
                  note={`${e.assists} تمريرة`}
                />
              ))}
            </div>
            {conn && conn.assistedTo.length > 0 && (
              <p className="text-xs text-ink">
                صنع أهدافًا لـ:{' '}
                {conn.assistedTo.map((p) => `${p.name} (${p.n})`).join('، ')}
              </p>
            )}
          </div>
        )}
        {conn && conn.assistedBy.length > 0 && (
          <p className="text-xs text-ink">
            صنع أهدافه:{' '}
            {conn.assistedBy.map((p) => `${p.name} (${p.n})`).join('، ')}
          </p>
        )}
      </Section>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Connections
// ---------------------------------------------------------------------------
function PeopleList({
  title,
  list,
  to,
  unit,
  extra,
}: {
  title: string
  list: {
    id: string
    name: string
    photo?: string | null
    n: number
    extra?: number
  }[]
  to: (id: string) => string
  unit: string
  extra?: (x: { n: number; extra?: number }) => string
}) {
  return (
    <Card className="flex flex-col gap-2 !p-4">
      <p className="text-xs font-bold text-ink">{title}</p>
      {list.length === 0 ? (
        <span className="text-xs text-ink-soft">لا بيانات كافية</span>
      ) : (
        list.map((x) => (
          <div
            key={x.id}
            className="flex items-center justify-between gap-2 text-sm"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Crest value={x.photo} name={x.name} size={24} />
              <Link
                to={to(x.id)}
                className="truncate text-ink hover:text-brand-700 hover:underline"
              >
                {x.name}
              </Link>
            </span>
            <span className="shrink-0 text-xs text-ink-soft">
              <Num>{x.n}</Num> {unit}
              {extra && ` · ${extra(x)}`}
            </span>
          </div>
        ))
      )}
    </Card>
  )
}

export function ConnectionsTab({
  id,
  entries,
}: {
  id: string
  entries: Entry[]
}) {
  const ev = usePlayerEvents(id, entries, true)
  const conn = useMemo(
    () => (ev.data ? connections(id, entries, ev.data) : null),
    [ev.data, id, entries],
  )
  const opp = useMemo(() => opponents(entries), [entries])
  if (ev.isLoading || !conn) return <Spinner label="جارٍ تحليل مبارياته…" />
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 md:grid-cols-2">
        <PeopleList
          title="أكثر اللاعبين مشاركة بجانبه"
          list={conn.teammates}
          to={(x) => `/players/${x}`}
          unit="مباراة"
        />
        <PeopleList
          title="أكثر اللاعبين الذين واجههم"
          list={conn.rivals}
          to={(x) => `/players/${x}`}
          unit="مباراة"
        />
        <PeopleList
          title="المدربون الذين لعب تحت قيادتهم"
          list={conn.coaches}
          to={(x) => `/coaches/${x}`}
          unit="مباراة"
          extra={(x) => `${x.extra ?? 0} فوز`}
        />
        <PeopleList
          title="الملاعب التي لعب فيها أكثر"
          list={conn.stadiums}
          to={(x) => `/stadiums/${x}`}
          unit="مباراة"
          extra={(x) => `${x.extra ?? 0} هدف`}
        />
      </div>
      <Section title="الفرق التي واجهها" count={opp.length}>
        {opp.length === 0 ? (
          <EmptyState title="لا مباريات" />
        ) : (
          <BreakdownTable
            head={[
              'المنافس',
              'مباريات',
              'فوز',
              'تعادل',
              'خسارة',
              'نسبة الفوز',
              'أهدافه',
            ]}
            rows={opp.map((o) => ({
              key: o.teamId,
              cells: [
                <Link
                  key="t"
                  to={`/clubs/${o.teamId}`}
                  className="text-ink hover:text-brand-700"
                >
                  {o.name}
                </Link>,
                o.n,
                o.w,
                o.d,
                o.l,
                `${pct(o.w, o.w + o.d + o.l)}%`,
                o.goals,
              ],
            }))}
          />
        )}
      </Section>
      <p className="text-[11px] text-ink-soft">
        الزملاء والمنافسون محسوبون من المشاركات الموثقة فقط (تشكيلة أو حدث داخل
        الملعب)، لذا تكون أقل من الواقع في المباريات التي لا تتوفر تشكيلتها.
      </p>
    </div>
  )
}
