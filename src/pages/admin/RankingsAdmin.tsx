// FIFA ranking entry: per national team, add one release or paste many lines
// at once (preview before import), edit inline, delete with confirmation.
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useTeams } from '@/lib/refData'
import {
  loadRankings,
  movements,
  parseRankingLines,
  releaseLabel,
  type Ranking,
} from '@/lib/rankings'
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Select,
  Spinner,
  Textarea,
} from '@/components/ui'

const blank = { date: '', rank: '', points: '', confed: '', arab: '' }
const n = (v: string) => (v.trim() === '' ? null : Number(v))

export function RankingsAdmin() {
  const teams = useTeams()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const national = useMemo(
    () => (teams.data ?? []).filter((t) => t.team_type === 'national_team'),
    [teams.data],
  )
  const bh = national.find(
    (t) =>
      t.age_category === 'senior' &&
      (!t.country_code || t.country_code === 'BH'),
  )
  const team = params.get('team') ?? bh?.id ?? national[0]?.id ?? ''
  const {
    data,
    isLoading,
    error: loadError,
  } = useQuery({
    queryKey: ['rankings', team],
    enabled: !!team,
    queryFn: () => loadRankings(team),
    retry: false,
  })
  const [form, setForm] = useState(blank)
  const [editId, setEditId] = useState<string | null>(null)
  const [paste, setPaste] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<Ranking | null>(null)
  const parsed = useMemo(() => parseRankingLines(paste), [paste])
  const existing = new Set((data ?? []).map((r) => r.ranking_date))

  const refresh = () => qc.invalidateQueries({ queryKey: ['rankings', team] })

  async function saveOne() {
    setError(null)
    setMsg(null)
    const rank = n(form.rank)
    if (!form.date) return setError('تاريخ الإصدار مطلوب')
    if (rank == null || !Number.isInteger(rank) || rank < 1)
      return setError('الترتيب العالمي مطلوب (رقم صحيح)')
    setBusy(true)
    const row = {
      team_id: team,
      ranking_date: form.date,
      world_rank: rank,
      points: n(form.points),
      confederation_rank: n(form.confed),
      arab_rank: n(form.arab),
    }
    const { error } = editId
      ? await supabase.from('fifa_rankings').update(row).eq('id', editId)
      : await supabase
          .from('fifa_rankings')
          .upsert(row, { onConflict: 'team_id,ranking_date' })
    setBusy(false)
    if (error) return setError(error.message)
    setForm(blank)
    setEditId(null)
    setMsg('تم الحفظ ✓')
    refresh()
  }

  async function importAll() {
    setError(null)
    setMsg(null)
    if (parsed.rows.length === 0) return
    setBusy(true)
    const { error } = await supabase.from('fifa_rankings').upsert(
      parsed.rows.map((r) => ({ ...r, team_id: team })),
      { onConflict: 'team_id,ranking_date' },
    )
    setBusy(false)
    if (error) return setError(error.message)
    setMsg(`تم استيراد ${parsed.rows.length} إصدار ✓`)
    setPaste('')
    refresh()
  }

  async function remove(r: Ranking) {
    setBusy(true)
    const { error } = await supabase
      .from('fifa_rankings')
      .delete()
      .eq('id', r.id)
    setBusy(false)
    setConfirm(null)
    if (error) return setError(error.message)
    refresh()
  }

  function edit(r: Ranking) {
    setEditId(r.id)
    setForm({
      date: r.ranking_date,
      rank: String(r.world_rank),
      points: r.points?.toString() ?? '',
      confed: r.confederation_rank?.toString() ?? '',
      arab: r.arab_rank?.toString() ?? '',
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-xl font-bold text-zinc-800">تصنيف الفيفا</h1>
        <Select
          value={team}
          onChange={(e) => {
            setParams({ team: e.target.value })
            setForm(blank)
            setEditId(null)
          }}
          className="sm:w-64"
          aria-label="المنتخب"
        >
          {national.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name_ar}
            </option>
          ))}
        </Select>
      </div>

      {loadError && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          جدول التصنيف غير موجود بعد في قاعدة البيانات — شغّل الملف{' '}
          <code dir="ltr">supabase/pending_0015.sql</code> في محرر SQL في
          Supabase.
        </p>
      )}
      {msg && (
        <p className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
          {msg}
        </p>
      )}
      {error && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
      )}

      <Card>
        <h2 className="mb-3 font-bold text-zinc-700">
          {editId ? 'تعديل إصدار' : 'إضافة إصدار'}
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Field label="تاريخ الإصدار" required>
            <Input
              type="date"
              dir="ltr"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
            />
          </Field>
          <Field label="الترتيب العالمي" required>
            <Input
              type="number"
              min={1}
              dir="ltr"
              value={form.rank}
              onChange={(e) => setForm({ ...form, rank: e.target.value })}
            />
          </Field>
          <Field label="النقاط">
            <Input
              type="number"
              step="0.01"
              dir="ltr"
              value={form.points}
              onChange={(e) => setForm({ ...form, points: e.target.value })}
            />
          </Field>
          <Field label="آسيويًا">
            <Input
              type="number"
              min={1}
              dir="ltr"
              value={form.confed}
              onChange={(e) => setForm({ ...form, confed: e.target.value })}
            />
          </Field>
          <Field label="عربيًا">
            <Input
              type="number"
              min={1}
              dir="ltr"
              value={form.arab}
              onChange={(e) => setForm({ ...form, arab: e.target.value })}
            />
          </Field>
        </div>
        {!editId && form.date && existing.has(form.date) && (
          <p className="mt-2 text-xs text-amber-700">
            يوجد إصدار بهذا التاريخ — سيُستبدل عند الحفظ.
          </p>
        )}
        <div className="mt-3 flex gap-2">
          <Button onClick={saveOne} disabled={busy || !team}>
            {busy ? 'جارٍ الحفظ…' : 'حفظ'}
          </Button>
          {editId && (
            <Button
              variant="ghost"
              onClick={() => {
                setEditId(null)
                setForm(blank)
              }}
            >
              إلغاء التعديل
            </Button>
          )}
        </div>
      </Card>

      <Card>
        <h2 className="mb-1 font-bold text-zinc-700">لصق عدة إصدارات</h2>
        <p className="mb-2 text-xs text-ink-soft">
          سطر لكل إصدار: التاريخ، الترتيب العالمي، النقاط، الترتيب الآسيوي،
          الترتيب العربي — مفصولة بفاصلة أو مسافة أو Tab (من جدول Excel مثلًا).
          اترك الحقل <span dir="ltr">-</span> إن لم يكن معروفًا. الإصدارات بنفس
          التاريخ تُستبدل.
        </p>
        <Textarea
          dir="ltr"
          rows={6}
          placeholder={
            '2026-10-01, 82, 1287.5, 11, 6\n2026-07-01, 85, 1279.1, 12, 7'
          }
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          className="font-mono !text-xs"
        />
        {paste.trim() && (
          <div className="mt-2 flex flex-col gap-2 text-xs">
            <p className="text-ink">
              جاهز للاستيراد: <b className="ltr-nums">{parsed.rows.length}</b>
              {parsed.rows.filter((r) => existing.has(r.ranking_date)).length >
                0 && (
                <span className="text-amber-700">
                  {' '}
                  (منها{' '}
                  <span className="ltr-nums">
                    {
                      parsed.rows.filter((r) => existing.has(r.ranking_date))
                        .length
                    }
                  </span>{' '}
                  ستستبدل إصدارات موجودة)
                </span>
              )}
            </p>
            {parsed.errors.length > 0 && (
              <ul className="rounded-lg bg-red-50 p-2 text-red-700">
                {parsed.errors.map((e) => (
                  <li key={e.line}>
                    سطر <span className="ltr-nums">{e.line}</span>: {e.reason} —{' '}
                    <code dir="ltr">{e.text}</code>
                  </li>
                ))}
              </ul>
            )}
            <div>
              <Button
                onClick={importAll}
                disabled={busy || parsed.rows.length === 0 || !team}
              >
                استيراد{' '}
                {parsed.rows.length > 0 ? `(${parsed.rows.length})` : ''}
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Card className="!p-0">
        <div className="border-b border-line px-4 py-3">
          <h2 className="font-bold text-zinc-700">
            الإصدارات المسجّلة{' '}
            <span className="ltr-nums text-sm font-normal text-ink-soft">
              ({data?.length ?? 0})
            </span>
          </h2>
        </div>
        {isLoading ? (
          <Spinner />
        ) : (data ?? []).length === 0 ? (
          <div className="p-4">
            <EmptyState title="لا إصدارات بعد" />
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {[...movements(data!)].reverse().map(({ r, change }) => (
              <li
                key={r.id}
                className="flex items-center gap-3 px-4 py-2 text-sm"
              >
                <span className="w-28 shrink-0 text-ink">
                  {releaseLabel(r.ranking_date)}
                </span>
                <span className="ltr-nums w-10 font-bold text-ink">
                  {r.world_rank}
                </span>
                <span
                  className={`ltr-nums w-12 text-xs ${
                    change == null || change === 0
                      ? 'text-ink-soft'
                      : change > 0
                        ? 'text-emerald-600'
                        : 'text-red-600'
                  }`}
                >
                  {change == null
                    ? ''
                    : change > 0
                      ? `▲${change}`
                      : change < 0
                        ? `▼${-change}`
                        : '='}
                </span>
                <span className="ltr-nums flex-1 text-xs text-ink-soft">
                  {r.points ?? '—'} · آسيا {r.confederation_rank ?? '—'} · عرب{' '}
                  {r.arab_rank ?? '—'}
                </span>
                <button
                  type="button"
                  onClick={() => edit(r)}
                  className="text-xs text-brand-700 hover:underline"
                >
                  تعديل
                </button>
                <button
                  type="button"
                  onClick={() => setConfirm(r)}
                  className="text-xs text-ink-soft hover:text-red-600"
                >
                  حذف
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="w-full max-w-sm">
            <h2 className="text-lg font-bold text-zinc-800">تأكيد الحذف</h2>
            <p className="mt-2 text-sm text-zinc-600">
              حذف إصدار {releaseLabel(confirm.ranking_date)} (الترتيب{' '}
              <span className="ltr-nums">{confirm.world_rank}</span>)؟
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirm(null)}>
                إلغاء
              </Button>
              <Button
                variant="danger"
                onClick={() => remove(confirm)}
                disabled={busy}
              >
                حذف
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
