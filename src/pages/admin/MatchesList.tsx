// Admin match list with filters, selection and bulk editing (Phase 2 §1.6):
// change shared details of several matches at once — competition and
// season, stage, date, stadium, verification, or add a source — after a
// preview of every old and new value. Scores and events are never changed
// in bulk and nothing is deleted. The last bulk edit can be undone.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import {
  useCompetitions,
  useSeasons,
  useSources,
  useStadiums,
  useTeams,
} from '@/lib/refData'
import {
  FIELD_LABELS,
  planEdit,
  type EditValues,
  type EditableMatch,
  type PlannedChange,
  type UndoRecord,
} from '@/lib/bulkEdit'
import { resolveCompetitionSeason } from '@/lib/matchSave'
import { buildStage, emptyStage } from '@/lib/stage'
import { Combobox } from '@/components/Combobox'
import { StageFields } from '@/components/StageFields'
import {
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  Spinner,
} from '@/components/ui'
import { Score } from '@/components/Score'

interface MatchRow extends EditableMatch {
  home_score: number | null
  away_score: number | null
  status: string
  home: { name_ar: string } | null
  away: { name_ar: string } | null
  stadium: { name_ar: string } | null
  cs: {
    competition: { name_ar: string } | null
    season: { label: string } | null
  } | null
}

const statusLabels: Record<string, string> = {
  played: 'أُقيمت',
  scheduled: 'مجدولة',
  postponed: 'مؤجلة',
  cancelled: 'ملغاة',
  abandoned: 'متوقفة',
  walkover: 'فوز إداري',
}

// Evidence status → label + color (spec §41).
const verification: Record<string, { label: string; cls: string }> = {
  verified: { label: 'موثّقة', cls: 'bg-green-100 text-green-700' },
  under_review: { label: 'قيد المراجعة', cls: 'bg-amber-100 text-amber-700' },
  conflicting: { label: 'تعارض', cls: 'bg-orange-100 text-orange-700' },
}

const UNDO_KEY = 'bfa-bulk-edit-undo'
const readUndo = (): UndoRecord | null => {
  try {
    const raw = localStorage.getItem(UNDO_KEY)
    return raw ? (JSON.parse(raw) as UndoRecord) : null
  } catch {
    return null
  }
}
const writeUndo = (u: UndoRecord | null) => {
  try {
    if (u) localStorage.setItem(UNDO_KEY, JSON.stringify(u))
    else localStorage.removeItem(UNDO_KEY)
  } catch {
    /* undo is then available only until the page closes */
  }
}

interface Filters {
  competition: string
  season: string
  stage: string
  from: string
  to: string
  team: string | null
}

export function MatchesList() {
  const qc = useQueryClient()
  const competitions = useCompetitions()
  const seasons = useSeasons()
  const teams = useTeams()
  const [f, setF] = useState<Filters>({
    competition: '',
    season: '',
    stage: '',
    from: '',
    to: '',
    team: null,
  })
  const filtered = Object.values(f).some(Boolean)
  const { data, isLoading } = useQuery({
    queryKey: ['matches', f],
    queryFn: async () => {
      let editionIds: string[] | null = null
      if (f.competition) {
        const { data: cs } = await supabase
          .from('competition_seasons')
          .select('id')
          .eq('competition_id', f.competition)
        editionIds = (cs ?? []).map((x: { id: string }) => x.id)
      }
      let q = supabase
        .from('matches')
        .select(
          'id, match_date, stage, season_id, competition_season_id, stadium_id, home_score, away_score, status, verification_status, home:home_team_id(name_ar), away:away_team_id(name_ar), stadium:stadium_id(name_ar), cs:competition_season_id(competition:competition_id(name_ar), season:season_id(label))',
        )
        .is('deleted_at', null)
        .order('match_date', { ascending: false })
        .limit(filtered ? 500 : 200)
      if (editionIds)
        q = q.in(
          'competition_season_id',
          editionIds.length
            ? editionIds
            : ['00000000-0000-0000-0000-000000000000'],
        )
      if (f.season) q = q.eq('season_id', f.season)
      if (f.stage.trim()) q = q.ilike('stage', `%${f.stage.trim()}%`)
      if (f.from) q = q.gte('match_date', f.from)
      if (f.to) q = q.lte('match_date', f.to)
      if (f.team)
        q = q.or(`home_team_id.eq.${f.team},away_team_id.eq.${f.team}`)
      const { data, error } = await q
      if (error) throw error
      return data as unknown as MatchRow[]
    },
  })
  const rows = useMemo(() => data ?? [], [data])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const allOn = rows.length > 0 && rows.every((r) => selected.has(r.id))
  const toggle = (id: string) => {
    const s = new Set(selected)
    if (s.has(id)) s.delete(id)
    else s.add(id)
    setSelected(s)
  }
  const [undo, setUndo] = useState<UndoRecord | null>(readUndo)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-zinc-800">المباريات</h1>
        <span className="flex gap-2">
          <Link to="/admin/matches/bulk">
            <Button variant="secondary">إدخال جماعي</Button>
          </Link>
          <Link to="/admin/matches/new">
            <Button>+ إضافة مباراة</Button>
          </Link>
        </span>
      </div>

      <Card className="grid gap-2 !p-3 sm:grid-cols-3 lg:grid-cols-6">
        <Select
          value={f.competition}
          onChange={(e) => setF({ ...f, competition: e.target.value })}
          aria-label="البطولة"
        >
          <option value="">كل البطولات</option>
          {(competitions.data ?? []).map(
            (c: { id: string; name_ar: string }) => (
              <option key={c.id} value={c.id}>
                {c.name_ar}
              </option>
            ),
          )}
        </Select>
        <Select
          value={f.season}
          onChange={(e) => setF({ ...f, season: e.target.value })}
          aria-label="الموسم"
        >
          <option value="">كل المواسم</option>
          {(seasons.data ?? []).map((s: { id: string; label: string }) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </Select>
        <Input
          value={f.stage}
          onChange={(e) => setF({ ...f, stage: e.target.value })}
          placeholder="الجولة / المجموعة…"
          aria-label="المرحلة"
        />
        <Input
          type="date"
          dir="ltr"
          value={f.from}
          onChange={(e) => setF({ ...f, from: e.target.value })}
          aria-label="من تاريخ"
        />
        <Input
          type="date"
          dir="ltr"
          value={f.to}
          onChange={(e) => setF({ ...f, to: e.target.value })}
          aria-label="إلى تاريخ"
        />
        <Combobox
          options={(teams.data ?? []).map(
            (t: { id: string; name_ar: string }) => ({
              id: t.id,
              label: t.name_ar,
            }),
          )}
          value={f.team}
          onChange={(v) => setF({ ...f, team: v })}
          placeholder="الفريق…"
        />
      </Card>

      {undo && (
        <UndoBar
          undo={undo}
          onDone={() => {
            writeUndo(null)
            setUndo(null)
            qc.invalidateQueries({ queryKey: ['matches'] })
          }}
        />
      )}

      {selected.size > 0 && (
        <BulkEditPanel
          matches={rows.filter((r) => selected.has(r.id))}
          onApplied={(u) => {
            writeUndo(u)
            setUndo(u)
            setSelected(new Set())
            qc.invalidateQueries({ queryKey: ['matches'] })
          }}
          onCancel={() => setSelected(new Set())}
        />
      )}

      {isLoading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState
          title={filtered ? 'لا مباريات ضمن الفلاتر' : 'لا توجد مباريات بعد'}
          hint={filtered ? undefined : 'ابدأ بإضافة أول مباراة'}
        />
      ) : (
        <div className="flex flex-col gap-1">
          <label className="flex items-center gap-2 px-1 text-xs text-ink-soft">
            <input
              type="checkbox"
              checked={allOn}
              onChange={() =>
                setSelected(allOn ? new Set() : new Set(rows.map((r) => r.id)))
              }
            />
            تحديد الكل ({rows.length}) — لتعديل الحقول المشتركة دفعة واحدة
          </label>
          <ul className="divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 bg-white">
            {rows.map((m) => (
              <li key={m.id} className="flex items-center">
                <input
                  type="checkbox"
                  checked={selected.has(m.id)}
                  onChange={() => toggle(m.id)}
                  className="mx-3 shrink-0"
                  aria-label={`تحديد ${m.home?.name_ar ?? ''} × ${m.away?.name_ar ?? ''} ${m.match_date}`}
                />
                <Link
                  to={`/admin/matches/${m.id}/edit`}
                  className="flex min-h-14 flex-1 items-center justify-between gap-2 py-1 pe-4 hover:bg-zinc-50"
                >
                  <span className="flex flex-col">
                    <span className="flex items-center gap-3">
                      <span className="ltr-nums text-xs text-zinc-400">
                        {m.match_date}
                      </span>
                      <span className="text-sm text-zinc-800">
                        {m.home?.name_ar ?? '—'}
                        {m.status === 'played' && (
                          <Score
                            home={m.home_score}
                            away={m.away_score}
                            className="mx-2 font-bold text-brand-700"
                          />
                        )}
                        {m.status !== 'played' && (
                          <span className="mx-2 text-zinc-400">ضد</span>
                        )}
                        {m.away?.name_ar ?? '—'}
                      </span>
                    </span>
                    <span className="text-[11px] text-ink-soft">
                      {[
                        m.cs?.competition?.name_ar ?? 'ودية',
                        m.cs?.season?.label,
                        m.stage,
                        m.stadium?.name_ar,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {verification[m.verification_status] && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs ${verification[m.verification_status].cls}`}
                      >
                        {verification[m.verification_status].label}
                      </span>
                    )}
                    <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">
                      {statusLabels[m.status] ?? m.status}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

type Pick = {
  edition: boolean
  stage: boolean
  date: boolean
  stadium: boolean
  verification: boolean
  source: boolean
}

function BulkEditPanel({
  matches,
  onApplied,
  onCancel,
}: {
  matches: MatchRow[]
  onApplied: (u: UndoRecord) => void
  onCancel: () => void
}) {
  const competitions = useCompetitions()
  const seasons = useSeasons()
  const stadiums = useStadiums()
  const sources = useSources()
  const [pick, setPick] = useState<Pick>({
    edition: false,
    stage: false,
    date: false,
    stadium: false,
    verification: false,
    source: false,
  })
  const [comp, setComp] = useState<string | null>(null)
  const [season, setSeason] = useState('')
  const [stage, setStage] = useState(emptyStage())
  const [date, setDate] = useState('')
  const [stadium, setStadium] = useState<string | null>(null)
  const [ver, setVer] = useState('verified')
  const [source, setSource] = useState('')
  const [plan, setPlan] = useState<PlannedChange[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const on = (k: keyof Pick, v: boolean) => {
    setPick({ ...pick, [k]: v })
    setPlan(null)
  }

  const preview = async () => {
    setError(null)
    try {
      const values: EditValues = {}
      if (pick.edition) {
        if (!season) throw new Error('اختر الموسم')
        values.season_id = season
        values.competition_season_id = comp
          ? await resolveCompetitionSeason(comp, season)
          : null
      }
      if (pick.stage) values.stage = buildStage(stage) || null
      if (pick.date) {
        if (!date) throw new Error('اختر التاريخ')
        values.match_date = date
      }
      if (pick.stadium) values.stadium_id = stadium
      if (pick.verification) values.verification_status = ver
      setPlan(planEdit(matches, values))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const apply = async () => {
    if (!plan) return
    setBusy(true)
    setError(null)
    const done: UndoRecord['changes'] = []
    const addedLinks: string[] = []
    try {
      // One update per match, so the change history records each one.
      for (const c of plan) {
        const { error } = await supabase
          .from('matches')
          .update(c.after)
          .eq('id', c.id)
        if (error) throw new Error(error.message)
        done.push({ id: c.id, before: c.before })
      }
      if (pick.source && source) {
        const ids = matches.map((m) => m.id)
        const { data: have } = await supabase
          .from('source_links')
          .select('entity_id')
          .eq('entity_type', 'match')
          .eq('source_id', source)
          .in('entity_id', ids)
        const already = new Set(
          (have ?? []).map((x: { entity_id: string }) => x.entity_id),
        )
        const fresh = ids
          .filter((id) => !already.has(id))
          .map((id) => ({
            source_id: source,
            entity_type: 'match',
            entity_id: id,
          }))
        if (fresh.length) {
          const { data, error } = await supabase
            .from('source_links')
            .insert(fresh)
            .select('id')
          if (error) throw new Error(error.message)
          addedLinks.push(...(data ?? []).map((x: { id: string }) => x.id))
        }
      }
      onApplied({ at: new Date().toISOString(), changes: done, addedLinks })
    } catch (e) {
      // Whatever was applied before the error can still be undone.
      if (done.length || addedLinks.length)
        onApplied({ at: new Date().toISOString(), changes: done, addedLinks })
      setError(`توقف التعديل: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const nameOf = (field: string, v: string | null) => {
    if (v == null || v === '') return '—'
    if (field === 'stadium_id')
      return (
        (stadiums.data ?? []).find((s: { id: string }) => s.id === v)
          ?.name_ar ?? v
      )
    if (field === 'season_id')
      return (
        (seasons.data ?? []).find((s: { id: string }) => s.id === v)?.label ?? v
      )
    if (field === 'competition_season_id')
      return v === null ? 'ودية' : 'نسخة البطولة'
    if (field === 'verification_status') return verification[v]?.label ?? v
    return v
  }
  const sourceCount = pick.source && source ? matches.length : 0
  const compName = comp
    ? ((competitions.data ?? []).find((c: { id: string }) => c.id === comp)
        ?.name_ar ?? '')
    : 'ودية'

  return (
    <Card className="flex flex-col gap-3 border-brand-300">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-zinc-700">
          تعديل جماعي لـ <span className="ltr-nums">{matches.length}</span>{' '}
          مباراة
        </h2>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-ink-soft hover:underline"
        >
          إلغاء التحديد
        </button>
      </div>
      <p className="text-xs text-ink-soft">
        اختر الحقول المراد تغييرها فقط. النتائج والأحداث لا تُعدَّل جماعيًا، ولا
        يُحذف شيء. كل تغيير يُسجَّل في سجل التعديلات، ويمكن التراجع عن آخر تعديل
        جماعي.
      </p>
      <div className="flex flex-col gap-3">
        <Choice
          label="البطولة والموسم"
          on={pick.edition}
          set={(v) => on('edition', v)}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <Combobox
              options={(competitions.data ?? []).map(
                (c: { id: string; name_ar: string }) => ({
                  id: c.id,
                  label: c.name_ar,
                }),
              )}
              value={comp}
              onChange={(v) => {
                setComp(v)
                setPlan(null)
              }}
              placeholder="ودية / بدون بطولة"
            />
            <Select
              value={season}
              onChange={(e) => {
                setSeason(e.target.value)
                setPlan(null)
              }}
              aria-label="الموسم الجديد"
            >
              <option value="">اختر الموسم</option>
              {(seasons.data ?? []).map((s: { id: string; label: string }) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>
        </Choice>
        <Choice
          label="المرحلة / الجولة / المجموعة"
          on={pick.stage}
          set={(v) => on('stage', v)}
        >
          <StageFields
            value={stage}
            onChange={(s) => {
              setStage(s)
              setPlan(null)
            }}
          />
        </Choice>
        <Choice label="التاريخ" on={pick.date} set={(v) => on('date', v)}>
          <Input
            type="date"
            dir="ltr"
            value={date}
            onChange={(e) => {
              setDate(e.target.value)
              setPlan(null)
            }}
            className="sm:w-48"
            aria-label="التاريخ الجديد"
          />
        </Choice>
        <Choice label="الملعب" on={pick.stadium} set={(v) => on('stadium', v)}>
          <Combobox
            options={(stadiums.data ?? []).map(
              (s: { id: string; name_ar: string }) => ({
                id: s.id,
                label: s.name_ar,
              }),
            )}
            value={stadium}
            onChange={(v) => {
              setStadium(v)
              setPlan(null)
            }}
            placeholder="غير معروف (يُفرَّغ)"
          />
        </Choice>
        <Choice
          label="حالة التوثيق"
          on={pick.verification}
          set={(v) => on('verification', v)}
        >
          <Select
            value={ver}
            onChange={(e) => {
              setVer(e.target.value)
              setPlan(null)
            }}
            className="sm:w-48"
            aria-label="حالة التوثيق الجديدة"
          >
            {Object.entries(verification).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
        </Choice>
        <Choice
          label="إضافة مصدر"
          on={pick.source}
          set={(v) => on('source', v)}
        >
          <Select
            value={source}
            onChange={(e) => {
              setSource(e.target.value)
              setPlan(null)
            }}
            aria-label="المصدر المضاف"
          >
            <option value="">اختر المصدر</option>
            {(sources.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </Select>
        </Choice>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={preview}
          disabled={busy}
        >
          معاينة التعديلات
        </Button>
      </div>
      {plan && (
        <div className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50/40 p-3">
          <p className="text-sm font-bold text-ink">
            {plan.length === 0 && sourceCount === 0
              ? 'لا شيء سيتغير: القيم الحالية مطابقة.'
              : `سيتغير ${plan.length} مباراة${sourceCount ? `، ويُضاف المصدر إلى ما لا يحمله منها` : ''}:`}
          </p>
          {plan.length > 0 && (
            <ul className="max-h-72 overflow-auto text-xs">
              {plan.map((c) => {
                const m = matches.find((x) => x.id === c.id)!
                return (
                  <li key={c.id} className="border-t border-amber-200/60 py-1">
                    <span className="font-medium">
                      <span className="ltr-nums">{m.match_date}</span> ·{' '}
                      {m.home?.name_ar} × {m.away?.name_ar}
                    </span>
                    {Object.keys(c.after).map((k) => (
                      <span key={k} className="block text-ink-soft">
                        {FIELD_LABELS[k as keyof typeof FIELD_LABELS]}:{' '}
                        {k === 'competition_season_id'
                          ? `${m.cs?.competition?.name_ar ?? 'ودية'} ← ${compName}`
                          : `${nameOf(k, c.before[k as keyof EditValues] ?? null)} ← ${nameOf(k, c.after[k as keyof EditValues] ?? null)}`}
                      </span>
                    ))}
                  </li>
                )
              })}
            </ul>
          )}
          {(plan.length > 0 || sourceCount > 0) && (
            <div>
              <Button
                type="button"
                variant="danger"
                onClick={apply}
                disabled={busy}
              >
                {busy ? 'جارٍ التطبيق…' : 'تأكيد التعديل'}
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

function Choice({
  label,
  on,
  set,
  children,
}: {
  label: string
  on: boolean
  set: (v: boolean) => void
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => set(e.target.checked)}
        />
        تغيير {label}
      </label>
      {on && <div className="ps-6">{children}</div>}
    </div>
  )
}

function UndoBar({ undo, onDone }: { undo: UndoRecord; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async () => {
    setBusy(true)
    setError(null)
    try {
      for (const c of undo.changes) {
        const { error } = await supabase
          .from('matches')
          .update(c.before)
          .eq('id', c.id)
        if (error) throw new Error(error.message)
      }
      // Remove only the source links this bulk edit added.
      if (undo.addedLinks.length) {
        const { error } = await supabase
          .from('source_links')
          .delete()
          .in('id', undo.addedLinks)
        if (error) throw new Error(error.message)
      }
      onDone()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm">
      <span className="flex-1 text-emerald-800">
        طُبِّق تعديل جماعي على{' '}
        <span className="ltr-nums">{undo.changes.length}</span> مباراة
        {undo.addedLinks.length > 0 && (
          <>
            {' '}
            وأُضيف المصدر إلى{' '}
            <span className="ltr-nums">{undo.addedLinks.length}</span>
          </>
        )}
        .
      </span>
      <Button type="button" variant="secondary" onClick={run} disabled={busy}>
        {busy ? 'جارٍ التراجع…' : 'تراجع عن هذا التعديل'}
      </Button>
      <button
        type="button"
        onClick={onDone}
        className="text-xs text-ink-soft hover:underline"
      >
        إخفاء
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  )
}
