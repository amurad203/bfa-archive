import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { AgeCategory, Country, Stadium } from '@/lib/types'
import {
  Button,
  Card,
  Field,
  Input,
  Select,
  Spinner,
  Textarea,
} from '@/components/ui'
import { ImageUpload } from '@/components/ImageUpload'
import { AuditTimeline } from '@/components/AuditTimeline'
import { TeamLineage, TeamNames } from './PersonExtras'

const schema = z
  .object({
    name_ar: z.string().trim().min(1, 'الاسم بالعربية مطلوب'),
    name_en: z.string().trim().optional(),
    short_name_ar: z.string().trim().optional(),
    team_type: z.enum(['club', 'national_team']),
    age_category: z
      .enum(['senior', 'olympic', 'u23', 'u20', 'u17', 'u15', 'other'])
      .optional(),
    country_code: z.string().min(2),
    founded_year: z
      .preprocess(
        (v) => (v === '' || v == null ? undefined : Number(v)),
        z.number().int().gte(1900).lte(2100).optional(),
      )
      .optional(),
    home_stadium_id: z.string().uuid().optional().or(z.literal('')),
    status: z.string().optional(),
    dissolved_year: z
      .preprocess(
        (v) => (v === '' || v == null ? undefined : Number(v)),
        z.number().int().gte(1800).lte(2100).optional(),
      )
      .optional(),
    revived_year: z
      .preprocess(
        (v) => (v === '' || v == null ? undefined : Number(v)),
        z.number().int().gte(1800).lte(2100).optional(),
      )
      .optional(),
    notes: z.string().trim().optional(),
  })
  .refine((v) => v.team_type !== 'national_team' || !!v.age_category, {
    path: ['age_category'],
    message: 'الفئة العمرية مطلوبة للمنتخبات',
  })

type FormValues = z.input<typeof schema>

const ageCategories: Array<{ value: AgeCategory; label: string }> = [
  { value: 'senior', label: 'أول' },
  { value: 'olympic', label: 'أولمبي' },
  { value: 'u23', label: 'تحت 23' },
  { value: 'u20', label: 'تحت 20' },
  { value: 'u17', label: 'تحت 17' },
  { value: 'u15', label: 'تحت 15' },
  { value: 'other', label: 'أخرى' },
]

export function TeamForm() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [logo, setLogo] = useState<string | null>(null)
  const [colors, setColors] = useState({ primary: '', secondary: '' })

  const { data: refs, isLoading: refsLoading } = useQuery({
    queryKey: ['team-form-refs'],
    queryFn: async () => {
      const [countries, stadiums] = await Promise.all([
        supabase
          .from('countries')
          .select('code, name_ar, name_en, flag_emoji')
          .order('name_ar'),
        supabase.from('stadiums').select('id, name_ar').order('name_ar'),
      ])
      return {
        countries: (countries.data ?? []) as Country[],
        stadiums: (stadiums.data ?? []) as Pick<Stadium, 'id' | 'name_ar'>[],
      }
    },
  })

  const { data: existing, isLoading: existingLoading } = useQuery({
    queryKey: ['team', id],
    enabled: isEdit,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('teams')
        .select('*')
        .eq('id', id!)
        .single()
      if (error) throw error
      return data
    },
  })

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { team_type: 'club', country_code: 'BH' },
  })

  useEffect(() => {
    if (existing) {
      reset({
        name_ar: existing.name_ar ?? '',
        name_en: existing.name_en ?? '',
        short_name_ar: existing.short_name_ar ?? '',
        team_type: existing.team_type,
        age_category: existing.age_category ?? undefined,
        country_code: existing.country_code ?? 'BH',
        founded_year: existing.founded_year ?? undefined,
        home_stadium_id: existing.home_stadium_id ?? '',
        status: existing.status ?? '',
        dissolved_year: existing.dissolved_year ?? undefined,
        revived_year: existing.revived_year ?? undefined,
        notes: existing.notes ?? '',
      })
      setLogo(existing.logo_url ?? null)
      setColors({
        primary: existing.colors?.primary ?? '',
        secondary: existing.colors?.secondary ?? '',
      })
    }
  }, [existing, reset])

  const teamType = watch('team_type')

  const save = useMutation({
    mutationFn: async (values: FormValues) => {
      const parsed = schema.parse(values)
      const payload = {
        name_ar: parsed.name_ar,
        name_en: parsed.name_en || null,
        short_name_ar: parsed.short_name_ar || null,
        team_type: parsed.team_type,
        age_category:
          parsed.team_type === 'national_team' ? parsed.age_category : null,
        country_code: parsed.country_code,
        founded_year: parsed.founded_year ?? null,
        home_stadium_id: parsed.home_stadium_id || null,
        status: parsed.status || null,
        dissolved_year: parsed.dissolved_year ?? null,
        revived_year: parsed.revived_year ?? null,
        logo_url: logo,
        colors:
          colors.primary || colors.secondary
            ? {
                primary: colors.primary || null,
                secondary: colors.secondary || null,
              }
            : null,
        notes: parsed.notes || null,
      }
      if (isEdit) {
        const { error } = await supabase
          .from('teams')
          .update(payload)
          .eq('id', id!)
        if (error) throw error
      } else {
        const { error } = await supabase.from('teams').insert(payload)
        if (error) throw error
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teams'] })
      navigate('/admin/teams')
    },
  })

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('teams').delete().eq('id', id!)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teams'] })
      navigate('/admin/teams')
    },
  })

  if ((isEdit && existingLoading) || refsLoading) return <Spinner />

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 text-xl font-bold text-zinc-800">
        {isEdit ? 'تعديل فريق' : 'إضافة فريق'}
      </h1>

      <Card>
        <form
          onSubmit={handleSubmit((v) => save.mutate(v))}
          className="flex flex-col gap-4"
        >
          <Field
            label="الاسم بالعربية"
            required
            error={errors.name_ar?.message}
          >
            <Input {...register('name_ar')} />
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="الاسم بالإنجليزية">
              <Input dir="ltr" {...register('name_en')} />
            </Field>
            <Field label="الاسم المختصر">
              <Input {...register('short_name_ar')} />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="النوع" required>
              <Select {...register('team_type')}>
                <option value="club">نادٍ</option>
                <option value="national_team">منتخب</option>
              </Select>
            </Field>
            {teamType === 'national_team' && (
              <Field
                label="الفئة العمرية"
                required
                error={errors.age_category?.message}
              >
                <Select {...register('age_category')}>
                  <option value="">—</option>
                  {ageCategories.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="الدولة">
              <Select {...register('country_code')}>
                {refs?.countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag_emoji ? `${c.flag_emoji} ` : ''}
                    {c.name_ar}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="سنة التأسيس" hint="اتركها فارغة إن لم تكن معروفة">
              <Input type="number" dir="ltr" {...register('founded_year')} />
            </Field>
          </div>

          <Field label="الملعب">
            <Select {...register('home_stadium_id')}>
              <option value="">—</option>
              {refs?.stadiums.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name_ar}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="الشعار">
            <ImageUpload
              value={logo}
              onChange={setLogo}
              folder="logos"
              label="الشعار"
            />
          </Field>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="حالة النادي">
              <Select {...register('status')}>
                <option value="">غير موثقة</option>
                <option value="active">نشط</option>
                <option value="merged">اندمج</option>
                <option value="dissolved">تم حله</option>
                <option value="inactive">متوقف عن المشاركة</option>
              </Select>
            </Field>
            <Field label="سنة التوقف أو الحل">
              <Input type="number" dir="ltr" {...register('dissolved_year')} />
            </Field>
            <Field label="سنة العودة للنشاط">
              <Input type="number" dir="ltr" {...register('revived_year')} />
            </Field>
          </div>

          <Field
            label="ألوان الفريق"
            hint="اختياري — اتركها فارغة إن لم تكن موثقة"
          >
            <div className="flex flex-wrap items-center gap-4">
              {(['primary', 'secondary'] as const).map((k) => (
                <label key={k} className="flex items-center gap-2 text-sm">
                  {k === 'primary' ? 'الأساسي' : 'الثانوي'}
                  <input
                    type="color"
                    value={colors[k] || '#ffffff'}
                    onChange={(e) =>
                      setColors({ ...colors, [k]: e.target.value })
                    }
                    className="h-9 w-12 cursor-pointer rounded border border-line"
                  />
                  {colors[k] ? (
                    <button
                      type="button"
                      onClick={() => setColors({ ...colors, [k]: '' })}
                      className="text-xs text-ink-soft hover:text-red-600"
                    >
                      مسح
                    </button>
                  ) : (
                    <span className="text-xs text-ink-soft">غير محدد</span>
                  )}
                </label>
              ))}
            </div>
          </Field>

          <Field
            label="ملاحظات"
            hint="تاريخ النادي، الاندماجات، الشعارات والأطقم السابقة…"
          >
            <Textarea {...register('notes')} />
          </Field>

          {save.isError && (
            <p className="text-sm text-red-600">
              تعذّر الحفظ: {(save.error as Error).message}
            </p>
          )}

          <div className="flex items-center justify-between pt-2">
            <div className="flex gap-2">
              <Button type="submit" disabled={isSubmitting || save.isPending}>
                {save.isPending ? 'جارٍ الحفظ…' : 'حفظ'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => navigate('/admin/teams')}
              >
                إلغاء
              </Button>
            </div>
            {isEdit && (
              <Button
                type="button"
                variant="danger"
                onClick={() => setConfirmDelete(true)}
              >
                حذف
              </Button>
            )}
          </div>
        </form>
      </Card>

      {isEdit && id && <TeamNames teamId={id} />}
      {isEdit && id && <TeamLineage teamId={id} />}

      {isEdit && id && (
        <Card className="mt-4">
          <h2 className="mb-3 font-bold text-zinc-700">سجل التغييرات</h2>
          <AuditTimeline table="teams" rowId={id} />
        </Card>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="w-full max-w-sm">
            <h2 className="text-lg font-bold text-zinc-800">تأكيد الحذف</h2>
            <p className="mt-2 text-sm text-zinc-600">
              هل تريد حذف «{existing?.name_ar}»؟ لا يمكن التراجع بسهولة.
            </p>
            {remove.isError && (
              <p className="mt-2 text-sm text-red-600">
                {(remove.error as Error).message}
              </p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setConfirmDelete(false)}
              >
                إلغاء
              </Button>
              <Button
                variant="danger"
                onClick={() => remove.mutate()}
                disabled={remove.isPending}
              >
                {remove.isPending ? 'جارٍ الحذف…' : 'حذف نهائي'}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
