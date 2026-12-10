// Head-to-head centre (admin brief §1): two teams, unified filters (§1.13)
// kept in the URL, and one tab per record. Every tab reads the same filtered
// view, so all statistics follow the filters together.
import { ShareButton } from '@/components/ShareCard'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useTeams } from '@/lib/refData'
import { supabase } from '@/lib/supabase'
import { Combobox, type ComboOption } from '@/components/Combobox'
import { Crest } from '@/components/Crest'
import { Card, EmptyState, Spinner } from '@/components/ui'
import {
  FILTER_KEYS,
  applyFilters,
  buildParts,
  coverage,
  filterOptions,
  loadH2H,
  makeView,
  recOf,
  type Filters,
  type Opt,
  type Part,
  type View,
} from '@/lib/h2h'
import {
  BothClubsTab,
  CardsTab,
  CoachesTab,
  FinalsTab,
  GeneralTab,
  KeepersTab,
  MatchesTab,
  PenaltiesTab,
  PlayersTab,
  RefereesTab,
  ScorersTab,
  SpecialTab,
  StadiumsTab,
} from './h2hTabs'

const CATEGORIES = [
  { value: '', label: 'كل الفئات' },
  { value: 'club', label: 'الأندية' },
  { value: 'senior', label: 'المنتخبات الأولى' },
  { value: 'olympic', label: 'المنتخبات الأولمبية' },
  { value: 'u23', label: 'تحت 23' },
  { value: 'u20', label: 'الشباب (تحت 20)' },
  { value: 'u17', label: 'الناشئون (تحت 17)' },
  { value: 'u15', label: 'تحت 15' },
  { value: 'other', label: 'فئات أخرى' },
]

const TABS = [
  { id: 'general', label: 'السجل العام' },
  { id: 'matches', label: 'المباريات' },
  { id: 'scorers', label: 'الهدافون' },
  { id: 'players', label: 'المشاركات' },
  { id: 'keepers', label: 'حراس المرمى' },
  { id: 'cards', label: 'البطاقات' },
  { id: 'pens', label: 'ركلات الجزاء' },
  { id: 'special', label: 'أهداف مميزة' },
  { id: 'finals', label: 'النهائيات والحاسمة' },
  { id: 'stadiums', label: 'الملاعب' },
  { id: 'coaches', label: 'المدربون' },
  { id: 'referees', label: 'الحكام' },
  { id: 'both', label: 'لاعبون مثّلوا الناديين', clubsOnly: true },
] as const

const FIXED: Partial<Record<keyof Filters, (v: View) => Opt[]>> = {
  kind: () => [
    { value: 'official', label: 'رسمية' },
    { value: 'friendly', label: 'ودية' },
  ],
  venue: (v) => [
    { value: 'a_home', label: `على أرض ${v.name(v.a)}` },
    { value: 'b_home', label: `على أرض ${v.name(v.b)}` },
    { value: 'neutral', label: 'ملعب محايد' },
  ],
  result: (v) => [
    { value: 'a', label: `فوز ${v.name(v.a)}` },
    { value: 'd', label: 'تعادل' },
    { value: 'b', label: `فوز ${v.name(v.b)}` },
  ],
}
const FILTER_LABEL: Record<keyof Filters, string> = {
  comp: 'البطولة',
  season: 'الموسم',
  year: 'السنة',
  from: 'من تاريخ',
  to: 'إلى تاريخ',
  decade: 'العقد',
  kind: 'رسمية / ودية',
  stage: 'المرحلة',
  stadium: 'الملعب',
  country: 'الدولة المستضيفة',
  venue: 'الأرض',
  coach: 'المدرب',
  ref: 'الحكم',
  player: 'اللاعب',
  result: 'النتيجة',
  method: 'طريقة الحسم',
}

export function HeadToHead() {
  const [params, setParams] = useSearchParams()
  const a = params.get('a')
  const b = params.get('b')
  const cat = params.get('cat') ?? ''
  const tab = params.get('tab') ?? 'general'
  const teams = useTeams()

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, val] of Object.entries(changes))
      if (val) next.set(k, val)
      else next.delete(k)
    setParams(next, { replace: true })
  }

  const teamOptions: ComboOption[] = useMemo(
    () =>
      (teams.data ?? [])
        .filter((t) => {
          if (!cat) return true
          if (cat === 'club') return t.team_type === 'club'
          return t.team_type === 'national_team' && t.age_category === cat
        })
        .map((t) => ({ id: t.id, label: t.name_ar })),
    [teams.data, cat],
  )
  const typeOf = (id: string | null) =>
    teams.data?.find((t) => t.id === id)?.team_type

  const { data, isLoading } = useQuery({
    queryKey: ['h2h-full', a, b],
    enabled: !!a && !!b && a !== b,
    queryFn: () => loadH2H(a!, b!),
  })

  const filters: Filters = useMemo(() => {
    const f: Filters = {}
    for (const k of FILTER_KEYS) {
      const val = params.get(k)
      if (val) f[k] = val
    }
    return f
  }, [params])

  const parts = useMemo(() => (data ? buildParts(data) : null), [data])
  const options = useMemo(
    () => (data && parts ? filterOptions(data, parts) : null),
    [data, parts],
  )
  const view = useMemo(
    () =>
      data && parts
        ? makeView(data, parts, applyFilters(data, parts, filters))
        : null,
    [data, parts, filters],
  )
  const clubs = typeOf(a) === 'club' && typeOf(b) === 'club'
  const activeFilters = FILTER_KEYS.filter((k) => filters[k])

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-xl font-bold text-ink">المواجهات المباشرة</h1>
        <label className="flex items-center gap-2 text-xs text-ink-soft">
          الفئة
          <select
            value={cat}
            onChange={(e) => update({ cat: e.target.value || null })}
            className="min-h-9 rounded-lg border border-line bg-white px-2 text-xs text-ink"
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <Card>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
          <Combobox
            options={teamOptions}
            value={a}
            onChange={(v) => update({ a: v })}
            placeholder="الفريق الأول…"
          />
          <button
            type="button"
            onClick={() => update({ a: b, b: a })}
            disabled={!a && !b}
            className="mx-auto flex size-9 items-center justify-center rounded-full border border-line text-ink-soft hover:border-brand-400 hover:text-brand-700 disabled:opacity-40"
            aria-label="تبديل الفريقين"
            title="تبديل الفريقين"
          >
            ⇄
          </button>
          <Combobox
            options={teamOptions}
            value={b}
            onChange={(v) => update({ b: v })}
            placeholder="الفريق الثاني…"
          />
        </div>
      </Card>

      {!a || !b ? (
        <EmptyState title="اختر فريقين لعرض سجل المواجهات بينهما" />
      ) : a === b ? (
        <EmptyState title="اختر فريقين مختلفين" />
      ) : isLoading || !view || !options ? (
        <Spinner label="جارٍ تحليل المواجهات…" />
      ) : data!.matches.length === 0 ? (
        <EmptyState title="لا توجد مباريات موثقة بين الفريقين بعد" />
      ) : (
        <>
          <DerbyBanner a={a} b={b} />
          <Hero v={view} />

          <FilterPanel
            v={view}
            options={options}
            filters={filters}
            onChange={(k, val) => update({ [k]: val })}
            onClear={() =>
              update(Object.fromEntries(FILTER_KEYS.map((k) => [k, null])))
            }
          />

          <ScopeLine
            v={view}
            total={data!.matches.length}
            filtered={activeFilters.length > 0}
          />

          <div className="flex flex-col gap-4">
            <div
              role="tablist"
              className="-mx-1 flex gap-1 overflow-x-auto border-b border-line px-1"
            >
              {TABS.filter((t) => !('clubsOnly' in t) || clubs).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() =>
                    update({ tab: t.id === 'general' ? null : t.id })
                  }
                  className={`min-h-11 whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors ${
                    tab === t.id
                      ? 'border-brand-600 text-brand-700'
                      : 'border-transparent text-ink-soft hover:text-ink'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {view.ms.length === 0 ? (
              <EmptyState
                title="لا مباريات ضمن الفلاتر المختارة"
                hint="غيّر الفلاتر أو امسحها."
              />
            ) : (
              <Panel
                tab={tab === 'both' && !clubs ? 'general' : tab}
                v={view}
                allParts={[...parts!.values()]}
              />
            )}
          </div>
        </>
      )}
    </div>
  )
}

function Panel({
  tab,
  v,
  allParts,
}: {
  tab: string
  v: View
  allParts: Part[]
}) {
  switch (tab) {
    case 'matches':
      return <MatchesTab v={v} />
    case 'scorers':
      return <ScorersTab v={v} />
    case 'players':
      return <PlayersTab v={v} />
    case 'keepers':
      return <KeepersTab v={v} />
    case 'cards':
      return <CardsTab v={v} />
    case 'pens':
      return <PenaltiesTab v={v} />
    case 'special':
      return <SpecialTab v={v} />
    case 'finals':
      return <FinalsTab v={v} />
    case 'stadiums':
      return <StadiumsTab v={v} />
    case 'coaches':
      return <CoachesTab v={v} />
    case 'referees':
      return <RefereesTab v={v} />
    case 'both':
      return <BothClubsTab v={v} allParts={allParts} />
    default:
      return <GeneralTab v={v} />
  }
}

function Hero({ v }: { v: View }) {
  const r = recOf(v.played, v.a)
  const logo = (t: string) => {
    const m = v.d.matches.find(
      (x) => x.home_team_id === t || x.away_team_id === t,
    )
    return m
      ? m.home_team_id === t
        ? m.home?.logo_url
        : m.away?.logo_url
      : null
  }
  const side = (t: string, wins: number, goals: number, cls: string) => (
    <Link
      to={`/clubs/${t}`}
      className="flex flex-col items-center gap-1.5 text-center hover:opacity-90"
    >
      <Crest value={logo(t)} name={v.name(t)} size={56} />
      <span className="text-sm font-bold text-ink">{v.name(t)}</span>
      <span className={`ltr-nums text-3xl font-extrabold ${cls}`}>{wins}</span>
      <span className="text-[11px] text-ink-soft">
        فوز · الأهداف <span className="ltr-nums">{goals}</span>
      </span>
    </Link>
  )
  const total = r.n || 1
  return (
    <Card className="flex flex-col gap-4">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {side(v.a, r.aw, r.ag, 'text-brand-700')}
        <div className="flex flex-col items-center gap-1 px-2 text-center">
          <span className="ltr-nums text-2xl font-bold text-ink-soft">
            {r.d}
          </span>
          <span className="text-[11px] text-ink-soft">تعادل</span>
          <span className="mt-2 rounded-full bg-ground px-2.5 py-1 text-[11px] text-ink">
            المباريات: <span className="ltr-nums font-bold">{r.n}</span>
          </span>
          <ShareButton
            className="border border-line text-ink-soft hover:text-brand-700"
            content={() => ({
              kicker: 'المواجهات المباشرة',
              title: `${v.name(v.a)} × ${v.name(v.b)}`,
              rows: [
                { label: 'المباريات الموثقة', value: String(r.n) },
                { label: `فوز ${v.name(v.a)}`, value: String(r.aw) },
                { label: 'تعادل', value: String(r.d) },
                { label: `فوز ${v.name(v.b)}`, value: String(r.bw) },
                { label: `أهداف ${v.name(v.a)}`, value: String(r.ag) },
                { label: `أهداف ${v.name(v.b)}`, value: String(r.bg) },
              ],
              path: `/head-to-head?a=${v.a}&b=${v.b}`,
              shareText: `${v.name(v.a)} × ${v.name(v.b)}: ${r.n} مباراة — ${r.aw} فوز لـ${v.name(v.a)}، ${r.d} تعادل، ${r.bw} فوز لـ${v.name(v.b)}`,
              filename: 'bfa-head-to-head.png',
            })}
          />
        </div>
        {side(v.b, r.bw, r.bg, 'text-slate-700')}
      </div>
      {r.n > 0 && (
        <div
          className="flex h-2.5 overflow-hidden rounded-full bg-ground"
          aria-hidden
        >
          {r.aw > 0 && (
            <span
              className="bg-brand-600"
              style={{ width: `${(r.aw / total) * 100}%` }}
            />
          )}
          {r.d > 0 && (
            <span
              className="border-x-2 border-white bg-zinc-300"
              style={{ width: `${(r.d / total) * 100}%` }}
            />
          )}
          {r.bw > 0 && (
            <span
              className="bg-slate-600"
              style={{ width: `${(r.bw / total) * 100}%` }}
            />
          )}
        </div>
      )}
    </Card>
  )
}

function FilterPanel({
  v,
  options,
  filters,
  onChange,
  onClear,
}: {
  v: View
  options: ReturnType<typeof filterOptions>
  filters: Filters
  onChange: (k: keyof Filters, val: string | null) => void
  onClear: () => void
}) {
  const active = FILTER_KEYS.filter((k) => filters[k])
  const [open, setOpen] = useState(active.length > 0)
  const optsFor = (k: keyof Filters): Opt[] =>
    FIXED[k]?.(v) ??
    (options as unknown as Record<string, Opt[] | undefined>)[k] ??
    []
  const labelFor = (k: keyof Filters, val: string) =>
    k === 'from' || k === 'to'
      ? val
      : (optsFor(k).find((o) => o.value === val)?.label ?? val)
  const selects: (keyof Filters)[] = [
    'comp',
    'season',
    'year',
    'decade',
    'kind',
    'stage',
    'stadium',
    'country',
    'venue',
    'coach',
    'ref',
    'result',
    'method',
  ]
  return (
    <Card className="flex flex-col gap-3 !p-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex min-h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm font-medium text-ink hover:border-brand-400"
        >
          الفلاتر
          {active.length > 0 && (
            <span className="ltr-nums rounded-full bg-brand-600 px-1.5 text-[11px] text-white">
              {active.length}
            </span>
          )}
          <span aria-hidden className="text-ink-soft">
            {open ? '▴' : '▾'}
          </span>
        </button>
        {active.map((k) => (
          <span
            key={k}
            className="flex items-center gap-1 rounded-full bg-brand-50 py-1 ps-3 pe-1 text-xs text-brand-800"
          >
            <span className="text-brand-600">{FILTER_LABEL[k]}:</span>{' '}
            {labelFor(k, filters[k]!)}
            <button
              type="button"
              onClick={() => onChange(k, null)}
              className="flex size-5 items-center justify-center rounded-full hover:bg-brand-100"
              aria-label={`إزالة فلتر ${FILTER_LABEL[k]}`}
            >
              ✕
            </button>
          </span>
        ))}
        {active.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="text-xs font-medium text-ink-soft hover:text-brand-700 hover:underline"
          >
            مسح الكل
          </button>
        )}
      </div>
      {open && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {selects.map((k) => {
            const opts = optsFor(k)
            if (opts.length < 2 && !filters[k]) return null
            return (
              <label
                key={k}
                className="flex flex-col gap-1 text-[11px] text-ink-soft"
              >
                {FILTER_LABEL[k]}
                <select
                  value={filters[k] ?? ''}
                  onChange={(e) => onChange(k, e.target.value || null)}
                  className="min-h-9 rounded-lg border border-line bg-white px-2 text-xs text-ink outline-none focus:border-brand-500"
                >
                  <option value="">الكل</option>
                  {opts.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            )
          })}
          {options.player.length > 0 && (
            <div className="col-span-2 flex flex-col gap-1 text-[11px] text-ink-soft sm:col-span-1">
              {FILTER_LABEL.player}
              <Combobox
                options={options.player.map((o) => ({
                  id: o.value,
                  label: o.label,
                }))}
                value={filters.player ?? null}
                onChange={(val) => onChange('player', val)}
                placeholder="مباريات شارك فيها…"
              />
            </div>
          )}
          {(['from', 'to'] as const).map((k) => (
            <label
              key={k}
              className="flex flex-col gap-1 text-[11px] text-ink-soft"
            >
              {FILTER_LABEL[k]}
              <input
                type="date"
                dir="ltr"
                value={filters[k] ?? ''}
                onChange={(e) => onChange(k, e.target.value || null)}
                className="min-h-9 rounded-lg border border-line bg-white px-2 text-xs text-ink outline-none focus:border-brand-500"
              />
            </label>
          ))}
        </div>
      )}
    </Card>
  )
}

/** What the numbers below cover (brief §32: show the data scope). */
function ScopeLine({
  v,
  total,
  filtered,
}: {
  v: View
  total: number
  filtered: boolean
}) {
  const c = coverage(v)
  return (
    <p className="text-[12px] leading-relaxed text-ink-soft">
      {filtered ? (
        <>
          يعرض <span className="ltr-nums">{c.matches}</span> من{' '}
          <span className="ltr-nums">{total}</span> مواجهة موثقة.
        </>
      ) : (
        <>
          <span className="ltr-nums">{c.matches}</span> مواجهة موثقة
          {v.ms[0] && (
            <>
              {' '}
              (
              <span className="ltr-nums">{v.ms[0].match_date.slice(0, 4)}</span>
              –
              <span className="ltr-nums">
                {v.ms[v.ms.length - 1].match_date.slice(0, 4)}
              </span>
              )
            </>
          )}
          .
        </>
      )}{' '}
      التشكيلة متوفرة في <span className="ltr-nums">{c.withLineup}</span>،
      وأهداف مسجلة <span className="ltr-nums">{c.goalsRecorded}</span> من{' '}
      <span className="ltr-nums">{c.goalsInScores}</span> في النتائج، والحكم
      معروف في <span className="ltr-nums">{c.withReferee}</span> مواجهة.
    </p>
  )
}

/** Shown when the admin has registered this pair as a derby (brief §14). */
function DerbyBanner({ a, b }: { a: string; b: string }) {
  const { data } = useQuery({
    queryKey: ['derby-of', a, b],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('rivalries')
        .select('id, name_ar')
        .or(
          `and(team_a_id.eq.${a},team_b_id.eq.${b}),and(team_a_id.eq.${b},team_b_id.eq.${a})`,
        )
        .maybeSingle()
      return error ? null : (data as { id: string; name_ar: string } | null)
    },
  })
  if (!data) return null
  return (
    <Link
      to={`/encyclopedia/derbies/${data.id}`}
      className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 hover:border-amber-400"
    >
      <span>
        ⚔️ <b>{data.name_ar}</b>
      </span>
      <span className="text-xs">تاريخ المواجهة ←</span>
    </Link>
  )
}
