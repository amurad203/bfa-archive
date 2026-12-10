// Player profile: hero, ~15 clickable stat tiles that drill into the matches
// behind each number, and breakdowns by team / competition / season.
import { ShareButton } from '@/components/ShareCard'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import {
  byDateAsc,
  byDateDesc,
  competitionLabel,
  recordOf,
  resultFor,
  seasonLabel,
  type MatchRow,
} from '@/lib/stats'
import { Score } from '@/components/Score'
import { Card, EmptyState, Spinner } from '@/components/ui'
import { StoredImage } from '@/components/StoredImage'
import { EditLink } from '@/components/EditLink'
import { CareerTab, ConnectionsTab, GoalFacts } from './playerTabs'
import { usePlayerCareer, type Entry, type PCard } from '@/lib/playerCareer'
import { Tabs } from '@/components/Tabs'
import {
  BreakdownTable,
  MatchList,
  RecordBar,
  Section,
  StatTile,
  TileGrid,
} from '@/components/stats'

const POSITION_LABELS: Record<string, string> = {
  GK: 'حارس مرمى',
  DF: 'مدافع',
  MF: 'وسط',
  FW: 'مهاجم',
}
const FOOT_LABELS: Record<string, string> = {
  right: 'يمنى',
  left: 'يسرى',
  both: 'كلتاهما',
}

type FilterKey =
  | 'all'
  | 'starts'
  | 'subs'
  | 'subbed_off'
  | 'full'
  | 'goals'
  | 'pens'
  | 'assists'
  | 'missed'
  | 'shootout'
  | 'yellow'
  | 'golden'
  | 'sent_off'
  | 'captain'
  | 'W'
  | 'D'
  | 'L'

const FILTER_TITLES: Record<FilterKey, string> = {
  all: 'جميع المباريات',
  starts: 'المباريات التي لعبها أساسيًا',
  subs: 'المباريات التي دخل فيها بديلًا',
  subbed_off: 'المباريات التي استُبدل فيها',
  full: 'المباريات التي لعبها كاملة',
  goals: 'المباريات التي سجّل فيها',
  pens: 'المباريات التي سجّل فيها من ضربة جزاء',
  assists: 'المباريات التي صنع فيها هدفًا',
  missed: 'المباريات التي أهدر فيها ضربة جزاء',
  shootout: 'المباريات التي سدّد فيها ركلة ترجيح',
  yellow: 'المباريات التي نال فيها إنذارًا',
  sent_off: 'المباريات التي طُرد فيها',
  captain: 'المباريات التي حمل فيها شارة القيادة',
  golden: 'المباريات التي سجّل فيها هدفًا ذهبيًا أو فضيًا',
  W: 'مباريات فاز فيها فريقه',
  D: 'مباريات تعادل فيها فريقه',
  L: 'مباريات خسر فيها فريقه',
}

function sentOff(e: Entry) {
  return e.cards.some((c) => c.card_type !== 'yellow')
}
function isFull(e: Entry) {
  return (
    !!e.app &&
    e.app.is_starter &&
    !e.app.participated_minute_unknown &&
    e.subbedOff === undefined &&
    !sentOff(e)
  )
}

const PRED: Record<FilterKey, (e: Entry) => boolean> = {
  all: () => true,
  starts: (e) => !!e.app?.is_starter,
  subs: (e) => !!e.app && !e.app.is_starter,
  subbed_off: (e) => e.subbedOff !== undefined,
  full: isFull,
  goals: (e) => e.goals.length > 0,
  pens: (e) => e.goals.some((g) => g.is_penalty),
  assists: (e) => e.assists > 0,
  missed: (e) => e.missedPens > 0,
  shootout: (e) => e.kicks.length > 0,
  yellow: (e) => e.cards.some((c) => c.card_type !== 'red'),
  sent_off: (e) => sentOff(e),
  golden: (e) => e.goals.some((g) => g.decisive),
  captain: (e) => !!e.app?.is_captain,
  W: (e) => resultFor(e.match, e.teamId) === 'W',
  D: (e) => resultFor(e.match, e.teamId) === 'D',
  L: (e) => resultFor(e.match, e.teamId) === 'L',
}

function ageFromDob(dob?: string | null): number | null {
  if (!dob) return null
  const b = new Date(dob)
  if (Number.isNaN(b.getTime())) return null
  const now = new Date()
  let age = now.getFullYear() - b.getFullYear()
  const m = now.getMonth() - b.getMonth()
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--
  return age
}

export function PlayerDetail() {
  const { id } = useParams()
  const { data: p, isLoading } = useQuery({
    queryKey: ['public-player', id],
    queryFn: async () => {
      const { data } = await supabase
        .from('players')
        .select('*, country:nationality_country_code(name_ar, flag_emoji)')
        .eq('id', id!)
        .single()
      return data as any
    },
  })
  const career = usePlayerCareer(id!)
  if (isLoading) return <Spinner />
  if (!p) return <p className="p-8 text-center text-zinc-500">غير موجود.</p>
  const entries = career.data?.entries ?? []
  const allCards = career.data?.cards ?? []
  const foreign =
    !!p.nationality_country_code && p.nationality_country_code !== 'BH'
  const age = ageFromDob(p.date_of_birth)
  const goals = entries.reduce((n, e) => n + e.goals.length, 0)
  const timedEntries = entries.filter((e) => e.app?.minutes_played != null)
  const minutes = timedEntries.length
    ? timedEntries.reduce((n, e) => n + e.app!.minutes_played!, 0)
    : null

  return (
    <div className="flex flex-col gap-5">
      {/* Hero */}
      <div
        className="relative overflow-hidden rounded-2xl text-white shadow-sm"
        style={{
          background:
            'linear-gradient(135deg, var(--color-brand-900), var(--color-brand-700) 60%, var(--color-brand-500))',
        }}
      >
        <div className="absolute end-3 top-3 z-10">
          <div className="flex items-center gap-2">
            <Link
              to={`/players/compare?ids=${id}`}
              className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white hover:bg-white/25"
            >
              قارن
            </Link>
            <EditLink to={`/admin/players/${id}/edit`} />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-5 p-5 sm:grid-cols-[auto_1fr_auto] sm:items-center sm:p-6">
          <StoredImage
            value={p.photo_url}
            alt={p.name_ar}
            className="size-24 rounded-full border-4 border-white/25 bg-white/10 object-cover"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-extrabold sm:text-3xl">
                {p.name_ar}
              </h1>
              {foreign && (
                <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px]">
                  أجنبي
                </span>
              )}
            </div>
            {p.known_as && (
              <p className="mt-0.5 text-sm text-white/80">«{p.known_as}»</p>
            )}
            <ShareButton
              className="mt-2 bg-white/15 text-white hover:bg-white/25"
              content={() => ({
                kicker: 'لاعب',
                title: p.name_ar,
                rows: [
                  { label: 'المباريات الموثقة', value: String(entries.length) },
                  { label: 'الأهداف', value: String(goals) },
                  ...(minutes != null
                    ? [{ label: 'الدقائق المعروفة', value: String(minutes) }]
                    : []),
                  ...(p.country
                    ? [{ label: 'الجنسية', value: p.country.name_ar }]
                    : []),
                ],
                path: `/players/${p.id}`,
                shareText: `${p.name_ar}: ${entries.length} مباراة موثقة، ${goals} هدف`,
                filename: 'bfa-player.png',
              })}
            />
            {(p.alt_names ?? []).length > 0 && (
              <p className="mt-0.5 text-xs text-white/70">
                يُكتب أيضًا: {p.alt_names.join('، ')}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/90">
              {p.country && (
                <InfoBit
                  label="الجنسية"
                  value={`${p.country.flag_emoji ?? ''} ${p.country.name_ar}`}
                />
              )}
              {(p.position || (p.other_positions ?? []).length > 0) && (
                <InfoBit
                  label="المركز"
                  value={[p.position, ...(p.other_positions ?? [])]
                    .filter(Boolean)
                    .map((x: string) => POSITION_LABELS[x] ?? x)
                    .join('، ')}
                />
              )}
              {p.preferred_foot && (
                <InfoBit
                  label="القدم"
                  value={FOOT_LABELS[p.preferred_foot] ?? p.preferred_foot}
                />
              )}
              {(p.date_of_birth || p.birth_place) && (
                <InfoBit
                  label="الميلاد"
                  value={[
                    p.date_of_birth &&
                      `${p.date_of_birth}${age != null && !p.death_date ? ` (${age} سنة)` : ''}`,
                    p.birth_place,
                  ]
                    .filter(Boolean)
                    .join(' — ')}
                />
              )}
              {p.death_date && <InfoBit label="الوفاة" value={p.death_date} />}
              {p.career_status && (
                <InfoBit
                  label="الحالة"
                  value={p.career_status === 'retired' ? 'معتزل' : 'مستمر'}
                />
              )}
              {p.height_cm && (
                <InfoBit label="الطول" value={`${p.height_cm} سم`} />
              )}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center sm:min-w-[280px]">
            <HeroKpi label="مباريات" value={entries.length} />
            <HeroKpi label="أهداف" value={goals} />
            <HeroKpi label="دقائق" value={minutes ?? '—'} />
          </div>
        </div>
      </div>

      {career.isLoading ? (
        <Spinner />
      ) : entries.length === 0 ? (
        <EmptyState title="لا مشاركات موثّقة بعد" />
      ) : (
        <Tabs
          items={[
            {
              id: 'overview',
              label: 'الإحصائيات',
              render: () => (
                <OverviewTab entries={entries} allCards={allCards} />
              ),
            },
            {
              id: 'matches',
              label: 'المباريات',
              render: () => (
                <MatchList
                  matches={entries.map((e) => e.match)}
                  perspective={teamOf(entries)}
                  extra={roleCell(entries)}
                  numbered
                />
              ),
            },
            {
              id: 'career',
              label: 'المسيرة',
              render: () => <CareerTab id={id!} entries={entries} />,
            },
            {
              id: 'goals',
              label: 'الأهداف',
              render: () => (
                <div className="flex flex-col gap-6">
                  <GoalsTab entries={entries} />
                  <GoalFacts id={id!} entries={entries} />
                </div>
              ),
            },
            {
              id: 'cards',
              label: 'البطاقات',
              render: () => <CardsTab cards={allCards} entries={entries} />,
            },
            {
              id: 'connections',
              label: 'الزملاء والمنافسون',
              render: () => <ConnectionsTab id={id!} entries={entries} />,
            },
          ]}
        />
      )}
    </div>
  )
}

const teamOf = (entries: Entry[]) => {
  const map = new Map(entries.map((e) => [e.match.id, e.teamId]))
  return (m: MatchRow) => map.get(m.id) ?? null
}

/** Trailing cell: role + minutes + goals for the player in that match. */
const roleCell = (entries: Entry[]) => {
  const map = new Map(entries.map((e) => [e.match.id, e]))
  return (m: MatchRow) => {
    const e = map.get(m.id)
    if (!e) return null
    const role = !e.app ? null : e.app.is_starter ? 'أساسي' : 'بديل'
    return (
      <span className="flex flex-col items-end gap-0.5">
        <span>
          {e.goals.length > 0 && (
            <span className="me-1 text-ink">
              {'⚽'.repeat(Math.min(e.goals.length, 4))}
              {e.goals.length > 4 ? `×${e.goals.length}` : ''}
            </span>
          )}
          {e.app?.is_captain && (
            <span className="me-1 rounded-full bg-brand-600 px-1 text-[9px] font-bold text-white">
              C
            </span>
          )}
          {role}
        </span>
        {e.app?.minutes_played != null && (
          <span className="ltr-nums">{e.app.minutes_played}'</span>
        )}
      </span>
    )
  }
}

function OverviewTab({
  entries,
  allCards,
}: {
  entries: Entry[]
  allCards: PCard[]
}) {
  const [filter, setFilter] = useState<FilterKey | null>(null)
  const count = (k: FilterKey) => entries.filter(PRED[k]).length
  const withApp = entries.filter((e) => e.app)
  // Minutes are summed only where recorded; none recorded shows "—", not 0.
  const timed = withApp.filter((e) => e.app!.minutes_played != null)
  const minutes = timed.reduce((n, e) => n + e.app!.minutes_played!, 0)
  const goals = entries.reduce((n, e) => n + e.goals.length, 0)
  const pens = entries.reduce(
    (n, e) => n + e.goals.filter((g) => g.is_penalty).length,
    0,
  )
  const missed = entries.reduce((n, e) => n + e.missedPens, 0)
  const assists = entries.reduce((n, e) => n + e.assists, 0)
  const kicks = entries.flatMap((e) => e.kicks)
  // Discipline counts every documented card, played or not (brief §35.10).
  const yellows = allCards.filter((c) => c.card_type !== 'red').length
  const sendOffs = allCards.filter((c) => c.card_type !== 'yellow').length
  const decisiveGoals = entries
    .flatMap((e) => e.goals)
    .filter((g) => g.decisive)
  const record = recordOf(
    entries.map((e) => e.match),
    teamOf(entries),
  )
  const noLineup = entries.length - withApp.length

  const tile = (
    k: FilterKey,
    label: string,
    value: React.ReactNode,
    extra?: { sub?: React.ReactNode; tone?: 'good' | 'bad' | 'warn' | 'brand' },
  ) => (
    <StatTile
      key={k}
      label={label}
      value={value}
      sub={extra?.sub}
      tone={extra?.tone}
      active={filter === k}
      onClick={() => setFilter(filter === k ? null : k)}
    />
  )

  const filtered = filter ? entries.filter(PRED[filter]) : []

  return (
    <div className="flex flex-col gap-6">
      <TileGrid>
        {tile('all', 'مباريات', entries.length, { tone: 'brand' })}
        {tile('starts', 'أساسي', count('starts'))}
        {tile('subs', 'دخل بديلًا', count('subs'))}
        {tile('subbed_off', 'استُبدل', count('subbed_off'))}
        {tile('full', 'مباراة كاملة', count('full'))}
        <StatTile
          label="دقائق اللعب"
          value={timed.length ? minutes.toLocaleString('en') : '—'}
          sub={
            timed.length
              ? `${Math.round(minutes / timed.length)} د/مباراة · ${timed.length} مباراة`
              : 'غير متوفرة'
          }
        />
        {tile('goals', 'أهداف', goals, {
          tone: 'brand',
          sub: entries.length
            ? `${(goals / entries.length).toFixed(2)} /مباراة`
            : undefined,
        })}
        {tile('pens', 'من ضربات جزاء', pens)}
        {tile('assists', 'تمريرات حاسمة', assists)}
        {decisiveGoals.length > 0 &&
          tile('golden', 'أهداف ذهبية / فضية', decisiveGoals.length, {
            tone: 'warn',
          })}
        {tile('missed', 'جزاء مهدرة', missed, {
          tone: missed ? 'bad' : undefined,
        })}
        {tile(
          'shootout',
          'ركلات ترجيح',
          kicks.length
            ? `${kicks.filter((k) => k.scored).length}/${kicks.length}`
            : 0,
        )}
        {tile('yellow', 'إنذارات', yellows, {
          tone: yellows ? 'warn' : undefined,
        })}
        {tile('sent_off', 'طرد', sendOffs, {
          tone: sendOffs ? 'bad' : undefined,
        })}
        {tile('captain', 'قائد الفريق', count('captain'))}
        {tile('W', 'فوز', record.w, { tone: 'good' })}
        {tile('D', 'تعادل', record.d)}
        {tile('L', 'خسارة', record.l, { tone: 'bad' })}
      </TileGrid>

      {noLineup > 0 && (
        <p className="-mt-3 text-xs text-ink-soft">
          تشمل المباريات <span className="ltr-nums">{noLineup}</span> مباراة
          ثبتت مشاركته فيها من حدث موثّق (هدف أو تبديل أو بطاقة داخل الملعب) دون
          تشكيلة، لذا لا تدخل في إحصائيات الأساسي/البديل والدقائق.
        </p>
      )}

      {filter && (
        <Section
          title={FILTER_TITLES[filter]}
          count={filtered.length}
          action={
            <button
              type="button"
              onClick={() => setFilter(null)}
              className="text-xs text-ink-soft hover:text-brand-700"
            >
              إغلاق ✕
            </button>
          }
        >
          <MatchList
            matches={filtered.map((e) => e.match)}
            perspective={teamOf(entries)}
            extra={roleCell(entries)}
            numbered
          />
        </Section>
      )}

      <Section title="نتائج فريقه حين شارك">
        <Card>
          <RecordBar r={record} />
        </Card>
      </Section>

      <Milestones entries={entries} />

      <Section title="حسب الفريق">
        <BreakdownTable
          head={['الفريق', 'مباريات', 'أساسي', 'أهداف', 'دقائق', 'من', 'إلى']}
          rows={groupRows(entries, (e) => ({
            key: e.teamId,
            label: (
              <Link
                to={`/clubs/${e.teamId}`}
                className="font-medium text-ink hover:text-brand-700"
              >
                {(e.match.home_team_id === e.teamId
                  ? e.match.home
                  : e.match.away
                )?.name_ar ?? '—'}
              </Link>
            ),
          }))}
        />
      </Section>

      <Section title="حسب البطولة">
        <BreakdownTable
          head={['البطولة', 'مباريات', 'أساسي', 'أهداف', 'دقائق', 'من', 'إلى']}
          rows={groupRows(entries, (e) => ({
            key: e.match.cs?.id ?? 'friendly',
            label: e.match.cs?.id ? (
              <Link
                to={`/competition-seasons/${e.match.cs.id}`}
                className="text-ink hover:text-brand-700"
              >
                {competitionLabel(e.match)}
              </Link>
            ) : (
              <span className="text-ink">مباريات ودية</span>
            ),
          }))}
        />
      </Section>

      <Section title="حسب الموسم">
        <BreakdownTable
          head={['الموسم', 'مباريات', 'أساسي', 'أهداف', 'دقائق', 'من', 'إلى']}
          rows={groupRows(entries, (e) => ({
            key: seasonLabel(e.match) ?? e.match.match_date.slice(0, 4),
            label: (
              <span className="ltr-nums text-ink">
                {seasonLabel(e.match) ?? e.match.match_date.slice(0, 4)}
              </span>
            ),
          })).sort((a, b) => String(b.key).localeCompare(String(a.key)))}
        />
      </Section>
    </div>
  )
}

/** Group entries into breakdown rows: matches, starts, goals, minutes, span. */
function groupRows(
  entries: Entry[],
  keyOf: (e: Entry) => { key: string; label: React.ReactNode },
) {
  const groups = new Map<string, { label: React.ReactNode; list: Entry[] }>()
  for (const e of entries) {
    const { key, label } = keyOf(e)
    const g = groups.get(key) ?? { label, list: [] }
    g.list.push(e)
    groups.set(key, g)
  }
  return [...groups.entries()]
    .map(([key, g]) => {
      const sorted = [...g.list].sort((a, b) => byDateAsc(a.match, b.match))
      return {
        key,
        n: g.list.length,
        cells: [
          g.label,
          g.list.length,
          g.list.filter((e) => e.app?.is_starter).length,
          <span key="g" className="font-bold text-brand-600">
            {g.list.reduce((n, e) => n + e.goals.length, 0)}
          </span>,
          g.list.reduce((n, e) => n + (e.app?.minutes_played ?? 0), 0),
          <span key="f" className="text-xs text-ink-soft">
            {sorted[0].match.match_date.slice(0, 4)}
          </span>,
          <span key="t" className="text-xs text-ink-soft">
            {sorted[sorted.length - 1].match.match_date.slice(0, 4)}
          </span>,
        ],
      }
    })
    .sort((a, b) => b.n - a.n)
}

function Milestones({ entries }: { entries: Entry[] }) {
  const asc = [...entries].sort((a, b) => byDateAsc(a.match, b.match))
  const goalEntries = asc.filter((e) => e.goals.length > 0)
  const best = [...entries].sort((a, b) => b.goals.length - a.goals.length)[0]
  const items = [
    { label: 'أول مباراة', e: asc[0] },
    { label: 'آخر مباراة', e: asc[asc.length - 1] },
    { label: 'أول هدف', e: goalEntries[0] },
    { label: 'آخر هدف', e: goalEntries[goalEntries.length - 1] },
    {
      label: 'أكثر أهداف في مباراة',
      e: best && best.goals.length > 1 ? best : undefined,
      note: best ? `${best.goals.length} أهداف` : '',
    },
  ].filter((x) => x.e)
  return (
    <Section title="محطات">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((x) => {
          const m = x.e!.match
          return (
            <Link
              key={x.label}
              to={`/matches/${m.id}`}
              className="rounded-xl border border-line bg-white p-3 hover:border-brand-400"
            >
              <p className="text-[11px] text-ink-soft">
                {x.label}
                {'note' in x && x.note ? ` · ${x.note}` : ''}
              </p>
              <p className="mt-1 truncate text-sm font-medium text-ink">
                {m.home?.name_ar}{' '}
                <Score
                  home={m.home_score}
                  away={m.away_score}
                  className="font-bold text-brand-700"
                />{' '}
                {m.away?.name_ar}
              </p>
              <p className="ltr-nums mt-0.5 text-[11px] text-ink-soft">
                {m.match_date}
              </p>
            </Link>
          )
        })}
      </div>
    </Section>
  )
}

function GoalsTab({ entries }: { entries: Entry[] }) {
  const goals = entries
    .flatMap((e) => e.goals.map((g) => ({ g, e })))
    .sort((a, b) => byDateDesc(a.e.match, b.e.match))
  const opponents = useMemo(() => {
    const map = new Map<string, { name: string; n: number; matches: number }>()
    for (const e of entries) {
      if (e.goals.length === 0) continue
      const opp =
        e.match.home_team_id === e.teamId ? e.match.away : e.match.home
      if (!opp) continue
      const cur = map.get(opp.id) ?? { name: opp.name_ar, n: 0, matches: 0 }
      cur.n += e.goals.length
      cur.matches++
      map.set(opp.id, cur)
    }
    return [...map.entries()].sort((a, b) => b[1].n - a[1].n)
  }, [entries])
  const buckets = useMemo(() => {
    const b = ['1-15', '16-30', '31-45', '46-60', '61-75', '76-90', '+90'].map(
      (label) => ({ label, n: 0 }),
    )
    let unknown = 0
    for (const { g } of goals) {
      if (g.minute == null) unknown++
      else if (g.minute > 90) b[6].n++
      else b[Math.min(5, Math.floor((Math.max(g.minute, 1) - 1) / 15))].n++
    }
    return { b, unknown }
  }, [goals])
  if (goals.length === 0) return <EmptyState title="لا أهداف موثّقة بعد" />
  const max = Math.max(1, ...buckets.b.map((x) => x.n))
  return (
    <div className="flex flex-col gap-6">
      <Section title="توقيت الأهداف">
        <Card>
          <div className="flex h-32 items-end gap-2">
            {buckets.b.map((x) => (
              <div
                key={x.label}
                className="flex flex-1 flex-col items-center gap-1"
              >
                <span className="ltr-nums text-xs font-bold text-ink">
                  {x.n}
                </span>
                <span
                  className="w-full rounded-t-md bg-brand-500"
                  style={{ height: `${(x.n / max) * 80}px` }}
                />
                <span className="ltr-nums text-[10px] text-ink-soft">
                  {x.label}
                </span>
              </div>
            ))}
          </div>
          {buckets.unknown > 0 && (
            <p className="mt-2 text-[11px] text-ink-soft">
              <span className="ltr-nums">{buckets.unknown}</span> هدف بدقيقة غير
              معروفة.
            </p>
          )}
        </Card>
      </Section>
      <Section title="ضد الفرق">
        <BreakdownTable
          head={['المنافس', 'أهداف', 'مباريات سجّل فيها']}
          rows={opponents.map(([oid, o]) => ({
            key: oid,
            cells: [
              <Link
                key="n"
                to={`/clubs/${oid}`}
                className="text-ink hover:text-brand-700"
              >
                {o.name}
              </Link>,
              <span key="g" className="font-bold text-brand-600">
                {o.n}
              </span>,
              o.matches,
            ],
          }))}
        />
      </Section>
      <Section title="جميع الأهداف" count={goals.length}>
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
          {goals.map(({ g, e }, i) => (
            <li key={g.id}>
              <Link
                to={`/matches/${e.match.id}`}
                className="grid min-h-12 grid-cols-[2rem_4rem_1fr_auto] items-center gap-2 px-3 text-sm hover:bg-ground"
              >
                <span className="ltr-nums text-xs text-ink-soft">
                  {goals.length - i}
                </span>
                <span className="ltr-nums font-bold text-brand-600">
                  {g.minute != null
                    ? `${g.minute}${g.stoppage_minute ? `+${g.stoppage_minute}` : ''}'`
                    : '—'}
                  {g.is_penalty && (
                    <span className="ms-1 text-[10px] font-normal text-ink-soft">
                      (ج)
                    </span>
                  )}
                </span>
                <span className="truncate text-ink">
                  ضد{' '}
                  {(e.match.home_team_id === e.teamId
                    ? e.match.away
                    : e.match.home
                  )?.name_ar ?? '—'}
                  <span className="ms-2 text-[11px] text-ink-soft">
                    {competitionLabel(e.match)}
                  </span>
                </span>
                <span className="ltr-nums text-xs text-ink-soft">
                  {e.match.match_date}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  )
}

function CardsTab({ cards, entries }: { cards: PCard[]; entries: Entry[] }) {
  if (cards.length === 0) return <EmptyState title="لا بطاقات موثّقة" />
  const teamOf = new Map(entries.map((e) => [e.match.id, e.teamId]))
  const label = {
    yellow: 'إنذار',
    second_yellow: 'إنذار ثانٍ وطرد',
    red: 'طرد مباشر',
  }
  const role: Record<string, string> = {
    bench: 'من دكة الاحتياط',
    substituted_off: 'بعد استبداله',
  }
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
      {cards.map((c) => {
        const team = c.team_id ?? teamOf.get(c.match_id)
        const opp = c.match.home_team_id === team ? c.match.away : c.match.home
        return (
          <li key={c.id}>
            <Link
              to={`/matches/${c.match.id}`}
              className="grid min-h-12 grid-cols-[auto_3rem_1fr_auto] items-center gap-3 px-3 text-sm hover:bg-ground"
            >
              <span
                title={label[c.card_type]}
                className={`inline-block h-4 w-3 rounded-[2px] ${
                  c.card_type === 'yellow' ? 'bg-amber-400' : 'bg-red-500'
                }`}
              />
              <span className="ltr-nums font-bold text-ink">
                {c.minute != null ? `${c.minute}'` : '—'}
              </span>
              <span className="truncate text-ink">
                {label[c.card_type]}
                {role[c.person_role] ? ` (${role[c.person_role]})` : ''} · ضد{' '}
                {opp?.name_ar ?? '—'}
              </span>
              <span className="ltr-nums text-xs text-ink-soft">
                {c.match.match_date}
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function InfoBit({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="text-white/60">{label}:</span>
      <span className="font-medium">{value}</span>
    </span>
  )
}

function HeroKpi({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl bg-white/10 p-3 backdrop-blur-sm">
      <p className="ltr-nums text-xl font-extrabold">{value}</p>
      <p className="mt-0.5 text-[11px] text-white/70">{label}</p>
    </div>
  )
}
