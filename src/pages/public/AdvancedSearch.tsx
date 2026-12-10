// Advanced statistical search (admin brief §12): pick a question, fill its
// parameters (kept in the URL), sort any column, export to CSV (editors).
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useArchive } from '@/lib/archive'
import { useAuth } from '@/lib/auth'
import { useCoaches, useStadiums, useTeams } from '@/lib/refData'
import { DECISION_METHODS } from '@/lib/matchEvents'
import {
  QUERIES,
  runQuery,
  type ParamKind,
  type Params,
} from '@/lib/advancedSearch'
import { downloadCsv } from '@/lib/csv'
import { Combobox } from '@/components/Combobox'
import { Button, Card, EmptyState, Input, Spinner } from '@/components/ui'

const LABEL: Record<ParamKind, string> = {
  teams: 'الفرق (كلها)',
  team: 'الفريق',
  opponent: 'المنافس',
  competition: 'البطولة',
  method: 'طريقة الحسم',
  coach: 'المدرب',
  stadium: 'الملعب',
  number: 'رقم القميص',
  score: 'النتيجة (مثل 5-0)',
  from: 'من تاريخ',
  to: 'إلى تاريخ',
  decisive: 'نوع الهدف',
}
const selectCls =
  'min-h-9 w-full rounded-lg border border-line bg-white px-2 text-xs text-ink outline-none focus:border-brand-500'

export function AdvancedSearchPage() {
  const [params, setParams] = useSearchParams()
  const qid = params.get('q') ?? QUERIES[0].id
  const def = QUERIES.find((q) => q.id === qid) ?? QUERIES[0]
  const p: Params = Object.fromEntries(
    def.params.map((k) => [k, params.get(k) ?? undefined]).filter(([, v]) => v),
  )
  const pKey = JSON.stringify(p)
  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes))
      if (v) next.set(k, v)
      else next.delete(k)
    setParams(next, { replace: true })
  }
  const archive = useArchive()
  const teams = useTeams()
  const coaches = useCoaches()
  const stadiums = useStadiums()
  const { isEditor } = useAuth()
  const comps = useMemo(() => {
    const c = new Map<string, string>()
    for (const m of archive.data?.matches ?? [])
      c.set(
        m.cs?.competition?.id ?? 'friendly',
        m.cs?.competition?.name_ar ?? 'مباريات ودية',
      )
    return [...c.entries()]
  }, [archive.data])
  const result = useMemo(
    () =>
      archive.data
        ? runQuery(archive.data, qid, JSON.parse(pKey) as Params)
        : null,
    [archive.data, qid, pKey],
  )
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 }>({
    col: -1,
    dir: -1,
  })
  const rows = useMemo(() => {
    if (!result) return []
    // Default: by the first numeric column, highest first.
    const firstNum =
      result.rows[0]?.cells.findIndex((c) => typeof c === 'number') ?? -1
    if (sort.col < 0)
      return firstNum < 0
        ? result.rows
        : [...result.rows].sort(
            (x, y) =>
              (y.cells[firstNum] as number) - (x.cells[firstNum] as number),
          )
    return [...result.rows].sort((x, y) => {
      const a = x.cells[sort.col]
      const b = y.cells[sort.col]
      const c =
        typeof a === 'number' && typeof b === 'number'
          ? a - b
          : String(a).localeCompare(String(b), 'ar')
      return c * sort.dir
    })
  }, [result, sort.col, sort.dir])
  const teamOpts = (teams.data ?? []).map((t) => ({
    id: t.id,
    label: t.name_ar,
  }))

  const input = (k: ParamKind) => {
    switch (k) {
      case 'teams': {
        const list = (p.teams ?? '').split(',').filter(Boolean)
        return (
          <div className="flex flex-col gap-1.5">
            {[...list, ''].slice(0, 6).map((id, i) => (
              <Combobox
                key={`${i}-${id}`}
                options={teamOpts.filter(
                  (o) => o.id === id || !list.includes(o.id),
                )}
                value={id || null}
                onChange={(v) => {
                  const next = [...list]
                  if (v) next[i] = v
                  else next.splice(i, 1)
                  set({ teams: next.filter(Boolean).join(',') || null })
                }}
                placeholder="أضف فريقًا…"
              />
            ))}
          </div>
        )
      }
      case 'team':
      case 'opponent':
        return (
          <Combobox
            options={teamOpts}
            value={p[k] ?? null}
            onChange={(v) => set({ [k]: v })}
            placeholder="اختر…"
          />
        )
      case 'coach':
        return (
          <Combobox
            options={(coaches.data ?? []).map((c) => ({
              id: c.id,
              label: c.name_ar,
            }))}
            value={p.coach ?? null}
            onChange={(v) => set({ coach: v })}
            placeholder="اختر…"
          />
        )
      case 'stadium':
        return (
          <Combobox
            options={(stadiums.data ?? []).map((s) => ({
              id: s.id,
              label: s.name_ar,
            }))}
            value={p.stadium ?? null}
            onChange={(v) => set({ stadium: v })}
            placeholder="اختر…"
          />
        )
      case 'competition':
        return (
          <select
            className={selectCls}
            value={p.competition ?? ''}
            onChange={(e) => set({ competition: e.target.value || null })}
          >
            <option value="">الكل</option>
            {comps.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        )
      case 'method':
        return (
          <select
            className={selectCls}
            value={p.method ?? ''}
            onChange={(e) => set({ method: e.target.value || null })}
          >
            <option value="">الكل</option>
            {DECISION_METHODS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        )
      case 'decisive':
        return (
          <select
            className={selectCls}
            value={p.decisive ?? 'golden'}
            onChange={(e) => set({ decisive: e.target.value })}
          >
            <option value="golden">هدف ذهبي</option>
            <option value="silver">هدف فضي</option>
          </select>
        )
      case 'from':
      case 'to':
        return (
          <input
            type="date"
            dir="ltr"
            className={selectCls}
            value={p[k] ?? ''}
            onChange={(e) => set({ [k]: e.target.value || null })}
          />
        )
      default:
        return (
          <Input
            dir="ltr"
            value={p[k] ?? ''}
            placeholder={k === 'score' ? '5-0' : ''}
            onChange={(e) => set({ [k]: e.target.value || null })}
          />
        )
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link
          to="/search"
          className="text-xs text-ink-soft hover:text-brand-700"
        >
          البحث بالأسماء ←
        </Link>
        <h1 className="text-xl font-bold text-ink">البحث الإحصائي المتقدم</h1>
        <p className="text-xs text-ink-soft">
          اختر سؤالًا وحدد معاييره. النتائج من كل ما هو موثق في الأرشيف، ويمكن
          ترتيبها بالضغط على عنوان العمود.
        </p>
      </div>
      <Card className="flex flex-col gap-3 !p-4">
        <select
          className="min-h-11 rounded-lg border border-line bg-white px-3 text-sm font-medium text-ink"
          value={qid}
          onChange={(e) => {
            setSort({ col: -1, dir: -1 })
            setParams({ q: e.target.value }, { replace: true })
          }}
          aria-label="السؤال"
        >
          {QUERIES.map((q) => (
            <option key={q.id} value={q.id}>
              {q.title}
            </option>
          ))}
        </select>
        {def.note && <p className="text-xs text-ink-soft">{def.note}</p>}
        {def.params.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {def.params.map((k) => (
              <label
                key={k}
                className="flex flex-col gap-1 text-[11px] text-ink-soft"
              >
                {LABEL[k]}
                {input(k)}
              </label>
            ))}
          </div>
        )}
      </Card>
      {archive.isLoading || !result ? (
        <Spinner label="جارٍ البحث في الأرشيف…" />
      ) : result.head.length === 0 ? (
        <EmptyState title="حدد معايير البحث" />
      ) : rows.length === 0 ? (
        <EmptyState title="لا نتائج موثقة" />
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-ink">
              <span className="ltr-nums font-bold">{rows.length}</span> نتيجة
            </p>
            {isEditor && (
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  downloadCsv(
                    `bfa-search-${qid}.csv`,
                    rows.map((r) =>
                      Object.fromEntries(
                        result.head.map((h, i) => [h, r.cells[i]]),
                      ),
                    ),
                  )
                }
              >
                تصدير CSV
              </Button>
            )}
          </div>
          <div className="overflow-x-auto rounded-xl border border-line bg-white">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-ground/60 text-[11px] text-ink-soft">
                  {result.head.map((h, i) => (
                    <th
                      key={h}
                      className={`px-2 py-2 font-medium ${i === 0 ? 'text-start' : 'text-center'}`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setSort((s) => ({
                            col: i,
                            dir: s.col === i ? (s.dir === -1 ? 1 : -1) : -1,
                          }))
                        }
                        className={`whitespace-nowrap hover:text-ink ${sort.col === i ? 'font-bold text-brand-700' : ''}`}
                      >
                        {h}
                        {sort.col === i ? (sort.dir === -1 ? ' ▼' : ' ▲') : ''}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 500).map((r) => (
                  <tr key={r.key} className="border-t border-line">
                    {r.cells.map((c, i) => (
                      <td
                        key={i}
                        className={`px-2 py-2 ${i === 0 ? 'text-start' : 'text-center'}`}
                      >
                        {i === 0 ? (
                          <Link
                            to={r.to}
                            className="text-ink hover:text-brand-700 hover:underline"
                          >
                            <span
                              className={
                                typeof c === 'number' ||
                                /^\d{4}-\d{2}-\d{2}$/.test(String(c))
                                  ? 'ltr-nums'
                                  : ''
                              }
                            >
                              {c}
                            </span>
                          </Link>
                        ) : (
                          <span
                            className={isNumeric(c) ? 'ltr-nums' : 'text-xs'}
                          >
                            {c}
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > 500 && (
            <p className="text-xs text-ink-soft">
              تُعرض أول 500 نتيجة؛ التصدير يشمل الكل.
            </p>
          )}
        </>
      )}
    </div>
  )
}

/** Plain numbers and dates read left-to-right; scores (with RTL marks) do not. */
function isNumeric(c: string | number) {
  if (typeof c === 'number') return true
  const t = String(c)
  return !t.includes('\u200F') && /^[\d\-:%. ]+$/.test(t)
}
