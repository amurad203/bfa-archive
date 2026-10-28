// Records centre: ~250 records across 11 categories for any team, each with a
// "more details" sheet listing the full ranking or the matches behind it.
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useTeams } from '@/lib/refData'
import { normalizeAr } from '@/lib/normalize'
import {
  computeRecords,
  loadRecordData,
  type Category,
  type RecItem,
  type RecordDef,
} from '@/lib/records'
import { EmptyState, Input, Select, Spinner } from '@/components/ui'
import { Score } from '@/components/Score'
import { MatchList } from '@/components/stats'

function valueText(it: RecItem): string {
  if (it.display) return it.display
  return String(Math.abs(it.value))
}

export function RecordsPage() {
  const teams = useTeams()
  const [params, setParams] = useSearchParams()
  const defaultTeam = useMemo(
    () =>
      (teams.data ?? []).find(
        (t) =>
          t.team_type === 'national_team' &&
          t.age_category === 'senior' &&
          (!t.country_code || t.country_code === 'BH'),
      )?.id ?? teams.data?.[0]?.id,
    [teams.data],
  )
  const team = params.get('team') ?? defaultTeam ?? ''
  const catId = params.get('cat') ?? 'opponents'
  const [q, setQ] = useState('')
  const [showEmpty, setShowEmpty] = useState(false)
  const [open, setOpen] = useState<RecordDef | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['records', team],
    enabled: !!team,
    queryFn: async () => computeRecords(await loadRecordData(team)),
    staleTime: 5 * 60_000,
  })
  const cat: Category | undefined =
    data?.find((c) => c.id === catId) ?? data?.[0]
  const hasData = (r: RecordDef) =>
    r.items.length > 0 ||
    (r.value != null && r.value !== '0' && r.value !== '—')
  const nq = normalizeAr(q)
  const shown = (cat?.records ?? []).filter(
    (r) =>
      (showEmpty || hasData(r)) && (!nq || normalizeAr(r.title).includes(nq)),
  )
  const hidden = (cat?.records ?? []).filter((r) => !hasData(r)).length
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    next.set(k, v)
    setParams(next, { replace: true })
  }
  const national = (teams.data ?? []).filter(
    (t) => t.team_type === 'national_team',
  )
  const clubs = (teams.data ?? []).filter((t) => t.team_type === 'club')

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-zinc-800">الأرقام القياسية</h1>
          <p className="text-xs text-ink-soft">
            تُحسب تلقائيًا من مباريات الفريق المسجّلة. اضغط أي رقم لعرض
            التفاصيل.
          </p>
        </div>
        <Select
          value={team}
          onChange={(e) => set('team', e.target.value)}
          className="sm:w-72"
          aria-label="الفريق"
        >
          <optgroup label="المنتخبات">
            {national.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name_ar}
              </option>
            ))}
          </optgroup>
          <optgroup label="الأندية">
            {clubs.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name_ar}
              </option>
            ))}
          </optgroup>
        </Select>
      </div>

      {/* Categories */}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {(data ?? []).map((c) => {
          const n = c.records.filter(hasData).length
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => set('cat', c.id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${
                c.id === cat?.id
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-line bg-white text-ink hover:border-brand-400'
              }`}
            >
              {c.title}
              <span
                className={`ltr-nums text-[11px] ${c.id === cat?.id ? 'text-white/80' : 'text-ink-soft'}`}
              >
                {n}
              </span>
            </button>
          )
        })}
        <span
          title="يتطلب بيانات تصنيف الفيفا (المرحلة القادمة)"
          className="flex shrink-0 cursor-not-allowed items-center rounded-full border border-dashed border-line px-3 py-1.5 text-sm text-ink-soft"
        >
          التصنيف · قريبًا
        </span>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          placeholder="ابحث في السجلات…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {hidden > 0 && (
          <label className="flex shrink-0 items-center gap-2 text-xs text-ink-soft">
            <input
              type="checkbox"
              checked={showEmpty}
              onChange={(e) => setShowEmpty(e.target.checked)}
            />
            إظهار السجلات بلا بيانات (<span className="ltr-nums">{hidden}</span>
            )
          </label>
        )}
      </div>
      {cat?.note && <p className="text-[11px] text-ink-soft">ⓘ {cat.note}</p>}

      {isLoading || teams.isLoading ? (
        <Spinner label="جارٍ حساب الأرقام…" />
      ) : shown.length === 0 ? (
        <EmptyState
          title="لا سجلات لعرضها"
          hint="جرّب فئة أخرى أو فريقًا آخر."
        />
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((r) => (
            <li key={r.id}>
              <RecordCard r={r} onOpen={() => setOpen(r)} />
            </li>
          ))}
        </ul>
      )}

      {open && <DetailSheet r={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

function RecordCard({ r, onOpen }: { r: RecordDef; onOpen: () => void }) {
  const top = r.items[0]
  const ties = top ? r.items.filter((x) => x.value === top.value).length - 1 : 0
  const empty = !top && (r.value == null || r.value === '0' || r.value === '—')
  const clickable = r.items.length > 0 || (r.matches?.length ?? 0) > 0
  return (
    <button
      type="button"
      onClick={clickable ? onOpen : undefined}
      className={`flex h-full w-full flex-col gap-2 rounded-xl border border-line bg-white p-3 text-start transition-colors ${
        clickable ? 'hover:border-brand-400' : 'cursor-default'
      } ${empty ? 'opacity-50' : ''}`}
    >
      <span className="text-[12px] leading-snug text-ink-soft">{r.title}</span>
      {top ? (
        <span className="flex items-end justify-between gap-2">
          <span className="min-w-0">
            {top.match ? (
              <MatchLine m={top.match} />
            ) : (
              <span className="block truncate font-bold text-ink">
                {top.label}
              </span>
            )}
            {top.match && top.label && (
              <span className="block truncate text-xs text-ink">
                {top.label}
              </span>
            )}
            {ties > 0 && (
              <span className="text-[11px] text-ink-soft">
                + <span className="ltr-nums">{ties}</span> بالرقم نفسه
              </span>
            )}
          </span>
          <span className="ltr-nums shrink-0 rounded-lg bg-brand-50 px-2 py-0.5 text-sm font-extrabold text-brand-700">
            {valueText(top)}
          </span>
        </span>
      ) : (
        <span className="ltr-nums text-2xl font-extrabold text-ink">
          {r.value ?? '—'}
        </span>
      )}
      {clickable && (
        <span className="mt-auto text-[11px] text-brand-700">
          تفاصيل أكثر ←
        </span>
      )}
    </button>
  )
}

function MatchLine({ m }: { m: NonNullable<RecItem['match']> }) {
  return (
    <span className="block truncate text-sm font-bold text-ink">
      {m.home?.name_ar}{' '}
      <Score
        home={m.home_score}
        away={m.away_score}
        className="text-brand-700"
      />{' '}
      {m.away?.name_ar}{' '}
      <span className="ltr-nums text-[11px] font-normal text-ink-soft">
        {m.match_date.slice(0, 4)}
      </span>
    </span>
  )
}

function DetailSheet({ r, onClose }: { r: RecordDef; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const [limit, setLimit] = useState(30)
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={r.title}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-ground shadow-xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line bg-white px-4 py-3">
          <h2 className="font-bold text-ink">{r.title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-ink-soft hover:text-ink"
            aria-label="إغلاق"
          >
            ✕
          </button>
        </div>
        <div className="overflow-y-auto p-3">
          {r.items.length > 0 ? (
            <>
              <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
                {r.items.slice(0, limit).map((it, i) => {
                  // Shared rank for ties.
                  const rank =
                    r.items.findIndex((x) => x.value === it.value) + 1
                  const body = (
                    <span className="flex min-h-12 items-center gap-3 px-3 py-2 text-sm">
                      <span
                        className={`ltr-nums w-7 shrink-0 text-center text-xs font-bold ${rank === 1 ? 'text-amber-600' : 'text-ink-soft'}`}
                      >
                        {rank}
                      </span>
                      <span className="min-w-0 flex-1">
                        {it.match ? (
                          <MatchLine m={it.match} />
                        ) : (
                          <span className="block truncate font-medium text-ink">
                            {it.label}
                          </span>
                        )}
                        {it.match && it.label && (
                          <span className="block truncate text-xs text-ink">
                            {it.label}
                          </span>
                        )}
                        {it.note && (
                          <span className="block text-[11px] text-ink-soft">
                            {it.note}
                          </span>
                        )}
                      </span>
                      <span className="ltr-nums shrink-0 rounded-md bg-brand-50 px-2 py-0.5 font-bold text-brand-700">
                        {valueText(it)}
                      </span>
                    </span>
                  )
                  return (
                    <li key={`${it.key}-${i}`}>
                      {it.to ? (
                        <Link
                          to={it.to}
                          onClick={onClose}
                          className="block hover:bg-ground"
                        >
                          {body}
                        </Link>
                      ) : (
                        body
                      )}
                    </li>
                  )
                })}
              </ol>
              {r.items.length > limit && (
                <button
                  type="button"
                  onClick={() => setLimit((n) => n + 50)}
                  className="mx-auto mt-3 block rounded-lg border border-line bg-white px-4 py-2 text-sm text-ink hover:border-brand-500"
                >
                  عرض المزيد (
                  <span className="ltr-nums">{r.items.length - limit}</span>)
                </button>
              )}
            </>
          ) : r.matches && r.matches.length > 0 ? (
            <MatchList
              matches={[...r.matches].sort((a, b) =>
                b.match_date.localeCompare(a.match_date),
              )}
              numbered
            />
          ) : (
            <EmptyState title="لا تفاصيل" />
          )}
        </div>
      </div>
    </div>
  )
}
