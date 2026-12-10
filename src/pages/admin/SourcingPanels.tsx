// Sourcing panels for the match editor (admin brief §25): a source per goal,
// card or substitution (independent of the match's own sources), and
// conflicting accounts with one accepted version and the reason for it.
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSources } from '@/lib/refData'
import { VERIFICATION } from '@/lib/sourcing'
import { ImageUpload } from '@/components/ImageUpload'
import { Button, Card, Field, Input, Select } from '@/components/ui'

const errText = (e: unknown) =>
  e ? String((e as { message?: string }).message ?? e) : ''

interface EventRow {
  id: string
  type: 'goal' | 'card' | 'substitution'
  label: string
}

export function EventSources({ matchId }: { matchId: string }) {
  const qc = useQueryClient()
  const sources = useSources()
  const key = ['event-sources', matchId]
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [goals, cards, subs] = await Promise.all([
        supabase
          .from('goals')
          .select('id, minute, scorer:scorer_player_id(name_ar)')
          .eq('match_id', matchId)
          .is('deleted_at', null),
        supabase
          .from('match_cards')
          .select(
            'id, minute, card_type, player:player_id(name_ar), coach:coach_id(name_ar)',
          )
          .eq('match_id', matchId),
        supabase
          .from('substitutions')
          .select(
            'id, minute, inp:player_in_id(name_ar), out:player_out_id(name_ar)',
          )
          .eq('match_id', matchId)
          .is('deleted_at', null),
      ])
      const events: EventRow[] = [
        ...((goals.data ?? []) as any[]).map((g) => ({
          id: g.id,
          type: 'goal' as const,
          label: `هدف ${g.scorer?.name_ar ?? 'هداف غير معروف'}${g.minute != null ? ` ${g.minute}'` : ''}`,
        })),
        ...((cards.data ?? []) as any[]).map((c) => ({
          id: c.id,
          type: 'card' as const,
          label: `${c.card_type === 'yellow' ? 'إنذار' : 'طرد'} ${(c.player ?? c.coach)?.name_ar ?? 'غير معروف'}${c.minute != null ? ` ${c.minute}'` : ''}`,
        })),
        ...((subs.data ?? []) as any[]).map((s) => ({
          id: s.id,
          type: 'substitution' as const,
          label: `تبديل ${s.inp?.name_ar ?? '؟'} ← ${s.out?.name_ar ?? '؟'}${s.minute != null ? ` ${s.minute}'` : ''}`,
        })),
      ]
      const ids = events.map((e) => e.id)
      const links = ids.length
        ? ((
            await supabase
              .from('source_links')
              .select(
                'id, entity_id, entity_type, snippet, page_or_timestamp, verification, source:source_id(title)',
              )
              .in('entity_id', ids)
          ).data ?? [])
        : []
      return { events, links: links as any[] }
    },
  })
  const [open, setOpen] = useState<string | null>(null)
  const empty = {
    source: '',
    snippet: '',
    page: '',
    verification: 'confirmed',
    image: null as string | null,
  }
  const [f, setF] = useState(empty)
  const add = useMutation({
    mutationFn: async (ev: EventRow) => {
      if (!f.source) throw new Error('اختر المصدر')
      const { error } = await supabase.from('source_links').insert({
        source_id: f.source,
        entity_type: ev.type,
        entity_id: ev.id,
        snippet: f.snippet.trim() || null,
        page_or_timestamp: f.page.trim() || null,
        verification: f.verification,
        image_path: f.image,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setF(empty)
      qc.invalidateQueries({ queryKey: key })
    },
  })
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('source_links')
        .delete()
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  })
  if (!q.data) return null
  return (
    <Card className="mt-4 flex flex-col gap-3">
      <h2 className="font-bold text-zinc-700">مصادر الأحداث</h2>
      <p className="text-xs text-ink-soft">
        لكل هدف أو بطاقة أو تبديل مصدر مستقل، دون اشتراط أن يكون مصدر المباراة
        نفسه. تظهر الأحداث بعد حفظ المباراة.
      </p>
      {q.data.events.length === 0 ? (
        <p className="text-xs text-ink-soft">لا أحداث محفوظة.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {q.data.events.map((ev) => {
            const links = q.data!.links.filter((l) => l.entity_id === ev.id)
            return (
              <li key={ev.id} className="rounded-lg border border-line">
                <button
                  type="button"
                  onClick={() => setOpen(open === ev.id ? null : ev.id)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm"
                >
                  <span>{ev.label}</span>
                  <span className="text-xs text-ink-soft">
                    {links.length ? `${links.length} مصدر` : 'بلا مصدر'}
                  </span>
                </button>
                {open === ev.id && (
                  <div className="flex flex-col gap-2 border-t border-line p-3">
                    {links.map((l) => (
                      <div
                        key={l.id}
                        className="flex items-center gap-2 text-xs"
                      >
                        <span className="flex-1">
                          <b>{l.source?.title}</b>
                          {l.page_or_timestamp
                            ? ` · ص ${l.page_or_timestamp}`
                            : ''}
                          {l.verification
                            ? ` · ${VERIFICATION.find((v) => v.value === l.verification)?.label}`
                            : ''}
                          {l.snippet ? ` · «${l.snippet}»` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => del.mutate(l.id)}
                          className="text-ink-soft hover:text-red-600"
                          aria-label="حذف"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Field label="المصدر">
                        <Select
                          value={f.source}
                          onChange={(e) =>
                            setF({ ...f, source: e.target.value })
                          }
                        >
                          <option value="">—</option>
                          {(sources.data ?? []).map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.title}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="حالة التحقق">
                        <Select
                          value={f.verification}
                          onChange={(e) =>
                            setF({ ...f, verification: e.target.value })
                          }
                        >
                          {VERIFICATION.map((v) => (
                            <option key={v.value} value={v.value}>
                              {v.label}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="رقم الصفحة / التوقيت">
                        <Input
                          value={f.page}
                          onChange={(e) => setF({ ...f, page: e.target.value })}
                        />
                      </Field>
                      <Field label="المعلومة كما وردت">
                        <Input
                          value={f.snippet}
                          onChange={(e) =>
                            setF({ ...f, snippet: e.target.value })
                          }
                        />
                      </Field>
                      <div className="sm:col-span-2">
                        <Field label="صورة الوثيقة (اختياري)">
                          <ImageUpload
                            value={f.image}
                            onChange={(v) => setF({ ...f, image: v })}
                            folder="sources"
                            label="الوثيقة"
                          />
                        </Field>
                      </div>
                    </div>
                    <Button
                      type="button"
                      onClick={() => add.mutate(ev)}
                      disabled={add.isPending}
                      className="self-start"
                    >
                      إضافة مصدر
                    </Button>
                    {(add.error || del.error) && (
                      <span className="text-xs text-red-600">
                        {errText(add.error ?? del.error)}
                      </span>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Conflicting accounts
// ---------------------------------------------------------------------------
export function ClaimsPanel({
  entityType,
  entityId,
}: {
  entityType: string
  entityId: string
}) {
  const qc = useQueryClient()
  const sources = useSources()
  const key = ['claims', entityType, entityId]
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('data_claims')
        .select(
          'id, field, claim, is_accepted, acceptance_reason, source:source_id(title)',
        )
        .eq('entity_type', entityType)
        .eq('entity_id', entityId)
        .order('field')
      return (error ? null : (data ?? [])) as any[] | null
    },
  })
  const empty = { field: '', claim: '', source: '' }
  const [f, setF] = useState(empty)
  const [reason, setReason] = useState('')
  const done = () => {
    qc.invalidateQueries({ queryKey: key })
    qc.invalidateQueries({ queryKey: ['public-claims', entityType, entityId] })
  }
  const add = useMutation({
    mutationFn: async () => {
      if (!f.field.trim() || !f.claim.trim())
        throw new Error('المعلومة والرواية مطلوبتان')
      const { error } = await supabase.from('data_claims').insert({
        entity_type: entityType,
        entity_id: entityId,
        field: f.field.trim(),
        claim: f.claim.trim(),
        source_id: f.source || null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setF(empty)
      done()
    },
  })
  const accept = useMutation({
    mutationFn: async (c: { id: string; field: string }) => {
      if (!reason.trim()) throw new Error('اكتب سبب اعتماد هذه الرواية')
      const off = await supabase
        .from('data_claims')
        .update({ is_accepted: false })
        .eq('entity_type', entityType)
        .eq('entity_id', entityId)
        .eq('field', c.field)
      if (off.error) throw off.error
      const { error } = await supabase
        .from('data_claims')
        .update({ is_accepted: true, acceptance_reason: reason.trim() })
        .eq('id', c.id)
      if (error) throw error
    },
    onSuccess: () => {
      setReason('')
      done()
    },
  })
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('data_claims').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  if (q.data === null) return null
  return (
    <Card className="mt-4 flex flex-col gap-3">
      <h2 className="font-bold text-zinc-700">روايات متعارضة بين المصادر</h2>
      <p className="text-xs text-ink-soft">
        تُحفظ كل رواية مع مصدرها، وتُحدد الرواية المعتمدة مع سبب اعتمادها.
      </p>
      <ul className="flex flex-col gap-1.5">
        {(q.data ?? []).map((c) => (
          <li
            key={c.id}
            className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${c.is_accepted ? 'border-emerald-300 bg-emerald-50' : 'border-line'}`}
          >
            <span className="flex-1">
              <b>{c.field}:</b> {c.claim}
              <span className="text-xs text-ink-soft">
                {' '}
                — {c.source?.title ?? 'دون مصدر'}
              </span>
              {c.is_accepted && (
                <span className="block text-xs text-emerald-800">
                  معتمدة: {c.acceptance_reason}
                </span>
              )}
            </span>
            {!c.is_accepted && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => accept.mutate(c)}
              >
                اعتماد
              </Button>
            )}
            <button
              type="button"
              onClick={() => del.mutate(c.id)}
              className="text-ink-soft hover:text-red-600"
              aria-label="حذف"
            >
              ✕
            </button>
          </li>
        ))}
        {q.data?.length === 0 && (
          <li className="text-xs text-ink-soft">لا روايات مسجلة.</li>
        )}
      </ul>
      {(q.data ?? []).some((c) => !c.is_accepted) && (
        <Field label="سبب الاعتماد (يُستخدم عند الضغط على «اعتماد»)">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
      <div className="grid gap-2 rounded-lg bg-ground/50 p-3 sm:grid-cols-[1fr_2fr_1.5fr_auto] sm:items-end">
        <Field label="المعلومة">
          <Input
            value={f.field}
            placeholder="النتيجة، الهداف، التاريخ…"
            onChange={(e) => setF({ ...f, field: e.target.value })}
          />
        </Field>
        <Field label="الرواية">
          <Input
            value={f.claim}
            onChange={(e) => setF({ ...f, claim: e.target.value })}
          />
        </Field>
        <Field label="المصدر">
          <Select
            value={f.source}
            onChange={(e) => setF({ ...f, source: e.target.value })}
          >
            <option value="">—</option>
            {(sources.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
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
      {(add.error || accept.error || del.error) && (
        <p className="text-xs text-red-600">
          {errText(add.error ?? accept.error ?? del.error)}
        </p>
      )}
    </Card>
  )
}
