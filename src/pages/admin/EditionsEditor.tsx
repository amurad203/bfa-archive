// Editions of a competition (admin brief §8, §34.7): champion and runner-up,
// format, the rules in force that season, and the final table with promotion
// and relegation. Shown under the competition's edit form.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSeasons, useTeams } from '@/lib/refData'
import { Combobox } from '@/components/Combobox'
import { Button, Card, Field, Input, Select, Textarea } from '@/components/ui'

interface Edition {
  id: string
  season_id: string
  format: string | null
  notes: string | null
  champion_team_id: string | null
  runner_up_team_id: string | null
  season: { label: string } | null
}

const errText = (e: unknown) =>
  e ? String((e as { message?: string }).message ?? e) : ''

export function EditionsEditor({ competitionId }: { competitionId: string }) {
  const qc = useQueryClient()
  const seasons = useSeasons()
  const key = ['admin-editions', competitionId]
  const list = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('competition_seasons')
        .select(
          'id, season_id, format, notes, champion_team_id, runner_up_team_id, season:season_id(label)',
        )
        .eq('competition_id', competitionId)
      if (error) throw error
      return ((data ?? []) as unknown as Edition[]).sort((a, b) =>
        (b.season?.label ?? '').localeCompare(a.season?.label ?? ''),
      )
    },
  })
  const [open, setOpen] = useState<string | null>(null)
  const [newSeason, setNewSeason] = useState('')
  const add = useMutation({
    mutationFn: async () => {
      if (!newSeason) throw new Error('اختر الموسم')
      const { error } = await supabase
        .from('competition_seasons')
        .insert({ competition_id: competitionId, season_id: newSeason })
      if (error) throw error
    },
    onSuccess: () => {
      setNewSeason('')
      qc.invalidateQueries({ queryKey: key })
    },
  })
  const used = new Set((list.data ?? []).map((e) => e.season_id))
  return (
    <Card className="mt-4 flex flex-col gap-3">
      <h2 className="font-bold text-zinc-700">
        النسخ: البطل والوصيف والقوانين وجدول الترتيب
      </h2>
      <p className="text-xs text-ink-soft">
        يظهر البطل والوصيف في خزانة بطولات الأندية وصفحات البطولة، والقوانين في
        صفحة النسخة. اترك أي حقل فارغًا إن لم يكن موثقًا.
      </p>
      <ul className="flex flex-col gap-2">
        {(list.data ?? []).map((e) => (
          <li key={e.id} className="rounded-lg border border-line">
            <button
              type="button"
              onClick={() => setOpen(open === e.id ? null : e.id)}
              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm"
            >
              <span className="ltr-nums font-bold text-ink">
                {e.season?.label ?? '—'}
              </span>
              <span className="text-xs text-ink-soft">
                {e.champion_team_id ? '🏆 البطل مسجل' : 'البطل غير مسجل'}
              </span>
              <span aria-hidden>{open === e.id ? '▴' : '▾'}</span>
            </button>
            {open === e.id && (
              <div className="flex flex-col gap-4 border-t border-line p-3">
                <Link
                  to={`/admin/editions/${e.id}/groups`}
                  className="self-start rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand-700 hover:underline"
                >
                  المجموعات والنتائج التكميلية وشجرة البطولة ←
                </Link>
                <EditionBasics
                  edition={e}
                  onSaved={() => qc.invalidateQueries({ queryKey: key })}
                />
                <RulesForm csId={e.id} />
                <StandingsForm csId={e.id} />
              </div>
            )}
          </li>
        ))}
        {list.data?.length === 0 && (
          <li className="text-xs text-ink-soft">لا نسخ بعد.</li>
        )}
      </ul>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="إضافة نسخة لموسم">
          <Select
            value={newSeason}
            onChange={(e) => setNewSeason(e.target.value)}
          >
            <option value="">—</option>
            {(seasons.data ?? [])
              .filter((s) => !used.has(s.id))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
          </Select>
        </Field>
        <Button
          type="button"
          onClick={() => add.mutate()}
          disabled={add.isPending}
        >
          إضافة
        </Button>
      </div>
      {add.error && (
        <p className="text-sm text-red-600">{errText(add.error)}</p>
      )}
    </Card>
  )
}

function useTeamOptions() {
  const teams = useTeams()
  return (teams.data ?? []).map((t) => ({ id: t.id, label: t.name_ar }))
}

function EditionBasics({
  edition,
  onSaved,
}: {
  edition: Edition
  onSaved: () => void
}) {
  const qc = useQueryClient()
  const teamOptions = useTeamOptions()
  const [f, setF] = useState({
    champion: edition.champion_team_id,
    runner: edition.runner_up_team_id,
    format: edition.format ?? '',
    notes: edition.notes ?? '',
  })
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('competition_seasons')
        .update({
          champion_team_id: f.champion,
          runner_up_team_id: f.runner,
          format: f.format.trim() || null,
          notes: f.notes.trim() || null,
        })
        .eq('id', edition.id)
      if (error) throw error
    },
    onSuccess: () => {
      onSaved()
      qc.invalidateQueries({ queryKey: ['edition', edition.id] })
    },
  })
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-bold text-ink">البطل والوصيف ونظام البطولة</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="البطل">
          <Combobox
            options={teamOptions}
            value={f.champion}
            onChange={(v) => setF({ ...f, champion: v })}
            placeholder="—"
          />
        </Field>
        <Field label="الوصيف">
          <Combobox
            options={teamOptions}
            value={f.runner}
            onChange={(v) => setF({ ...f, runner: v })}
            placeholder="—"
          />
        </Field>
        <Field
          label="نظام البطولة"
          hint="مثل: دوري من دورين، مجموعات ثم إقصائيات"
        >
          <Input
            value={f.format}
            onChange={(e) => setF({ ...f, format: e.target.value })}
          />
        </Field>
        <Field label="ملاحظات">
          <Textarea
            value={f.notes}
            onChange={(e) => setF({ ...f, notes: e.target.value })}
          />
        </Field>
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          onClick={() => save.mutate()}
          disabled={save.isPending}
        >
          حفظ
        </Button>
        {save.isSuccess && (
          <span className="text-xs text-emerald-700">تم الحفظ</span>
        )}
        {save.error && (
          <span className="text-xs text-red-600">{errText(save.error)}</span>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Rules in force that season (competition_rules, migration 0017)
// ---------------------------------------------------------------------------
const TRI = [
  { value: '', label: 'غير موثق' },
  { value: 'true', label: 'نعم' },
  { value: 'false', label: 'لا' },
]
const BOOL_RULES = [
  ['golden_goal', 'الهدف الذهبي'],
  ['silver_goal', 'الهدف الفضي'],
  ['away_goals', 'قاعدة الأهداف خارج الأرض'],
  ['penalty_shootout', 'ركلات الترجيح'],
  ['replays', 'إعادة المباريات المتعادلة'],
] as const
const NUM_RULES = [
  ['match_minutes', 'مدة المباراة (دقيقة)'],
  ['extra_time_minutes', 'مدة الوقت الإضافي (دقيقة)'],
  ['points_win', 'نقاط الفوز'],
  ['points_draw', 'نقاط التعادل'],
  ['points_loss', 'نقاط الخسارة'],
  ['substitutions_allowed', 'التبديلات المسموحة'],
] as const

function RulesForm({ csId }: { csId: string }) {
  const qc = useQueryClient()
  const key = ['admin-rules', csId]
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('competition_rules')
        .select('*')
        .eq('competition_season_id', csId)
        .maybeSingle()
      if (error) throw error
      return (data ?? null) as Record<string, unknown> | null
    },
  })
  const [f, setF] = useState<Record<string, string> | null>(null)
  const loaded = q.data !== undefined
  const values =
    f ??
    (loaded
      ? Object.fromEntries(
          [...BOOL_RULES, ...NUM_RULES, ['notes', '']].map(([k]) => {
            const v = q.data?.[k]
            return [k, v == null ? '' : String(v)]
          }),
        )
      : null)
  const save = useMutation({
    mutationFn: async () => {
      if (!values) return
      const row: Record<string, unknown> = { competition_season_id: csId }
      for (const [k] of BOOL_RULES)
        row[k] = values[k] === '' ? null : values[k] === 'true'
      for (const [k] of NUM_RULES)
        row[k] = values[k] === '' ? null : Number(values[k])
      row.notes = values.notes?.trim() || null
      const { error } = await supabase
        .from('competition_rules')
        .upsert(row, { onConflict: 'competition_season_id' })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: key })
      qc.invalidateQueries({ queryKey: ['edition-info', csId] })
    },
  })
  if (!values) return null
  const set = (k: string, v: string) => setF({ ...values, [k]: v })
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-bold text-ink">
        القوانين المطبقة في هذه النسخة
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {BOOL_RULES.map(([k, label]) => (
          <Field key={k} label={label}>
            <Select value={values[k]} onChange={(e) => set(k, e.target.value)}>
              {TRI.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
        ))}
        {NUM_RULES.map(([k, label]) => (
          <Field key={k} label={label}>
            <Input
              type="number"
              step="any"
              dir="ltr"
              placeholder="—"
              value={values[k]}
              onChange={(e) => set(k, e.target.value)}
            />
          </Field>
        ))}
      </div>
      <Field label="ملاحظات على القوانين">
        <Input
          value={values.notes ?? ''}
          onChange={(e) => set('notes', e.target.value)}
        />
      </Field>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => save.mutate()}
          disabled={save.isPending}
        >
          حفظ القوانين
        </Button>
        {save.isSuccess && (
          <span className="text-xs text-emerald-700">تم الحفظ</span>
        )}
        {save.error && (
          <span className="text-xs text-red-600">{errText(save.error)}</span>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Final table (standings) with promotion / relegation
// ---------------------------------------------------------------------------
const NUMS = [
  ['position', 'المركز'],
  ['played', 'لعب'],
  ['wins', 'فاز'],
  ['draws', 'تعادل'],
  ['losses', 'خسر'],
  ['goals_for', 'له'],
  ['goals_against', 'عليه'],
  ['points', 'النقاط'],
  ['points_adjustment', 'خصم / تعديل'],
] as const

function StandingsForm({ csId }: { csId: string }) {
  const qc = useQueryClient()
  const teamOptions = useTeamOptions()
  const key = ['admin-standings', csId]
  const list = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('standings')
        .select(
          'id, team_id, position, played, wins, draws, losses, goals_for, goals_against, points, points_adjustment, adjustment_reason, movement, team:team_id(name_ar)',
        )
        .eq('competition_season_id', csId)
        .order('position', { nullsFirst: false })
      if (error) throw error
      return (data ?? []) as any[]
    },
  })
  const empty: Record<string, string> = {
    position: '',
    played: '',
    wins: '',
    draws: '',
    losses: '',
    goals_for: '',
    goals_against: '',
    points: '',
    points_adjustment: '',
    adjustment_reason: '',
    movement: '',
  }
  const [team, setTeam] = useState<string | null>(null)
  const [f, setF] = useState(empty)
  const done = () => qc.invalidateQueries({ queryKey: key })
  const add = useMutation({
    mutationFn: async () => {
      if (!team) throw new Error('اختر الفريق')
      const row: Record<string, unknown> = {
        competition_season_id: csId,
        team_id: team,
        movement: f.movement || null,
      }
      for (const [k] of NUMS) row[k] = f[k] === '' ? null : Number(f[k])
      // Deductions default to 0 (the column is required).
      row.points_adjustment = f.points_adjustment
        ? Number(f.points_adjustment)
        : 0
      row.adjustment_reason = f.adjustment_reason?.trim() || null
      const { error } = await supabase
        .from('standings')
        .upsert(row, { onConflict: 'competition_season_id,team_id' })
      if (error) throw error
    },
    onSuccess: () => {
      setTeam(null)
      setF(empty)
      done()
    },
  })
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('standings').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  const MOVE: Record<string, string> = {
    promoted: '⬆️ صعود',
    relegated: '⬇️ هبوط',
    playoff: 'ملحق',
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-bold text-ink">
        جدول الترتيب النهائي (اختياري)
      </p>
      {(list.data ?? []).length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-ink-soft">
                <th className="p-1 text-start">الفريق</th>
                {NUMS.map(([k, l]) => (
                  <th key={k} className="p-1">
                    {l}
                  </th>
                ))}
                <th className="p-1" />
                <th className="p-1" />
              </tr>
            </thead>
            <tbody>
              {list.data!.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="p-1">{r.team?.name_ar}</td>
                  {NUMS.map(([k]) => (
                    <td key={k} className="p-1 text-center">
                      <span className="ltr-nums">{r[k] ?? '—'}</span>
                    </td>
                  ))}
                  <td className="p-1">{r.movement ? MOVE[r.movement] : ''}</td>
                  <td className="p-1">
                    <button
                      type="button"
                      onClick={() => del.mutate(r.id)}
                      className="text-ink-soft hover:text-red-600"
                      aria-label="حذف"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-col gap-2 rounded-lg bg-ground/50 p-2">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
          <div className="col-span-2 sm:col-span-1">
            <Field label="الفريق">
              <Combobox
                options={teamOptions}
                value={team}
                onChange={setTeam}
                placeholder="الفريق…"
              />
            </Field>
          </div>
          <Field label="الحركة">
            <Select
              value={f.movement}
              onChange={(e) => setF({ ...f, movement: e.target.value })}
            >
              <option value="">—</option>
              <option value="promoted">صعود</option>
              <option value="relegated">هبوط</option>
              <option value="playoff">ملحق</option>
            </Select>
          </Field>
          <Button
            type="button"
            onClick={() => add.mutate()}
            disabled={add.isPending}
          >
            إضافة / تحديث
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-9">
          {NUMS.map(([k, l]) => (
            <Field key={k} label={l}>
              <Input
                type="number"
                dir="ltr"
                placeholder="—"
                value={f[k]}
                onChange={(e) => setF({ ...f, [k]: e.target.value })}
              />
            </Field>
          ))}
        </div>
        {f.points_adjustment && f.points_adjustment !== '0' && (
          <Field label="سبب الخصم / القرار الإداري">
            <Input
              value={f.adjustment_reason}
              onChange={(e) =>
                setF({ ...f, adjustment_reason: e.target.value })
              }
            />
          </Field>
        )}
      </div>
      <p className="text-[11px] text-ink-soft">
        إضافة فريق موجود في الجدول تحدّث صفه.
      </p>
      {(add.error || del.error) && (
        <p className="text-xs text-red-600">
          {errText(add.error ?? del.error)}
        </p>
      )}
    </div>
  )
}
