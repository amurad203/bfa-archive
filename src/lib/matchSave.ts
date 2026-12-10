// Shared helpers for saving matches (match form and bulk entry).
import { supabase } from './supabase'

/** The competition season (edition) for a competition and season, created if missing. */
export async function resolveCompetitionSeason(
  competitionId: string,
  seasonId: string,
): Promise<string> {
  const { data: existing } = await supabase
    .from('competition_seasons')
    .select('id')
    .eq('competition_id', competitionId)
    .eq('season_id', seasonId)
    .maybeSingle()
  if (existing) return existing.id
  const { data, error } = await supabase
    .from('competition_seasons')
    .insert({ competition_id: competitionId, season_id: seasonId })
    .select('id')
    .single()
  if (error) throw error
  return data.id
}
