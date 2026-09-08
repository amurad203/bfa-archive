import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { downloadCsv } from '@/lib/csv'
import { Button, Card } from '@/components/ui'

interface Dataset {
  label: string
  file: string
  fetch: () => Promise<Record<string, unknown>[]>
}

// Flatten a match row (with embedded names) into a readable CSV row.
function flattenMatch(m: any): Record<string, unknown> {
  return {
    id: m.id,
    date: m.match_date,
    season: m.season?.label ?? '',
    competition: m.cs?.competition?.name_ar ?? '',
    stage: m.stage ?? '',
    home: m.home?.name_ar ?? '',
    away: m.away?.name_ar ?? '',
    home_score: m.home_score ?? '',
    away_score: m.away_score ?? '',
    home_pens: m.home_pens ?? '',
    away_pens: m.away_pens ?? '',
    stadium: m.stadium?.name_ar ?? '',
    status: m.status,
    verification: m.verification_status,
    notes: m.notes ?? '',
  }
}

const datasets: Dataset[] = [
  {
    label: 'المباريات',
    file: 'matches.csv',
    fetch: async () => {
      const { data } = await supabase
        .from('matches')
        .select(
          `id, match_date, stage, home_score, away_score, home_pens, away_pens,
           status, verification_status, notes,
           home:home_team_id(name_ar), away:away_team_id(name_ar),
           stadium:stadium_id(name_ar), season:season_id(label),
           cs:competition_season_id(competition:competition_id(name_ar))`,
        )
        .order('match_date', { ascending: false })
        .limit(5000)
      return ((data ?? []) as any[]).map(flattenMatch)
    },
  },
  {
    label: 'اللاعبون',
    file: 'players.csv',
    fetch: () => plain('players', 'name_ar'),
  },
  {
    label: 'الأندية والمنتخبات',
    file: 'teams.csv',
    fetch: () => plain('teams', 'name_ar'),
  },
  {
    label: 'المدربون',
    file: 'coaches.csv',
    fetch: () => plain('coaches', 'name_ar'),
  },
  {
    label: 'الملاعب',
    file: 'stadiums.csv',
    fetch: () => plain('stadiums', 'name_ar'),
  },
  {
    label: 'البطولات',
    file: 'competitions.csv',
    fetch: () => plain('competitions', 'name_ar'),
  },
  {
    label: 'المواسم',
    file: 'seasons.csv',
    fetch: () => plain('seasons', 'label'),
  },
  {
    label: 'المصادر',
    file: 'sources.csv',
    fetch: () => plain('sources', 'title'),
  },
]

async function plain(table: string, order: string) {
  const { data } = await supabase
    .from(table)
    .select('*')
    .order(order)
    .limit(10000)
  // Drop the internal normalized column from exports.
  return ((data ?? []) as Record<string, unknown>[]).map((r) => {
    const { name_ar_normalized, ...rest } = r
    void name_ar_normalized
    return rest
  })
}

export function ExportPage() {
  const [busy, setBusy] = useState<string | null>(null)

  async function run(d: Dataset) {
    setBusy(d.file)
    try {
      const rows = await d.fetch()
      if (rows.length === 0) {
        alert('لا توجد بيانات للتصدير في هذا القسم.')
        return
      }
      downloadCsv(d.file, rows)
    } catch (e) {
      alert('تعذّر التصدير: ' + (e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-bold text-zinc-800">تصدير البيانات</h1>
        <p className="text-sm text-zinc-500">
          نزّل نسخة من بيانات الأرشيف بصيغة CSV (تفتح في Excel).
        </p>
      </div>

      <Card>
        <ul className="divide-y divide-zinc-100">
          {datasets.map((d) => (
            <li
              key={d.file}
              className="flex min-h-14 items-center justify-between"
            >
              <span className="text-sm font-medium text-zinc-800">
                {d.label}
              </span>
              <Button
                variant="secondary"
                onClick={() => run(d)}
                disabled={busy === d.file}
              >
                {busy === d.file ? 'جارٍ التصدير…' : 'تصدير CSV'}
              </Button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
