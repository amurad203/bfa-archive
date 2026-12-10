// Club / national-team tabs for the admin brief §4–§5: trophy cabinet,
// history, seasons register, player register and records summary.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Crest } from '@/components/Crest'
import { Score } from '@/components/Score'
import { Card, EmptyState, Input, Select, Spinner } from '@/components/ui'
import {
  BreakdownTable,
  MatchList,
  Section,
  StatTile,
  TileGrid,
} from '@/components/stats'
import { normalizeAr } from '@/lib/normalize'
import { competitionLabel, signed, type MatchRow } from '@/lib/stats'
import type { TeamMatch } from '@/lib/teamData'
import {
  SCOPE_LABEL,
  clubRecords,
  history,
  playerRegister,
  seasonsRegister,
  trophyCabinet,
  useClubRecords,
  useTeamEvents,
  type RegisterRow,
} from '@/lib/clubInsights'

const POS: Record<string, string> = {
  GK: 'حارس مرمى',
  DF: 'مدافع',
  MF: 'وسط',
  FW: 'مهاجم',
}
const years = (a: string, b: string) =>
  a.slice(0, 4) === b.slice(0, 4)
    ? a.slice(0, 4)
    : `${a.slice(0, 4)}–${b.slice(0, 4)}`

function useEvents(teamId: string, matches: TeamMatch[]) {
  const ids = useMemo(() => matches.map((m) => m.id), [matches])
  return useTeamEvents(teamId, ids, true)
}

// ---------------------------------------------------------------------------
// Trophy cabinet
// ---------------------------------------------------------------------------
export function TrophiesTab({
  id,
  matches,
}: {
  id: string
  matches: TeamMatch[]
}) {
  const rec = useClubRecords(id)
  const t = useMemo(
    () => (rec.data ? trophyCabinet(id, rec.data.honours, matches) : null),
    [rec.data, id, matches],
  )
  if (!t) return <Spinner />
  const runnerUps = t.competitions.reduce((n, c) => n + c.runnerUp.length, 0)
  return (
    <div className="flex flex-col gap-6">
      <TileGrid>
        <StatTile label="الألقاب" value={t.totalTitles} tone="good" />
        <StatTile label="الوصافة" value={runnerUps} />
        <StatTile label="نهائيات موثقة" value={t.finals.length} tone="brand" />
        {t.participations.map((p) => (
          <StatTile
            key={p.scope}
            label={`مشاركات ${SCOPE_LABEL[p.scope] ?? p.scope}`}
            value={p.list.length}
          />
        ))}
      </TileGrid>
      <Section title="خزانة البطولات" count={t.competitions.length}>
        {t.competitions.length === 0 ? (
          <p className="text-xs text-ink-soft">
            لا ألقاب أو وصافة مسجلة بعد. تُسجل من صفحة نسخة البطولة (البطل
            والوصيف).
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {t.competitions.map((c) => (
              <Card key={c.id} className="flex flex-col gap-2 !p-4">
                <div className="flex items-center justify-between gap-2">
                  <Link
                    to={`/competitions/${c.id}`}
                    className="flex items-center gap-2 font-bold text-ink hover:text-brand-700"
                  >
                    <Crest value={c.logo} name={c.name} size={28} />
                    {c.name}
                  </Link>
                  <span className="flex items-center gap-1 text-lg font-extrabold text-amber-600">
                    🏆 <span className="ltr-nums">{c.titles.length}</span>
                  </span>
                </div>
                {c.titles.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {c.titles.map((x) => (
                      <Link
                        key={x.csId}
                        to={`/competition-seasons/${x.csId}`}
                        title={
                          x.coach ? `المدرب: ${x.coach.name_ar}` : undefined
                        }
                        className="ltr-nums rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                      >
                        {x.season}
                      </Link>
                    ))}
                  </div>
                )}
                {c.runnerUp.length > 0 && (
                  <p className="text-xs text-ink-soft">
                    الوصافة (
                    <span className="ltr-nums">{c.runnerUp.length}</span>):{' '}
                    <span className="ltr-nums">{c.runnerUp.join('، ')}</span>
                  </p>
                )}
                {c.titles.some((x) => x.coach) && (
                  <p className="text-[11px] text-ink-soft">
                    المدربون:{' '}
                    {[
                      ...new Set(
                        c.titles.map((x) => x.coach?.name_ar).filter(Boolean),
                      ),
                    ].join('، ')}
                  </p>
                )}
              </Card>
            ))}
          </div>
        )}
      </Section>
      <Section title="النهائيات" count={t.finals.length}>
        <MatchList
          matches={[...t.finals].reverse()}
          perspective={() => id}
          empty="لا نهائيات موثقة"
        />
      </Section>
      <Section title="المشاركات حسب النطاق">
        {t.participations.length === 0 ? (
          <p className="text-xs text-ink-soft">لا مشاركات موثقة.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {t.participations.map((p) => (
              <div key={p.scope}>
                <p className="mb-1 text-xs font-bold text-ink">
                  {SCOPE_LABEL[p.scope] ?? p.scope} (
                  <span className="ltr-nums">{p.list.length}</span>)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {p.list.map((x) => (
                    <Link
                      key={x.csId}
                      to={`/competition-seasons/${x.csId}`}
                      className="rounded-md border border-line bg-white px-2 py-0.5 text-xs text-ink hover:border-brand-400"
                    >
                      {x.label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  )
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------
const KIND_ICON: Record<string, string> = {
  founded: '🏛️',
  name: '✏️',
  first: '⚽',
  title: '🏆',
  promoted: '⬆️',
  relegated: '⬇️',
  stadium: '🏟️',
}

export function HistoryTab({
  id,
  team,
  matches,
}: {
  id: string
  team: any
  matches: TeamMatch[]
}) {
  const rec = useClubRecords(id)
  const ev = useEvents(id, matches)
  const h = useMemo(
    () =>
      rec.data && ev.data ? history(team, id, ev.data.matches, rec.data) : null,
    [rec.data, ev.data, team, id],
  )
  if (!h) return <Spinner />
  const colors = team.colors as { primary?: string; secondary?: string } | null
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 md:grid-cols-2">
        <Card className="flex flex-col gap-2 !p-4">
          <p className="text-xs font-bold text-ink">الأسماء</p>
          <p className="text-sm text-ink">
            الاسم الحالي: <b>{team.name_ar}</b>
            {team.name_en && (
              <span className="text-ink-soft"> ({team.name_en})</span>
            )}
          </p>
          {rec.data!.names.length === 0 ? (
            <p className="text-xs text-ink-soft">لا أسماء سابقة مسجلة.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {rec.data!.names.map((n) => (
                <li key={n.id}>
                  {n.name_ar}{' '}
                  <span className="ltr-nums text-xs text-ink-soft">
                    ({n.from_date?.slice(0, 4) ?? n.from_year ?? '؟'} –{' '}
                    {n.to_date?.slice(0, 4) ?? n.to_year ?? '…'})
                  </span>
                  {n.notes && (
                    <span className="text-xs text-ink-soft"> · {n.notes}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="flex flex-col gap-2 !p-4">
          <p className="text-xs font-bold text-ink">الهوية</p>
          {team.founded_year && (
            <p className="text-sm text-ink">
              التأسيس:{' '}
              <span className="ltr-nums font-bold">{team.founded_year}</span>
            </p>
          )}
          {colors?.primary || colors?.secondary ? (
            <p className="flex items-center gap-2 text-sm text-ink">
              الألوان:
              {[colors.primary, colors.secondary].filter(Boolean).map((c) => (
                <span
                  key={c}
                  className="inline-block size-5 rounded-full ring-1 ring-line"
                  style={{ background: c }}
                  title={c}
                />
              ))}
            </p>
          ) : (
            <p className="text-xs text-ink-soft">الألوان غير مسجلة.</p>
          )}
          {team.notes && (
            <p className="whitespace-pre-line text-xs leading-relaxed text-ink-soft">
              {team.notes}
            </p>
          )}
        </Card>
      </div>
      <Section title="الملاعب الرئيسية" count={h.stadiums.length}>
        {h.stadiums.length === 0 ? (
          <p className="text-xs text-ink-soft">
            لا مباريات على أرضه بملعب مسجل.
          </p>
        ) : (
          <BreakdownTable
            head={['الملعب', 'الفترة', 'مباريات على أرضه']}
            rows={h.stadiums.map((s) => ({
              key: s.id,
              cells: [
                <Link
                  key="s"
                  to={`/stadiums/${s.id}`}
                  className="text-ink hover:text-brand-700"
                >
                  {s.name}
                </Link>,
                <span key="y" className="ltr-nums">
                  {years(s.first, s.last)}
                </span>,
                s.n,
              ],
            }))}
          />
        )}
      </Section>
      <Section title="الخط الزمني" count={h.timeline.length}>
        <ol className="relative flex flex-col gap-3 border-s-2 border-line ps-4">
          {h.timeline.map((x, i) => (
            <li key={i} className="relative">
              <span
                className="absolute -start-[1.6rem] top-0.5 flex size-5 items-center justify-center rounded-full bg-white text-xs ring-2 ring-line"
                aria-hidden
              >
                {KIND_ICON[x.kind]}
              </span>
              <span className="ltr-nums me-2 text-xs font-bold text-brand-700">
                {x.date.slice(0, 9)}
              </span>
              {x.to ? (
                <Link
                  to={x.to}
                  className="text-sm text-ink hover:text-brand-700 hover:underline"
                >
                  {x.text}
                </Link>
              ) : (
                <span className="text-sm text-ink">{x.text}</span>
              )}
            </li>
          ))}
        </ol>
        <p className="text-[11px] text-ink-soft">
          الخط الزمني مبني على ما هو موثق في الأرشيف من أسماء وألقاب ومباريات
          وجداول ترتيب.
        </p>
      </Section>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Seasons register
// ---------------------------------------------------------------------------
export function SeasonsTab({
  id,
  matches,
}: {
  id: string
  matches: TeamMatch[]
}) {
  const rec = useClubRecords(id)
  const ev = useEvents(id, matches)
  const [open, setOpen] = useState<string | null>(null)
  const rows = useMemo(() => {
    if (!rec.data || !ev.data) return null
    const goals = ev.data.goals
      .filter((g) => g.team_id === id && !g.is_own_goal && g.scorer_player_id)
      .map((g) => {
        const p = ev.data!.players.get(g.scorer_player_id!)
        return {
          scorer_player_id: g.scorer_player_id,
          match_id: g.match_id,
          scorer: p ? { id: p.id, name_ar: p.name_ar } : null,
        }
      })
    return seasonsRegister(id, matches, rec.data, goals)
  }, [rec.data, ev.data, id, matches])
  if (!rows) return <Spinner />
  if (rows.length === 0) return <EmptyState title="لا مواسم موثقة" />
  return (
    <div className="flex flex-col gap-2">
      {rows.map((s) => (
        <Card key={s.season} className="flex flex-col gap-2 !p-3">
          <button
            type="button"
            onClick={() => setOpen(open === s.season ? null : s.season)}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 text-start"
          >
            <span className="ltr-nums w-24 font-extrabold text-ink">
              {s.season}
            </span>
            <span className="flex flex-1 flex-wrap gap-1.5">
              {s.comps.map((c) => (
                <span
                  key={c.csId}
                  className={`rounded-md px-2 py-0.5 text-[11px] ${c.champion ? 'bg-amber-100 font-bold text-amber-800' : c.runnerUp ? 'bg-slate-100 text-slate-700' : 'bg-ground text-ink-soft'}`}
                >
                  {c.champion ? '🏆 ' : c.runnerUp ? '🥈 ' : ''}
                  {c.name}
                  {c.tier ? ` (الدرجة ${c.tier})` : ''}
                  {c.position != null && (
                    <>
                      {' '}
                      · المركز <span className="ltr-nums">{c.position}</span>
                    </>
                  )}
                  {c.movement === 'promoted' && ' · ⬆️ صعود'}
                  {c.movement === 'relegated' && ' · ⬇️ هبوط'}
                  {!c.champion &&
                    c.position == null &&
                    c.lastStage &&
                    ` · ${c.lastStage}`}
                </span>
              ))}
            </span>
            <span className="text-xs text-ink-soft">
              <span className="ltr-nums">{s.rec.played}</span> م ·{' '}
              <span className="ltr-nums">{s.rec.w}</span>ف{' '}
              <span className="ltr-nums">{s.rec.d}</span>ت{' '}
              <span className="ltr-nums">{s.rec.l}</span>خ ·{' '}
              <span className="ltr-nums">{signed(s.rec.gf - s.rec.ga)}</span>
            </span>
            <span aria-hidden className="text-ink-soft">
              {open === s.season ? '▴' : '▾'}
            </span>
          </button>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
            {s.coaches.length > 0 && (
              <span>
                المدرب:{' '}
                {s.coaches.map((c, i) => (
                  <span key={c.id}>
                    <Link
                      to={`/coaches/${c.id}`}
                      className="text-ink hover:text-brand-700"
                    >
                      {c.name}
                    </Link>
                    {i < s.coaches.length - 1 ? '، ' : ''}
                  </span>
                ))}
              </span>
            )}
            {s.scorers.length > 0 && (
              <span>
                الهداف:{' '}
                {s.scorers.map((p, i) => (
                  <span key={p.id}>
                    <Link
                      to={`/players/${p.id}`}
                      className="text-ink hover:text-brand-700"
                    >
                      {p.name}
                    </Link>{' '}
                    (<span className="ltr-nums">{p.n}</span>)
                    {i < s.scorers.length - 1 ? '، ' : ''}
                  </span>
                ))}
              </span>
            )}
          </div>
          {open === s.season && (
            <MatchList
              matches={[...s.matches].reverse()}
              perspective={() => id}
              empty="لا مباريات موثقة لهذا الموسم"
            />
          )}
        </Card>
      ))}
      <p className="text-[11px] text-ink-soft">
        المركز والصعود والهبوط من جداول الترتيب المسجلة؛ المواسم التي لها جدول
        دون مباريات تظهر أيضًا.
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Player register
// ---------------------------------------------------------------------------
type SortKey = 'apps' | 'goals' | 'titles' | 'minutes' | 'assists'
export function RegisterTab({
  id,
  matches,
  club,
  homeCountry,
}: {
  id: string
  matches: TeamMatch[]
  club: boolean
  homeCountry: string | null
}) {
  const ev = useEvents(id, matches)
  const all = useMemo(
    () => (ev.data ? playerRegister(id, ev.data) : null),
    [ev.data, id],
  )
  const [q, setQ] = useState('')
  const [origin, setOrigin] = useState<'' | 'local' | 'foreign'>('')
  const [pos, setPos] = useState('')
  const [season, setSeason] = useState('')
  const [nat, setNat] = useState('')
  const [comp, setComp] = useState('')
  const [sort, setSort] = useState<SortKey>('apps')
  if (!all) return <Spinner label="جارٍ تحليل المشاركات…" />
  if (all.length === 0) return <EmptyState title="لا لاعبون موثقون بعد" />
  const local = homeCountry ?? 'BH'
  const seasons = [...new Set(all.flatMap((r) => r.seasons))].sort().reverse()
  const nats = new Map<
    string,
    { name: string; flag: string | null; n: number }
  >()
  for (const r of all) {
    if (!r.country) continue
    const cur = nats.get(r.country) ?? {
      name: r.countryName ?? r.country,
      flag: r.flag,
      n: 0,
    }
    cur.n++
    nats.set(r.country, cur)
  }
  const nq = normalizeAr(q)
  const val = (r: RegisterRow) => (sort === 'minutes' ? r.minutes : r[sort])
  const rows = all
    .filter((r) => !nq || normalizeAr(r.name).includes(nq))
    .filter(
      (r) =>
        !origin ||
        (origin === 'local'
          ? r.country === local
          : r.country != null && r.country !== local),
    )
    .filter((r) => !pos || r.position === pos)
    .filter((r) => !season || r.seasons.includes(season))
    .filter((r) => !nat || r.country === nat)
    .filter((r) => !comp || r.csIds.includes(comp))
    .sort(
      (a, b) =>
        val(b) - val(a) ||
        b.apps - a.apps ||
        a.name.localeCompare(b.name, 'ar'),
    )
  const comps = new Map<string, string>()
  for (const m of matches) if (m.cs) comps.set(m.cs.id, competitionLabel(m))
  const captains = all
    .filter((r) => r.captaincies > 0)
    .sort((a, b) => b.captaincies - a.captaincies)
  const foreign = all.filter((r) => r.country && r.country !== local).length
  return (
    <div className="flex flex-col gap-4">
      <TileGrid>
        <StatTile label="لاعبون موثقون" value={all.length} tone="brand" />
        {club && (
          <StatTile
            label="محليون"
            value={all.filter((r) => r.country === local).length}
          />
        )}
        {club && <StatTile label="محترفون (أجانب)" value={foreign} />}
        {club && <StatTile label="الجنسيات" value={nats.size} />}
      </TileGrid>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        <Input
          placeholder="بحث عن لاعب…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="col-span-2 sm:col-span-1"
        />
        {club && (
          <Select
            value={origin}
            onChange={(e) => setOrigin(e.target.value as typeof origin)}
            aria-label="محلي أو محترف"
          >
            <option value="">محليون ومحترفون</option>
            <option value="local">المحليون</option>
            <option value="foreign">المحترفون</option>
          </Select>
        )}
        {club && (
          <Select
            value={nat}
            onChange={(e) => setNat(e.target.value)}
            aria-label="الجنسية"
          >
            <option value="">كل الجنسيات</option>
            {[...nats.entries()]
              .sort((a, b) => b[1].n - a[1].n)
              .map(([code, x]) => (
                <option key={code} value={code}>
                  {x.flag} {x.name} ({x.n})
                </option>
              ))}
          </Select>
        )}
        <Select
          value={pos}
          onChange={(e) => setPos(e.target.value)}
          aria-label="المركز"
        >
          <option value="">كل المراكز</option>
          {Object.entries(POS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
        <Select
          value={season}
          onChange={(e) => setSeason(e.target.value)}
          aria-label="الموسم"
        >
          <option value="">كل المواسم</option>
          {seasons.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        <Select
          value={comp}
          onChange={(e) => setComp(e.target.value)}
          aria-label="البطولة"
        >
          <option value="">كل البطولات</option>
          {[...comps.entries()]
            .sort((a, b) => b[1].localeCompare(a[1], 'ar'))
            .map(([csId, label]) => (
              <option key={csId} value={csId}>
                {label}
              </option>
            ))}
        </Select>
        <Select
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
          aria-label="الترتيب"
        >
          <option value="apps">الأكثر مشاركة</option>
          <option value="goals">الأكثر أهدافًا</option>
          <option value="titles">الأكثر تتويجًا</option>
          <option value="assists">الأكثر صناعة</option>
          <option value="minutes">الأكثر دقائق موثقة</option>
        </Select>
      </div>
      <BreakdownTable
        head={[
          '#',
          'اللاعب',
          'مباريات',
          'أساسي',
          'دقائق',
          'أهداف',
          'صناعة',
          'بطولات',
          'القميص',
          'الفترة',
        ]}
        rows={rows.map((r, i) => ({
          key: r.playerId,
          cells: [
            i + 1,
            <Link
              key="p"
              to={`/players/${r.playerId}`}
              className="flex items-center gap-2 text-ink hover:text-brand-700"
            >
              <Crest value={r.photo} name={r.name} size={24} />
              <span className="flex flex-col">
                <span>{r.name}</span>
                <span className="text-[10px] text-ink-soft">
                  {[
                    r.flag && `${r.flag} ${r.countryName ?? ''}`,
                    r.position && POS[r.position],
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </Link>,
            r.apps,
            r.starts,
            r.timed ? r.minutes : '—',
            <b key="g" className="text-brand-600">
              {r.goals}
            </b>,
            r.assists || '—',
            r.titles || '—',
            <span key="s" className="ltr-nums text-xs">
              {r.shirts.join('، ') || '—'}
            </span>,
            <span key="y" className="ltr-nums text-xs text-ink-soft">
              {years(r.first, r.last)}
            </span>,
          ],
        }))}
      />
      {captains.length > 0 && (
        <Section title="قادة الفريق" count={captains.length}>
          <div className="flex flex-wrap gap-2">
            {captains.map((r) => (
              <Link
                key={r.playerId}
                to={`/players/${r.playerId}`}
                className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-1.5 text-sm hover:border-brand-400"
              >
                <Crest value={r.photo} name={r.name} size={22} />
                {r.name}
                <span className="ltr-nums rounded-full bg-brand-600 px-1.5 text-[10px] font-bold text-white">
                  C×{r.captaincies}
                </span>
              </Link>
            ))}
          </div>
        </Section>
      )}
      <p className="text-[11px] text-ink-soft">
        تُحتسب المشاركة من التشكيلة (دون قائمة الاحتياط) أو من حدث موثق داخل
        الملعب. الدقائق تظهر فقط حيث سُجلت. «بطولات»: نسخ تُوج فيها الفريق وشارك
        فيها اللاعب.
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Records summary
// ---------------------------------------------------------------------------
function RecordCard({
  title,
  children,
  to,
}: {
  title: string
  children: React.ReactNode
  to?: string
}) {
  const body = (
    <>
      <p className="text-[11px] text-ink-soft">{title}</p>
      <div className="mt-1 text-sm font-medium text-ink">{children}</div>
    </>
  )
  return to ? (
    <Link
      to={to}
      className="rounded-xl border border-line bg-white p-3 hover:border-brand-400"
    >
      {body}
    </Link>
  ) : (
    <div className="rounded-xl border border-line bg-white p-3">{body}</div>
  )
}
const MatchText = ({ m }: { m: MatchRow }) => (
  <>
    {m.home?.name_ar}{' '}
    <Score
      home={m.home_score}
      away={m.away_score}
      className="font-bold text-brand-700"
    />{' '}
    {m.away?.name_ar}
    <span className="block text-[11px] font-normal text-ink-soft">
      <span className="ltr-nums">{m.match_date}</span> · {competitionLabel(m)}
    </span>
  </>
)

export function ClubRecordsTab({
  id,
  matches,
}: {
  id: string
  matches: TeamMatch[]
}) {
  const rec = useClubRecords(id)
  const ev = useEvents(id, matches)
  const data = useMemo(() => {
    if (!rec.data || !ev.data) return null
    const register = playerRegister(id, ev.data)
    const goals = ev.data.goals
      .filter((g) => g.team_id === id && !g.is_own_goal && g.scorer_player_id)
      .map((g) => ({
        scorer_player_id: g.scorer_player_id,
        match_id: g.match_id,
        scorer: null,
      }))
    const seasons = seasonsRegister(id, matches, rec.data, goals)
    const cab = trophyCabinet(id, rec.data.honours, matches)
    const coachTitles = new Map<
      string,
      { id: string; name: string; n: number }
    >()
    for (const c of cab.competitions)
      for (const t of c.titles)
        if (t.coach) {
          const cur = coachTitles.get(t.coach.id) ?? {
            id: t.coach.id,
            name: t.coach.name_ar,
            n: 0,
          }
          cur.n++
          coachTitles.set(t.coach.id, cur)
        }
    const top = (k: 'goals' | 'apps' | 'titles') =>
      [...register].sort((a, b) => b[k] - a[k])[0]
    return {
      r: clubRecords(id, matches, seasons),
      scorer: top('goals'),
      apps: top('apps'),
      titles: top('titles'),
      coachTitles:
        [...coachTitles.values()].sort((a, b) => b.n - a.n)[0] ?? null,
    }
  }, [rec.data, ev.data, id, matches])
  if (!data) return <Spinner />
  const { r } = data
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <RecordCard
          title="الهداف التاريخي"
          to={
            data.scorer?.goals ? `/players/${data.scorer.playerId}` : undefined
          }
        >
          {data.scorer?.goals
            ? `${data.scorer.name} — ${data.scorer.goals} هدف`
            : '—'}
        </RecordCard>
        <RecordCard
          title="الأكثر مشاركة"
          to={data.apps ? `/players/${data.apps.playerId}` : undefined}
        >
          {data.apps ? `${data.apps.name} — ${data.apps.apps} مباراة` : '—'}
        </RecordCard>
        <RecordCard
          title="الأكثر تتويجًا"
          to={
            data.titles?.titles ? `/players/${data.titles.playerId}` : undefined
          }
        >
          {data.titles?.titles
            ? `${data.titles.name} — ${data.titles.titles} بطولة`
            : '—'}
        </RecordCard>
        <RecordCard
          title="أكبر فوز"
          to={r.biggestWin ? `/matches/${r.biggestWin.id}` : undefined}
        >
          {r.biggestWin ? <MatchText m={r.biggestWin} /> : '—'}
        </RecordCard>
        <RecordCard
          title="أثقل خسارة"
          to={r.worstLoss ? `/matches/${r.worstLoss.id}` : undefined}
        >
          {r.worstLoss ? <MatchText m={r.worstLoss} /> : '—'}
        </RecordCard>
        <RecordCard title="أطول سلسلة انتصارات">
          {r.winRun.len ? (
            <>
              <span className="ltr-nums">{r.winRun.len}</span> مباريات{' '}
              <span className="block text-[11px] font-normal text-ink-soft">
                <span className="ltr-nums">{r.winRun.from}</span> ←{' '}
                <span className="ltr-nums">{r.winRun.to}</span>
              </span>
            </>
          ) : (
            '—'
          )}
        </RecordCard>
        <RecordCard title="أطول سلسلة دون خسارة">
          {r.unbeatenRun.len ? (
            <>
              <span className="ltr-nums">{r.unbeatenRun.len}</span> مباريات{' '}
              <span className="block text-[11px] font-normal text-ink-soft">
                <span className="ltr-nums">{r.unbeatenRun.from}</span> ←{' '}
                <span className="ltr-nums">{r.unbeatenRun.to}</span>
              </span>
            </>
          ) : (
            '—'
          )}
        </RecordCard>
        <RecordCard title="أفضل موسم هجوميًا">
          {r.bestAttack ? (
            <>
              <span className="ltr-nums">{r.bestAttack.season}</span> —{' '}
              <span className="ltr-nums">
                {(r.bestAttack.rec.gf / r.bestAttack.rec.played).toFixed(2)}
              </span>{' '}
              هدف/مباراة
            </>
          ) : (
            '—'
          )}
        </RecordCard>
        <RecordCard title="أفضل موسم دفاعيًا">
          {r.bestDefence ? (
            <>
              <span className="ltr-nums">{r.bestDefence.season}</span> —{' '}
              <span className="ltr-nums">
                {(r.bestDefence.rec.ga / r.bestDefence.rec.played).toFixed(2)}
              </span>{' '}
              هدف عليه/مباراة
            </>
          ) : (
            '—'
          )}
        </RecordCard>
        <RecordCard
          title="أكثر المدربين قيادة"
          to={r.topCoach ? `/coaches/${r.topCoach.id}` : undefined}
        >
          {r.topCoach ? `${r.topCoach.name} — ${r.topCoach.n} مباراة` : '—'}
        </RecordCard>
        <RecordCard
          title="أكثر المدربين تحقيقًا للبطولات"
          to={data.coachTitles ? `/coaches/${data.coachTitles.id}` : undefined}
        >
          {data.coachTitles
            ? `${data.coachTitles.name} — ${data.coachTitles.n} بطولة`
            : '—'}
        </RecordCard>
        <RecordCard
          title="أكثر فريق واجهه"
          to={
            r.topOpponent
              ? `/head-to-head?a=${id}&b=${r.topOpponent.id}`
              : undefined
          }
        >
          {r.topOpponent
            ? `${r.topOpponent.name} — ${r.topOpponent.n} مباراة`
            : '—'}
        </RecordCard>
      </div>
      <p className="text-[11px] text-ink-soft">
        أفضل موسم يُحسب بين المواسم التي لعب فيها 5 مباريات موثقة على الأقل.
      </p>
      <Link
        to={`/records?team=${id}`}
        className="self-start rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
      >
        مركز الأرقام القياسية الكامل ←
      </Link>
    </div>
  )
}
