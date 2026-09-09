import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { normalizeAr } from '@/lib/normalize'
import { bahrainiFirst } from '@/lib/sort'
import type { Team, TeamType } from '@/lib/types'
import { Button, EmptyState, Input, Select, Spinner } from '@/components/ui'

const typeLabels: Record<TeamType, string> = {
  club: 'نادٍ',
  national_team: 'منتخب',
}

export function TeamsList() {
  const [q, setQ] = useState('')
  const [type, setType] = useState<'' | TeamType>('')

  const { data, isLoading } = useQuery({
    queryKey: ['teams'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('teams')
        .select(
          'id, name_ar, name_en, short_name_ar, team_type, age_category, country_code, founded_year, home_stadium_id, logo_url, notes, created_at, updated_at',
        )
        .order('name_ar')
      if (error) throw error
      return data as Team[]
    },
  })

  const normQ = normalizeAr(q)
  const filtered = bahrainiFirst(
    (data ?? []).filter((t) => {
      if (type && t.team_type !== type) return false
      if (!normQ) return true
      return (
        normalizeAr(t.name_ar).includes(normQ) ||
        (t.name_en?.toLowerCase().includes(q.toLowerCase()) ?? false)
      )
    }),
    (t) => t.country_code,
    (t) => t.name_ar,
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-zinc-800">الأندية والمنتخبات</h1>
        <Link to="/admin/teams/new">
          <Button>+ إضافة</Button>
        </Link>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          placeholder="بحث بالاسم…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select
          value={type}
          onChange={(e) => setType(e.target.value as '' | TeamType)}
          className="sm:w-48"
        >
          <option value="">كل الأنواع</option>
          <option value="club">أندية</option>
          <option value="national_team">منتخبات</option>
        </Select>
      </div>

      {isLoading ? (
        <Spinner />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="لا توجد نتائج"
          hint="جرّب تعديل البحث أو أضف فريقًا جديدًا"
        />
      ) : (
        <ul className="divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 bg-white">
          {filtered.map((t) => (
            <li key={t.id}>
              <Link
                to={`/admin/teams/${t.id}/edit`}
                className="flex min-h-14 items-center justify-between px-4 hover:bg-zinc-50"
              >
                <span>
                  <span className="font-medium text-zinc-800">{t.name_ar}</span>
                  {t.name_en && (
                    <span className="ms-2 text-xs text-zinc-400">
                      {t.name_en}
                    </span>
                  )}
                </span>
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">
                  {typeLabels[t.team_type]}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
