// App-facing types. A full generated `Database` type can be produced later with
// `supabase gen types`; these cover what the UI touches now.

export type TeamType = 'club' | 'national_team'
export type AgeCategory =
  'senior' | 'olympic' | 'u23' | 'u20' | 'u17' | 'u15' | 'other'
export type PlayerPosition = 'GK' | 'DF' | 'MF' | 'FW'
export type CompetitionType =
  'league' | 'cup' | 'super_cup' | 'tournament' | 'qualifier' | 'friendly'
export type CompetitionScope =
  'local' | 'gulf' | 'arab' | 'asian' | 'world' | 'friendly'
export type MatchStatus =
  'scheduled' | 'played' | 'postponed' | 'cancelled' | 'abandoned' | 'walkover'
export type UserRole = 'viewer' | 'editor' | 'admin'

export interface Country {
  code: string
  name_ar: string
  name_en: string | null
  flag_emoji: string | null
}

export interface Team {
  id: string
  name_ar: string
  name_en: string | null
  short_name_ar: string | null
  team_type: TeamType
  age_category: AgeCategory | null
  country_code: string | null
  founded_year: number | null
  home_stadium_id: string | null
  logo_url: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export interface Stadium {
  id: string
  name_ar: string
  name_en: string | null
  city: string | null
  country_code: string | null
  capacity: number | null
  notes: string | null
}

export interface Profile {
  id: string
  display_name: string | null
  role: UserRole
  notes: string | null
}
