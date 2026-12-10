// Records entered by hand from sources (migration 0024). Always shown as
// entered by hand, beside — never instead of — the calculated figures.
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'

export interface ManualRecord {
  id: string
  record_key: string | null
  title: string
  holder: string
  value: string
  player_id: string | null
  team_id: string | null
  coach_id: string | null
  match_id: string | null
  period: string | null
  scope: string | null
  record_date: string | null
  notes: string | null
  source_id: string | null
  sort_order: number
  source: { title: string } | null
}

export const manualRecordLink = (r: ManualRecord) =>
  r.player_id
    ? `/players/${r.player_id}`
    : r.coach_id
      ? `/coaches/${r.coach_id}`
      : r.team_id
        ? `/clubs/${r.team_id}`
        : r.match_id
          ? `/matches/${r.match_id}`
          : null

export function useManualRecords() {
  return useQuery({
    queryKey: ['manual-records'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('manual_records')
        .select('*, source:source_id(title)')
        .is('deleted_at', null)
        .order('sort_order')
        .order('title')
      // Before migration 0024 the table does not exist: show nothing.
      return (error ? [] : (data ?? [])) as ManualRecord[]
    },
  })
}
