import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useCountries } from '@/lib/refData'
import { Button, Card, Field, Input, Select } from './ui'
import { DuplicateWarning } from './DuplicateWarning'

// Tables (with name_ar_normalized) the duplicate check can run against.
const dupeTable: Partial<Record<QuickEntity, string>> = {
  team: 'teams',
  player: 'players',
  coach: 'coaches',
  referee: 'referees',
  stadium: 'stadiums',
  competition: 'competitions',
}

export type QuickEntity =
  'team' | 'player' | 'coach' | 'referee' | 'stadium' | 'competition' | 'source'

const titles: Record<QuickEntity, string> = {
  team: 'إضافة فريق',
  player: 'إضافة لاعب',
  coach: 'إضافة مدرب',
  referee: 'إضافة حكم',
  stadium: 'إضافة ملعب',
  competition: 'إضافة بطولة',
  source: 'إضافة مصدر',
}

// Which ref-data query to invalidate so the new row appears in comboboxes.
const refKey: Record<QuickEntity, string> = {
  team: 'teams',
  player: 'players',
  coach: 'coaches',
  referee: 'referees',
  stadium: 'stadiums',
  competition: 'competitions',
  source: 'sources',
}

interface Props {
  entity: QuickEntity
  initialName?: string
  onCreated: (id: string, label: string) => void
  onClose: () => void
}

export function QuickCreateModal({
  entity,
  initialName = '',
  onCreated,
  onClose,
}: Props) {
  const queryClient = useQueryClient()
  const { data: countries } = useCountries()

  const [nameAr, setNameAr] = useState(initialName)
  const [teamType, setTeamType] = useState<'club' | 'national_team'>('club')
  const [country, setCountry] = useState('BH')
  const [city, setCity] = useState('')
  const [compType, setCompType] = useState('league')
  const [compScope, setCompScope] = useState('local')
  const [sourceType, setSourceType] = useState('newspaper')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const nameLabel = entity === 'source' ? 'العنوان' : 'الاسم بالعربية'

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!nameAr.trim()) {
      setError('الاسم بالعربية مطلوب')
      return
    }
    setBusy(true)
    try {
      let row: { id: string } | null = null
      if (entity === 'team') {
        const { data, error } = await supabase
          .from('teams')
          .insert({
            name_ar: nameAr.trim(),
            team_type: teamType,
            country_code: country,
          })
          .select('id')
          .single()
        if (error) throw error
        row = data
      } else if (entity === 'player') {
        const { data, error } = await supabase
          .from('players')
          .insert({ name_ar: nameAr.trim(), nationality_country_code: country })
          .select('id')
          .single()
        if (error) throw error
        row = data
      } else if (entity === 'coach') {
        const { data, error } = await supabase
          .from('coaches')
          .insert({ name_ar: nameAr.trim(), nationality_country_code: country })
          .select('id')
          .single()
        if (error) throw error
        row = data
      } else if (entity === 'referee') {
        const { data, error } = await supabase
          .from('referees')
          .insert({ name_ar: nameAr.trim(), nationality_country_code: country })
          .select('id')
          .single()
        if (error) throw error
        row = data
      } else if (entity === 'stadium') {
        const { data, error } = await supabase
          .from('stadiums')
          .insert({
            name_ar: nameAr.trim(),
            city: city.trim() || null,
            country_code: country,
          })
          .select('id')
          .single()
        if (error) throw error
        row = data
      } else if (entity === 'competition') {
        const { data, error } = await supabase
          .from('competitions')
          .insert({
            name_ar: nameAr.trim(),
            competition_type: compType,
            scope: compScope,
          })
          .select('id')
          .single()
        if (error) throw error
        row = data
      } else {
        const { data, error } = await supabase
          .from('sources')
          .insert({ title: nameAr.trim(), source_type: sourceType })
          .select('id')
          .single()
        if (error) throw error
        row = data
      }

      await queryClient.invalidateQueries({ queryKey: ['ref', refKey[entity]] })
      onCreated(row!.id, nameAr.trim())
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
      <Card className="w-full max-w-md rounded-b-none sm:rounded-b-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-zinc-800">{titles[entity]}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-700"
            aria-label="إغلاق"
          >
            ✕
          </button>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-3">
          <Field label={nameLabel} required>
            <Input
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              autoFocus
            />
          </Field>

          {dupeTable[entity] && (
            <DuplicateWarning table={dupeTable[entity]!} value={nameAr} />
          )}

          {entity === 'team' && (
            <Field label="النوع" required>
              <Select
                value={teamType}
                onChange={(e) =>
                  setTeamType(e.target.value as 'club' | 'national_team')
                }
              >
                <option value="club">نادٍ</option>
                <option value="national_team">منتخب</option>
              </Select>
            </Field>
          )}

          {entity === 'stadium' && (
            <Field label="المدينة">
              <Input value={city} onChange={(e) => setCity(e.target.value)} />
            </Field>
          )}

          {entity === 'source' ? (
            <Field label="نوع المصدر" required>
              <Select
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value)}
              >
                <option value="newspaper">صحيفة</option>
                <option value="book">كتاب</option>
                <option value="photo">صورة</option>
                <option value="archive_photo">صورة أرشيفية</option>
                <option value="website">موقع</option>
                <option value="link">رابط</option>
                <option value="pdf">PDF</option>
                <option value="video">فيديو</option>
                <option value="document">وثيقة</option>
                <option value="interview">مقابلة</option>
              </Select>
            </Field>
          ) : entity === 'competition' ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="النوع" required>
                <Select
                  value={compType}
                  onChange={(e) => setCompType(e.target.value)}
                >
                  <option value="league">دوري</option>
                  <option value="cup">كأس</option>
                  <option value="super_cup">سوبر</option>
                  <option value="tournament">بطولة</option>
                  <option value="qualifier">تصفيات</option>
                  <option value="friendly">ودية</option>
                </Select>
              </Field>
              <Field label="النطاق" required>
                <Select
                  value={compScope}
                  onChange={(e) => setCompScope(e.target.value)}
                >
                  <option value="local">محلي</option>
                  <option value="gulf">خليجي</option>
                  <option value="arab">عربي</option>
                  <option value="asian">آسيوي</option>
                  <option value="world">عالمي</option>
                  <option value="friendly">ودي</option>
                </Select>
              </Field>
            </div>
          ) : (
            <Field
              label={
                entity === 'team' || entity === 'stadium' ? 'الدولة' : 'الجنسية'
              }
            >
              <Select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
              >
                {(countries ?? []).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag_emoji ? `${c.flag_emoji} ` : ''}
                    {c.name_ar}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="mt-1 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              إلغاء
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'جارٍ الحفظ…' : 'حفظ'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
