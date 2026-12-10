// Bulk match entry (Phase 2 brief §1.1–§1.3, §1.8). Shared details are set
// once; each row adds a match with its two teams and score, and can change
// any shared detail for itself. Nothing is lost on an error: the batch is
// kept as a draft in this browser until it is saved or cleared.
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import {
  useCompetitions,
  useReferees,
  useSeasons,
  useSources,
  useStadiums,
  useTeams,
} from '@/lib/refData'
import {
  checkRow,
  effective,
  emptyShared,
  matchRecord,
  newRow,
  repeatsInBatch,
  type BulkRow,
  type Shared,
} from '@/lib/bulkMatches'
import { resolveCompetitionSeason } from '@/lib/matchSave'
import { usePins } from '@/lib/pins'
import { emptyStage } from '@/lib/stage'
import { Combobox, type ComboOption } from '@/components/Combobox'
import { StageFields } from '@/components/StageFields'
import { PinBar } from '@/components/PinBar'
import { BulkGrid } from './BulkGrid'
import { emptyGridRow, type GridRow } from '@/lib/gridEntry'
import { Button, Card, Field, Input, Select } from '@/components/ui'

const DRAFT_KEY = 'bfa-bulk-matches-draft'
const STATUSES = [
  ['played', 'أُقيمت'],
  ['scheduled', 'مجدولة'],
  ['postponed', 'مؤجلة'],
  ['cancelled', 'ملغاة'],
  ['abandoned', 'متوقفة'],
  ['walkover', 'فوز إداري'],
] as const

const uuid = () => crypto.randomUUID()

function loadDraft(): {
  shared: Shared
  rows: BulkRow[]
  grid?: GridRow[]
} | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function BulkMatches() {
  const qc = useQueryClient()
  const { session } = useAuth()
  const teams = useTeams()
  const competitions = useCompetitions()
  const seasons = useSeasons()
  const stadiums = useStadiums()
  const referees = useReferees()
  const sources = useSources()
  const { pins, toggle } = usePins()
  const [draft] = useState(loadDraft)
  const [shared, setShared] = useState<Shared>(draft?.shared ?? emptyShared())
  const [rows, setRows] = useState<BulkRow[]>(
    draft?.rows?.length ? draft.rows : [newRow(uuid()), newRow(uuid())],
  )
  const [grid, setGrid] = useState<GridRow[]>(
    draft?.grid?.length
      ? draft.grid
      : [emptyGridRow(), emptyGridRow(), emptyGridRow()],
  )
  const [mode, setMode] = useState<'list' | 'grid'>('list')
  const [restored] = useState(!!draft?.rows?.some((r) => r.home || r.away))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  // Keep the batch as a draft so nothing is lost (brief §1.4).
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ shared, rows, grid }))
    } catch {
      /* storage unavailable: the batch lives in memory only */
    }
  }, [shared, rows, grid])

  const opts = (list?: { id: string; name_ar: string }[]): ComboOption[] =>
    (list ?? []).map((x) => ({ id: x.id, label: x.name_ar }))
  const teamOpts = useMemo(() => opts(teams.data), [teams.data])
  const setS = (p: Partial<Shared>) => setShared({ ...shared, ...p })
  const setRow = (key: string, p: Partial<BulkRow>) =>
    setRows((rs) =>
      rs.map((r) =>
        r.key === key
          ? {
              ...r,
              ...p,
              // Any change to a row clears its earlier check results.
              ...(p.saved === undefined
                ? {
                    error: null,
                    duplicates: [],
                    allowDuplicate: p.allowDuplicate ?? r.allowDuplicate,
                  }
                : {}),
            }
          : r,
      ),
    )
  const repeats = repeatsInBatch(rows, shared)
  const pending = rows.filter((r) => !r.saved && (r.home || r.away))

  const saveAll = async () => {
    setBusy(true)
    setMessage(null)
    try {
      const toSave = rows.filter(
        (r) =>
          !r.saved &&
          (r.home || r.away) &&
          checkRow(r, effective(r, shared)).errors.length === 0 &&
          !repeats.has(r.key),
      )
      // Same teams on the same day already in the archive: ask first (two
      // matches on one day did happen, so this is never refused outright).
      const dates = [...new Set(toSave.map((r) => effective(r, shared).date))]
      const { data: existing, error: exErr } = await supabase
        .from('matches')
        .select('id, match_date, home_team_id, away_team_id')
        .in('match_date', dates.length ? dates : ['1900-01-01'])
        .is('deleted_at', null)
      if (exErr) throw exErr
      const dupOf = (r: BulkRow) =>
        (existing ?? [])
          .filter(
            (m) =>
              m.id !== r.id &&
              m.match_date === effective(r, shared).date &&
              [m.home_team_id, m.away_team_id].sort().join() ===
                [r.home, r.away].sort().join(),
          )
          .map((m) => m.id)
      const results = new Map<string, Partial<BulkRow>>()
      // Each row may have its own competition and season (grid entry).
      const editions = new Map<string, string>()
      const editionOf = async (comp: string | null, season: string) => {
        if (!comp || !season) return null
        const k = `${comp}|${season}`
        if (!editions.has(k))
          editions.set(k, await resolveCompetitionSeason(comp, season))
        return editions.get(k)!
      }
      let saved = 0
      for (const r of toSave) {
        const dups = dupOf(r)
        if (dups.length && !r.allowDuplicate) {
          results.set(r.key, { duplicates: dups })
          continue
        }
        const eff = effective(r, shared)
        const csId = await editionOf(eff.competitionId, eff.seasonId)
        const rec = matchRecord(r, shared, csId, session?.user.id ?? null)
        const { data, error } = await supabase
          .from('matches')
          .upsert(rec, { onConflict: 'id', ignoreDuplicates: true })
          .select('id')
        if (error) {
          results.set(r.key, { error: error.message })
          continue
        }
        // Only a newly created match gets its referee and source here; a
        // retried row that already exists is left as it is.
        const created = (data ?? []).length > 0
        const extra: string[] = []
        if (created && shared.refereeId) {
          const o = await supabase.from('match_officials').insert({
            match_id: r.id,
            referee_id: shared.refereeId,
            role: 'referee',
          })
          if (o.error) extra.push(`الحكم: ${o.error.message}`)
        }
        if (created && eff.sourceId) {
          const l = await supabase.from('source_links').insert({
            source_id: eff.sourceId,
            entity_type: 'match',
            entity_id: r.id,
          })
          if (l.error) extra.push(`المصدر: ${l.error.message}`)
        }
        saved++
        results.set(r.key, {
          saved: true,
          error: extra.length
            ? `حُفظت المباراة، لكن: ${extra.join('، ')}`
            : null,
        })
      }
      setRows((rs) =>
        rs.map((r) =>
          results.has(r.key) ? { ...r, ...results.get(r.key)! } : r,
        ),
      )
      const held = toSave.length - saved
      setMessage(
        `حُفظت ${saved} مباراة${held ? ` · ${held} بحاجة إلى مراجعة` : ''}`,
      )
      qc.invalidateQueries({ queryKey: ['matches'] })
    } catch (e) {
      setMessage(
        `تعذّر الحفظ: ${(e as Error).message} — البيانات المدخلة محفوظة`,
      )
    } finally {
      setBusy(false)
    }
  }

  // A new batch keeps only the pinned shared details (brief §1.2).
  const newBatch = () => {
    const blank = emptyShared()
    setShared({
      competitionId: pins.has('competition') ? shared.competitionId : null,
      seasonId: pins.has('season') ? shared.seasonId : '',
      stage: pins.has('stage') ? shared.stage : emptyStage(),
      date: pins.has('date') ? shared.date : '',
      stadiumId: pins.has('stadium') ? shared.stadiumId : null,
      neutral: pins.has('stadium') ? shared.neutral : false,
      refereeId: pins.has('referee') ? shared.refereeId : null,
      status: pins.has('status') ? shared.status : blank.status,
      sourceId: pins.has('source') ? shared.sourceId : '',
    })
    setRows([newRow(uuid()), newRow(uuid())])
    setMessage(null)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-zinc-800">
            إدخال جماعي للمباريات
          </h1>
          <p className="text-xs text-ink-soft">
            حدّد المعلومات المشتركة مرة واحدة، ثم أضف المباريات. يمكن تغيير أي
            معلومة مشتركة لمباراة واحدة من «تخصيص». التفاصيل (الأهداف
            والتشكيلات…) تُستكمل لاحقًا من صفحة كل مباراة.
          </p>
        </div>
        <Link
          to="/admin/matches/new"
          className="text-xs text-brand-700 hover:underline"
        >
          إدخال مباراة واحدة ←
        </Link>
      </div>
      {restored && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          تمت استعادة دفعة لم تُحفظ بالكامل من هذا المتصفح.
        </p>
      )}

      <Card className="flex flex-col gap-3">
        <h2 className="font-bold text-zinc-700">المعلومات المشتركة</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="البطولة">
            <Combobox
              options={opts(competitions.data)}
              value={shared.competitionId}
              onChange={(v) => setS({ competitionId: v })}
              placeholder="ودية / بدون بطولة"
            />
          </Field>
          <Field label="الموسم">
            <Select
              value={shared.seasonId}
              onChange={(e) => setS({ seasonId: e.target.value })}
            >
              <option value="">—</option>
              {(seasons.data ?? []).map((s: { id: string; label: string }) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="التاريخ" required>
            <Input
              type="date"
              dir="ltr"
              value={shared.date}
              onChange={(e) => setS({ date: e.target.value })}
            />
          </Field>
          <Field label="الملعب">
            <Combobox
              options={opts(stadiums.data)}
              value={shared.stadiumId}
              onChange={(v) => setS({ stadiumId: v })}
              placeholder="غير معروف"
            />
          </Field>
          <Field label="الحكم">
            <Combobox
              options={opts(referees.data)}
              value={shared.refereeId}
              onChange={(v) => setS({ refereeId: v })}
              placeholder="غير معروف"
            />
          </Field>
          <Field label="حالة المباراة">
            <Select
              value={shared.status}
              onChange={(e) => setS({ status: e.target.value })}
            >
              {STATUSES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="المصدر">
            <Select
              value={shared.sourceId}
              onChange={(e) => setS({ sourceId: e.target.value })}
            >
              <option value="">—</option>
              {(sources.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="ملعب محايد">
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={shared.neutral}
                onChange={(e) => setS({ neutral: e.target.checked })}
              />
              كل المباريات على ملعب محايد
            </label>
          </Field>
        </div>
        <StageFields
          value={shared.stage}
          onChange={(stage) => setS({ stage })}
        />
      </Card>

      <div className="flex gap-1 border-b border-line" role="tablist">
        {(
          [
            ['list', 'إدخال بالقائمة'],
            ['grid', 'إدخال جدولي (لصق من Excel)'],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={`min-h-10 border-b-2 px-4 text-sm font-medium ${mode === m ? 'border-brand-600 text-brand-700' : 'border-transparent text-ink-soft'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === 'grid' && (
        <BulkGrid
          rows={grid}
          onRowsChange={setGrid}
          onResolved={(ok) =>
            setRows((rs) => [
              // Drop blank list rows, then add the matched ones.
              ...rs.filter((r) => r.saved || r.home || r.away),
              ...ok,
            ])
          }
        />
      )}

      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-zinc-700">المباريات</h2>
          <span className="text-xs text-ink-soft">
            {rows.filter((r) => r.saved).length} محفوظة من {rows.length}
          </span>
        </div>
        <div className="flex flex-col gap-2">
          {rows.map((r, i) => (
            <BulkRowEditor
              key={r.key}
              n={i + 1}
              row={r}
              shared={shared}
              teams={teamOpts}
              stadiums={opts(stadiums.data)}
              repeated={repeats.has(r.key)}
              onChange={(p) => setRow(r.key, p)}
              onRemove={() =>
                setRows((rs) => rs.filter((x) => x.key !== r.key))
              }
            />
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setRows((rs) => [...rs, newRow(uuid())])}
          >
            + مباراة
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              setRows((rs) => [
                ...rs,
                ...Array.from({ length: 5 }, () => newRow(uuid())),
              ])
            }
          >
            + 5 مباريات
          </Button>
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <PinBar pins={pins} onToggle={toggle} />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            onClick={saveAll}
            disabled={busy || pending.length === 0}
          >
            {busy ? 'جارٍ الحفظ…' : `حفظ جميع المباريات (${pending.length})`}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={newBatch}
            disabled={busy}
          >
            دفعة جديدة
          </Button>
          {message && <span className="text-sm text-ink">{message}</span>}
        </div>
      </Card>
    </div>
  )
}

function BulkRowEditor({
  n,
  row,
  shared,
  teams,
  stadiums,
  repeated,
  onChange,
  onRemove,
}: {
  n: number
  row: BulkRow
  shared: Shared
  teams: ComboOption[]
  stadiums: ComboOption[]
  repeated: boolean
  onChange: (p: Partial<BulkRow>) => void
  onRemove: () => void
}) {
  const [open, setOpen] = useState(Object.keys(row.override).length > 0)
  const e = effective(row, shared)
  const touched = !!(row.home || row.away)
  const { errors, warnings } = touched
    ? checkRow(row, e)
    : { errors: [], warnings: [] }
  const o = row.override
  const setO = (p: Partial<typeof o>) => onChange({ override: { ...o, ...p } })
  if (row.saved)
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
        <span className="font-bold text-emerald-700">✓ {n}</span>
        <span className="flex-1 text-ink">
          {teams.find((t) => t.id === row.home)?.label}{' '}
          <span className="ltr-nums">
            {row.hs || '?'}–{row.as || '?'}
          </span>{' '}
          {teams.find((t) => t.id === row.away)?.label}
        </span>
        {row.error && (
          <span className="text-xs text-amber-700">{row.error}</span>
        )}
        <Link
          to={`/admin/matches/${row.id}/edit`}
          className="text-xs font-medium text-brand-700 hover:underline"
        >
          استكمال التفاصيل ←
        </Link>
      </div>
    )
  return (
    <div
      className={`flex flex-col gap-2 rounded-lg border p-2.5 ${errors.length || row.error || repeated || row.duplicates.length ? 'border-red-300' : 'border-line'}`}
    >
      <div className="grid grid-cols-[1.5rem_1fr] items-center gap-2 sm:grid-cols-[1.5rem_1fr_3.5rem_3.5rem_1fr_auto]">
        <span className="ltr-nums text-center text-xs text-ink-soft">{n}</span>
        <Combobox
          options={teams}
          value={row.home}
          onChange={(v) => onChange({ home: v })}
          placeholder="الفريق الأول"
        />
        <Input
          value={row.hs}
          onChange={(ev) => onChange({ hs: ev.target.value })}
          inputMode="numeric"
          dir="ltr"
          className="text-center"
          aria-label={`نتيجة الفريق الأول — المباراة ${n}`}
        />
        <Input
          value={row.as}
          onChange={(ev) => onChange({ as: ev.target.value })}
          inputMode="numeric"
          dir="ltr"
          className="text-center"
          aria-label={`نتيجة الفريق الثاني — المباراة ${n}`}
        />
        <Combobox
          options={teams}
          value={row.away}
          onChange={(v) => onChange({ away: v })}
          placeholder="الفريق الثاني"
        />
        <span className="flex gap-1">
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            className={`min-h-9 rounded-lg px-2 text-xs ${Object.keys(o).length ? 'bg-brand-50 text-brand-700' : 'text-ink-soft hover:bg-ground'}`}
          >
            تخصيص
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="min-h-9 rounded-lg px-2 text-xs text-red-600 hover:bg-red-50"
            aria-label={`حذف المباراة ${n}`}
          >
            ✕
          </button>
        </span>
      </div>
      {open && (
        <div className="grid gap-2 border-t border-line pt-2 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="تاريخ هذه المباراة">
            <Input
              type="date"
              dir="ltr"
              value={o.date ?? ''}
              onChange={(ev) => setO({ date: ev.target.value || undefined })}
            />
          </Field>
          <Field label="ملعب هذه المباراة">
            <Combobox
              options={stadiums}
              value={o.stadiumId === undefined ? null : o.stadiumId}
              onChange={(v) => setO({ stadiumId: v ?? undefined })}
              placeholder="كالمشترك"
            />
          </Field>
          <Field label="حالة هذه المباراة">
            <Select
              value={o.status ?? ''}
              onChange={(ev) => setO({ status: ev.target.value || undefined })}
            >
              <option value="">كالمشترك</option>
              {STATUSES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="ملاحظات">
            <Input
              value={row.notes}
              onChange={(ev) => onChange({ notes: ev.target.value })}
            />
          </Field>
          <div className="sm:col-span-2 lg:col-span-4">
            <StageFields
              value={o.stage ?? shared.stage}
              onChange={(stage) => setO({ stage })}
            />
          </div>
        </div>
      )}
      {(errors.length > 0 ||
        warnings.length > 0 ||
        row.error ||
        repeated ||
        row.duplicates.length > 0) && (
        <div className="flex flex-col gap-1 text-xs">
          {errors.map((x) => (
            <span key={x} className="text-red-700">
              {x}
            </span>
          ))}
          {repeated && (
            <span className="text-red-700">
              المباراة نفسها مكررة في هذه الدفعة (الفريقان والتاريخ)
            </span>
          )}
          {row.error && <span className="text-red-700">{row.error}</span>}
          {row.duplicates.length > 0 && (
            <span className="flex flex-wrap items-center gap-2 text-amber-800">
              توجد مباراة مسجلة بين الفريقين في التاريخ نفسه:
              {row.duplicates.map((id) => (
                <Link
                  key={id}
                  to={`/matches/${id}`}
                  target="_blank"
                  className="underline"
                >
                  عرضها
                </Link>
              ))}
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={row.allowDuplicate}
                  onChange={(ev) =>
                    onChange({
                      allowDuplicate: ev.target.checked,
                      duplicates: row.duplicates,
                    })
                  }
                />
                مباراة مختلفة — احفظها
              </label>
            </span>
          )}
          {warnings.map((x) => (
            <span key={x} className="text-amber-700">
              {x}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
