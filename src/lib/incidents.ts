// Injuries and other match incidents (admin brief §35.1) — recorded with or
// without a lineup. Soft-deleted rows are hidden everywhere.
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'

export const INCIDENT_KINDS: Record<string, string> = {
  injury: 'إصابة',
  interruption: 'توقف المباراة',
  crowd: 'حادثة جماهيرية',
  other: 'حدث آخر',
}

export interface Incident {
  id: string
  match_id: string
  kind: string
  team_id: string | null
  player_id: string | null
  minute: number | null
  stoppage_minute: number | null
  left_pitch: boolean | null
  description: string | null
  player: { id: string; name_ar: string } | null
  team: { name_ar: string } | null
  source: { title: string } | null
}

export const incidentMinute = (i: {
  minute: number | null
  stoppage_minute: number | null
}) =>
  i.minute == null
    ? null
    : `${i.minute}${i.stoppage_minute ? `+${i.stoppage_minute}` : ''}'`

export function useMatchIncidents(matchId: string | undefined) {
  return useQuery({
    queryKey: ['match-incidents', matchId],
    enabled: !!matchId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('match_incidents')
        .select(
          'id, match_id, kind, team_id, player_id, minute, stoppage_minute, left_pitch, description, player:player_id(id, name_ar), team:team_id(name_ar), source:source_id(title)',
        )
        .eq('match_id', matchId!)
        .is('deleted_at', null)
        .order('minute', { ascending: true, nullsFirst: false })
      // Before migration 0023 the table does not exist: show nothing.
      return (error ? [] : (data ?? [])) as unknown as Incident[]
    },
  })
}
