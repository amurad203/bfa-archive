// Records entered by hand (admin brief §9, §27): for figures the documented
// matches cannot show yet. Attached to a calculated record they appear beside
// it on the records page, always marked as entered by hand.
import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useArchive } from '@/lib/archive'
import { computeGlobalRecords } from '@/lib/globalRecords'
import { useManualRecords, type ManualRecord } from '@/lib/manualRecords'
import { usePlayers, useSources, useTeams, useCoaches } from '@/lib/refData'
import { Combobox } from '@/components/Combobox'
import { Button, Card, EmptyState, Field, Input, Select } from '@/components/ui'

const blank = {
  id: null as string | null,
  record_key: '',
  title: '',
  holder: '',
  value: '',
  player_id: null as string | null,
  team_id: null as string | null,
  coach_id: null as string | null,
  period: '',
  scope: '',
  record_date: '',
  notes: '',
  source_id: '',
  sort_order: '0',
}

export function ManualRecordsAdmin() {
  const qc = useQueryClient()
  const list = useManualRecords()
  const archive = useArchive()
  const players = usePlayers()
  const teams = useTeams()
  const coaches = useCoaches()
  const sources = useSources()
  const [f, setF] = useState(blank)
  const set = (p: Partial<typeof blank>) => setF({ ...f, ...p })
  // Calculated records a manual one can be attached to.
  const calculated = useMemo(
    () =>
      archive.data
        ? computeGlobalRecords(archive.data, {}).map((r) => ({
            id: r.id,
            title: r.title,
            group: r.group,
          }))
        : [],
    [archive.data],
  )
  const titleOf = (k: string | null) =>
    calculated.find((c) => c.id === k)?.title ?? k
  const done = () => qc.invalidateQueries({ queryKey: ['manual-records'] })

  const save = useMutation({
    mutationFn: async () => {
      if (!f.holder.trim() || !f.value.trim())
        throw new Error('صاحب الرقم والقيمة مطلوبان')
      const title =
        f.title.trim() ||
        (f.record_key ? (titleOf(f.record_key) ?? '') : '').trim()
      if (!title) throw new Error('اكتب عنوان الرقم أو اختر رقمًا محسوبًا')
      if (f.record_date && !/^\d{4}-\d{2}-\d{2}$/.test(f.record_date))
        throw new Error('صيغة التاريخ yyyy-mm-dd')
      const row = {
        record_key: f.record_key || null,
        title,
        holder: f.holder.trim(),
        value: f.value.trim(),
        player_id: f.player_id,
        team_id: f.team_id,
        coach_id: f.coach_id,
        period: f.period.trim() || null,
        scope: f.scope.trim() || null,
        record_date: f.record_date || null,
        notes: f.notes.trim() || null,
        source_id: f.source_id || null,
        sort_order: Number(f.sort_order) || 0,
      }
      const { error } = f.id
        ? await supabase.from('manual_records').update(row).eq('id', f.id)
        : await supabase.from('manual_records').insert(row)
      if (error) throw error
    },
    onSuccess: () => {
      setF(blank)
      done()
    },
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('manual_records')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  const edit = (r: ManualRecord) =>
    setF({
      id: r.id,
      record_key: r.record_key ?? '',
      title: r.title,
      holder: r.holder,
      value: r.value,
      player_id: r.player_id,
      team_id: r.team_id,
      coach_id: r.coach_id,
      period: r.period ?? '',
      scope: r.scope ?? '',
      record_date: r.record_date ?? '',
      notes: r.notes ?? '',
      source_id: r.source_id ?? '',
      sort_order: String(r.sort_order),
    })
  const err = (save.error ?? remove.error) as Error | null
  const opts = (rows?: { id: string; name_ar: string }[]) =>
    (rows ?? []).map((r) => ({ id: r.id, label: r.name_ar }))

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-zinc-800">
        الأرقام القياسية اليدوية
      </h1>
      <p className="text-xs text-ink-soft">
        لأرقام موثقة في المصادر لا تظهرها المباريات المسجلة بعد. الرقم المرتبط
        برقم محسوب يظهر بجانبه في صفحة الأرقام القياسية، مع وسم «موثق يدويًا»،
        ولا يحل محله.
      </p>

      <Card className="flex flex-col gap-3">
        <h2 className="font-bold text-zinc-700">
          {f.id ? 'تعديل رقم' : 'إضافة رقم'}
        </h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="مرتبط برقم محسوب">
            <Select
              value={f.record_key}
              onChange={(e) => set({ record_key: e.target.value })}
            >
              <option value="">— رقم مستقل —</option>
              {calculated.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.group} · {c.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="العنوان"
            hint={
              f.record_key ? 'اتركه فارغًا لاستخدام عنوان الرقم المحسوب' : ''
            }
          >
            <Input
              value={f.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder="مثال: الهداف التاريخي للدوري"
            />
          </Field>
          <Field label="صاحب الرقم" required>
            <Input
              value={f.holder}
              onChange={(e) => set({ holder: e.target.value })}
            />
          </Field>
          <Field label="القيمة" required>
            <Input
              value={f.value}
              onChange={(e) => set({ value: e.target.value })}
              placeholder="مثال: 125 هدفًا"
            />
          </Field>
          <Field label="الفترة">
            <Input
              value={f.period}
              onChange={(e) => set({ period: e.target.value })}
              placeholder="مثال: 1975–1990"
            />
          </Field>
          <Field label="النطاق">
            <Input
              value={f.scope}
              onChange={(e) => set({ scope: e.target.value })}
              placeholder="مثال: الدوري البحريني"
            />
          </Field>
          <Field label="ربط بلاعب">
            <Combobox
              options={opts(players.data)}
              value={f.player_id}
              onChange={(v) => set({ player_id: v })}
              placeholder="اختياري"
            />
          </Field>
          <Field label="ربط بفريق">
            <Combobox
              options={opts(teams.data)}
              value={f.team_id}
              onChange={(v) => set({ team_id: v })}
              placeholder="اختياري"
            />
          </Field>
          <Field label="ربط بمدرب">
            <Combobox
              options={opts(coaches.data)}
              value={f.coach_id}
              onChange={(v) => set({ coach_id: v })}
              placeholder="اختياري"
            />
          </Field>
          <Field label="التاريخ">
            <Input
              type="date"
              dir="ltr"
              value={f.record_date}
              onChange={(e) => set({ record_date: e.target.value })}
            />
          </Field>
          <Field label="المصدر">
            <Select
              value={f.source_id}
              onChange={(e) => set({ source_id: e.target.value })}
            >
              <option value="">—</option>
              {(sources.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="الترتيب">
            <Input
              value={f.sort_order}
              onChange={(e) => set({ sort_order: e.target.value })}
              inputMode="numeric"
            />
          </Field>
        </div>
        <Field label="ملاحظات">
          <Input
            value={f.notes}
            onChange={(e) => set({ notes: e.target.value })}
          />
        </Field>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            onClick={() => save.mutate()}
            disabled={save.isPending}
          >
            {f.id ? 'حفظ التعديل' : 'إضافة'}
          </Button>
          {f.id && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setF(blank)}
            >
              إلغاء
            </Button>
          )}
          {err && <span className="text-sm text-red-600">{err.message}</span>}
        </div>
      </Card>

      {(list.data ?? []).length === 0 ? (
        <EmptyState title="لا أرقام يدوية بعد" />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">
          {list.data!.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm"
            >
              <span className="flex-1">
                <span className="font-medium">{r.title}</span>
                {r.record_key && (
                  <span className="text-xs text-ink-soft">
                    {' '}
                    (بجانب: {titleOf(r.record_key)})
                  </span>
                )}
                <span className="block text-xs text-ink-soft">
                  {r.holder} — {r.value}
                  {r.period && ` · ${r.period}`}
                  {r.scope && ` · ${r.scope}`}
                  {r.source && ` · المصدر: ${r.source.title}`}
                </span>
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
                onClick={() => remove.mutate(r.id)}
                className="text-xs text-red-600 hover:underline"
              >
                إزالة
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
