// Encyclopedia (admin brief Phase 3): a hub plus the historical records
// encyclopedia (§9) and the all-time league table (§10).
import { Fragment, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTeams } from '@/lib/refData'
import {
  manualRecordLink,
  useManualRecords,
  type ManualRecord,
} from '@/lib/manualRecords'
import { useArchive } from '@/lib/archive'
import {
  computeGlobalRecords,
  type GRecord,
  type RecFilters,
} from '@/lib/globalRecords'
import {
  allTimeTable,
  leagueOptions,
  type PointsMode,
} from '@/lib/allTimeTable'
import { Combobox } from '@/components/Combobox'
import { Crest } from '@/components/Crest'
import { ShareButton } from '@/components/ShareCard'
import { Score } from '@/components/Score'
import { Card, EmptyState, Spinner } from '@/components/ui'
import { pct, signed } from '@/lib/stats'

const ENCYCLOPEDIA_SECTIONS = [
  {
    to: '/encyclopedia/records',
    title: 'الأرقام القياسية التاريخية',
    text: 'الهدافون والأكثر مشاركة وتتويجًا، أسرع الأهداف، أكبر النتائج، السلاسل، وغيرها — قابلة للتصفية.',
    icon: '🏅',
  },
  {
    to: '/encyclopedia/all-time-table',
    title: 'الترتيب التاريخي للدوري',
    text: 'جدول يجمع نتائج الأندية عبر كل المواسم، بنظام النقاط الأصلي أو الموحد.',
    icon: '📊',
  },
  {
    to: '/encyclopedia/derbies',
    title: 'الديربيات والمواجهات التاريخية',
    text: 'المواجهات التي حددتها الإدارة: تعريفها، سجلها، هدافوها، نهائياتها والمشتركون فيها.',
    icon: '⚔️',
  },
  {
    to: '/encyclopedia/families',
    title: 'العائلات الكروية',
    text: 'الآباء والأبناء والإخوة من لاعبين ومدربين وحكام، موثقة من مصادر مؤكدة.',
    icon: '👨‍👦',
  },
  {
    to: '/encyclopedia/historical-clubs',
    title: 'الأندية التاريخية والاندماجات',
    text: 'الأندية التي تغيرت أسماؤها أو اندمجت أو توقفت أو عادت.',
    icon: '🏛️',
  },
  {
    to: '/encyclopedia/finals',
    title: 'نهائيات البطولات',
    text: 'كل النهائيات مع الأبطال والهدافين والحكام والمدربين، وأكثر الأندية واللاعبين حضورًا فيها.',
    icon: '🏆',
  },
  {
    to: '/encyclopedia/events',
    title: 'الأحداث المميزة',
    text: 'الأهداف العكسية والذهبية، الهاتريك، ركلات الجزاء والترجيح، الطرد، العودة في النتيجة، النتائج الاعتبارية…',
    icon: '⚡',
  },
  {
    to: '/encyclopedia/transfers',
    title: 'انتقالات اللاعبين',
    text: 'الانتقالات بين الأندية والإعارات والعودة، وأكثر الأندية تبادلًا للاعبين.',
    icon: '🔁',
  },
  {
    to: '/encyclopedia/professionals',
    title: 'اللاعبون المحترفون',
    text: 'المحترفون حسب الجنسية والنادي، الهدافون الأجانب، وأول لاعب من كل جنسية.',
    icon: '🌍',
  },
  {
    to: '/encyclopedia/shirts',
    title: 'أرقام القمصان',
    text: 'من ارتدى كل رقم في كل فريق وموسم، وكل الأرقام التي ارتداها لاعب.',
    icon: '👕',
  },
  {
    to: '/encyclopedia/interim-coaches',
    title: 'المدربون المؤقتون',
    text: 'الفترات المؤقتة ونتائجها والمدرب السابق واللاحق.',
    icon: '⏱️',
  },
]

export function EncyclopediaHub() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-bold text-ink">الموسوعة</h1>
        <p className="text-sm text-ink-soft">
          موسوعات إحصائية تُحسب تلقائيًا من كل ما هو موثق في الأرشيف.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {ENCYCLOPEDIA_SECTIONS.map((s) => (
          <Link
            key={s.to}
            to={s.to}
            className="flex gap-3 rounded-2xl border border-line bg-white p-4 hover:border-brand-400"
          >
            <span className="text-3xl" aria-hidden>
              {s.icon}
            </span>
            <span className="flex flex-col gap-1">
              <span className="font-bold text-ink">{s.title}</span>
              <span className="text-xs leading-relaxed text-ink-soft">
                {s.text}
              </span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}

function useParamState() {
  const [params, setParams] = useSearchParams()
  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes))
      if (v) next.set(k, v)
      else next.delete(k)
    setParams(next, { replace: true })
  }
  return { params, set }
}

const selectCls =
  'min-h-9 rounded-lg border border-line bg-white px-2 text-xs text-ink outline-none focus:border-brand-500'

// ---------------------------------------------------------------------------
// §9 Records encyclopedia
// ---------------------------------------------------------------------------
export function RecordsEncyclopedia() {
  const { params, set } = useParamState()
  const archive = useArchive()
  const teams = useTeams()
  const f: RecFilters = {
    team: params.get('team') ?? undefined,
    kind: (params.get('kind') as RecFilters['kind']) ?? undefined,
    comp: params.get('comp') ?? undefined,
    season: params.get('season') ?? undefined,
    from: params.get('from') ?? undefined,
    to: params.get('to') ?? undefined,
  }
  const key = JSON.stringify(f)
  const records = useMemo(
    () =>
      archive.data
        ? computeGlobalRecords(archive.data, JSON.parse(key) as RecFilters)
        : null,
    [archive.data, key],
  )
  const opts = useMemo(() => {
    if (!archive.data) return { comps: [], seasons: [] }
    const comps = new Map<string, string>()
    const seasons = new Set<string>()
    for (const m of archive.data.matches) {
      comps.set(
        m.cs?.competition?.id ?? 'friendly',
        m.cs?.competition?.name_ar ?? 'مباريات ودية',
      )
      const s = m.cs?.season?.label ?? m.season?.label
      if (s) seasons.add(s)
    }
    return {
      comps: [...comps.entries()].sort((a, b) =>
        a[1].localeCompare(b[1], 'ar'),
      ),
      seasons: [...seasons].sort().reverse(),
    }
  }, [archive.data])
  const [open, setOpen] = useState<string | null>(null)
  // Manual records apply to the whole archive, so they are shown beside the
  // calculated figures only when no filter is active.
  const manual = useManualRecords()
  const filtered = Object.values(f).some(Boolean)
  const knownIds = new Set((records ?? []).map((r) => r.id))
  const manualByKey = new Map<string, ManualRecord[]>()
  for (const m of manual.data ?? [])
    if (m.record_key && knownIds.has(m.record_key))
      manualByKey.set(m.record_key, [
        ...(manualByKey.get(m.record_key) ?? []),
        m,
      ])
  const standalone = (manual.data ?? []).filter(
    (m) => !m.record_key || !knownIds.has(m.record_key),
  )
  const groups = useMemo(() => {
    const g = new Map<string, GRecord[]>()
    for (const r of records ?? [])
      g.set(r.group, [...(g.get(r.group) ?? []), r])
    return [...g.entries()]
  }, [records])
  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link
          to="/encyclopedia"
          className="text-xs text-ink-soft hover:text-brand-700"
        >
          الموسوعة ←
        </Link>
        <h1 className="text-xl font-bold text-ink">
          الأرقام القياسية التاريخية
        </h1>
        <p className="text-xs text-ink-soft">
          تُحسب من كل المباريات الموثقة. اضغط أي رقم لعرض الترتيب الكامل
          والمباريات التي استُخرج منها.
        </p>
      </div>
      <Card className="grid grid-cols-2 gap-2 !p-3 sm:grid-cols-3 lg:grid-cols-4">
        <div className="col-span-2">
          <Combobox
            options={(teams.data ?? []).map((t) => ({
              id: t.id,
              label: t.name_ar,
            }))}
            value={f.team ?? null}
            onChange={(v) => set({ team: v })}
            placeholder="كل الفرق…"
          />
        </div>
        <select
          className={selectCls}
          value={f.kind ?? ''}
          onChange={(e) => set({ kind: e.target.value || null })}
          aria-label="النوع"
        >
          <option value="">الأندية والمنتخبات</option>
          <option value="club">الأندية</option>
          <option value="national">المنتخبات</option>
        </select>
        <select
          className={selectCls}
          value={f.comp ?? ''}
          onChange={(e) => set({ comp: e.target.value || null })}
          aria-label="البطولة"
        >
          <option value="">كل البطولات</option>
          {opts.comps.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select
          className={selectCls}
          value={f.season ?? ''}
          onChange={(e) => set({ season: e.target.value || null })}
          aria-label="الموسم"
        >
          <option value="">كل المواسم</option>
          {opts.seasons.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <div className="col-span-2 flex items-center gap-1 sm:col-span-3 lg:col-span-2">
          <input
            type="date"
            dir="ltr"
            aria-label="من تاريخ"
            className={`${selectCls} w-full`}
            value={f.from ?? ''}
            onChange={(e) => set({ from: e.target.value || null })}
          />
          <input
            type="date"
            dir="ltr"
            aria-label="إلى تاريخ"
            className={`${selectCls} w-full`}
            value={f.to ?? ''}
            onChange={(e) => set({ to: e.target.value || null })}
          />
        </div>
      </Card>
      {standalone.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-bold text-ink">أرقام موثقة من المصادر</h2>
          <p className="text-xs text-ink-soft">
            مُدخلة يدويًا من المصادر، ولا تتأثر بالفلاتر.
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {standalone.map((m) => (
              <ManualRecordCard key={m.id} m={m} />
            ))}
          </div>
        </section>
      )}
      {archive.isLoading || !records ? (
        <Spinner label="جارٍ حساب الأرقام من الأرشيف…" />
      ) : (
        groups.map(([group, list]) => (
          <section key={group} className="flex flex-col gap-2">
            <h2 className="font-bold text-ink">{group}</h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((r) => (
                <RecordCard
                  key={r.id}
                  r={r}
                  open={open === r.id}
                  onToggle={() => setOpen(open === r.id ? null : r.id)}
                  manual={filtered ? [] : (manualByKey.get(r.id) ?? [])}
                />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  )
}

function ManualRecordCard({ m }: { m: ManualRecord }) {
  const to = manualRecordLink(m)
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-line bg-white p-3">
      <span className="flex items-center gap-2 text-[11px] text-ink-soft">
        {m.title}
        <ManualBadge />
      </span>
      <span className="flex items-baseline justify-between gap-2">
        {to ? (
          <Link
            to={to}
            className="text-sm font-bold text-ink hover:text-brand-700"
          >
            {m.holder}
          </Link>
        ) : (
          <span className="text-sm font-bold text-ink">{m.holder}</span>
        )}
        <span className="font-extrabold text-brand-700">{m.value}</span>
      </span>
      <ManualMeta m={m} />
    </div>
  )
}

const ManualBadge = () => (
  <span className="rounded bg-amber-50 px-1.5 text-[10px] font-bold text-amber-800">
    موثق يدويًا
  </span>
)

function ManualMeta({ m }: { m: ManualRecord }) {
  const bits = [
    m.period,
    m.scope,
    m.record_date,
    m.source && `المصدر: ${m.source.title}`,
  ].filter(Boolean)
  return (
    <>
      {bits.length > 0 && (
        <span className="text-[11px] text-ink-soft">{bits.join(' · ')}</span>
      )}
      {m.notes && <span className="text-[11px] text-ink-soft">{m.notes}</span>}
    </>
  )
}

function RecordCard({
  r,
  open,
  onToggle,
  manual,
}: {
  r: GRecord
  open: boolean
  onToggle: () => void
  manual: ManualRecord[]
}) {
  const top = r.items[0]
  const tied = top
    ? r.items.filter((x) => x.value === top.value && !x.match).length
    : 0
  return (
    <div
      className={`flex flex-col rounded-xl border bg-white ${open ? 'border-brand-400 sm:col-span-2 lg:col-span-3' : 'border-line'}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex items-center gap-3 p-3 text-start"
        disabled={!top && !r.pending?.length}
      >
        {top && !top.match && (
          <Crest value={top.photo} name={top.label} size={36} />
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[11px] text-ink-soft">{r.title}</span>
          {top ? (
            <>
              <span className="truncate text-sm font-bold text-ink">
                {top.label}
                {tied > 1 && (
                  <span className="text-xs font-normal text-ink-soft">
                    {' '}
                    و{tied - 1} آخرون
                  </span>
                )}
              </span>
              {top.match && <MatchLine m={top.match} plain />}
            </>
          ) : (
            <span className="text-sm text-ink-soft">
              {r.pending?.length ? 'لا أعمار دقيقة موثقة' : 'لا بيانات موثقة'}
            </span>
          )}
          {(r.pending?.length ?? 0) > 0 && (
            <span className="mt-0.5 text-[10px] text-amber-700">
              {top ? 'قد يتغير: ' : ''}
              {r.pending!.length} بتاريخ ميلاد غير مكتمل
            </span>
          )}
        </span>
        {top && (
          <span className="shrink-0 text-end">
            <span className="ltr-nums block text-lg font-extrabold text-brand-700">
              {top.display ?? top.value}
            </span>
            {r.unit && (
              <span className="text-[10px] text-ink-soft">{r.unit}</span>
            )}
          </span>
        )}
      </button>
      {manual.map((m) => (
        <div
          key={m.id}
          className="flex flex-col gap-0.5 border-t border-dashed border-line px-3 py-2"
        >
          <span className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-2">
              <ManualBadge />
              {manualRecordLink(m) ? (
                <Link
                  to={manualRecordLink(m)!}
                  className="font-bold text-ink hover:text-brand-700"
                >
                  {m.holder}
                </Link>
              ) : (
                <span className="font-bold text-ink">{m.holder}</span>
              )}
            </span>
            <span className="font-bold text-brand-700">{m.value}</span>
          </span>
          <ManualMeta m={m} />
        </div>
      ))}
      {open && (
        <div className="border-t border-line p-3">
          {top && (
            <div className="mb-2 flex justify-end">
              <ShareButton
                className="border border-line text-ink-soft hover:text-brand-700"
                content={() => ({
                  kicker: 'الأرقام القياسية',
                  title: r.title,
                  rows: r.items.slice(0, 5).map((x) => ({
                    label: x.label,
                    value: `${x.display ?? x.value}${r.unit ? ` ${r.unit}` : ''}`,
                  })),
                  path: '/encyclopedia/records',
                  shareText: `${r.title}: ${top.label} (${top.display ?? top.value}${r.unit ? ` ${r.unit}` : ''})`,
                  filename: `bfa-record-${r.id}.png`,
                })}
              />
            </div>
          )}
          {r.note && <p className="mb-2 text-[11px] text-ink-soft">{r.note}</p>}
          <ol className="flex flex-col divide-y divide-line">
            {r.items.slice(0, 25).map((x, i) => (
              <li
                key={`${x.id}-${i}`}
                className="flex items-center gap-3 py-1.5 text-sm"
              >
                <span className="ltr-nums w-6 text-center text-xs text-ink-soft">
                  {i + 1}
                </span>
                {!x.match && <Crest value={x.photo} name={x.label} size={24} />}
                <span className="flex min-w-0 flex-1 flex-col">
                  {x.to ? (
                    <Link
                      to={x.to}
                      className="truncate text-ink hover:text-brand-700 hover:underline"
                    >
                      {x.label}
                    </Link>
                  ) : (
                    <span className="truncate text-ink">{x.label}</span>
                  )}
                  {x.match && <MatchLine m={x.match} />}
                  {x.sub && !x.sub.match(/^[0-9a-f-]{36}$/) && (
                    <span className="ltr-nums text-[10px] text-ink-soft">
                      {x.sub}
                    </span>
                  )}
                </span>
                <span className="ltr-nums shrink-0 font-bold text-ink">
                  {x.display ?? x.value}
                </span>
              </li>
            ))}
          </ol>
          {(r.pending?.length ?? 0) > 0 && (
            <div className="mt-3 rounded-lg bg-amber-50 p-2.5">
              <p className="text-xs font-bold text-amber-800">
                حالات بأعمار محتملة أو تقريبية قد تغير الرقم
              </p>
              <p className="mb-1 text-[11px] text-amber-800">
                تاريخ ميلادها غير مكتمل، فلا تدخل في الترتيب الدقيق. استكمال
                تواريخها قد يغير صاحب الرقم.
              </p>
              <ul className="flex flex-col divide-y divide-amber-200/60">
                {r.pending!.map((x) => (
                  <li
                    key={x.id}
                    className="flex items-center gap-3 py-1 text-sm"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      {x.to ? (
                        <Link
                          to={x.to}
                          className="truncate text-ink hover:text-brand-700"
                        >
                          {x.label}
                        </Link>
                      ) : (
                        <span className="truncate text-ink">{x.label}</span>
                      )}
                      {x.match && <MatchLine m={x.match} />}
                    </span>
                    <span className="shrink-0 text-xs text-ink">
                      {x.display}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function MatchLine({
  m,
  plain,
}: {
  m: NonNullable<GRecord['items'][number]['match']>
  plain?: boolean
}) {
  const body = (
    <>
      <span className="ltr-nums">{m.match_date}</span>·
      <span>{m.home?.name_ar}</span>
      <Score
        home={m.home_score}
        away={m.away_score}
        className="font-bold text-ink"
      />
      <span>{m.away?.name_ar}</span>
    </>
  )
  // Inside the card's button a link would be nested interactive content.
  return plain ? (
    <span className="flex flex-wrap items-center gap-1 text-[11px] text-ink-soft">
      {body}
    </span>
  ) : (
    <Link
      to={`/matches/${m.id}`}
      className="flex flex-wrap items-center gap-1 text-[11px] text-ink-soft hover:text-brand-700"
    >
      {body}
    </Link>
  )
}

// ---------------------------------------------------------------------------
// §10 All-time league table
// ---------------------------------------------------------------------------
export function AllTimeTablePage() {
  const { params, set } = useParamState()
  const archive = useArchive()
  const mode = (params.get('points') as PointsMode) || 'original'
  const f = {
    from: params.get('from') ?? undefined,
    to: params.get('to') ?? undefined,
    tier: params.get('tier') ?? undefined,
    comp: params.get('comp') ?? undefined,
  }
  const key = JSON.stringify(f)
  const opts = useMemo(
    () => (archive.data ? leagueOptions(archive.data) : null),
    [archive.data],
  )
  const t = useMemo(
    () =>
      archive.data ? allTimeTable(archive.data, mode, JSON.parse(key)) : null,
    [archive.data, mode, key],
  )
  const [open, setOpen] = useState<string | null>(null)
  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link
          to="/encyclopedia"
          className="text-xs text-ink-soft hover:text-brand-700"
        >
          الموسوعة ←
        </Link>
        <h1 className="text-xl font-bold text-ink">الترتيب التاريخي للدوري</h1>
        <p className="text-xs text-ink-soft">
          يجمع نتائج الأندية في كل مواسم الدوري الموثقة. اضغط اسم النادي لعرض
          مواسمه.
        </p>
      </div>
      <Card className="grid grid-cols-2 gap-2 !p-3 sm:grid-cols-5">
        <select
          className={selectCls}
          value={mode}
          onChange={(e) =>
            set({
              points: e.target.value === 'original' ? null : e.target.value,
            })
          }
          aria-label="نظام النقاط"
        >
          <option value="original">نظام النقاط الأصلي لكل موسم</option>
          <option value="uniform">نظام موحد: 3 للفوز و1 للتعادل</option>
        </select>
        <select
          className={selectCls}
          value={f.comp ?? ''}
          onChange={(e) => set({ comp: e.target.value || null })}
          aria-label="الدوري"
        >
          <option value="">كل الدوريات</option>
          {opts?.comps.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <select
          className={selectCls}
          value={f.tier ?? ''}
          onChange={(e) => set({ tier: e.target.value || null })}
          aria-label="الدرجة"
        >
          <option value="">كل الدرجات</option>
          {opts?.tiers.map((x) => (
            <option key={x} value={x}>
              الدرجة {x}
            </option>
          ))}
        </select>
        <select
          className={selectCls}
          value={f.from ?? ''}
          onChange={(e) => set({ from: e.target.value || null })}
          aria-label="من موسم"
        >
          <option value="">من أول موسم</option>
          {opts?.seasons.map((s) => (
            <option key={s} value={s}>
              من {s}
            </option>
          ))}
        </select>
        <select
          className={selectCls}
          value={f.to ?? ''}
          onChange={(e) => set({ to: e.target.value || null })}
          aria-label="إلى موسم"
        >
          <option value="">حتى آخر موسم</option>
          {opts?.seasons.map((s) => (
            <option key={s} value={s}>
              حتى {s}
            </option>
          ))}
        </select>
      </Card>
      {archive.isLoading || !t ? (
        <Spinner label="جارٍ حساب الترتيب التاريخي…" />
      ) : t.list.length === 0 ? (
        <EmptyState title="لا مواسم دوري موثقة ضمن الاختيار" />
      ) : (
        <>
          <p className="text-[12px] text-ink-soft">
            <span className="ltr-nums">{t.seasons}</span> موسم دوري.
            {mode === 'original' && t.undocumented > 0 && (
              <>
                {' '}
                نظام النقاط غير موثق في{' '}
                <span className="ltr-nums">{t.undocumented}</span> موسم، فاحتُسب
                فيها 3 نقاط للفوز ونقطة للتعادل.
              </>
            )}
          </p>
          <div className="overflow-x-auto rounded-xl border border-line bg-white">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="bg-ground/60 text-[11px] text-ink-soft">
                  {[
                    '#',
                    'النادي',
                    'مواسم',
                    'لعب',
                    'فاز',
                    'تعادل',
                    'خسر',
                    'له',
                    'عليه',
                    'الفارق',
                    'النقاط',
                    'خصومات',
                    'النقاط الرسمية',
                    'ألقاب',
                    'أفضل مركز',
                    'نقاط/مباراة',
                    'نسبة الفوز',
                  ].map((h, i) => (
                    <th
                      key={h}
                      className={`px-2 py-2 font-medium ${i === 1 ? 'text-start' : 'text-center'}`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.list.map((r, i) => (
                  <Fragment key={r.teamId}>
                    <tr className="border-t border-line">
                      <td className="px-2 py-2 text-center text-xs text-ink-soft">
                        <span className="ltr-nums">{i + 1}</span>
                      </td>
                      <td className="px-2 py-2">
                        <button
                          type="button"
                          onClick={() =>
                            setOpen(open === r.teamId ? null : r.teamId)
                          }
                          className="flex items-center gap-2 text-start font-medium text-ink hover:text-brand-700"
                        >
                          <Crest value={r.logo} name={r.name} size={20} />
                          {r.name}
                        </button>
                      </td>
                      {[
                        r.seasons,
                        r.p,
                        r.w,
                        r.d,
                        r.l,
                        r.gf,
                        r.ga,
                        signed(r.gf - r.ga),
                      ].map((v, j) => (
                        <td key={j} className="px-2 py-2 text-center">
                          <span className="ltr-nums">{v}</span>
                        </td>
                      ))}
                      <td className="px-2 py-2 text-center font-extrabold text-brand-700">
                        <span className="ltr-nums">{r.pts}</span>
                      </td>
                      <td className="px-2 py-2 text-center text-red-700">
                        <span className="ltr-nums">{r.adj ? r.adj : '—'}</span>
                      </td>
                      <td
                        className="px-2 py-2 text-center text-xs"
                        title={`مسجلة في ${r.officialSeasons} من ${r.seasons} موسم`}
                      >
                        <span className="ltr-nums">
                          {r.officialSeasons
                            ? `${r.official} (${r.officialSeasons}/${r.seasons})`
                            : '—'}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-center">
                        <span className="ltr-nums">{r.titles || '—'}</span>
                      </td>
                      <td className="px-2 py-2 text-center">
                        <span className="ltr-nums">{r.best ?? '—'}</span>
                      </td>
                      <td className="px-2 py-2 text-center">
                        <span className="ltr-nums">
                          {r.p ? (r.pts / r.p).toFixed(2) : '—'}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-center">
                        <span className="ltr-nums">{pct(r.w, r.p)}%</span>
                      </td>
                    </tr>
                    {open === r.teamId && (
                      <tr className="bg-ground/40">
                        <td colSpan={17} className="px-3 py-2">
                          <div className="flex flex-wrap gap-1.5">
                            {r.lines
                              .sort((x, y) => x.season.localeCompare(y.season))
                              .map((l) => (
                                <Link
                                  key={l.csId}
                                  to={`/competition-seasons/${l.csId}`}
                                  className="rounded-md border border-line bg-white px-2 py-1 text-[11px] hover:border-brand-400"
                                >
                                  <span className="ltr-nums font-bold">
                                    {l.season}
                                  </span>{' '}
                                  · المركز{' '}
                                  <span className="ltr-nums">
                                    {l.position ?? '—'}
                                  </span>{' '}
                                  ·{' '}
                                  <span className="ltr-nums">
                                    {l.w}-{l.d}-{l.l}
                                  </span>
                                  {l.fromTable ? ' · من الجدول الرسمي' : ''}
                                </Link>
                              ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] leading-relaxed text-ink-soft">
            أرقام كل موسم من جدول الترتيب الرسمي إن سُجل، وإلا من المباريات
            الموثقة. «النقاط» حسب النظام المختار مضافًا إليها الخصومات والقرارات
            الإدارية المسجلة؛ «النقاط الرسمية» مجموع النقاط المعتمدة في الجداول
            المسجلة (وعدد المواسم التي تغطيها). أفضل مركز من الجدول الرسمي، أو
            من ترتيب المباريات الموثقة إن لم يُسجل.
          </p>
        </>
      )}
    </div>
  )
}
