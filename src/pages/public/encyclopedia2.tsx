// Encyclopedia pages: finals (§15), notable events (§19), shirt numbers (§17),
// professional players (§16), transfers (§13) and interim coaches (§22).
import { periodSelect, periodText } from '@/lib/partialDate'
import { Suspense, lazy, type ReactNode, useMemo, useState } from 'react'
import { TransferNetwork } from '@/components/TransferNetwork'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useArchive } from '@/lib/archive'
import {
  EVENT_KINDS,
  finals,
  interimCoaches,
  notableEvents,
  professionals,
  shirtRegister,
  transfers,
  type EventKind,
  type StintRow,
} from '@/lib/encyclopedias'
import { methodLabel, methodOf, type HMatch } from '@/lib/h2h'
import { competitionLabel, pct } from '@/lib/stats'
import { normalizeAr } from '@/lib/normalize'
import { Combobox } from '@/components/Combobox'
import { Crest } from '@/components/Crest'
import { Score } from '@/components/Score'
import { Card, EmptyState, Input, Spinner } from '@/components/ui'
import { BreakdownTable, Section } from '@/components/stats'

// The world map (and its shapes) loads only on the professionals page.
const NationsMap = lazy(() =>
  import('@/components/NationsMap').then((m) => ({ default: m.NationsMap })),
)

const selectCls =
  'min-h-9 rounded-lg border border-line bg-white px-2 text-xs text-ink outline-none focus:border-brand-500'

function Page({
  title,
  intro,
  children,
}: {
  title: string
  intro: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link
          to="/encyclopedia"
          className="text-xs text-ink-soft hover:text-brand-700"
        >
          الموسوعة ←
        </Link>
        <h1 className="text-xl font-bold text-ink">{title}</h1>
        <p className="text-xs text-ink-soft">{intro}</p>
      </div>
      {children}
    </div>
  )
}

function MatchCell({ m }: { m: HMatch }) {
  return (
    <Link
      to={`/matches/${m.id}`}
      className="flex flex-col hover:text-brand-700"
    >
      <span className="flex flex-wrap items-center gap-1 text-sm text-ink">
        {m.home?.name_ar}{' '}
        <Score
          home={m.home_score}
          away={m.away_score}
          className="font-bold text-brand-700"
        />{' '}
        {m.away?.name_ar}
      </span>
      <span className="text-[11px] text-ink-soft">
        <span className="ltr-nums">{m.match_date}</span> · {competitionLabel(m)}
      </span>
    </Link>
  )
}

function Leaders({
  title,
  list,
  to,
  unit,
}: {
  title: string
  list: { id: string; name: string; n: number }[]
  to: (id: string) => string
  unit: string
}) {
  return (
    <Card className="flex flex-col gap-1.5 !p-4">
      <p className="text-xs font-bold text-ink">{title}</p>
      {list.length === 0 ? (
        <span className="text-xs text-ink-soft">لا بيانات موثقة</span>
      ) : (
        list.map((x) => (
          <div
            key={x.id}
            className="flex items-center justify-between gap-2 text-sm"
          >
            <Link
              to={to(x.id)}
              className="truncate text-ink hover:text-brand-700"
            >
              {x.name}
            </Link>
            <span className="shrink-0 text-xs text-ink-soft">
              <span className="ltr-nums font-bold text-ink">{x.n}</span> {unit}
            </span>
          </div>
        ))
      )}
    </Card>
  )
}

function useArchiveOr() {
  const a = useArchive()
  return a
}

// ---------------------------------------------------------------------------
// §15 Finals
// ---------------------------------------------------------------------------
export function FinalsEncyclopedia() {
  const a = useArchiveOr()
  const f = useMemo(() => (a.data ? finals(a.data) : null), [a.data])
  const name = (m: HMatch, t: string | null) =>
    t ? ((m.home_team_id === t ? m.home : m.away)?.name_ar ?? '—') : null
  return (
    <Page
      title="موسوعة نهائيات البطولات"
      intro="كل النهائيات الموثقة مع البطل والوصيف والحكم والمدربين والهدافين وطريقة الحسم. اضغط المباراة لعرض التشكيلات والمصادر والصور."
    >
      {!f ? (
        <Spinner />
      ) : f.rows.length === 0 ? (
        <EmptyState
          title="لا نهائيات موثقة بعد"
          hint="تُعرف النهائيات من مرحلة المباراة «النهائي»."
        />
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            <Leaders
              title="أكثر الأندية وصولًا للنهائيات"
              list={f.teams.map((t) => ({
                id: t.id,
                name: `${t.name} (${t.won} لقب)`,
                n: t.n,
              }))}
              to={(x) => `/clubs/${x}`}
              unit="نهائي"
            />
            <Leaders
              title="أكثر اللاعبين تسجيلًا في النهائيات"
              list={f.scorers}
              to={(x) => `/players/${x}`}
              unit="هدف"
            />
            <Leaders
              title="أكثر اللاعبين مشاركة في النهائيات"
              list={f.apps}
              to={(x) => `/players/${x}`}
              unit="نهائي"
            />
            <Leaders
              title="أكثر المدربين في النهائيات"
              list={f.coaches}
              to={(x) => `/coaches/${x}`}
              unit="نهائي"
            />
            <Leaders
              title="أكثر الحكام إدارة للنهائيات"
              list={f.refs}
              to={(x) => `/referees/${x}`}
              unit="نهائي"
            />
            <Leaders
              title="أكثر الملاعب استضافة للنهائيات"
              list={f.stadiums}
              to={(x) => `/stadiums/${x}`}
              unit="نهائي"
            />
          </div>
          <Section title="جميع النهائيات" count={f.rows.length}>
            <div className="flex flex-col gap-2">
              {f.rows.map((r) => {
                const m = r.match
                const meth = methodOf(m)
                return (
                  <Card key={m.id} className="flex flex-col gap-2 !p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <MatchCell m={m} />
                      <span className="flex flex-wrap gap-1.5 text-[11px]">
                        {r.leg && (
                          <span className="rounded-md bg-ground px-2 py-0.5">
                            {r.leg}
                          </span>
                        )}
                        {r.champion && (
                          <span className="rounded-md bg-amber-50 px-2 py-0.5 font-bold text-amber-800">
                            🏆 {name(m, r.champion) ?? '—'}
                          </span>
                        )}
                        {r.runnerUp && (
                          <span className="rounded-md bg-ground px-2 py-0.5 text-ink-soft">
                            🥈 {name(m, r.runnerUp)}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-soft">
                      {m.stadium && <span>🏟 {m.stadium.name_ar}</span>}
                      {r.referee && <span>الحكم: {r.referee}</span>}
                      {(m.home_coach || m.away_coach) && (
                        <span>
                          المدربان: {m.home_coach?.name_ar ?? '—'} /{' '}
                          {m.away_coach?.name_ar ?? '—'}
                        </span>
                      )}
                      {m.attendance != null && (
                        <span>
                          الحضور:{' '}
                          <span className="ltr-nums">
                            {m.attendance.toLocaleString('en')}
                          </span>
                        </span>
                      )}
                      {m.home_pens != null && (
                        <span>
                          ترجيح <Score home={m.home_pens} away={m.away_pens} />
                        </span>
                      )}
                      {meth && meth !== 'regulation' && (
                        <span className="text-amber-700">
                          {methodLabel(meth)}
                        </span>
                      )}
                    </div>
                    {r.scorers.length > 0 && (
                      <p className="text-xs text-ink">
                        ⚽{' '}
                        {r.scorers.map((s, i) => (
                          <span key={i}>
                            {s.pid ? (
                              <Link
                                to={`/players/${s.pid}`}
                                className="hover:text-brand-700"
                              >
                                {s.name}
                              </Link>
                            ) : (
                              s.name
                            )}{' '}
                            <span className="ltr-nums text-ink-soft">
                              {s.minute}
                            </span>
                            {i < r.scorers.length - 1 ? '، ' : ''}
                          </span>
                        ))}
                      </p>
                    )}
                  </Card>
                )
              })}
            </div>
          </Section>
          <p className="text-[11px] text-ink-soft">
            البطل والوصيف من سجل النسخة إن وُثق، وإلا من نتيجة النهائي (لا
            يُستنتج من مباراة ذهاب).
          </p>
        </>
      )}
    </Page>
  )
}

// ---------------------------------------------------------------------------
// §19 Notable events
// ---------------------------------------------------------------------------
export function EventsEncyclopedia() {
  const a = useArchiveOr()
  const [params, setParams] = useSearchParams()
  const kind = (params.get('kind') as EventKind) || 'own'
  const items = useMemo(
    () => (a.data ? notableEvents(a.data, kind) : null),
    [a.data, kind],
  )
  const teamName = (m: HMatch, t: string | null | undefined) =>
    t ? (m.home_team_id === t ? m.home : m.away)?.name_ar : null
  return (
    <Page
      title="سجلات الأحداث المميزة"
      intro="كل حدث مرتبط بالمباراة واللاعب والفريق والبطولة. أحداث مثل العودة في النتيجة تُحسب فقط في المباريات التي سُجلت جميع أهدافها بدقائقها."
    >
      <div className="flex flex-wrap gap-1.5">
        {EVENT_KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            onClick={() => setParams({ kind: k.id }, { replace: true })}
            aria-pressed={kind === k.id}
            className={`min-h-9 rounded-full border px-3 text-xs font-medium ${kind === k.id ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line bg-white text-ink-soft hover:text-ink'}`}
          >
            {k.label}
          </button>
        ))}
      </div>
      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState title="لا أحداث موثقة من هذا النوع" />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
          {items.map((x) => (
            <li
              key={x.key}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2"
            >
              <span className="min-w-0 flex-1">
                <MatchCell m={x.match} />
              </span>
              <span className="flex flex-col items-end text-xs">
                {x.who && (
                  <Link
                    to={`/players/${x.who.id}`}
                    className="font-medium text-ink hover:text-brand-700"
                  >
                    {x.who.name}
                  </Link>
                )}
                {teamName(x.match, x.teamId) && (
                  <span className="text-ink-soft">
                    {teamName(x.match, x.teamId)}
                  </span>
                )}
                <span className="text-amber-700">{x.note}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {items && items.length > 0 && (
        <p className="text-[11px] text-ink-soft">عدد الأحداث: {items.length}</p>
      )}
    </Page>
  )
}

// ---------------------------------------------------------------------------
// §17 Shirt numbers
// ---------------------------------------------------------------------------
export function ShirtsEncyclopedia() {
  const a = useArchiveOr()
  const [params, setParams] = useSearchParams()
  const team = params.get('team')
  const number = params.get('n') ?? ''
  const player = params.get('player')
  const season = params.get('season') ?? ''
  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }
  const all = useMemo(() => (a.data ? shirtRegister(a.data) : null), [a.data])
  const opts = useMemo(() => {
    const teams = new Map<string, string>()
    const players = new Map<string, string>()
    const seasons = new Set<string>()
    for (const r of all ?? []) {
      teams.set(r.teamId, r.team)
      players.set(r.playerId, r.name)
      for (const m of r.matches) {
        const s = m.cs?.season?.label ?? m.season?.label
        if (s) seasons.add(s)
      }
    }
    return {
      teams: [...teams.entries()],
      players: [...players.entries()],
      seasons: [...seasons].sort().reverse(),
    }
  }, [all])
  const rows = (all ?? [])
    .map((r) => ({
      ...r,
      matches: season
        ? r.matches.filter(
            (m) => (m.cs?.season?.label ?? m.season?.label) === season,
          )
        : r.matches,
    }))
    .filter((r) => r.matches.length > 0)
    .filter(
      (r) =>
        (!team || r.teamId === team) &&
        (!number || String(r.number) === number) &&
        (!player || r.playerId === player),
    )
    .sort((x, y) => x.number - y.number || y.matches.length - x.matches.length)
  return (
    <Page
      title="سجل أرقام القمصان"
      intro="الأرقام من تشكيلات المباريات الموثقة فقط، ولكل لاعب عدد المباريات التي سُجل فيها بالرقم. لا يُفترض أنه ارتدى الرقم طوال الموسم."
    >
      <Card className="grid grid-cols-2 gap-2 !p-3 sm:grid-cols-4">
        <Combobox
          options={opts.teams.map(([id, label]) => ({ id, label }))}
          value={team}
          onChange={(v) => set('team', v)}
          placeholder="النادي أو المنتخب…"
        />
        <select
          className={selectCls}
          value={season}
          onChange={(e) => set('season', e.target.value || null)}
          aria-label="الموسم"
        >
          <option value="">كل المواسم</option>
          {opts.seasons.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <Input
          type="number"
          dir="ltr"
          placeholder="رقم القميص"
          value={number}
          onChange={(e) => set('n', e.target.value || null)}
        />
        <Combobox
          options={opts.players.map(([id, label]) => ({ id, label }))}
          value={player}
          onChange={(v) => set('player', v)}
          placeholder="أرقام لاعب معين…"
        />
      </Card>
      {!all ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState
          title="لا أرقام قمصان مسجلة ضمن الاختيار"
          hint="تُضاف الأرقام في تشكيلة المباراة."
        />
      ) : (
        <BreakdownTable
          head={['الرقم', 'اللاعب', 'الفريق', 'مباريات بالرقم', 'الفترة']}
          rows={rows.map((r) => ({
            key: `${r.teamId}|${r.number}|${r.playerId}`,
            cells: [
              <span
                key="n"
                className="ltr-nums inline-flex size-8 items-center justify-center rounded-lg bg-brand-600 font-extrabold text-white"
              >
                {r.number}
              </span>,
              <Link
                key="p"
                to={`/players/${r.playerId}`}
                className="text-ink hover:text-brand-700"
              >
                {r.name}
              </Link>,
              <Link
                key="t"
                to={`/clubs/${r.teamId}`}
                className="text-ink-soft hover:text-brand-700"
              >
                {r.team}
              </Link>,
              r.matches.length,
              <span key="y" className="ltr-nums text-xs">
                {r.matches[0].match_date} →{' '}
                {r.matches[r.matches.length - 1].match_date}
              </span>,
            ],
          }))}
        />
      )}
    </Page>
  )
}

// ---------------------------------------------------------------------------
// §16 Professional players
// ---------------------------------------------------------------------------
export function ProsEncyclopedia() {
  const a = useArchiveOr()
  const p = useMemo(() => (a.data ? professionals(a.data) : null), [a.data])
  const [nat, setNat] = useState('')
  const [q, setQ] = useState('')
  if (!p) return <Spinner />
  const list = p.list
    .filter(
      (r) =>
        (!nat || r.country === nat) &&
        (!q || normalizeAr(r.name).includes(normalizeAr(q))),
    )
    .sort((x, y) => y.apps - x.apps)
  const max = Math.max(1, ...p.nations.map((n) => n.players.length))
  return (
    <Page
      title="موسوعة اللاعبين المحترفين"
      intro="اللاعبون غير البحرينيين الذين ثبتت مشاركتهم مع الأندية، حسب الجنسية والنادي والموسم والمركز."
    >
      {p.list.length === 0 ? (
        <EmptyState
          title="لا لاعبون محترفون موثقون بعد"
          hint="يُحدد المحترف من جنسيته المسجلة في صفحته."
        />
      ) : (
        <>
          <Section title="خريطة الجنسيات">
            <Suspense
              fallback={
                <div className="aspect-[96/50] w-full animate-pulse rounded-xl bg-ground" />
              }
            >
              <NationsMap
                nations={p.nations.map((n) => ({
                  code: n.code,
                  name: n.name,
                  flag: n.flag,
                  count: n.players.length,
                }))}
                selected={nat}
                onSelect={setNat}
              />
            </Suspense>
          </Section>
          <Section title="الجنسيات" count={p.nations.length}>
            <div className="flex flex-col gap-1.5">
              {p.nations.map((n) => (
                <button
                  key={n.code}
                  type="button"
                  onClick={() => setNat(nat === n.code ? '' : n.code)}
                  className={`grid grid-cols-[8rem_1fr_auto] items-center gap-3 rounded-lg px-2 py-1 text-start text-sm ${nat === n.code ? 'bg-brand-50' : 'hover:bg-ground'}`}
                >
                  <span className="truncate">
                    {n.flag} {n.name}
                  </span>
                  <span className="h-2.5 rounded-full bg-ground">
                    <span
                      className="block h-2.5 rounded-full bg-brand-600"
                      style={{ width: `${(n.players.length / max) * 100}%` }}
                    />
                  </span>
                  <span className="text-xs text-ink-soft">
                    <span className="ltr-nums font-bold text-ink">
                      {n.players.length}
                    </span>{' '}
                    لاعب · الأول {n.first?.name} (
                    <span className="ltr-nums">
                      {n.first?.first.slice(0, 4)}
                    </span>
                    )
                  </span>
                </button>
              ))}
            </div>
          </Section>
          <div className="grid gap-3 md:grid-cols-3">
            <Leaders
              title="الهدافون الأجانب التاريخيون"
              list={[...p.list]
                .sort((x, y) => y.goals - x.goals)
                .filter((x) => x.goals)
                .slice(0, 10)
                .map((x) => ({ id: x.pid, name: x.name, n: x.goals }))}
              to={(x) => `/players/${x}`}
              unit="هدف"
            />
            <Leaders
              title="أكثر المحترفين مشاركة"
              list={[...p.list]
                .sort((x, y) => y.apps - x.apps)
                .slice(0, 10)
                .map((x) => ({ id: x.pid, name: x.name, n: x.apps }))}
              to={(x) => `/players/${x}`}
              unit="مباراة"
            />
            <Leaders
              title="أكثر المحترفين تتويجًا"
              list={[...p.list]
                .sort((x, y) => y.titles - x.titles)
                .filter((x) => x.titles)
                .slice(0, 10)
                .map((x) => ({ id: x.pid, name: x.name, n: x.titles }))}
              to={(x) => `/players/${x}`}
              unit="بطولة"
            />
          </div>
          <Section title="اللاعبون" count={list.length}>
            <Input
              placeholder="بحث عن لاعب…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <BreakdownTable
              head={[
                'اللاعب',
                'الجنسية',
                'المركز',
                'الأندية',
                'المواسم',
                'مباريات',
                'أهداف',
                'بطولات',
              ]}
              rows={list.map((r) => ({
                key: r.pid,
                cells: [
                  <Link
                    key="p"
                    to={`/players/${r.pid}`}
                    className="text-ink hover:text-brand-700"
                  >
                    {r.name}
                  </Link>,
                  `${r.flag ?? ''} ${r.countryName}`,
                  { GK: 'حارس', DF: 'مدافع', MF: 'وسط', FW: 'مهاجم' }[
                    r.position ?? ''
                  ] ?? '—',
                  <span key="c" className="text-xs">
                    {r.clubs.map(([id, n], i) => (
                      <span key={id}>
                        <Link
                          to={`/clubs/${id}`}
                          className="hover:text-brand-700"
                        >
                          {n}
                        </Link>
                        {i < r.clubs.length - 1 ? '، ' : ''}
                      </span>
                    ))}
                  </span>,
                  <span key="s" className="ltr-nums text-xs">
                    {r.seasons.join('، ') || '—'}
                  </span>,
                  r.apps,
                  r.goals,
                  r.titles || '—',
                ],
              }))}
            />
          </Section>
        </>
      )}
    </Page>
  )
}

// ---------------------------------------------------------------------------
// §13 Transfers
// ---------------------------------------------------------------------------
export function TransfersEncyclopedia() {
  const a = useArchiveOr()
  const loans = useQuery({
    queryKey: ['enc-loans'],
    queryFn: async () => {
      const { data } = await supabase
        .from('player_team_affiliations')
        .select(
          `id, ${periodSelect('start', 'end')}, transfer_type, player:player_id(id, name_ar), team:team_id(id, name_ar, country_code)`,
        )
        .order('start_date', { ascending: false, nullsFirst: false })
      return (data ?? []) as any[]
    },
  })
  const clubs = useQuery({
    queryKey: ['enc-club-countries'],
    queryFn: async () => {
      const { data } = await supabase
        .from('teams')
        .select('id, country_code')
        .eq('team_type', 'club')
      return new Map(
        ((data ?? []) as { id: string; country_code: string | null }[]).map(
          (t) => [t.id, t.country_code],
        ),
      )
    },
  })
  const t = useMemo(
    () => (a.data && clubs.data ? transfers(a.data, clubs.data) : null),
    [a.data, clubs.data],
  )
  const [scope, setScope] = useState<'' | 'local' | 'abroad' | 'return'>('')
  if (!t) return <Spinner />
  const moves = t.moves.filter((m) =>
    scope === 'local'
      ? m.from.country === 'BH' && m.to.country === 'BH'
      : scope === 'abroad'
        ? m.from.country !== m.to.country
        : scope === 'return'
          ? m.isReturn
          : true,
  )
  const bySeason = new Map<string, number>()
  for (const m of t.moves)
    bySeason.set(m.season ?? '—', (bySeason.get(m.season ?? '—') ?? 0) + 1)
  return (
    <Page
      title="موسوعة انتقالات اللاعبين"
      intro="الانتقالات مستخرجة من تتابع الأندية في المباريات الموثقة (آخر مباراة مع نادٍ ثم أول مباراة مع التالي)، والإعارات من سجلات التسجيل التي تضيفها الإدارة."
    >
      <div className="flex flex-wrap gap-1.5">
        {[
          ['', 'كل الانتقالات'],
          ['local', 'محلية'],
          ['abroad', 'خارجية'],
          ['return', 'العودة لنادٍ سابق'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setScope(id as typeof scope)}
            aria-pressed={scope === id}
            className={`min-h-9 rounded-full border px-3 text-xs font-medium ${scope === id ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line bg-white text-ink-soft'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {moves.length > 1 && (
        <Section title="شبكة الانتقالات">
          <TransferNetwork moves={moves} />
        </Section>
      )}
      <Section title="الانتقالات" count={moves.length}>
        {moves.length === 0 ? (
          <EmptyState title="لا انتقالات موثقة ضمن الاختيار" />
        ) : (
          <BreakdownTable
            head={[
              'اللاعب',
              'من',
              'إلى',
              'آخر مباراة مع الأول',
              'أول مباراة مع الثاني',
              '',
            ]}
            rows={moves.map((m, i) => ({
              key: `${m.playerId}-${i}`,
              cells: [
                <Link
                  key="p"
                  to={`/players/${m.playerId}`}
                  className="text-ink hover:text-brand-700"
                >
                  {m.name}
                </Link>,
                <Link
                  key="f"
                  to={`/clubs/${m.from.id}`}
                  className="hover:text-brand-700"
                >
                  {m.from.name}
                </Link>,
                <Link
                  key="t"
                  to={`/clubs/${m.to.id}`}
                  className="hover:text-brand-700"
                >
                  {m.to.name}
                </Link>,
                <span key="l" className="ltr-nums text-xs">
                  {m.lastDate}
                </span>,
                <span key="n" className="ltr-nums text-xs">
                  {m.firstDate}
                </span>,
                m.isReturn ? (
                  <span key="r" className="text-xs text-amber-700">
                    عودة
                  </span>
                ) : (
                  ''
                ),
              ],
            }))}
          />
        )}
      </Section>
      <div className="grid gap-3 md:grid-cols-3">
        <Leaders
          title="أكثر الأندية تبادلًا للاعبين"
          list={t.pairs.slice(0, 10).map((p) => ({
            id: `${p.a}|${p.b}`,
            name: `${p.an} ↔ ${p.bn}`,
            n: p.n,
          }))}
          to={(x) => `/head-to-head?a=${x.split('|')[0]}&b=${x.split('|')[1]}`}
          unit="لاعب"
        />
        <Leaders
          title="لاعبون مثّلوا أكثر الأندية"
          list={t.travellers
            .slice(0, 10)
            .map((x) => ({ id: x.pid, name: x.name, n: x.n }))}
          to={(x) => `/players/${x}`}
          unit="أندية"
        />
        <Leaders
          title="الانتقالات حسب الموسم"
          list={[...bySeason.entries()]
            .sort((x, y) => y[0].localeCompare(x[0]))
            .map(([s, n]) => ({ id: s, name: s, n }))}
          to={() => '/encyclopedia/transfers'}
          unit="انتقال"
        />
      </div>
      <Section
        title="الإعارات والتسجيلات الموثقة"
        count={(loans.data ?? []).length}
      >
        {(loans.data ?? []).length === 0 ? (
          <p className="text-xs text-ink-soft">
            لا إعارات أو فترات تسجيل مسجلة بعد. تُضاف من صفحة اللاعب في الإدارة.
          </p>
        ) : (
          <BreakdownTable
            head={['اللاعب', 'النادي', 'النوع', 'من', 'إلى']}
            rows={loans.data!.map((x) => ({
              key: x.id,
              cells: [
                <Link
                  key="p"
                  to={`/players/${x.player?.id}`}
                  className="text-ink hover:text-brand-700"
                >
                  {x.player?.name_ar}
                </Link>,
                x.team?.name_ar,
                {
                  loan: 'إعارة',
                  transfer: 'انتقال',
                  free: 'انتقال حر',
                  return: 'عودة من إعارة',
                  youth: 'من الفئات السنية',
                }[x.transfer_type as string] ??
                  x.transfer_type ??
                  '—',
                <span key="f" className="text-xs">
                  {periodText(x, 'start') ?? '؟'}
                </span>,
                <span key="e" className="text-xs">
                  {periodText(x, 'end') ?? '…'}
                </span>,
              ],
            }))}
          />
        )}
      </Section>
      <p className="text-[11px] text-ink-soft">
        شبكة العلاقات بين الأندية معروضة حاليًا كقائمة «أكثر الأندية تبادلًا»؛
        الخريطة التفاعلية تأتي لاحقًا.
      </p>
    </Page>
  )
}

// ---------------------------------------------------------------------------
// §22 Interim coaches
// ---------------------------------------------------------------------------
export function InterimCoachesEncyclopedia() {
  const a = useArchiveOr()
  const stints = useQuery({
    queryKey: ['enc-stints'],
    queryFn: async () => {
      const { data } = await supabase
        .from('coaching_stints')
        .select(
          `id, coach_id, team_id, ${periodSelect('start', 'end')}, role, notes, coach:coach_id(id, name_ar, photo_url), team:team_id(id, name_ar, logo_url)`,
        )
        .in('role', ['interim', 'caretaker'])
      return (data ?? []) as unknown as StintRow[]
    },
  })
  const rows = useMemo(
    () => (a.data && stints.data ? interimCoaches(a.data, stints.data) : null),
    [a.data, stints.data],
  )
  return (
    <Page
      title="سجل المدربين المؤقتين"
      intro="الفترات المسجلة بصفة «مدرب مؤقت» أو «مدرب طوارئ» من لوحة التحكم، مع مبارياتها ونتائجها والمدرب السابق واللاحق."
    >
      {!rows ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState
          title="لا فترات تدريب مؤقتة مسجلة بعد"
          hint="تُضاف من صفحة المدرب في الإدارة ← الفترات التدريبية."
        />
      ) : (
        <BreakdownTable
          head={[
            'المدرب',
            'الفريق',
            'الفترة',
            'مباريات',
            'فوز',
            'تعادل',
            'خسارة',
            'نسبة الفوز',
            'السابق',
            'اللاحق',
            'البطولات',
            'سبب التكليف',
          ]}
          rows={rows.map((r) => ({
            key: r.stint.id,
            cells: [
              <Link
                key="c"
                to={`/coaches/${r.stint.coach_id}`}
                className="flex items-center gap-2 text-ink hover:text-brand-700"
              >
                <Crest
                  value={r.stint.coach?.photo_url}
                  name={r.stint.coach?.name_ar}
                  size={22}
                />
                {r.stint.coach?.name_ar}
              </Link>,
              <Link
                key="t"
                to={`/clubs/${r.stint.team_id}`}
                className="hover:text-brand-700"
              >
                {r.stint.team?.name_ar}
              </Link>,
              <span key="d" className="text-xs">
                {periodText(r.stint, 'start') ??
                  r.matches[0]?.match_date ??
                  '؟'}{' '}
                →{' '}
                {periodText(r.stint, 'end') ??
                  r.matches[r.matches.length - 1]?.match_date ??
                  '…'}
              </span>,
              r.rec.n,
              r.rec.w,
              r.rec.d,
              r.rec.l,
              `${pct(r.rec.w, r.rec.n)}%`,
              r.prev ? (
                <Link
                  key="p"
                  to={`/coaches/${r.prev.id}`}
                  className="text-xs hover:text-brand-700"
                >
                  {r.prev.name_ar}
                </Link>
              ) : (
                '—'
              ),
              r.next ? (
                <Link
                  key="n"
                  to={`/coaches/${r.next.id}`}
                  className="text-xs hover:text-brand-700"
                >
                  {r.next.name_ar}
                </Link>
              ) : (
                '—'
              ),
              <span key="b" className="text-xs">
                {r.comps.join('، ') || '—'}
              </span>,
              <span key="r" className="text-xs">
                {r.stint.notes ?? '—'}
              </span>,
            ],
          }))}
        />
      )}
    </Page>
  )
}
