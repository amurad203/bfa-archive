// Advanced statistical search (admin brief §12). Each query is a parametrised
// question over the whole archive returning sortable, exportable rows with a
// link per row. Counting follows the same rules as the rest of the site.
import { byDateAsc, isPlayed } from './stats'
import { parseStage } from './stage'
import { buildParts, methodLabel, methodOf, type HMatch } from './h2h'
import type { Archive } from './archive'

export type ParamKind =
  | 'teams'
  | 'team'
  | 'opponent'
  | 'competition'
  | 'method'
  | 'coach'
  | 'stadium'
  | 'number'
  | 'score'
  | 'from'
  | 'to'
  | 'decisive'
export interface QueryDef {
  id: string
  title: string
  params: ParamKind[]
  note?: string
}
export type Params = Partial<Record<ParamKind, string>>
export interface Row {
  key: string
  to: string
  cells: (string | number)[]
}
export interface Result {
  head: string[]
  rows: Row[]
}

export const QUERIES: QueryDef[] = [
  {
    id: 'matches',
    title: 'البحث في المباريات (نتيجة، طريقة حسم، ملعب، فترة، بطولة، فريق)',
    params: ['team', 'competition', 'method', 'score', 'stadium', 'from', 'to'],
  },
  {
    id: 'finals',
    title: 'النهائيات حسب البطولة وطريقة الحسم',
    params: ['competition', 'method', 'from', 'to'],
    note: 'مثل: نهائيات كأس الملك التي حُسمت بركلات الترجيح.',
  },
  {
    id: 'represented',
    title: 'اللاعبون الذين مثلوا كل الفرق المختارة',
    params: ['teams'],
    note: 'مثل: من مثّل المحرق والأهلي والرفاع.',
  },
  {
    id: 'decisive-scorers',
    title: 'اللاعبون الذين سجلوا أهدافًا ذهبية أو فضية',
    params: ['decisive'],
  },
  {
    id: 'scorers-vs',
    title: 'أكثر اللاعبين تسجيلًا لفريق أمام فريق',
    params: ['team', 'opponent'],
    note: 'مثل: هدافو منتخب البحرين أمام الكويت.',
  },
  {
    id: 'coach-titles-clubs',
    title: 'المدربون الذين حققوا بطولة مع أكثر من نادٍ',
    params: ['competition'],
    note: 'اللقب للمدرب الذي قاد البطل في آخر مباراة له في النسخة.',
  },
  {
    id: 'former-clubs',
    title: 'اللاعبون الذين سجلوا في مرمى أنديتهم السابقة',
    params: [],
  },
  {
    id: 'finals-multi',
    title: 'اللاعبون الذين سجلوا في نهائيات أكثر من بطولة',
    params: [],
  },
  {
    id: 'under-coach',
    title: 'جميع اللاعبين الذين لعبوا تحت قيادة مدرب',
    params: ['coach'],
  },
  {
    id: 'shirt',
    title: 'اللاعبون الذين ارتدوا رقمًا في نادٍ',
    params: ['team', 'number'],
    note: 'من التشكيلات الموثقة فقط.',
  },
  {
    id: 'titles-clubs',
    title: 'اللاعبون الذين حققوا بطولات مع أكثر من نادٍ',
    params: [],
  },
  {
    id: 'cards-no-lineup',
    title: 'المباريات التي فيها أسماء منذرين دون تشكيلة',
    params: ['team', 'competition'],
  },
]

const label = (m: HMatch) =>
  `${m.cs?.competition?.name_ar ?? 'ودية'}${m.cs?.season ? ` ${m.cs.season.label}` : ''}`
const scoreText = (m: HMatch) =>
  isPlayed(m)
    ? `${m.home_score}‏–‏${m.away_score}${m.home_pens != null ? ` (ترجيح ${m.home_pens}‏–‏${m.away_pens})` : ''}`
    : '—'
const matchRow = (m: HMatch, extra: (string | number)[] = []): Row => ({
  key: m.id,
  to: `/matches/${m.id}`,
  cells: [
    m.match_date,
    m.home?.name_ar ?? '—',
    scoreText(m),
    m.away?.name_ar ?? '—',
    label(m),
    m.stage ?? '—',
    methodLabel(methodOf(m)),
    ...extra,
  ],
})
const MATCH_HEAD = [
  'التاريخ',
  'صاحب الأرض',
  'النتيجة',
  'الضيف',
  'البطولة',
  'المرحلة',
  'طريقة الحسم',
]

function inPeriod(m: HMatch, p: Params) {
  return (!p.from || m.match_date >= p.from) && (!p.to || m.match_date <= p.to)
}

export function runQuery(a: Archive, id: string, p: Params): Result {
  const pName = (pid: string) => a.players.get(pid)?.name_ar ?? '—'
  const parts = () => [...buildParts(a).values()]
  const mById = new Map(a.matches.map((m) => [m.id, m]))
  const teamName = (t: string) => {
    const m = a.matches.find(
      (x) => x.home_team_id === t || x.away_team_id === t,
    )
    return (m?.home_team_id === t ? m?.home : m?.away)?.name_ar ?? '—'
  }
  switch (id) {
    case 'matches': {
      const [sh, sa] = (p.score ?? '')
        .split('-')
        .map((x) => (x === '' ? NaN : Number(x)))
      const rows = a.matches
        .filter((m) => inPeriod(m, p))
        .filter(
          (m) =>
            !p.team || m.home_team_id === p.team || m.away_team_id === p.team,
        )
        .filter(
          (m) =>
            !p.competition ||
            (m.cs?.competition?.id ?? 'friendly') === p.competition,
        )
        .filter((m) => !p.method || methodOf(m) === p.method)
        .filter((m) => !p.stadium || m.stadium_id === p.stadium)
        .filter((m) => {
          if (Number.isNaN(sh) || Number.isNaN(sa)) return true
          // Either way round (5–0 or 0–5).
          return (
            isPlayed(m) &&
            ((m.home_score === sh && m.away_score === sa) ||
              (m.home_score === sa && m.away_score === sh))
          )
        })
        .sort((x, y) => y.match_date.localeCompare(x.match_date))
      return { head: MATCH_HEAD, rows: rows.map((m) => matchRow(m)) }
    }
    case 'finals': {
      const rows = a.matches
        .filter((m) => parseStage(m.stage).ko === 'النهائي' && inPeriod(m, p))
        .filter(
          (m) =>
            !p.competition ||
            (m.cs?.competition?.id ?? 'friendly') === p.competition,
        )
        .filter((m) => !p.method || methodOf(m) === p.method)
        .sort((x, y) => y.match_date.localeCompare(x.match_date))
      return { head: MATCH_HEAD, rows: rows.map((m) => matchRow(m)) }
    }
    case 'represented': {
      const want = (p.teams ?? '').split(',').filter(Boolean)
      if (want.length === 0) return { head: [], rows: [] }
      const by = new Map<string, Map<string, number>>()
      for (const x of parts()) {
        if (!want.includes(x.teamId)) continue
        const cur = by.get(x.playerId) ?? new Map<string, number>()
        cur.set(x.teamId, (cur.get(x.teamId) ?? 0) + 1)
        by.set(x.playerId, cur)
      }
      const rows = [...by.entries()].filter(([, s]) =>
        want.every((t) => s.has(t)),
      )
      return {
        head: [
          'اللاعب',
          ...want.map((t) => `مباريات مع ${teamName(t)}`),
          'المجموع',
        ],
        rows: rows.map(([pid, s]) => ({
          key: pid,
          to: `/players/${pid}`,
          cells: [
            pName(pid),
            ...want.map((t) => s.get(t) ?? 0),
            [...s.values()].reduce((n, v) => n + v, 0),
          ],
        })),
      }
    }
    case 'decisive-scorers': {
      const kind = p.decisive || 'golden'
      const by = new Map<string, { n: number; matches: string[] }>()
      for (const g of a.goals)
        if (g.decisive === kind && g.scorer_player_id) {
          const cur = by.get(g.scorer_player_id) ?? { n: 0, matches: [] }
          cur.n++
          const m = mById.get(g.match_id)
          if (m)
            cur.matches.push(
              `${m.home?.name_ar} × ${m.away?.name_ar} (${m.match_date.slice(0, 4)})`,
            )
          by.set(g.scorer_player_id, cur)
        }
      return {
        head: [
          'اللاعب',
          kind === 'golden' ? 'أهداف ذهبية' : 'أهداف فضية',
          'المباريات',
        ],
        rows: [...by.entries()].map(([pid, x]) => ({
          key: pid,
          to: `/players/${pid}`,
          cells: [pName(pid), x.n, x.matches.join('، ')],
        })),
      }
    }
    case 'scorers-vs': {
      if (!p.team || !p.opponent) return { head: [], rows: [] }
      const ids = new Set(
        a.matches
          .filter(
            (m) =>
              [m.home_team_id, m.away_team_id].includes(p.team!) &&
              [m.home_team_id, m.away_team_id].includes(p.opponent!),
          )
          .map((m) => m.id),
      )
      const by = new Map<string, number>()
      for (const g of a.goals)
        if (
          ids.has(g.match_id) &&
          g.team_id === p.team &&
          !g.is_own_goal &&
          g.scorer_player_id
        )
          by.set(g.scorer_player_id, (by.get(g.scorer_player_id) ?? 0) + 1)
      return {
        head: ['اللاعب', 'الأهداف'],
        rows: [...by.entries()].map(([pid, n]) => ({
          key: pid,
          to: `/players/${pid}`,
          cells: [pName(pid), n],
        })),
      }
    }
    case 'coach-titles-clubs': {
      const byCs = new Map<string, HMatch[]>()
      for (const m of a.matches)
        if (m.cs) byCs.set(m.cs.id, [...(byCs.get(m.cs.id) ?? []), m])
      const by = new Map<
        string,
        { name: string; clubs: Map<string, string[]> }
      >()
      for (const e of a.editions) {
        if (!e.champion_team_id) continue
        if (p.competition && e.competition?.id !== p.competition) continue
        const list = (byCs.get(e.id) ?? [])
          .filter(
            (m) =>
              m.home_team_id === e.champion_team_id ||
              m.away_team_id === e.champion_team_id,
          )
          .sort(byDateAsc)
        const last = list[list.length - 1]
        const c =
          last &&
          (last.home_team_id === e.champion_team_id
            ? last.home_coach
            : last.away_coach)
        if (!c) continue
        const cur = by.get(c.id) ?? { name: c.name_ar, clubs: new Map() }
        cur.clubs.set(e.champion_team_id, [
          ...(cur.clubs.get(e.champion_team_id) ?? []),
          `${e.competition?.name_ar ?? ''} ${e.season?.label ?? ''}`.trim(),
        ])
        by.set(c.id, cur)
      }
      return {
        head: ['المدرب', 'عدد الأندية', 'الألقاب'],
        rows: [...by.entries()]
          .filter(([, x]) => x.clubs.size > 1)
          .map(([cid, x]) => ({
            key: cid,
            to: `/coaches/${cid}`,
            cells: [
              x.name,
              x.clubs.size,
              [...x.clubs.entries()]
                .map(([t, l]) => `${teamName(t)}: ${l.join('، ')}`)
                .join(' | '),
            ],
          })),
      }
    }
    case 'former-clubs': {
      // Earliest documented date with each club, per player.
      const firstWith = new Map<string, string>()
      for (const x of parts()) {
        const m = mById.get(x.matchId)
        if (!m) continue
        const k = `${x.playerId}|${x.teamId}`
        if (!firstWith.has(k) || m.match_date < firstWith.get(k)!)
          firstWith.set(k, m.match_date)
      }
      const rows: Row[] = []
      for (const g of a.goals) {
        if (g.is_own_goal || !g.scorer_player_id) continue
        const m = mById.get(g.match_id)
        if (!m) continue
        const opp =
          m.home_team_id === g.team_id ? m.away_team_id : m.home_team_id
        const since = firstWith.get(`${g.scorer_player_id}|${opp}`)
        if (since && since < m.match_date)
          rows.push({
            key: g.id,
            to: `/matches/${m.id}`,
            cells: [
              pName(g.scorer_player_id),
              teamName(g.team_id),
              teamName(opp),
              m.match_date,
              label(m),
            ],
          })
      }
      return {
        head: [
          'اللاعب',
          'سجل لـ',
          'في مرمى ناديه السابق',
          'التاريخ',
          'البطولة',
        ],
        rows,
      }
    }
    case 'finals-multi': {
      const by = new Map<string, Set<string>>()
      for (const g of a.goals) {
        if (g.is_own_goal || !g.scorer_player_id) continue
        const m = mById.get(g.match_id)
        if (!m || parseStage(m.stage).ko !== 'النهائي' || !m.cs?.competition)
          continue
        by.set(
          g.scorer_player_id,
          (by.get(g.scorer_player_id) ?? new Set()).add(
            m.cs.competition.name_ar,
          ),
        )
      }
      return {
        head: ['اللاعب', 'عدد البطولات', 'البطولات'],
        rows: [...by.entries()]
          .filter(([, s]) => s.size > 1)
          .map(([pid, s]) => ({
            key: pid,
            to: `/players/${pid}`,
            cells: [pName(pid), s.size, [...s].join('، ')],
          })),
      }
    }
    case 'under-coach': {
      if (!p.coach) return { head: [], rows: [] }
      const by = new Map<string, number>()
      for (const x of parts()) {
        const m = mById.get(x.matchId)
        if (!m) continue
        const c =
          m.home_team_id === x.teamId ? m.home_coach_id : m.away_coach_id
        if (c === p.coach) by.set(x.playerId, (by.get(x.playerId) ?? 0) + 1)
      }
      return {
        head: ['اللاعب', 'مباريات تحت قيادته'],
        rows: [...by.entries()].map(([pid, n]) => ({
          key: pid,
          to: `/players/${pid}`,
          cells: [pName(pid), n],
        })),
      }
    }
    case 'shirt': {
      const by = new Map<string, { n: number; first: string; last: string }>()
      for (const x of a.apps) {
        if (x.shirt_number == null || x.participation === 'squad_only') continue
        if (p.team && x.team_id !== p.team) continue
        if (p.number && String(x.shirt_number) !== p.number) continue
        const m = mById.get(x.match_id)
        if (!m) continue
        const k = `${x.player_id}|${x.team_id}|${x.shirt_number}`
        const cur = by.get(k) ?? {
          n: 0,
          first: m.match_date,
          last: m.match_date,
        }
        cur.n++
        if (m.match_date < cur.first) cur.first = m.match_date
        if (m.match_date > cur.last) cur.last = m.match_date
        by.set(k, cur)
      }
      return {
        head: ['اللاعب', 'الفريق', 'الرقم', 'مباريات بالرقم', 'من', 'إلى'],
        rows: [...by.entries()].map(([k, x]) => {
          const [pid, t, n] = k.split('|')
          return {
            key: k,
            to: `/players/${pid}`,
            cells: [pName(pid), teamName(t), Number(n), x.n, x.first, x.last],
          }
        }),
      }
    }
    case 'titles-clubs': {
      const by = new Map<string, Map<string, Set<string>>>()
      for (const x of parts()) {
        const m = mById.get(x.matchId)
        if (!m?.cs || m.champ?.champion_team_id !== x.teamId) continue
        const cur = by.get(x.playerId) ?? new Map<string, Set<string>>()
        cur.set(x.teamId, (cur.get(x.teamId) ?? new Set()).add(label(m)))
        by.set(x.playerId, cur)
      }
      return {
        head: ['اللاعب', 'عدد الأندية', 'البطولات'],
        rows: [...by.entries()]
          .filter(([, c]) => c.size > 1)
          .map(([pid, c]) => ({
            key: pid,
            to: `/players/${pid}`,
            cells: [
              pName(pid),
              c.size,
              [...c.entries()]
                .map(([t, s]) => `${teamName(t)}: ${[...s].join('، ')}`)
                .join(' | '),
            ],
          })),
      }
    }
    case 'cards-no-lineup': {
      const withLineup = new Set(
        a.apps
          .filter((x) => x.participation !== 'squad_only')
          .map((x) => x.match_id),
      )
      const withNamed = new Set(
        a.cards.filter((c) => c.player_id).map((c) => c.match_id),
      )
      const rows = a.matches
        .filter((m) => withNamed.has(m.id) && !withLineup.has(m.id))
        .filter(
          (m) =>
            !p.team || m.home_team_id === p.team || m.away_team_id === p.team,
        )
        .filter(
          (m) =>
            !p.competition ||
            (m.cs?.competition?.id ?? 'friendly') === p.competition,
        )
        .sort((x, y) => y.match_date.localeCompare(x.match_date))
      return {
        head: [...MATCH_HEAD, 'منذرون مسمّون'],
        rows: rows.map((m) =>
          matchRow(m, [
            a.cards.filter((c) => c.match_id === m.id && c.player_id).length,
          ]),
        ),
      }
    }
  }
  return { head: [], rows: [] }
}
