// Players A–Z: letter tabs with counts, filters, and a sortable table of
// position, date of birth, matches and goals.
import {
  BIRTH,
  formatPartial,
  matchesYears,
  readPartial,
  yearSpan,
} from '@/lib/partialDate'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'
import { ARABIC_LETTERS, arabicInitial, fetchAll } from '@/lib/stats'
import { EmptyState, Input, Select, Spinner } from '@/components/ui'
import { Crest } from '@/components/Crest'

const POS: Record<string, string> = {
  GK: 'حارس',
  DF: 'دفاع',
  MF: 'وسط',
  FW: 'هجوم',
}

interface Row {
  id: string
  name_ar: string
  position: string | null
  date_of_birth: string | null
  birth_precision: string | null
  birth_year: number | null
  birth_month: number | null
  birth_year_to: number | null
  nationality_country_code: string | null
  photo_url: string | null
  caps: number
  goals: number
}

export function PlayersPage() {
  const [params, setParams] = useSearchParams()
  const letter = params.get('letter') ?? ''
  const [q, setQ] = useState('')
  const [nat, setNat] = useState<'' | 'bh' | 'foreign'>('')
  const [pos, setPos] = useState('')
  // Birth year ('y1958') or decade ('d1950'), kept in the link (brief §3.8).
  const born = params.get('born') ?? ''
  const setBorn = (v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set('born', v)
    else next.delete('born')
    setParams(next, { replace: true })
  }
  const [sort, setSort] = useState<'name' | 'caps' | 'goals'>('name')
  const [limit, setLimit] = useState(150)

  const { data, isLoading } = useQuery({
    queryKey: ['players-index'],
    queryFn: async () => {
      const [players, apps, goals] = await Promise.all([
        fetchAll<Omit<Row, 'caps' | 'goals'>>(() =>
          supabase
            .from('players')
            .select(
              'id, name_ar, position, date_of_birth, birth_precision, birth_year, birth_month, birth_year_to, nationality_country_code, photo_url',
            )
            .order('name_ar'),
        ),
        fetchAll<{ player_id: string; match_id: string }>(() =>
          supabase
            .from('appearances')
            .select('player_id, match_id')
            .is('deleted_at', null),
        ),
        fetchAll<{ scorer_player_id: string; match_id: string }>(() =>
          supabase
            .from('goals')
            .select('scorer_player_id, match_id')
            .is('deleted_at', null)
            .eq('is_own_goal', false)
            .not('scorer_player_id', 'is', null),
        ),
      ])
      // Matches = lineup rows ∪ matches he scored in (older records often
      // have scorers but no lineup).
      const played = new Map<string, Set<string>>()
      const add = (pid: string, mid: string) => {
        let s = played.get(pid)
        if (!s) played.set(pid, (s = new Set()))
        s.add(mid)
      }
      for (const a of apps) add(a.player_id, a.match_id)
      const goalCount = new Map<string, number>()
      for (const g of goals) {
        add(g.scorer_player_id, g.match_id)
        goalCount.set(
          g.scorer_player_id,
          (goalCount.get(g.scorer_player_id) ?? 0) + 1,
        )
      }
      return players.map((p): Row => ({
        ...p,
        caps: played.get(p.id)?.size ?? 0,
        goals: goalCount.get(p.id) ?? 0,
      }))
    },
  })

  const isBh = (r: Row) =>
    !r.nationality_country_code || r.nationality_country_code === 'BH'
  const bornRange = useMemo<[number, number] | null>(
    () =>
      /^[yd]\d{4}$/.test(born)
        ? born[0] === 'y'
          ? [Number(born.slice(1)), Number(born.slice(1))]
          : [Number(born.slice(1)), Number(born.slice(1)) + 9]
        : null,
    [born],
  )
  // Uncertain matches (approximate years, overlapping ranges) are marked.
  const bornMatch = useMemo(() => {
    const m = new Map<string, 'exact' | 'uncertain' | null>()
    if (bornRange)
      for (const r of data ?? [])
        m.set(r.id, matchesYears(readPartial(r, BIRTH), ...bornRange))
    return m
  }, [data, bornRange])
  const bornOptions = useMemo(() => {
    const years = new Set<number>()
    for (const r of data ?? []) {
      const span = yearSpan(readPartial(r, BIRTH))
      if (span) for (let y = span[0]; y <= span[1]; y++) years.add(y)
    }
    const sorted = [...years].sort((a, b) => a - b)
    const decades = [...new Set(sorted.map((y) => Math.floor(y / 10) * 10))]
    return { years: sorted, decades }
  }, [data])
  const base = useMemo(() => {
    const nq = normalizeAr(q)
    return (data ?? []).filter(
      (r) =>
        (!nq || normalizeAr(r.name_ar).includes(nq)) &&
        (!nat || (nat === 'bh') === isBh(r)) &&
        (!pos || r.position === pos) &&
        (!bornRange || bornMatch.get(r.id) != null),
    )
  }, [data, q, nat, pos, bornRange, bornMatch])
  const letterCounts = useMemo(() => {
    const c = new Map<string, number>()
    for (const r of base) {
      const l = arabicInitial(r.name_ar)
      c.set(l, (c.get(l) ?? 0) + 1)
    }
    return c
  }, [base])
  const rows = useMemo(() => {
    const list = letter
      ? base.filter((r) => arabicInitial(r.name_ar) === letter)
      : base
    const sorted = [...list]
    if (sort === 'caps')
      sorted.sort((a, b) => b.caps - a.caps || b.goals - a.goals)
    else if (sort === 'goals')
      sorted.sort((a, b) => b.goals - a.goals || b.caps - a.caps)
    else sorted.sort((a, b) => a.name_ar.localeCompare(b.name_ar, 'ar'))
    return sorted
  }, [base, letter, sort])
  const others = [...letterCounts.keys()].filter(
    (l) => !ARABIC_LETTERS.includes(l),
  )

  const pick = (l: string) => {
    setLimit(150)
    setParams(l ? { letter: l } : {})
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline gap-2">
        <h1 className="text-xl font-bold text-zinc-800">اللاعبون</h1>
        {data && (
          <span className="ltr-nums text-sm text-ink-soft">
            ({data.length})
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
        <Input
          placeholder="بحث بالاسم…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select
          value={nat}
          onChange={(e) => setNat(e.target.value as typeof nat)}
          aria-label="الجنسية"
        >
          <option value="">كل الجنسيات</option>
          <option value="bh">بحريني</option>
          <option value="foreign">أجنبي</option>
        </Select>
        <Select
          value={pos}
          onChange={(e) => setPos(e.target.value)}
          aria-label="المركز"
        >
          <option value="">كل المراكز</option>
          {Object.entries(POS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
        <Select
          value={born}
          onChange={(e) => setBorn(e.target.value)}
          aria-label="سنة الميلاد"
        >
          <option value="">كل سنوات الميلاد</option>
          {bornOptions.decades.map((d) => (
            <optgroup key={d} label={`مواليد ${d}–${d + 9}`}>
              <option value={`d${d}`}>
                كل مواليد {d}–{d + 9}
              </option>
              {bornOptions.years
                .filter((y) => y >= d && y <= d + 9)
                .map((y) => (
                  <option key={y} value={`y${y}`}>
                    مواليد {y}
                  </option>
                ))}
            </optgroup>
          ))}
        </Select>
        <Select
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          aria-label="الترتيب"
        >
          <option value="name">ترتيب أبجدي</option>
          <option value="caps">الأكثر مباريات</option>
          <option value="goals">الأكثر أهدافًا</option>
        </Select>
      </div>

      {/* Letter bar */}
      <div className="flex flex-wrap gap-1">
        <LetterButton
          label="الكل"
          count={base.length}
          active={!letter}
          onClick={() => pick('')}
        />
        {[...ARABIC_LETTERS, ...others].map((l) => (
          <LetterButton
            key={l}
            label={l}
            count={letterCounts.get(l) ?? 0}
            active={letter === l}
            onClick={() => pick(l)}
          />
        ))}
      </div>

      {isLoading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState title="لا يوجد لاعبون مطابقون" />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-line bg-white">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-ground/60 text-[11px] text-ink-soft">
                  <th className="w-10 px-3 py-2 text-center font-medium">#</th>
                  <th className="px-3 py-2 text-start font-medium">اللاعب</th>
                  <th className="px-3 py-2 text-center font-medium">المركز</th>
                  <th className="hidden px-3 py-2 text-center font-medium sm:table-cell">
                    تاريخ الميلاد
                  </th>
                  <th className="px-3 py-2 text-center font-medium">مباريات</th>
                  <th className="px-3 py-2 text-center font-medium">أهداف</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, limit).map((r, i) => (
                  <tr
                    key={r.id}
                    className="border-t border-line hover:bg-ground/50"
                  >
                    <td className="px-3 py-2 text-center text-xs text-ink-soft">
                      <span className="ltr-nums">{i + 1}</span>
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        to={`/players/${r.id}`}
                        className="flex items-center gap-2 font-medium text-ink hover:text-brand-700"
                      >
                        <Crest value={r.photo_url} name={r.name_ar} size={26} />
                        <span className="truncate">{r.name_ar}</span>
                        {!isBh(r) && (
                          <span className="shrink-0 rounded-full bg-ground px-1.5 py-0.5 text-[10px] text-ink-soft">
                            أجنبي
                          </span>
                        )}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-center text-xs text-ink-soft">
                      {r.position ? POS[r.position] : '—'}
                    </td>
                    <td className="hidden px-3 py-2 text-center text-xs text-ink-soft sm:table-cell">
                      {formatPartial(readPartial(r, BIRTH)) ?? '—'}
                      {bornMatch.get(r.id) === 'uncertain' && (
                        <span className="ms-1 rounded bg-amber-50 px-1 text-[10px] text-amber-800">
                          غير مؤكد
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-center tabular-nums">
                      <span className="ltr-nums">{r.caps}</span>
                    </td>
                    <td className="px-3 py-2 text-center font-bold tabular-nums text-brand-600">
                      <span className="ltr-nums">{r.goals}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((n) => n + 300)}
              className="mx-auto rounded-lg border border-line bg-white px-4 py-2 text-sm text-ink hover:border-brand-500"
            >
              عرض المزيد ({rows.length - limit})
            </button>
          )}
        </>
      )}
    </div>
  )
}

function LetterButton({
  label,
  count,
  active,
  onClick,
}: {
  label: string
  count: number
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={count === 0 && !active}
      className={`flex min-h-10 min-w-10 flex-col items-center justify-center rounded-lg border px-2 text-sm font-bold leading-none transition-colors disabled:opacity-30 ${
        active
          ? 'border-brand-600 bg-brand-600 text-white'
          : 'border-line bg-white text-ink hover:border-brand-400'
      }`}
    >
      {label}
      <span
        className={`ltr-nums mt-0.5 text-[9px] font-normal ${active ? 'text-white/80' : 'text-ink-soft'}`}
      >
        {count}
      </span>
    </button>
  )
}
