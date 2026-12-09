// Admin for records that must be designated by hand (brief §14, §18):
// derbies / historic rivalries and football families. Nothing here is
// inferred from match counts or similar names.
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useCoaches, usePlayers, useReferees, useTeams } from '@/lib/refData'
import { Combobox } from '@/components/Combobox'
import { Button, Card, Field, Input, Select, Textarea } from '@/components/ui'

const errText = (e: unknown) =>
  e ? String((e as { message?: string }).message ?? e) : ''

function DelButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-md p-1 text-ink-soft hover:bg-red-50 hover:text-red-600"
      aria-label="حذف"
    >
      ✕
    </button>
  )
}

// ---------------------------------------------------------------------------
// Derbies
// ---------------------------------------------------------------------------
export function RivalriesAdmin() {
  const qc = useQueryClient()
  const teams = useTeams()
  const teamOpts = (teams.data ?? []).map((t) => ({
    id: t.id,
    label: t.name_ar,
  }))
  const list = useQuery({
    queryKey: ['admin-rivalries'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('rivalries')
        .select(
          'id, name_ar, team_a_id, team_b_id, description, key_events, sort_order, a:team_a_id(name_ar), b:team_b_id(name_ar)',
        )
        .order('sort_order', { nullsFirst: false })
      if (error) throw error
      return (data ?? []) as any[]
    },
  })
  const empty = {
    id: null as string | null,
    name: '',
    a: null as string | null,
    b: null as string | null,
    description: '',
    events: '',
    order: '',
  }
  const [f, setF] = useState(empty)
  const save = useMutation({
    mutationFn: async () => {
      if (!f.name.trim() || !f.a || !f.b)
        throw new Error('الاسم والفريقان مطلوبة')
      const row = {
        name_ar: f.name.trim(),
        team_a_id: f.a,
        team_b_id: f.b,
        description: f.description.trim() || null,
        key_events: f.events.trim() || null,
        sort_order: f.order ? Number(f.order) : null,
      }
      const { error } = f.id
        ? await supabase.from('rivalries').update(row).eq('id', f.id)
        : await supabase.from('rivalries').insert(row)
      if (error) throw error
    },
    onSuccess: () => {
      setF(empty)
      qc.invalidateQueries({ queryKey: ['admin-rivalries'] })
      qc.invalidateQueries({ queryKey: ['rivalries'] })
    },
  })
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('rivalries').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-rivalries'] }),
  })
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-bold text-zinc-700">
        الديربيات والمواجهات التاريخية
      </h2>
      <p className="text-xs text-ink-soft">
        لا تُصنف أي مواجهة ديربيًا تلقائيًا — فقط ما يُضاف هنا.
      </p>
      <ul className="flex flex-col gap-1.5">
        {(list.data ?? []).map((r) => (
          <li
            key={r.id}
            className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm"
          >
            <button
              type="button"
              className="flex-1 text-start hover:text-brand-700"
              onClick={() =>
                setF({
                  id: r.id,
                  name: r.name_ar,
                  a: r.team_a_id,
                  b: r.team_b_id,
                  description: r.description ?? '',
                  events: r.key_events ?? '',
                  order: r.sort_order?.toString() ?? '',
                })
              }
            >
              <b>{r.name_ar}</b>{' '}
              <span className="text-xs text-ink-soft">
                ({r.a?.name_ar} × {r.b?.name_ar})
              </span>
            </button>
            <DelButton onClick={() => del.mutate(r.id)} />
          </li>
        ))}
        {list.data?.length === 0 && (
          <li className="text-xs text-ink-soft">لا ديربيات بعد.</li>
        )}
      </ul>
      <div className="grid gap-2 rounded-lg bg-ground/50 p-3 sm:grid-cols-2">
        <Field label="اسم المواجهة">
          <Input
            value={f.name}
            placeholder="مثل: ديربي المحرق والرفاع"
            onChange={(e) => setF({ ...f, name: e.target.value })}
          />
        </Field>
        <Field label="الترتيب في القائمة">
          <Input
            type="number"
            dir="ltr"
            value={f.order}
            onChange={(e) => setF({ ...f, order: e.target.value })}
          />
        </Field>
        <Field label="الفريق الأول">
          <Combobox
            options={teamOpts}
            value={f.a}
            onChange={(v) => setF({ ...f, a: v })}
            placeholder="الفريق…"
          />
        </Field>
        <Field label="الفريق الثاني">
          <Combobox
            options={teamOpts}
            value={f.b}
            onChange={(v) => setF({ ...f, b: v })}
            placeholder="الفريق…"
          />
        </Field>
        <div className="sm:col-span-2">
          <Field label="تعريف المواجهة وتاريخها">
            <Textarea
              value={f.description}
              onChange={(e) => setF({ ...f, description: e.target.value })}
            />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="الأحداث التاريخية المرتبطة بها">
            <Textarea
              value={f.events}
              onChange={(e) => setF({ ...f, events: e.target.value })}
            />
          </Field>
        </div>
        <div className="flex items-center gap-2 sm:col-span-2">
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
              onClick={() => setF(empty)}
            >
              إلغاء
            </Button>
          )}
          {(save.error || del.error) && (
            <span className="text-sm text-red-600">
              {errText(save.error ?? del.error)}
            </span>
          )}
        </div>
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Families
// ---------------------------------------------------------------------------
type Kind = 'player' | 'coach' | 'referee'
export function FamiliesAdmin() {
  const qc = useQueryClient()
  const players = usePlayers()
  const coaches = useCoaches()
  const referees = useReferees()
  const list = useQuery({
    queryKey: ['admin-families'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('families')
        .select(
          'id, name_ar, description, source, members:family_members(id, relation, generation, player:player_id(id, name_ar), coach:coach_id(id, name_ar), referee:referee_id(id, name_ar))',
        )
        .order('name_ar')
      if (error) throw error
      return (data ?? []) as any[]
    },
  })
  const [fam, setFam] = useState({ name: '', description: '', source: '' })
  const [open, setOpen] = useState<string | null>(null)
  const [m, setM] = useState({
    kind: 'player' as Kind,
    person: null as string | null,
    relation: '',
    generation: '',
  })
  const done = () => qc.invalidateQueries({ queryKey: ['admin-families'] })
  const addFamily = useMutation({
    mutationFn: async () => {
      if (!fam.name.trim() || !fam.source.trim())
        throw new Error('الاسم والمصدر مطلوبان — لا تُوثق العلاقة دون مصدر')
      const { error } = await supabase.from('families').insert({
        name_ar: fam.name.trim(),
        description: fam.description.trim() || null,
        source: fam.source.trim(),
      })
      if (error) throw error
    },
    onSuccess: () => {
      setFam({ name: '', description: '', source: '' })
      done()
    },
  })
  const addMember = useMutation({
    mutationFn: async (familyId: string) => {
      if (!m.person) throw new Error('اختر الشخص')
      const { error } = await supabase.from('family_members').insert({
        family_id: familyId,
        [`${m.kind}_id`]: m.person,
        relation: m.relation.trim() || null,
        generation: m.generation ? Number(m.generation) : null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setM({ ...m, person: null, relation: '', generation: '' })
      done()
    },
  })
  const del = useMutation({
    mutationFn: async ({ table, id }: { table: string; id: string }) => {
      const { error } = await supabase.from(table).delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  const opts =
    (m.kind === 'player'
      ? players.data
      : m.kind === 'coach'
        ? coaches.data
        : referees.data) ?? []
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-bold text-zinc-700">العائلات الكروية</h2>
      <p className="text-xs text-ink-soft">
        تُوثق العلاقات العائلية من مصادر مؤكدة فقط، لا من تشابه الأسماء.
      </p>
      <ul className="flex flex-col gap-2">
        {(list.data ?? []).map((f) => (
          <li key={f.id} className="rounded-lg border border-line">
            <div className="flex items-center gap-2 px-3 py-2">
              <button
                type="button"
                className="flex-1 text-start text-sm"
                onClick={() => setOpen(open === f.id ? null : f.id)}
              >
                <b>{f.name_ar}</b>{' '}
                <span className="text-xs text-ink-soft">
                  ({f.members.length} أفراد)
                </span>
              </button>
              <DelButton
                onClick={() => del.mutate({ table: 'families', id: f.id })}
              />
            </div>
            {open === f.id && (
              <div className="flex flex-col gap-2 border-t border-line p-3">
                <p className="text-xs text-ink-soft">
                  المصدر: {f.source ?? '—'}
                </p>
                <ul className="flex flex-col gap-1">
                  {f.members.map((x: any) => (
                    <li key={x.id} className="flex items-center gap-2 text-sm">
                      <span className="flex-1">
                        {(x.player ?? x.coach ?? x.referee)?.name_ar}{' '}
                        <span className="text-xs text-ink-soft">
                          {x.player ? 'لاعب' : x.coach ? 'مدرب' : 'حكم'}
                          {x.relation ? ` · ${x.relation}` : ''}
                        </span>
                      </span>
                      <DelButton
                        onClick={() =>
                          del.mutate({ table: 'family_members', id: x.id })
                        }
                      />
                    </li>
                  ))}
                </ul>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_2fr_1.5fr_80px_auto] sm:items-end">
                  <Field label="النوع">
                    <Select
                      value={m.kind}
                      onChange={(e) =>
                        setM({
                          ...m,
                          kind: e.target.value as Kind,
                          person: null,
                        })
                      }
                    >
                      <option value="player">لاعب</option>
                      <option value="coach">مدرب</option>
                      <option value="referee">حكم</option>
                    </Select>
                  </Field>
                  <Field label="الشخص">
                    <Combobox
                      options={opts.map((p: any) => ({
                        id: p.id,
                        label: p.name_ar,
                      }))}
                      value={m.person}
                      onChange={(v) => setM({ ...m, person: v })}
                      placeholder="ابحث…"
                    />
                  </Field>
                  <Field label="صلة القرابة">
                    <Input
                      value={m.relation}
                      placeholder="الأب، الابن، الأخ…"
                      onChange={(e) => setM({ ...m, relation: e.target.value })}
                    />
                  </Field>
                  <Field label="الجيل">
                    <Input
                      type="number"
                      dir="ltr"
                      value={m.generation}
                      onChange={(e) =>
                        setM({ ...m, generation: e.target.value })
                      }
                    />
                  </Field>
                  <Button
                    type="button"
                    onClick={() => addMember.mutate(f.id)}
                    disabled={addMember.isPending}
                  >
                    إضافة
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
        {list.data?.length === 0 && (
          <li className="text-xs text-ink-soft">لا عائلات بعد.</li>
        )}
      </ul>
      <div className="grid gap-2 rounded-lg bg-ground/50 p-3 sm:grid-cols-3 sm:items-end">
        <Field label="اسم العائلة">
          <Input
            value={fam.name}
            onChange={(e) => setFam({ ...fam, name: e.target.value })}
          />
        </Field>
        <Field label="المصدر (مطلوب)">
          <Input
            value={fam.source}
            placeholder="كتاب، صحيفة، مقابلة…"
            onChange={(e) => setFam({ ...fam, source: e.target.value })}
          />
        </Field>
        <Field label="نبذة">
          <Input
            value={fam.description}
            onChange={(e) => setFam({ ...fam, description: e.target.value })}
          />
        </Field>
        <Button
          type="button"
          onClick={() => addFamily.mutate()}
          disabled={addFamily.isPending}
        >
          إضافة عائلة
        </Button>
      </div>
      {(addFamily.error || addMember.error || del.error) && (
        <p className="text-sm text-red-600">
          {errText(addFamily.error ?? addMember.error ?? del.error)}
        </p>
      )}
    </Card>
  )
}

export function HeritageAdmin() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-zinc-800">الديربيات والعائلات</h1>
      <RivalriesAdmin />
      <FamiliesAdmin />
    </div>
  )
}
