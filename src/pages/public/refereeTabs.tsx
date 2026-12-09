// Referee encyclopaedia sections (admin brief §7). Every figure keeps the
// roles apart: results, cards and penalties use only matches where he was the
// referee in charge; other roles are counted separately.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Crest } from '@/components/Crest'
import { Card, Spinner } from '@/components/ui'
import { BreakdownTable, MatchList, Section } from '@/components/stats'
import { officialRoleLabel } from '@/lib/labels'
import {
  fetchIn,
  isPlayed,
  resultFor,
  seasonLabel,
  type MatchRow,
} from '@/lib/stats'
import { parseStage } from '@/lib/stage'

export interface RefRow {
  role: string
  match: MatchRow
}
const ROLE_GROUPS = [
  { id: 'referee', label: 'حكم ساحة', roles: ['referee'] },
  {
    id: 'assistant',
    label: 'حكم مساعد',
    roles: ['assistant_1', 'assistant_2'],
  },
  { id: 'fourth', label: 'حكم رابع', roles: ['fourth'] },
  { id: 'var', label: 'حكم فيديو / مساعد', roles: ['var', 'avar'] },
]

const isIntl = (m: MatchRow) =>
  m.home?.team_type === 'national_team' ||
  m.away?.team_type === 'national_team' ||
  (!!m.cs?.competition?.scope &&
    !['local', 'friendly'].includes(m.cs.competition.scope))

export function RefereeRecordsTab({ rows }: { rows: RefRow[] }) {
  const stadiumIds = useMemo(
    () => [
      ...new Set(
        rows.map((r) => r.match.stadium_id).filter((x): x is string => !!x),
      ),
    ],
    [rows],
  )
  const stadiums = useQuery({
    queryKey: ['ref-stadiums', stadiumIds],
    queryFn: () =>
      fetchIn<{ id: string; name_ar: string; country_code: string | null }>(
        'stadiums',
        'id, name_ar, country_code',
        'id',
        stadiumIds,
      ),
  })
  const f = useMemo(() => {
    const main = rows.filter((r) => r.role === 'referee').map((r) => r.match)
    // By season, split by role.
    const seasons = new Map<
      string,
      { season: string; n: number; main: number; other: number }
    >()
    for (const r of rows) {
      const s = seasonLabel(r.match) ?? r.match.match_date.slice(0, 4)
      const cur = seasons.get(s) ?? { season: s, n: 0, main: 0, other: 0 }
      cur.n++
      if (r.role === 'referee') cur.main++
      else cur.other++
      seasons.set(s, cur)
    }
    // Teams he refereed most (as referee in charge), with their results.
    const teams = new Map<
      string,
      {
        id: string
        name: string
        logo: string | null
        n: number
        w: number
        d: number
        l: number
      }
    >()
    for (const m of main.filter(isPlayed))
      for (const [tid, t] of [
        [m.home_team_id, m.home],
        [m.away_team_id, m.away],
      ] as const) {
        if (!t) continue
        const cur = teams.get(tid) ?? {
          id: tid,
          name: t.name_ar,
          logo: t.logo_url,
          n: 0,
          w: 0,
          d: 0,
          l: 0,
        }
        cur.n++
        const res = resultFor(m, tid)
        if (res === 'W') cur.w++
        else if (res === 'D') cur.d++
        else if (res === 'L') cur.l++
        teams.set(tid, cur)
      }
    const asc = [...rows].sort((a, b) =>
      a.match.match_date.localeCompare(b.match.match_date),
    )
    const mainAsc = asc.filter((r) => r.role === 'referee')
    return {
      seasons: [...seasons.values()].sort((a, b) =>
        b.season.localeCompare(a.season),
      ),
      teams: [...teams.values()].sort((a, b) => b.n - a.n).slice(0, 15),
      finals: main.filter((m) => parseStage(m.stage).ko === 'النهائي'),
      intl: rows.filter((r) => isIntl(r.match)),
      first: asc[0] ?? null,
      last: asc[asc.length - 1] ?? null,
      firstMain: mainAsc[0] ?? null,
      lastMain: mainAsc[mainAsc.length - 1] ?? null,
    }
  }, [rows])
  const stadiumRows = useMemo(() => {
    const byId = new Map((stadiums.data ?? []).map((s) => [s.id, s]))
    const map = new Map<
      string,
      {
        id: string
        name: string
        country: string | null
        n: number
        main: number
      }
    >()
    for (const r of rows) {
      const sid = r.match.stadium_id
      if (!sid) continue
      const s = byId.get(sid)
      const cur = map.get(sid) ?? {
        id: sid,
        name: s?.name_ar ?? '—',
        country: s?.country_code ?? null,
        n: 0,
        main: 0,
      }
      cur.n++
      if (r.role === 'referee') cur.main++
      map.set(sid, cur)
    }
    return [...map.values()].sort((a, b) => b.n - a.n)
  }, [rows, stadiums.data])
  const abroad = stadiumRows
    .filter((s) => s.country && s.country !== 'BH')
    .reduce((n, s) => n + s.n, 0)

  const card = (title: string, r: RefRow | null) => (
    <Card className="!p-3">
      <p className="text-[11px] text-ink-soft">{title}</p>
      {r ? (
        <Link
          to={`/matches/${r.match.id}`}
          className="text-sm text-ink hover:text-brand-700"
        >
          <span className="ltr-nums">{r.match.match_date}</span> ·{' '}
          {r.match.home?.name_ar} – {r.match.away?.name_ar}
          <span className="block text-[11px] text-ink-soft">
            {officialRoleLabel[r.role] ?? r.role}
          </span>
        </Link>
      ) : (
        <p className="text-sm text-ink-soft">—</p>
      )}
    </Card>
  )
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {card('أول مباراة موثقة', f.first)}
        {card('آخر مباراة موثقة', f.last)}
        {card('أول مباراة حكمًا للساحة', f.firstMain)}
        {card('آخر مباراة حكمًا للساحة', f.lastMain)}
      </div>
      <Section title="حسب الموسم" count={f.seasons.length}>
        <BreakdownTable
          head={['الموسم', 'مباريات', 'حكم ساحة', 'أدوار أخرى']}
          rows={f.seasons.map((s) => ({
            key: s.season,
            cells: [
              <span key="s" className="ltr-nums">
                {s.season}
              </span>,
              s.n,
              s.main,
              s.other,
            ],
          }))}
        />
      </Section>
      <Section title="أكثر الفرق التي أدار مبارياتها" count={f.teams.length}>
        {f.teams.length === 0 ? (
          <p className="text-xs text-ink-soft">
            لا مباريات بنتيجة أدارها حكمًا للساحة.
          </p>
        ) : (
          <BreakdownTable
            head={['الفريق', 'مباريات', 'فوز', 'تعادل', 'خسارة']}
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
                t.n,
                t.w,
                t.d,
                t.l,
              ],
            }))}
          />
        )}
      </Section>
      <Section title="النهائيات التي أدارها" count={f.finals.length}>
        <MatchList matches={f.finals} empty="لا نهائيات موثقة" />
      </Section>
      <Section title="المباريات الدولية" count={f.intl.length}>
        <MatchList
          matches={f.intl.map((r) => r.match)}
          empty="لا مباريات دولية موثقة"
          extra={(m) =>
            officialRoleLabel[
              f.intl.find((r) => r.match.id === m.id)?.role ?? ''
            ] ?? ''
          }
        />
        {abroad > 0 && (
          <p className="text-xs text-ink-soft">
            منها <span className="ltr-nums">{abroad}</span> مباراة على ملاعب
            خارج البحرين.
          </p>
        )}
      </Section>
      <Section title="الملاعب" count={stadiumRows.length}>
        {stadiums.isLoading ? (
          <Spinner />
        ) : (
          <BreakdownTable
            head={['الملعب', 'مباريات', 'حكم ساحة']}
            rows={stadiumRows.map((s) => ({
              key: s.id,
              cells: [
                <Link
                  key="s"
                  to={`/stadiums/${s.id}`}
                  className="text-ink hover:text-brand-700"
                >
                  {s.name}
                </Link>,
                s.n,
                s.main,
              ],
            }))}
          />
        )}
      </Section>
      <p className="text-[11px] text-ink-soft">
        نتائج الفرق والنهائيات محسوبة في المباريات التي أدارها حكمًا للساحة.
        المباراة الدولية: طرفها منتخب أو ضمن بطولة خليجية أو عربية أو آسيوية أو
        عالمية.
      </p>
    </div>
  )
}

/** Match list with a role filter (referee / assistant / fourth / VAR). */
export function RefereeMatchesTab({ rows }: { rows: RefRow[] }) {
  const [group, setGroup] = useState('')
  const roles = ROLE_GROUPS.find((g) => g.id === group)?.roles
  const shown = roles ? rows.filter((r) => roles.includes(r.role)) : rows
  const roleOf = new Map(rows.map((r) => [r.match.id, r.role]))
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        {[
          { id: '', label: 'كل الأدوار', roles: [] as string[] },
          ...ROLE_GROUPS,
        ].map((g) => {
          const n = g.id
            ? rows.filter((r) => g.roles.includes(r.role)).length
            : rows.length
          if (g.id && n === 0) return null
          return (
            <button
              key={g.id || 'all'}
              type="button"
              onClick={() => setGroup(g.id)}
              aria-pressed={group === g.id}
              className={`min-h-9 rounded-full border px-3 text-xs font-medium ${group === g.id ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line bg-white text-ink-soft hover:text-ink'}`}
            >
              {g.label} (<span className="ltr-nums">{n}</span>)
            </button>
          )
        })}
      </div>
      <MatchList
        matches={shown.map((r) => r.match)}
        numbered
        extra={(m) => (
          <span className="rounded-full bg-ground px-2 py-0.5">
            {officialRoleLabel[roleOf.get(m.id) ?? ''] ?? ''}
          </span>
        )}
      />
    </div>
  )
}
