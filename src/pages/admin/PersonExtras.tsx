// Small editors shown under a person's edit form (admin brief §2):
// club registrations / transfers / loans, and individual awards.
import {
  parsePartial,
  periodSelect,
  periodSideCols,
  periodText,
  writePartial,
  type PeriodSide,
} from '@/lib/partialDate'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useCompetitions, useSeasons, useTeams } from '@/lib/refData'
import { Combobox } from '@/components/Combobox'
import { Button, Card, Field, Input, Select } from '@/components/ui'

const TRANSFER_TYPES = [
  { value: 'transfer', label: 'انتقال' },
  { value: 'loan', label: 'إعارة' },
  { value: 'free', label: 'انتقال حر' },
  { value: 'return', label: 'عودة من إعارة' },
  { value: 'youth', label: 'من الفئات السنية' },
]

function Row({
  children,
  onDelete,
}: {
  children: React.ReactNode
  onDelete: () => void
}) {
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm">
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {children}
      </span>
      <button
        type="button"
        onClick={onDelete}
        className="rounded-md p-1 text-ink-soft hover:bg-red-50 hover:text-red-600"
        aria-label="حذف"
      >
        ✕
      </button>
    </li>
  )
}

/**
 * One end of a period from what the editor typed: a full date, a month
 * (1975-05), a year (1975) or an approximate year — never completed with an
 * invented day or month (Phase 2 §3.11). Empty means not known.
 */
function periodValues(text: string, side: PeriodSide, label: string) {
  const pd = parsePartial(text)
  if (!pd || pd.precision === 'year_range')
    throw new Error(
      `${label}: صيغة غير صحيحة (مثال: 1975 أو 1975-05 أو 1975-05-15)`,
    )
  return writePartial(pd, periodSideCols(side))
}

export function PlayerTransfers({ playerId }: { playerId: string }) {
  const qc = useQueryClient()
  const teams = useTeams()
  const key = ['admin-affiliations', playerId]
  const list = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('player_team_affiliations')
        .select(
          `id, team_id, ${periodSelect('start', 'end')}, shirt_number, transfer_type, team:team_id(name_ar)`,
        )
        .eq('player_id', playerId)
        .order('start_date', { nullsFirst: false })
      if (error) throw error
      return (data ?? []) as any[]
    },
  })
  const empty = {
    team: null as string | null,
    start: '',
    end: '',
    shirt: '',
    type: '',
  }
  const [f, setF] = useState(empty)
  const done = () => {
    qc.invalidateQueries({ queryKey: key })
    qc.invalidateQueries({ queryKey: ['player-extras', playerId] })
  }
  const add = useMutation({
    mutationFn: async () => {
      if (!f.team) throw new Error('اختر الفريق')
      const { error } = await supabase.from('player_team_affiliations').insert({
        player_id: playerId,
        team_id: f.team,
        ...periodValues(f.start, 'start', 'من'),
        ...periodValues(f.end, 'end', 'إلى'),
        shirt_number: f.shirt ? Number(f.shirt) : null,
        transfer_type: f.type || null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setF(empty)
      done()
    },
  })
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('player_team_affiliations')
        .delete()
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  return (
    <Card className="mt-4 flex flex-col gap-3">
      <h2 className="font-bold text-zinc-700">الانتقالات والإعارات</h2>
      <p className="text-xs text-ink-soft">
        فترات تسجيل اللاعب مع الأندية. التواريخ اختيارية — اتركها فارغة إن لم
        تكن معروفة.
      </p>
      <ul className="flex flex-col gap-1.5">
        {(list.data ?? []).map((a) => (
          <Row key={a.id} onDelete={() => del.mutate(a.id)}>
            <b>{a.team?.name_ar}</b>
            <span className="text-ink-soft">
              {TRANSFER_TYPES.find((t) => t.value === a.transfer_type)?.label ??
                a.transfer_type ??
                ''}
            </span>
            <span className="ltr-nums text-xs text-ink-soft">
              {periodText(a, 'start') ?? '؟'} – {periodText(a, 'end') ?? '…'}
            </span>
            {a.shirt_number != null && (
              <span className="ltr-nums text-xs">#{a.shirt_number}</span>
            )}
          </Row>
        ))}
        {list.data?.length === 0 && (
          <li className="text-xs text-ink-soft">لا فترات مسجلة.</li>
        )}
      </ul>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.5fr_1fr_1fr_1fr_80px_auto] sm:items-end">
        <div className="col-span-2 sm:col-span-1">
          <Field label="الفريق">
            <Combobox
              options={(teams.data ?? []).map((t) => ({
                id: t.id,
                label: t.name_ar,
              }))}
              value={f.team}
              onChange={(v) => setF({ ...f, team: v })}
              placeholder="الفريق…"
            />
          </Field>
        </div>
        <Field label="النوع">
          <Select
            value={f.type}
            onChange={(e) => setF({ ...f, type: e.target.value })}
          >
            <option value="">—</option>
            {TRANSFER_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="من">
          <Input
            dir="ltr"
            value={f.start}
            onChange={(e) => setF({ ...f, start: e.target.value })}
            placeholder="1975 · 1975-05 · 1975-05-15"
          />
        </Field>
        <Field label="إلى">
          <Input
            dir="ltr"
            value={f.end}
            onChange={(e) => setF({ ...f, end: e.target.value })}
            placeholder="1975 · 1975-05 · 1975-05-15"
          />
        </Field>
        <Field label="القميص">
          <Input
            type="number"
            dir="ltr"
            value={f.shirt}
            onChange={(e) => setF({ ...f, shirt: e.target.value })}
          />
        </Field>
        <Button
          type="button"
          onClick={() => add.mutate()}
          disabled={add.isPending}
        >
          إضافة
        </Button>
      </div>
      {(add.error || del.error) && (
        <p className="text-sm text-red-600">
          {String((add.error ?? (del.error as any))?.message ?? '')}
        </p>
      )}
    </Card>
  )
}

export function PersonAwards({
  column,
  personId,
}: {
  column: 'player_id' | 'coach_id' | 'referee_id'
  personId: string
}) {
  const qc = useQueryClient()
  const comps = useCompetitions()
  const seasons = useSeasons()
  const key = ['admin-awards', column, personId]
  const list = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('individual_awards')
        .select(
          'id, title, year, awarded_by, competition:competition_id(name_ar), season:season_id(label)',
        )
        .eq(column, personId)
        .order('year', { nullsFirst: false })
      // Before migration 0018 the table does not exist yet.
      if (error) return null
      return (data ?? []) as any[]
    },
  })
  const empty = { title: '', comp: '', season: '', year: '', by: '' }
  const [f, setF] = useState(empty)
  const done = () => {
    qc.invalidateQueries({ queryKey: key })
    qc.invalidateQueries({ queryKey: ['player-extras', personId] })
  }
  const add = useMutation({
    mutationFn: async () => {
      if (!f.title.trim()) throw new Error('اكتب اسم الجائزة')
      const { error } = await supabase.from('individual_awards').insert({
        [column]: personId,
        title: f.title.trim(),
        competition_id: f.comp || null,
        season_id: f.season || null,
        year: f.year ? Number(f.year) : null,
        awarded_by: f.by.trim() || null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setF(empty)
      done()
    },
  })
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('individual_awards')
        .delete()
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  if (list.data === null) return null
  return (
    <Card className="mt-4 flex flex-col gap-3">
      <h2 className="font-bold text-zinc-700">الجوائز الفردية</h2>
      <ul className="flex flex-col gap-1.5">
        {(list.data ?? []).map((a) => (
          <Row key={a.id} onDelete={() => del.mutate(a.id)}>
            <b>{a.title}</b>
            <span className="text-xs text-ink-soft">
              {[a.competition?.name_ar, a.season?.label ?? a.year, a.awarded_by]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </Row>
        ))}
        {list.data?.length === 0 && (
          <li className="text-xs text-ink-soft">لا جوائز مسجلة.</li>
        )}
      </ul>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1.5fr_1fr_80px_1.5fr_auto] sm:items-end">
        <div className="col-span-2 sm:col-span-1">
          <Field label="الجائزة">
            <Input
              value={f.title}
              placeholder="مثل: أفضل لاعب في الدوري"
              onChange={(e) => setF({ ...f, title: e.target.value })}
            />
          </Field>
        </div>
        <Field label="البطولة">
          <Select
            value={f.comp}
            onChange={(e) => setF({ ...f, comp: e.target.value })}
          >
            <option value="">—</option>
            {(comps.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name_ar}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="الموسم">
          <Select
            value={f.season}
            onChange={(e) => setF({ ...f, season: e.target.value })}
          >
            <option value="">—</option>
            {(seasons.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="السنة">
          <Input
            type="number"
            dir="ltr"
            value={f.year}
            onChange={(e) => setF({ ...f, year: e.target.value })}
          />
        </Field>
        <Field label="الجهة المانحة">
          <Input
            value={f.by}
            onChange={(e) => setF({ ...f, by: e.target.value })}
          />
        </Field>
        <Button
          type="button"
          onClick={() => add.mutate()}
          disabled={add.isPending}
        >
          إضافة
        </Button>
      </div>
      {(add.error || del.error) && (
        <p className="text-sm text-red-600">
          {String((add.error ?? (del.error as any))?.message ?? '')}
        </p>
      )}
    </Card>
  )
}

const COACH_ROLES = [
  { value: 'head', label: 'مدرب دائم' },
  { value: 'interim', label: 'مدرب مؤقت' },
  { value: 'caretaker', label: 'مدرب طوارئ' },
  { value: 'assistant', label: 'مساعد مدرب' },
]

/** Coaching stints: permanent vs interim spells with each team (brief §3). */
export function CoachStints({ coachId }: { coachId: string }) {
  const qc = useQueryClient()
  const teams = useTeams()
  const key = ['admin-stints', coachId]
  const list = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('coaching_stints')
        .select(
          `id, team_id, ${periodSelect('start', 'end')}, role, notes, team:team_id(name_ar)`,
        )
        .eq('coach_id', coachId)
        .order('start_date', { nullsFirst: false })
      if (error) throw error
      return (data ?? []) as any[]
    },
  })
  const empty = {
    team: null as string | null,
    start: '',
    end: '',
    role: 'head',
    notes: '',
  }
  const [f, setF] = useState(empty)
  const done = () => {
    qc.invalidateQueries({ queryKey: key })
    qc.invalidateQueries({ queryKey: ['coach-profile', coachId] })
  }
  const add = useMutation({
    mutationFn: async () => {
      if (!f.team) throw new Error('اختر الفريق')
      const { error } = await supabase.from('coaching_stints').insert({
        coach_id: coachId,
        team_id: f.team,
        ...periodValues(f.start, 'start', 'من'),
        ...periodValues(f.end, 'end', 'إلى'),
        role: f.role,
        notes: f.notes.trim() || null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setF(empty)
      done()
    },
  })
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('coaching_stints')
        .delete()
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  return (
    <Card className="mt-4 flex flex-col gap-3">
      <h2 className="font-bold text-zinc-700">الفترات التدريبية</h2>
      <p className="text-xs text-ink-soft">
        تُستخدم لتمييز المدرب المؤقت من الدائم. الفترات في صفحة المدرب تُبنى من
        مبارياته، وهذه الفترات المسجلة تضيف صفتها وتواريخها الرسمية.
      </p>
      <ul className="flex flex-col gap-1.5">
        {(list.data ?? []).map((s) => (
          <Row key={s.id} onDelete={() => del.mutate(s.id)}>
            <b>{s.team?.name_ar}</b>
            <span className="text-ink-soft">
              {COACH_ROLES.find((r) => r.value === s.role)?.label ?? s.role}
            </span>
            <span className="ltr-nums text-xs text-ink-soft">
              {periodText(s, 'start') ?? '؟'} – {periodText(s, 'end') ?? '…'}
            </span>
            {s.notes && (
              <span className="text-xs text-ink-soft">{s.notes}</span>
            )}
          </Row>
        ))}
        {list.data?.length === 0 && (
          <li className="text-xs text-ink-soft">لا فترات مسجلة.</li>
        )}
      </ul>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.5fr_1fr_1fr_1fr_1.5fr_auto] sm:items-end">
        <div className="col-span-2 sm:col-span-1">
          <Field label="الفريق">
            <Combobox
              options={(teams.data ?? []).map((t) => ({
                id: t.id,
                label: t.name_ar,
              }))}
              value={f.team}
              onChange={(v) => setF({ ...f, team: v })}
              placeholder="الفريق…"
            />
          </Field>
        </div>
        <Field label="الصفة">
          <Select
            value={f.role}
            onChange={(e) => setF({ ...f, role: e.target.value })}
          >
            {COACH_ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="من">
          <Input
            dir="ltr"
            value={f.start}
            onChange={(e) => setF({ ...f, start: e.target.value })}
            placeholder="1975 · 1975-05 · 1975-05-15"
          />
        </Field>
        <Field label="إلى">
          <Input
            dir="ltr"
            value={f.end}
            onChange={(e) => setF({ ...f, end: e.target.value })}
            placeholder="1975 · 1975-05 · 1975-05-15"
          />
        </Field>
        <Field label="سبب التكليف / ملاحظة">
          <Input
            value={f.notes}
            onChange={(e) => setF({ ...f, notes: e.target.value })}
          />
        </Field>
        <Button
          type="button"
          onClick={() => add.mutate()}
          disabled={add.isPending}
        >
          إضافة
        </Button>
      </div>
      {(add.error || del.error) && (
        <p className="text-sm text-red-600">
          {String(((add.error ?? del.error) as any)?.message ?? '')}
        </p>
      )}
    </Card>
  )
}

/** Former names of a club or national team, with their dates (brief §4). */
export function TeamNames({ teamId }: { teamId: string }) {
  const qc = useQueryClient()
  const key = ['admin-team-names', teamId]
  const list = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('team_name_history')
        .select(`id, name_ar, name_en, ${periodSelect('from', 'to')}, notes`)
        .eq('team_id', teamId)
        .order('from_date', { nullsFirst: true })
      if (error) throw error
      return (data ?? []) as any[]
    },
  })
  const empty = { name: '', from: '', to: '', notes: '' }
  const [f, setF] = useState(empty)
  const done = () => {
    qc.invalidateQueries({ queryKey: key })
    qc.invalidateQueries({ queryKey: ['club-records', teamId] })
  }
  const add = useMutation({
    mutationFn: async () => {
      if (!f.name.trim()) throw new Error('اكتب الاسم')
      const { error } = await supabase.from('team_name_history').insert({
        team_id: teamId,
        name_ar: f.name.trim(),
        ...periodValues(f.from, 'from', 'من'),
        ...periodValues(f.to, 'to', 'إلى'),
        notes: f.notes.trim() || null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setF(empty)
      done()
    },
  })
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('team_name_history')
        .delete()
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  return (
    <Card className="mt-4 flex flex-col gap-3">
      <h2 className="font-bold text-zinc-700">الأسماء السابقة</h2>
      <ul className="flex flex-col gap-1.5">
        {(list.data ?? []).map((n) => (
          <Row key={n.id} onDelete={() => del.mutate(n.id)}>
            <b>{n.name_ar}</b>
            <span className="ltr-nums text-xs text-ink-soft">
              {periodText(n, 'from') ?? '؟'} – {periodText(n, 'to') ?? '…'}
            </span>
            {n.notes && (
              <span className="text-xs text-ink-soft">{n.notes}</span>
            )}
          </Row>
        ))}
        {list.data?.length === 0 && (
          <li className="text-xs text-ink-soft">لا أسماء سابقة مسجلة.</li>
        )}
      </ul>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.5fr_1fr_1fr_1.5fr_auto] sm:items-end">
        <div className="col-span-2 sm:col-span-1">
          <Field label="الاسم">
            <Input
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
          </Field>
        </div>
        <Field label="من">
          <Input
            dir="ltr"
            value={f.from}
            onChange={(e) => setF({ ...f, from: e.target.value })}
            placeholder="1975 · 1975-05 · 1975-05-15"
          />
        </Field>
        <Field label="إلى">
          <Input
            dir="ltr"
            value={f.to}
            onChange={(e) => setF({ ...f, to: e.target.value })}
            placeholder="1975 · 1975-05 · 1975-05-15"
          />
        </Field>
        <Field label="ملاحظة">
          <Input
            value={f.notes}
            placeholder="مثل: قبل الاندماج"
            onChange={(e) => setF({ ...f, notes: e.target.value })}
          />
        </Field>
        <Button
          type="button"
          onClick={() => add.mutate()}
          disabled={add.isPending}
        >
          إضافة
        </Button>
      </div>
      {(add.error || del.error) && (
        <p className="text-sm text-red-600">
          {String(((add.error ?? del.error) as any)?.message ?? '')}
        </p>
      )}
    </Card>
  )
}

/** Capacity changes over the years (brief §6). */
export function StadiumCapacities({ stadiumId }: { stadiumId: string }) {
  const qc = useQueryClient()
  const key = ['admin-capacities', stadiumId]
  const list = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stadium_capacities')
        .select('id, from_year, capacity, notes')
        .eq('stadium_id', stadiumId)
        .order('from_year', { nullsFirst: true })
      if (error) return null
      return (data ?? []) as any[]
    },
  })
  const empty = { year: '', capacity: '', notes: '' }
  const [f, setF] = useState(empty)
  const done = () => {
    qc.invalidateQueries({ queryKey: key })
    qc.invalidateQueries({ queryKey: ['stadium-extras', stadiumId] })
  }
  const add = useMutation({
    mutationFn: async () => {
      if (!Number(f.capacity)) throw new Error('اكتب السعة')
      const { error } = await supabase.from('stadium_capacities').insert({
        stadium_id: stadiumId,
        from_year: f.year ? Number(f.year) : null,
        capacity: Number(f.capacity),
        notes: f.notes.trim() || null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setF(empty)
      done()
    },
  })
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('stadium_capacities')
        .delete()
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  if (list.data === null) return null
  return (
    <Card className="mt-4 flex flex-col gap-3">
      <h2 className="font-bold text-zinc-700">تغيرات السعة الجماهيرية</h2>
      <ul className="flex flex-col gap-1.5">
        {(list.data ?? []).map((c) => (
          <Row key={c.id} onDelete={() => del.mutate(c.id)}>
            <span className="ltr-nums text-xs text-ink-soft">
              {c.from_year ?? '؟'}
            </span>
            <b className="ltr-nums">
              {Number(c.capacity).toLocaleString('en')}
            </b>
            {c.notes && (
              <span className="text-xs text-ink-soft">{c.notes}</span>
            )}
          </Row>
        ))}
        {list.data?.length === 0 && (
          <li className="text-xs text-ink-soft">لا تغيرات مسجلة.</li>
        )}
      </ul>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end">
        <Field label="من سنة">
          <Input
            type="number"
            dir="ltr"
            value={f.year}
            onChange={(e) => setF({ ...f, year: e.target.value })}
          />
        </Field>
        <Field label="السعة">
          <Input
            type="number"
            dir="ltr"
            value={f.capacity}
            onChange={(e) => setF({ ...f, capacity: e.target.value })}
          />
        </Field>
        <Field label="ملاحظة">
          <Input
            value={f.notes}
            placeholder="مثل: بعد التوسعة"
            onChange={(e) => setF({ ...f, notes: e.target.value })}
          />
        </Field>
        <Button
          type="button"
          onClick={() => add.mutate()}
          disabled={add.isPending}
        >
          إضافة
        </Button>
      </div>
      {(add.error || del.error) && (
        <p className="text-sm text-red-600">
          {String(((add.error ?? del.error) as any)?.message ?? '')}
        </p>
      )}
    </Card>
  )
}

const LINEAGE_KINDS = [
  { value: 'merger', label: 'اندماج' },
  { value: 'renamed', label: 'تغيير اسم (كيان جديد)' },
  { value: 'split', label: 'انفصال' },
  { value: 'revival', label: 'إعادة تأسيس' },
  { value: 'other', label: 'علاقة أخرى' },
]

/** Predecessor / successor clubs (brief §21). Records are never combined
 *  unless "combine records" is ticked here. */
export function TeamLineage({ teamId }: { teamId: string }) {
  const qc = useQueryClient()
  const teams = useTeams()
  const key = ['admin-lineage', teamId]
  const list = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('team_lineage')
        .select(
          'id, predecessor_id, successor_id, kind, year, combine_records, notes, pred:predecessor_id(name_ar), succ:successor_id(name_ar)',
        )
        .or(`predecessor_id.eq.${teamId},successor_id.eq.${teamId}`)
      if (error) return null
      return (data ?? []) as any[]
    },
  })
  const empty = {
    other: null as string | null,
    direction: 'predecessor' as 'predecessor' | 'successor',
    kind: 'merger',
    year: '',
    combine: false,
    notes: '',
  }
  const [f, setF] = useState(empty)
  const done = () => {
    qc.invalidateQueries({ queryKey: key })
    qc.invalidateQueries({ queryKey: ['historical-clubs'] })
  }
  const add = useMutation({
    mutationFn: async () => {
      if (!f.other) throw new Error('اختر النادي الآخر')
      const { error } = await supabase.from('team_lineage').insert({
        predecessor_id: f.direction === 'predecessor' ? f.other : teamId,
        successor_id: f.direction === 'predecessor' ? teamId : f.other,
        kind: f.kind,
        year: f.year ? Number(f.year) : null,
        combine_records: f.combine,
        notes: f.notes.trim() || null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setF(empty)
      done()
    },
  })
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('team_lineage')
        .delete()
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  if (list.data === null) return null
  return (
    <Card className="mt-4 flex flex-col gap-3">
      <h2 className="font-bold text-zinc-700">
        الأندية السابقة واللاحقة (اندماج، انفصال…)
      </h2>
      <ul className="flex flex-col gap-1.5">
        {(list.data ?? []).map((l) => (
          <Row key={l.id} onDelete={() => del.mutate(l.id)}>
            <b>{l.pred?.name_ar}</b>
            <span>←</span>
            <b>{l.succ?.name_ar}</b>
            <span className="text-xs text-ink-soft">
              {LINEAGE_KINDS.find((k) => k.value === l.kind)?.label}
              {l.year ? ` · ${l.year}` : ''}
              {l.combine_records ? ' · السجلات مدمجة' : ' · السجلات منفصلة'}
            </span>
          </Row>
        ))}
        {list.data?.length === 0 && (
          <li className="text-xs text-ink-soft">لا علاقات مسجلة.</li>
        )}
      </ul>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1.5fr_1fr_80px] sm:items-end">
        <Field label="العلاقة">
          <Select
            value={f.direction}
            onChange={(e) =>
              setF({ ...f, direction: e.target.value as typeof f.direction })
            }
          >
            <option value="predecessor">نادٍ سابق لهذا النادي</option>
            <option value="successor">نادٍ لاحق لهذا النادي</option>
          </Select>
        </Field>
        <Field label="النادي الآخر">
          <Combobox
            options={(teams.data ?? [])
              .filter((t) => t.id !== teamId)
              .map((t) => ({ id: t.id, label: t.name_ar }))}
            value={f.other}
            onChange={(v) => setF({ ...f, other: v })}
            placeholder="النادي…"
          />
        </Field>
        <Field label="النوع">
          <Select
            value={f.kind}
            onChange={(e) => setF({ ...f, kind: e.target.value })}
          >
            {LINEAGE_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="السنة">
          <Input
            type="number"
            dir="ltr"
            value={f.year}
            onChange={(e) => setF({ ...f, year: e.target.value })}
          />
        </Field>
      </div>
      <Field label="ملاحظة">
        <Input
          value={f.notes}
          onChange={(e) => setF({ ...f, notes: e.target.value })}
        />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={f.combine}
          onChange={(e) => setF({ ...f, combine: e.target.checked })}
        />
        دمج سجلات الناديين في الإحصائيات (فقط عند وجود قاعدة تاريخية واضحة)
      </label>
      <Button
        type="button"
        onClick={() => add.mutate()}
        disabled={add.isPending}
        className="self-start"
      >
        إضافة
      </Button>
      {(add.error || del.error) && (
        <p className="text-sm text-red-600">
          {String(((add.error ?? del.error) as any)?.message ?? '')}
        </p>
      )}
    </Card>
  )
}
