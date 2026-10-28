import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { bahrainiFirst } from './sort'
import type { Country } from './types'

export interface RefTeam {
  id: string
  name_ar: string
  name_en: string | null
  team_type: 'club' | 'national_team'
  age_category: string | null
  country_code: string | null
}
export interface RefNamed {
  id: string
  name_ar: string
  name_en: string | null
  country_code?: string | null
}
export interface RefSeason {
  id: string
  label: string
}
export interface RefCompetition {
  id: string
  name_ar: string
  scope: string
  competition_type: string
}

export function useTeams() {
  return useQuery({
    queryKey: ['ref', 'teams'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('teams')
        .select('id, name_ar, name_en, team_type, age_category, country_code')
        .order('name_ar')
      if (error) throw error
      return bahrainiFirst(
        data as RefTeam[],
        (t) => t.country_code,
        (t) => t.name_ar,
      )
    },
  })
}

export function usePlayers() {
  return useQuery({
    queryKey: ['ref', 'players'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('players')
        .select('id, name_ar, name_en, country_code:nationality_country_code')
        .order('name_ar')
      if (error) throw error
      return bahrainiFirst(
        (data ?? []) as any[],
        (p) => p.country_code,
        (p) => p.name_ar,
      ) as RefNamed[]
    },
  })
}

export function useCoaches() {
  return useQuery({
    queryKey: ['ref', 'coaches'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('coaches')
        .select('id, name_ar, name_en, country_code:nationality_country_code')
        .order('name_ar')
      if (error) throw error
      return bahrainiFirst(
        (data ?? []) as any[],
        (c) => c.country_code,
        (c) => c.name_ar,
      ) as RefNamed[]
    },
  })
}

export function useReferees() {
  return useQuery({
    queryKey: ['ref', 'referees'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('referees')
        .select('id, name_ar, name_en, country_code:nationality_country_code')
        .order('name_ar')
      if (error) throw error
      return bahrainiFirst(
        (data ?? []) as any[],
        (r) => r.country_code,
        (r) => r.name_ar,
      ) as RefNamed[]
    },
  })
}

export function useStadiums() {
  return useQuery({
    queryKey: ['ref', 'stadiums'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stadiums')
        .select('id, name_ar, name_en, country_code')
        .order('name_ar')
      if (error) throw error
      return bahrainiFirst(
        (data ?? []) as any[],
        (s) => s.country_code,
        (s) => s.name_ar,
      ) as RefNamed[]
    },
  })
}

export function useCompetitions() {
  return useQuery({
    queryKey: ['ref', 'competitions'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name_ar, scope, competition_type')
        .order('name_ar')
      if (error) throw error
      return data as RefCompetition[]
    },
  })
}

export function useSeasons() {
  return useQuery({
    queryKey: ['ref', 'seasons'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('seasons')
        .select('id, label')
        .order('label', { ascending: false })
      if (error) throw error
      return data as RefSeason[]
    },
  })
}

export function useSources() {
  return useQuery({
    queryKey: ['ref', 'sources'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('sources')
        .select('id, title, source_type')
        .order('created_at', { ascending: false })
        .limit(500)
      if (error) throw error
      return data as { id: string; title: string; source_type: string }[]
    },
  })
}

export function useCountries() {
  return useQuery({
    queryKey: ['ref', 'countries'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('countries')
        .select('code, name_ar, name_en, flag_emoji')
        .order('name_ar')
      if (error) throw error
      return data as Country[]
    },
  })
}
