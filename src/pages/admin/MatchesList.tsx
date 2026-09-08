import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Button, EmptyState, Select, Spinner } from '@/components/ui'

interface MatchRow {
  id: string
  match_date: string
  home_score: number | null
  away_score: number | null
  status: string
  verification_status: string
  deleted_at: string | null
  home: { name_ar: string } | null
  away: { name_ar: string } | null
}

const statusLabels: Record<string, string> = {
  played: 'أُقيمت',
  scheduled: 'مجدولة',
  postponed: 'مؤجلة',
  cancelled: 'ملغاة',
  abandoned: 'متوقفة',
  walkover: 'فوز إداري',
}

// Evidence status → label + color (spec §41).
const verification: Record<string, { label: string; cls: string }> = {
  verified: { label: 'موثّقة', cls: 'bg-green-100 text-green-700' },
  under_review: { label: 'قيد المراجعة', cls: 'bg-amber-100 text-amber-700' },
  conflicting: { label: 'تعارض', cls: 'bg-orange-100 text-orange-700' },
}

export function MatchesList() {
  const [view, setView] = useState<'active' | 'archived'>('active')

  const { data, isLoading } = useQuery({
    queryKey: ['matches'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('matches')
        .select(
          'id, match_date, home_score, away_score, status, verification_status, deleted_at, home:home_team_id(name_ar), away:away_team_id(name_ar)',
        )
        .order('match_date', { ascending: false })
        .limit(200)
      if (error) throw error
      return data as unknown as MatchRow[]
    },
  })

  const rows = (data ?? []).filter((m) =>
    view === 'archived' ? m.deleted_at : !m.deleted_at,
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-zinc-800">المباريات</h1>
        <Link to="/admin/matches/new">
          <Button>+ إضافة مباراة</Button>
        </Link>
      </div>

      <Select
        value={view}
        onChange={(e) => setView(e.target.value as 'active' | 'archived')}
        className="sm:w-56"
      >
        <option value="active">المباريات النشطة</option>
        <option value="archived">الأرشيف</option>
      </Select>

      {isLoading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState
          title={
            view === 'archived' ? 'لا مباريات مؤرشفة' : 'لا توجد مباريات بعد'
          }
          hint={view === 'active' ? 'ابدأ بإضافة أول مباراة' : undefined}
        />
      ) : (
        <ul className="divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 bg-white">
          {rows.map((m) => (
            <li key={m.id}>
              <Link
                to={`/admin/matches/${m.id}/edit`}
                className="flex min-h-14 items-center justify-between px-4 hover:bg-zinc-50"
              >
                <span className="flex items-center gap-3">
                  <span className="ltr-nums text-xs text-zinc-400">
                    {m.match_date}
                  </span>
                  <span className="text-sm text-zinc-800">
                    {m.home?.name_ar ?? '—'}
                    {m.status === 'played' && (
                      <span className="ltr-nums mx-2 font-bold text-brand-700">
                        {m.home_score ?? '-'} : {m.away_score ?? '-'}
                      </span>
                    )}
                    {m.status !== 'played' && (
                      <span className="mx-2 text-zinc-400">ضد</span>
                    )}
                    {m.away?.name_ar ?? '—'}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {verification[m.verification_status] && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs ${verification[m.verification_status].cls}`}
                    >
                      {verification[m.verification_status].label}
                    </span>
                  )}
                  <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">
                    {statusLabels[m.status] ?? m.status}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
