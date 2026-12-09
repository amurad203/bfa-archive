// Competition and edition sections for the admin brief §8: all-time records,
// finals, coaches/referees/stadiums, format and rules through history; and per
// edition the rules in force, teams, coaches, stadiums, referees and movement.
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Crest } from '@/components/Crest'
import { Card, Spinner } from '@/components/ui'
import { BreakdownTable, MatchList, Section } from '@/components/stats'
import { byDateAsc, fetchIn, isPlayed, type MatchRow } from '@/lib/stats'
import { parseStage } from '@/lib/stage'
import {
  EVENT_MATCH_COLS,
  buildParts,
  loadEvents,
  methodLabel,
  methodOf,
  type HMatch,
} from '@/lib/h2h'

interface Rules {
  competition_season_id: string
  match_minutes: number | null
  extra_time_minutes: number | null
  golden_goal: boolean | null
  silver_goal: boolean | null
  away_goals: boolean | null
  penalty_shootout: boolean | null
  replays: boolean | null
  points_win: number | null
  points_draw: number | null
  points_loss: number | null
  substitutions_allowed: number | null
  notes: string | null
}

function useEvents(key: string, matchIds: string[]) {
  return useQuery({
    queryKey: ['comp-events', key, matchIds.length],
    enabled: matchIds.length > 0,
    queryFn: async () =>
      loadEvents(
        await fetchIn<HMatch>('matches', EVENT_MATCH_COLS, 'id', matchIds),
      ),
  })
}
function useRules(csIds: string[]) {
  return useQuery({
    queryKey: ['comp-rules', csIds],
    enabled: csIds.length > 0,
    queryFn: () =>
      fetchIn<Rules>(
        'competition_rules',
        '*',
        'competition_season_id',
        csIds,
      ).catch(() => [] as Rules[]),
  })
}

type Tally = { id: string; name: string; photo?: string | null; n: number }
function tally<T>(
  items: T[],
  key: (x: T) => { id: string; name: string; photo?: string | null } | null,
) {
  const map = new Map<string, Tally>()
  for (const x of items) {
    const k = key(x)
    if (!k) continue
    const cur = map.get(k.id) ?? { ...k, n: 0 }
    cur.n++
    map.set(k.id, cur)
  }
  return [...map.values()].sort(
    (a, b) => b.n - a.n || a.name.localeCompare(b.name, 'ar'),
  )
}

function TopList({
  title,
  list,
  to,
  unit,
}: {
  title: string
  list: Tally[]
  to: (id: string) => string
  unit: string
}) {
  return (
    <Card className="flex flex-col gap-2 !p-4">
      <p className="text-xs font-bold text-ink">{title}</p>
      {list.length === 0 ? (
        <span className="text-xs text-ink-soft">لا بيانات موثقة</span>
      ) : (
        list.slice(0, 8).map((x) => (
          <div
            key={x.id}
            className="flex items-center justify-between gap-2 text-sm"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Crest value={x.photo} name={x.name} size={22} />
              <Link
                to={to(x.id)}
                className="truncate text-ink hover:text-brand-700 hover:underline"
              >
                {x.name}
              </Link>
            </span>
            <span className="shrink-0 text-xs text-ink-soft">
              <span className="ltr-nums font-bold text-ink">{x.n}</span> {unit}
            </span>
          </div>
        ))
      )}
    </Card>
  )
}

const ruleText = (r: Rules, withPoints = true) =>
  [
    r.match_minutes && `مدة المباراة ${r.match_minutes} دقيقة`,
    r.extra_time_minutes != null &&
      r.extra_time_minutes > 0 &&
      `وقت إضافي ${r.extra_time_minutes} دقيقة`,
    r.golden_goal && 'الهدف الذهبي',
    r.silver_goal && 'الهدف الفضي',
    r.away_goals && 'الأهداف خارج الأرض',
    r.penalty_shootout && 'ركلات الترجيح',
    r.replays && 'إعادة المباريات',
    withPoints &&
      r.points_win != null &&
      `النقاط: ${r.points_win} للفوز، ${r.points_draw ?? '؟'} للتعادل، ${r.points_loss ?? 0} للخسارة`,
    r.substitutions_allowed != null && `${r.substitutions_allowed} تبديلات`,
  ]
    .filter(Boolean)
    .join(' · ')

// ---------------------------------------------------------------------------
// Competition: all-time records
// ---------------------------------------------------------------------------
export function CompetitionRecordsTab({
  id,
  editions,
  matches,
}: {
  id: string
  editions: {
    id: string
    format?: string | null
    season: { label: string } | null
  }[]
  matches: MatchRow[]
}) {
  const ids = useMemo(() => matches.map((m) => m.id), [matches])
  const ev = useEvents(`c-${id}`, ids)
  const rules = useRules(editions.map((e) => e.id))
  const f = useMemo(() => {
    if (!ev.data) return null
    const d = ev.data
    const parts = [...buildParts(d).values()]
    const played = d.matches.filter(isPlayed)
    const margin = (m: MatchRow) => Math.abs(m.home_score! - m.away_score!)
    const total = (m: MatchRow) => m.home_score! + m.away_score!
    // Coach credited with a title: led the champion in its last match that edition.
    const coachTitles = new Map<string, Tally>()
    const byCs = new Map<string, HMatch[]>()
    for (const m of d.matches)
      if (m.cs) byCs.set(m.cs.id, [...(byCs.get(m.cs.id) ?? []), m])
    for (const [, list] of byCs) {
      const champ = list[0].champ?.champion_team_id
      if (!champ) continue
      const mine = list
        .filter((m) => m.home_team_id === champ || m.away_team_id === champ)
        .sort(byDateAsc)
      const last = mine[mine.length - 1]
      const c =
        last &&
        (last.home_team_id === champ ? last.home_coach : last.away_coach)
      if (!c) continue
      const cur = coachTitles.get(c.id) ?? {
        id: c.id,
        name: c.name_ar,
        photo: c.photo_url,
        n: 0,
      }
      cur.n++
      coachTitles.set(c.id, cur)
    }
    // Decision methods used, by season.
    const methods = new Map<string, Map<string, number>>()
    for (const m of d.matches) {
      const meth = methodOf(m)
      if (!meth || meth === 'regulation') continue
      const s = m.cs?.season?.label ?? m.match_date.slice(0, 4)
      const cur = methods.get(s) ?? new Map<string, number>()
      cur.set(meth, (cur.get(meth) ?? 0) + 1)
      methods.set(s, cur)
    }
    return {
      apps: tally(parts, (p) => {
        const pl = d.players.get(p.playerId)
        return {
          id: p.playerId,
          name: pl?.name_ar ?? '—',
          photo: pl?.photo_url,
        }
      }),
      coachMatches: tally(
        d.matches.flatMap((m) => [m.home_coach, m.away_coach]),
        (c) => (c ? { id: c.id, name: c.name_ar, photo: c.photo_url } : null),
      ),
      coachTitles: [...coachTitles.values()].sort((a, b) => b.n - a.n),
      refs: tally(
        d.officials.filter((o) => o.role === 'referee'),
        (o) =>
          o.referee
            ? {
                id: o.referee.id,
                name: o.referee.name_ar,
                photo: o.referee.photo_url,
              }
            : null,
      ),
      stadiums: tally(d.matches, (m) =>
        m.stadium ? { id: m.stadium.id, name: m.stadium.name_ar } : null,
      ),
      finals: d.matches
        .filter((m) => parseStage(m.stage).ko === 'النهائي')
        .sort(byDateAsc)
        .reverse(),
      biggest: [...played]
        .sort((a, b) => margin(b) - margin(a) || total(b) - total(a))
        .slice(0, 5),
      highest: [...played]
        .sort((a, b) => total(b) - total(a) || margin(b) - margin(a))
        .slice(0, 5),
      methods: [...methods.entries()].sort((a, b) => b[0].localeCompare(a[0])),
    }
  }, [ev.data])
  if (ev.isLoading || !f) return <Spinner label="جارٍ تحليل البطولة…" />
  const rulesBySeason = editions
    .map((e) => ({
      e,
      r: rules.data?.find((r) => r.competition_season_id === e.id),
    }))
    .filter((x) => x.e.format || x.r)
    .sort((a, b) =>
      (b.e.season?.label ?? '').localeCompare(a.e.season?.label ?? ''),
    )
  const goldenSeasons = new Set<string>()
  for (const x of rulesBySeason)
    if (x.r?.golden_goal || x.r?.silver_goal)
      goldenSeasons.add(x.e.season?.label ?? '')
  for (const [s, m] of f.methods)
    if (m.has('golden_goal') || m.has('silver_goal')) goldenSeasons.add(s)
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 md:grid-cols-2">
        <TopList
          title="أكثر اللاعبين مشاركة"
          list={f.apps}
          to={(x) => `/players/${x}`}
          unit="مباراة"
        />
        <TopList
          title="أكثر المدربين تتويجًا"
          list={f.coachTitles}
          to={(x) => `/coaches/${x}`}
          unit="لقب"
        />
        <TopList
          title="أكثر المدربين قيادة للمباريات"
          list={f.coachMatches}
          to={(x) => `/coaches/${x}`}
          unit="مباراة"
        />
        <TopList
          title="أكثر الحكام إدارة للمباريات"
          list={f.refs}
          to={(x) => `/referees/${x}`}
          unit="مباراة"
        />
        <TopList
          title="أكثر الملاعب احتضانًا للمباريات"
          list={f.stadiums}
          to={(x) => `/stadiums/${x}`}
          unit="مباراة"
        />
      </div>
      <Section title="جميع النهائيات" count={f.finals.length}>
        <MatchList matches={f.finals} empty="لا نهائيات موثقة" />
      </Section>
      <div className="grid gap-3 lg:grid-cols-2">
        <Section title="أكبر النتائج">
          <MatchList matches={f.biggest} empty="—" />
        </Section>
        <Section title="أكثر المباريات أهدافًا">
          <MatchList matches={f.highest} empty="—" />
        </Section>
      </div>
      <Section
        title="نظام البطولة وقوانينها عبر التاريخ"
        count={rulesBySeason.length}
      >
        {rulesBySeason.length === 0 ? (
          <p className="text-xs text-ink-soft">
            لم يُوثق نظام البطولة أو قوانينها لأي نسخة بعد.
          </p>
        ) : (
          <BreakdownTable
            head={['النسخة', 'النظام', 'القوانين']}
            rows={rulesBySeason.map(({ e, r }) => ({
              key: e.id,
              cells: [
                <Link
                  key="s"
                  to={`/competition-seasons/${e.id}`}
                  className="ltr-nums text-ink hover:text-brand-700"
                >
                  {e.season?.label ?? '—'}
                </Link>,
                e.format ?? '—',
                <span key="r" className="text-xs">
                  {r ? ruleText(r) || '—' : '—'}
                </span>,
              ],
            }))}
          />
        )}
      </Section>
      <Section title="طرق الحسم المستخدمة" count={f.methods.length}>
        {f.methods.length === 0 ? (
          <p className="text-xs text-ink-soft">
            لم تُسجل طريقة حسم غير الوقت الأصلي.
          </p>
        ) : (
          <BreakdownTable
            head={['الموسم', 'طرق الحسم']}
            rows={f.methods.map(([s, m]) => ({
              key: s,
              cells: [
                <span key="s" className="ltr-nums">
                  {s}
                </span>,
                [...m.entries()]
                  .map(([k, n]) => `${methodLabel(k)} (${n})`)
                  .join('، '),
              ],
            }))}
          />
        )}
        {goldenSeasons.size > 0 && (
          <p className="text-xs text-amber-800">
            مواسم طُبق فيها الهدف الذهبي أو الفضي (حسب القوانين أو المباريات
            الموثقة):{' '}
            <span className="ltr-nums">
              {[...goldenSeasons].sort().join('، ')}
            </span>
          </p>
        )}
      </Section>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Edition: rules, movement, teams, coaches, stadiums, referees
// ---------------------------------------------------------------------------
export function EditionInfoTab({
  csId,
  format,
  matches,
}: {
  csId: string
  format: string | null
  matches: MatchRow[]
}) {
  const ids = useMemo(() => matches.map((m) => m.id), [matches])
  const ev = useEvents(`e-${csId}`, ids)
  const info = useQuery({
    queryKey: ['edition-info', csId],
    queryFn: async () => {
      const [rules, standings] = await Promise.all([
        supabase
          .from('competition_rules')
          .select('*')
          .eq('competition_season_id', csId)
          .maybeSingle(),
        supabase
          .from('standings')
          .select(
            'team_id, position, movement, team:team_id(id, name_ar, logo_url)',
          )
          .eq('competition_season_id', csId)
          .not('movement', 'is', null),
      ])
      return {
        rules: (rules.error ? null : rules.data) as Rules | null,
        movement: (standings.error ? [] : (standings.data ?? [])) as any[],
      }
    },
  })
  const f = useMemo(() => {
    if (!ev.data) return null
    const d = ev.data
    const teams = new Map<
      string,
      {
        id: string
        name: string
        logo: string | null
        coaches: Map<string, { id: string; name: string; n: number }>
      }
    >()
    for (const m of d.matches)
      for (const [tid, t, c] of [
        [m.home_team_id, m.home, m.home_coach],
        [m.away_team_id, m.away, m.away_coach],
      ] as const) {
        if (!t) continue
        const cur = teams.get(tid) ?? {
          id: tid,
          name: t.name_ar,
          logo: t.logo_url,
          coaches: new Map(),
        }
        if (c) {
          const cc = cur.coaches.get(c.id) ?? {
            id: c.id,
            name: c.name_ar,
            n: 0,
          }
          cc.n++
          cur.coaches.set(c.id, cc)
        }
        teams.set(tid, cur)
      }
    return {
      teams: [...teams.values()].sort((a, b) =>
        a.name.localeCompare(b.name, 'ar'),
      ),
      stadiums: tally(d.matches, (m) =>
        m.stadium ? { id: m.stadium.id, name: m.stadium.name_ar } : null,
      ),
      refs: tally(
        d.officials.filter((o) => o.role === 'referee'),
        (o) =>
          o.referee
            ? {
                id: o.referee.id,
                name: o.referee.name_ar,
                photo: o.referee.photo_url,
              }
            : null,
      ),
    }
  }, [ev.data])
  const r = info.data?.rules
  return (
    <div className="flex flex-col gap-6">
      <Section title="نظام النسخة وقوانينها">
        <Card className="flex flex-col gap-1.5 !p-4 text-sm">
          <p>
            <span className="text-ink-soft">النظام: </span>
            {format ?? 'غير موثق'}
          </p>
          <p>
            <span className="text-ink-soft">القوانين: </span>
            {r ? ruleText(r, false) || 'غير موثقة' : 'غير موثقة'}
          </p>
          {r?.points_win != null && (
            <p>
              <span className="text-ink-soft">نظام النقاط: </span>
              <span className="ltr-nums">{r.points_win}</span> للفوز،{' '}
              <span className="ltr-nums">{r.points_draw ?? '؟'}</span> للتعادل،{' '}
              <span className="ltr-nums">{r.points_loss ?? 0}</span> للخسارة
            </p>
          )}
          {r?.notes && <p className="text-xs text-ink-soft">{r.notes}</p>}
        </Card>
      </Section>
      {(info.data?.movement ?? []).length > 0 && (
        <Section title="الصعود والهبوط">
          <div className="flex flex-wrap gap-2">
            {info.data!.movement.map((s) => (
              <Link
                key={s.team_id}
                to={`/clubs/${s.team_id}`}
                className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-1.5 text-sm hover:border-brand-400"
              >
                <Crest
                  value={s.team?.logo_url}
                  name={s.team?.name_ar}
                  size={20}
                />
                {s.team?.name_ar}
                <span
                  className={`text-xs font-bold ${s.movement === 'promoted' ? 'text-emerald-700' : s.movement === 'relegated' ? 'text-red-700' : 'text-amber-700'}`}
                >
                  {s.movement === 'promoted'
                    ? '⬆️ صعود'
                    : s.movement === 'relegated'
                      ? '⬇️ هبوط'
                      : 'ملحق'}
                </span>
              </Link>
            ))}
          </div>
        </Section>
      )}
      {!f ? (
        <Spinner />
      ) : (
        <>
          <Section title="الفرق المشاركة ومدربوها" count={f.teams.length}>
            <BreakdownTable
              head={['الفريق', 'المدربون']}
              rows={f.teams.map((t) => ({
                key: t.id,
                cells: [
                  <Link
                    key="t"
                    to={`/clubs/${t.id}`}
                    className="flex items-center gap-1.5 text-ink hover:text-brand-700"
                  >
                    <Crest value={t.logo} name={t.name} size={18} />
                    {t.name}
                  </Link>,
                  <span key="c" className="text-xs">
                    {[...t.coaches.values()].length === 0
                      ? '—'
                      : [...t.coaches.values()].map((c, i, all) => (
                          <span key={c.id}>
                            <Link
                              to={`/coaches/${c.id}`}
                              className="hover:text-brand-700"
                            >
                              {c.name}
                            </Link>{' '}
                            (<span className="ltr-nums">{c.n}</span>)
                            {i < all.length - 1 ? '، ' : ''}
                          </span>
                        ))}
                  </span>,
                ],
              }))}
            />
          </Section>
          <div className="grid gap-3 md:grid-cols-2">
            <TopList
              title="الملاعب"
              list={f.stadiums}
              to={(x) => `/stadiums/${x}`}
              unit="مباراة"
            />
            <TopList
              title="الحكام (حكم الساحة)"
              list={f.refs}
              to={(x) => `/referees/${x}`}
              unit="مباراة"
            />
          </div>
        </>
      )}
    </div>
  )
}
