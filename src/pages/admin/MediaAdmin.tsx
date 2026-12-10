// Photo and press archive admin (brief §20): upload, classify, date, credit a
// source, record usage rights, and link each item to matches, teams, people,
// stadiums, competitions or seasons. Items without cleared rights are shown
// to editors only (enforced in the database).
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import {
  useCoaches,
  useCompetitions,
  usePlayers,
  useReferees,
  useSeasons,
  useSources,
  useStadiums,
  useTeams,
} from '@/lib/refData'
import { MEDIA_KINDS, RIGHTS } from '@/lib/media'
import { Combobox } from '@/components/Combobox'
import { ImageUpload } from '@/components/ImageUpload'
import { StoredImage } from '@/components/StoredImage'
import { Button, Card, Field, Input, Select, Textarea } from '@/components/ui'

const ENTITY_TYPES = [
  { value: 'match', label: 'مباراة' },
  { value: 'team', label: 'نادٍ / منتخب' },
  { value: 'player', label: 'لاعب' },
  { value: 'coach', label: 'مدرب' },
  { value: 'referee', label: 'حكم' },
  { value: 'stadium', label: 'ملعب' },
  { value: 'competition', label: 'بطولة' },
  { value: 'season', label: 'موسم' },
] as const
type EntityType = (typeof ENTITY_TYPES)[number]['value']
const errText = (e: unknown) =>
  e ? String((e as { message?: string }).message ?? e) : ''

function useEntityOptions(type: EntityType) {
  const teams = useTeams()
  const players = usePlayers()
  const coaches = useCoaches()
  const referees = useReferees()
  const stadiums = useStadiums()
  const comps = useCompetitions()
  const seasons = useSeasons()
  const [term, setTerm] = useState('')
  const matches = useQuery({
    queryKey: ['media-match-search', term],
    enabled: type === 'match' && term.length >= 2,
    queryFn: async () => {
      const { data } = await supabase
        .from('matches')
        .select(
          'id, match_date, home:home_team_id(name_ar), away:away_team_id(name_ar)',
        )
        .is('deleted_at', null)
        .like('match_date', `${term}%`)
        .limit(50)
      return (data ?? []) as any[]
    },
  })
  const opts =
    type === 'team'
      ? teams.data?.map((t) => ({ id: t.id, label: t.name_ar }))
      : type === 'player'
        ? players.data?.map((p: any) => ({ id: p.id, label: p.name_ar }))
        : type === 'coach'
          ? coaches.data?.map((c) => ({ id: c.id, label: c.name_ar }))
          : type === 'referee'
            ? referees.data?.map((r) => ({ id: r.id, label: r.name_ar }))
            : type === 'stadium'
              ? stadiums.data?.map((s) => ({ id: s.id, label: s.name_ar }))
              : type === 'competition'
                ? comps.data?.map((c) => ({ id: c.id, label: c.name_ar }))
                : type === 'season'
                  ? seasons.data?.map((s) => ({ id: s.id, label: s.label }))
                  : matches.data?.map((m) => ({
                      id: m.id,
                      label: `${m.match_date} — ${m.home?.name_ar} × ${m.away?.name_ar}`,
                    }))
  return { opts: opts ?? [], term, setTerm }
}

export function MediaAdmin() {
  const qc = useQueryClient()
  const sources = useSources()
  const list = useQuery({
    queryKey: ['admin-media'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('media_items')
        .select(
          'id, kind, title, file_path, taken_date, rights, links:media_links(id, entity_type, entity_id)',
        )
        .order('created_at', { ascending: false })
        .limit(200)
      if (error) throw error
      return (data ?? []) as any[]
    },
  })
  const empty = {
    title: '',
    kind: 'match_photo',
    file: null as string | null,
    description: '',
    taken: '',
    published: '',
    source: '',
    sourceText: '',
    rights: 'unknown',
    rightsNotes: '',
  }
  const [f, setF] = useState(empty)
  const add = useMutation({
    mutationFn: async () => {
      if (!f.title.trim() || !f.file) throw new Error('العنوان والملف مطلوبان')
      const { error } = await supabase.from('media_items').insert({
        title: f.title.trim(),
        kind: f.kind,
        file_path: f.file,
        description: f.description.trim() || null,
        taken_date: f.taken || null,
        published_date: f.published || null,
        source_id: f.source || null,
        source_text: f.sourceText.trim() || null,
        rights: f.rights,
        rights_notes: f.rightsNotes.trim() || null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setF(empty)
      qc.invalidateQueries({ queryKey: ['admin-media'] })
    },
  })
  const [open, setOpen] = useState<string | null>(null)
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-bold text-zinc-800">
        الأرشيف المصور والصحفي
      </h1>
      <Card className="flex flex-col gap-3">
        <h2 className="font-bold text-zinc-700">إضافة مادة</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="العنوان">
            <Input
              value={f.title}
              onChange={(e) => setF({ ...f, title: e.target.value })}
            />
          </Field>
          <Field label="النوع">
            <Select
              value={f.kind}
              onChange={(e) => setF({ ...f, kind: e.target.value })}
            >
              {MEDIA_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="الملف">
              <ImageUpload
                value={f.file}
                onChange={(v) => setF({ ...f, file: v })}
                folder="media"
                label="المادة"
              />
            </Field>
          </div>
          <Field label="تاريخ الحدث / الالتقاط">
            <Input
              type="date"
              dir="ltr"
              value={f.taken}
              onChange={(e) => setF({ ...f, taken: e.target.value })}
            />
          </Field>
          <Field label="تاريخ النشر">
            <Input
              type="date"
              dir="ltr"
              value={f.published}
              onChange={(e) => setF({ ...f, published: e.target.value })}
            />
          </Field>
          <Field label="المصدر (من قائمة المصادر)">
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
          <Field label="أو اسم المصدر / المصور">
            <Input
              value={f.sourceText}
              onChange={(e) => setF({ ...f, sourceText: e.target.value })}
            />
          </Field>
          <Field label="حقوق الاستخدام">
            <Select
              value={f.rights}
              onChange={(e) => setF({ ...f, rights: e.target.value })}
            >
              {RIGHTS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="ملاحظات الحقوق">
            <Input
              value={f.rightsNotes}
              onChange={(e) => setF({ ...f, rightsNotes: e.target.value })}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="وصف المادة التاريخية">
              <Textarea
                value={f.description}
                onChange={(e) => setF({ ...f, description: e.target.value })}
              />
            </Field>
          </div>
        </div>
        <p className="text-xs text-ink-soft">
          المواد التي لم تُحسم حقوق استخدامها تظهر للمحررين فقط ولا تُنشر.
        </p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            onClick={() => add.mutate()}
            disabled={add.isPending}
          >
            إضافة
          </Button>
          {add.error && (
            <span className="text-sm text-red-600">{errText(add.error)}</span>
          )}
        </div>
      </Card>
      <Card className="flex flex-col gap-2">
        <h2 className="font-bold text-zinc-700">
          المواد ({list.data?.length ?? 0})
        </h2>
        {(list.data ?? []).map((m) => (
          <div key={m.id} className="rounded-lg border border-line">
            <button
              type="button"
              onClick={() => setOpen(open === m.id ? null : m.id)}
              className="flex w-full items-center gap-3 p-2 text-start"
            >
              <StoredImage
                value={m.file_path}
                alt={m.title}
                className="size-12 rounded object-cover"
              />
              <span className="flex-1 text-sm">
                <b>{m.title}</b>
                <span className="block text-xs text-ink-soft">
                  {MEDIA_KINDS.find((k) => k.value === m.kind)?.label} ·{' '}
                  {RIGHTS.find((r) => r.value === m.rights)?.label} ·{' '}
                  {m.links.length} روابط
                </span>
              </span>
            </button>
            {open === m.id && <MediaLinks mediaId={m.id} links={m.links} />}
          </div>
        ))}
      </Card>
    </div>
  )
}

function MediaLinks({
  mediaId,
  links,
}: {
  mediaId: string
  links: { id: string; entity_type: string; entity_id: string }[]
}) {
  const qc = useQueryClient()
  const [type, setType] = useState<EntityType>('match')
  const [target, setTarget] = useState<string | null>(null)
  const { opts, term, setTerm } = useEntityOptions(type)
  const done = () => qc.invalidateQueries({ queryKey: ['admin-media'] })
  const add = useMutation({
    mutationFn: async () => {
      if (!target) throw new Error('اختر العنصر')
      const { error } = await supabase
        .from('media_links')
        .insert({ media_id: mediaId, entity_type: type, entity_id: target })
      if (error) throw error
    },
    onSuccess: () => {
      setTarget(null)
      done()
    },
  })
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('media_links').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: done,
  })
  const delItem = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('media_items')
        .delete()
        .eq('id', mediaId)
      if (error) throw error
    },
    onSuccess: done,
  })
  return (
    <div className="flex flex-col gap-2 border-t border-line p-3">
      <ul className="flex flex-wrap gap-1.5">
        {links.map((l) => (
          <li
            key={l.id}
            className="flex items-center gap-1 rounded-full bg-ground px-2 py-0.5 text-xs"
          >
            {ENTITY_TYPES.find((t) => t.value === l.entity_type)?.label}
            <button
              type="button"
              onClick={() => del.mutate(l.id)}
              className="text-ink-soft hover:text-red-600"
              aria-label="حذف الربط"
            >
              ✕
            </button>
          </li>
        ))}
        {links.length === 0 && (
          <li className="text-xs text-ink-soft">غير مرتبطة بأي عنصر بعد.</li>
        )}
      </ul>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
        <Field label="اربط بـ">
          <Select
            value={type}
            onChange={(e) => {
              setType(e.target.value as EntityType)
              setTarget(null)
            }}
          >
            {ENTITY_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <div className="col-span-2 sm:col-span-1">
          {type === 'match' ? (
            <Field label="تاريخ المباراة (yyyy-mm-dd أو جزء منه)">
              <div className="flex flex-col gap-1">
                <Input
                  dir="ltr"
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  placeholder="2000-05"
                />
                <Combobox
                  options={opts}
                  value={target}
                  onChange={setTarget}
                  placeholder="المباراة…"
                />
              </div>
            </Field>
          ) : (
            <Field label="العنصر">
              <Combobox
                options={opts}
                value={target}
                onChange={setTarget}
                placeholder="ابحث…"
              />
            </Field>
          )}
        </div>
        <Button
          type="button"
          onClick={() => add.mutate()}
          disabled={add.isPending}
        >
          ربط
        </Button>
      </div>
      <div className="flex justify-between">
        {(add.error || del.error) && (
          <span className="text-xs text-red-600">
            {errText(add.error ?? del.error)}
          </span>
        )}
        <Button
          type="button"
          variant="danger"
          onClick={() => delItem.mutate()}
          className="ms-auto"
        >
          حذف المادة
        </Button>
      </div>
    </div>
  )
}
