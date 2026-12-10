// Injuries and other incidents for the match editor (admin brief §35.1).
// Saved directly (not through the match save), so they can be added to any
// match at any time — no lineup needed. Removing hides the row (soft delete).
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSources } from '@/lib/refData'
import {
  INCIDENT_KINDS,
  incidentMinute,
  useMatchIncidents,
} from '@/lib/incidents'
import { Combobox, type ComboOption } from '@/components/Combobox'
import { Button, Card, Field, Input, Select } from '@/components/ui'

const empty = {
  kind: 'injury',
  team: '',
  player: null as string | null,
  minute: '',
  stoppage: '',
  left: '',
  description: '',
  source: '',
}

export function IncidentsPanel({
  matchId,
  teams,
  playerOptions,
  pickerIds,
}: {
  matchId: string
  teams: { id: string | null; name: string }[]
  playerOptions: ComboOption[]
  /** Per team: lineup and season squad first in the player picker. */
  pickerIds: Record<string, string[]>
}) {
  const qc = useQueryClient()
  const sources = useSources()
  const list = useMatchIncidents(matchId)
  const [f, setF] = useState(empty)
  const done = () =>
    qc.invalidateQueries({ queryKey: ['match-incidents', matchId] })
  const num = (s: string) => (s.trim() === '' ? null : Number(s))
  const add = useMutation({
    mutationFn: async () => {
      if (f.kind === 'injury' && !f.player && !f.description.trim())
        throw new Error('حدد اللاعب المصاب أو اكتب وصفًا')
      if (f.kind !== 'injury' && !f.description.trim())
        throw new Error('اكتب وصفًا للحدث')
      for (const v of [f.minute, f.stoppage])
        if (v.trim() && !/^\d+$/.test(v.trim()))
          throw new Error('الدقيقة يجب أن تكون رقمًا')
      const { error } = await supabase.from('match_incidents').insert({
        match_id: matchId,
        kind: f.kind,
        team_id: f.team || null,
        player_id: f.player,
        minute: num(f.minute),
        stoppage_minute: num(f.stoppage),
        left_pitch:
          f.kind === 'injury' && f.left !== '' ? f.left === 'yes' : null,
        description: f.description.trim() || null,
        source_id: f.source || null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setF(empty)
      done()
    },
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('match_incidents')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  const set = (patch: Partial<typeof empty>) => setF({ ...f, ...patch })
  const err = (add.error ?? remove.error) as Error | null

  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="font-bold text-zinc-700">الإصابات والأحداث الأخرى</h2>
        <p className="text-xs text-ink-soft">
          تُحفظ مباشرة دون الحاجة إلى التشكيلة. إصابة لاعب في أرض الملعب تُعد
          دليلًا على مشاركته.
        </p>
      </div>
      {(list.data ?? []).length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line text-sm">
          {list.data!.map((i) => (
            <li
              key={i.id}
              className="flex flex-wrap items-center gap-2 px-3 py-2"
            >
              <span className="rounded bg-ground px-1.5 text-xs">
                {INCIDENT_KINDS[i.kind] ?? i.kind}
              </span>
              {incidentMinute(i) && (
                <span className="ltr-nums text-xs text-ink-soft">
                  {incidentMinute(i)}
                </span>
              )}
              <span className="flex-1">
                {i.player?.name_ar}
                {i.team && (
                  <span className="text-ink-soft"> ({i.team.name_ar})</span>
                )}
                {i.left_pitch === true && ' — غادر الملعب'}
                {i.left_pitch === false && ' — واصل اللعب'}
                {i.description && (
                  <span className="text-ink-soft"> — {i.description}</span>
                )}
              </span>
              <button
                type="button"
                onClick={() => remove.mutate(i.id)}
                className="text-xs text-red-600 hover:underline"
              >
                إزالة
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="النوع">
          <Select
            value={f.kind}
            onChange={(e) => set({ kind: e.target.value })}
          >
            {Object.entries(INCIDENT_KINDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="الفريق">
          <Select
            value={f.team}
            onChange={(e) => set({ team: e.target.value })}
          >
            <option value="">—</option>
            {teams
              .filter((t) => t.id)
              .map((t) => (
                <option key={t.id!} value={t.id!}>
                  {t.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="اللاعب">
          <Combobox
            options={playerOptions}
            value={f.player}
            onChange={(v) => set({ player: v })}
            placeholder="ابحث عن لاعب…"
            recentIds={f.team ? (pickerIds[f.team] ?? []) : []}
          />
        </Field>
        <Field label="الدقيقة">
          <div className="flex gap-1">
            <Input
              value={f.minute}
              onChange={(e) => set({ minute: e.target.value })}
              inputMode="numeric"
              placeholder="د"
              aria-label="الدقيقة"
            />
            <Input
              value={f.stoppage}
              onChange={(e) => set({ stoppage: e.target.value })}
              inputMode="numeric"
              placeholder="+"
              aria-label="الوقت بدل الضائع"
            />
          </div>
        </Field>
        {f.kind === 'injury' && (
          <Field label="غادر الملعب؟">
            <Select
              value={f.left}
              onChange={(e) => set({ left: e.target.value })}
            >
              <option value="">غير موثق</option>
              <option value="yes">نعم</option>
              <option value="no">لا، واصل اللعب</option>
            </Select>
          </Field>
        )}
        <Field label="المصدر">
          <Select
            value={f.source}
            onChange={(e) => set({ source: e.target.value })}
          >
            <option value="">—</option>
            {(sources.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="الوصف">
        <Input
          value={f.description}
          onChange={(e) => set({ description: e.target.value })}
          placeholder="مثال: إصابة في الكاحل، انقطاع الكهرباء 10 دقائق…"
        />
      </Field>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          onClick={() => add.mutate()}
          disabled={add.isPending}
        >
          إضافة
        </Button>
        {err && <span className="text-sm text-red-600">{err.message}</span>}
      </div>
    </Card>
  )
}
