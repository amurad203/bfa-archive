-- 0003_schema.sql
-- Core archive schema. Conventions:
--   * uuid PKs via gen_random_uuid()
--   * created_at / updated_at on every table (updated_at via trigger, §end)
--   * created_by on user-generated rows
--   * deleted_at (soft delete) on the mutable archive tables — FIX (analysis §3):
--     the spec's "never lose data" non-negotiable had no schema support.

-- ===========================================================================
-- Reference data
-- ===========================================================================

create table countries (
  code text primary key,                 -- ISO 3166-1 alpha-2
  name_ar text not null,
  name_en text,
  flag_emoji text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table seasons (
  id uuid primary key default gen_random_uuid(),
  label text not null unique,            -- e.g. "2024-2025"
  start_date date,
  end_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

create table stadiums (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,
  name_ar_normalized text generated always as (normalize_ar(name_ar)) stored,
  name_en text,
  city text,
  country_code text references countries default 'BH',
  capacity int,
  surface stadium_surface,
  opened_year int,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

-- Clubs and national teams unified so matches/appearances join one entity.
create table teams (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,
  name_ar_normalized text generated always as (normalize_ar(name_ar)) stored,
  name_en text,
  short_name_ar text,
  team_type team_type not null,
  age_category age_category,             -- required for national teams (see constraint)
  country_code text references countries default 'BH',
  founded_year int,
  home_stadium_id uuid references stadiums,
  logo_url text,
  colors jsonb,                          -- { primary, secondary }
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  constraint national_team_needs_age_category
    check (team_type <> 'national_team' or age_category is not null)
);

-- FIX (analysis §1): clubs rename/merge over decades; a single name_ar rewrites
-- history on old match pages. Optional history table; display name resolves by
-- match date in the app layer.
create table team_name_history (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams on delete cascade,
  name_ar text not null,
  name_en text,
  from_date date,
  to_date date,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users
);

create table players (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,
  name_ar_normalized text generated always as (normalize_ar(name_ar)) stored,
  name_en text,
  known_as text,                         -- e.g. "أبو الأهداف"
  nationality_country_code text references countries,
  second_nationality_code text references countries,
  date_of_birth date,                    -- nullable — never guess
  position player_position,
  preferred_foot preferred_foot,
  height_cm int,
  photo_url text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

create table coaches (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,
  name_ar_normalized text generated always as (normalize_ar(name_ar)) stored,
  name_en text,
  nationality_country_code text references countries,
  date_of_birth date,
  photo_url text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

create table competitions (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,
  name_ar_normalized text generated always as (normalize_ar(name_ar)) stored,
  name_en text,
  competition_type competition_type not null,
  scope competition_scope not null,
  organizer text,                        -- 'BFA', 'AFC', 'UAFA', ...
  logo_url text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

-- A competition instance in a specific season.
create table competition_seasons (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions,
  season_id uuid not null references seasons,
  format text,                           -- 'round_robin_2legs', 'knockout', ...
  champion_team_id uuid references teams,
  runner_up_team_id uuid references teams,
  top_scorer_player_id uuid references players,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  unique (competition_id, season_id)
);

-- ===========================================================================
-- Matches and match events
-- ===========================================================================

-- FIX (analysis §1): two-legged ties (Gulf/Asian club competitions) need the
-- legs linked and an aggregate winner. Optional — a match with no tie_id is a
-- standalone fixture.
create table ties (
  id uuid primary key default gen_random_uuid(),
  competition_season_id uuid references competition_seasons,
  stage text,
  team_a_id uuid references teams,
  team_b_id uuid references teams,
  aggregate_winner_team_id uuid references teams,
  decided_by decided_by,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

create table matches (
  id uuid primary key default gen_random_uuid(),
  season_id uuid references seasons,
  competition_season_id uuid references competition_seasons, -- null for pure friendlies
  tie_id uuid references ties,                               -- null unless part of a 2-legged tie
  stage text,                            -- 'group_a', 'round_16', 'final', 'matchday_10' ...
  match_date date not null,
  kickoff_time time,
  home_team_id uuid not null references teams,
  away_team_id uuid not null references teams,
  home_score int,
  away_score int,
  home_score_ht int,
  away_score_ht int,
  -- FIX (analysis §1): penalty shootout result, kept separate from goals so
  -- top-scorer stats never count shootout kicks.
  home_pens int,
  away_pens int,
  decided_by decided_by,
  -- FIX (analysis §1): distinguish an awarded score (e.g. 3-0 walkover) from
  -- one actually played.
  score_is_awarded boolean not null default false,
  stadium_id uuid references stadiums,
  is_neutral_venue boolean not null default false,
  home_coach_id uuid references coaches,
  away_coach_id uuid references coaches,
  attendance int,
  referee_name text,
  status match_status not null default 'scheduled',
  verification_status verification_status not null default 'under_review',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  deleted_at timestamptz,
  constraint teams_differ check (home_team_id <> away_team_id)
);

create table goals (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  team_id uuid not null references teams,   -- credited team (own goals credit the opponent)
  scorer_player_id uuid references players, -- nullable — unknown scorer
  assist_player_id uuid references players,
  minute int,                               -- nullable — never guess
  stoppage_minute int,                      -- 45+2 -> minute=45, stoppage=2
  goal_type goal_type,
  is_penalty boolean not null default false,
  is_own_goal boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  deleted_at timestamptz
);

-- One row per player per match.
create table appearances (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  team_id uuid not null references teams,
  player_id uuid not null references players,
  is_starter boolean not null default true,
  shirt_number int,
  position text,                         -- position in this specific match
  minute_in int,
  minute_out int,
  minutes_played int,
  participated_minute_unknown boolean not null default false,
  yellow_card_minute int,
  second_yellow_minute int,
  red_card_minute int,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  deleted_at timestamptz,
  unique (match_id, player_id)
);

create table substitutions (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  team_id uuid not null references teams,
  minute int,
  stoppage_minute int,
  player_out_id uuid references players,
  player_in_id uuid references players,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  deleted_at timestamptz
);

-- ===========================================================================
-- Affiliations and standings
-- ===========================================================================

create table coaching_stints (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references coaches,
  team_id uuid not null references teams,
  start_date date,
  end_date date,
  role coach_role not null default 'head',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

create table player_team_affiliations (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players,
  team_id uuid not null references teams,
  start_date date,
  end_date date,
  shirt_number int,
  transfer_type text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

-- Historical league tables — stored even where match data is incomplete.
create table standings (
  id uuid primary key default gen_random_uuid(),
  competition_season_id uuid not null references competition_seasons,
  team_id uuid not null references teams,
  position int,
  played int,
  wins int,
  draws int,
  losses int,
  goals_for int,
  goals_against int,
  points int,
  -- FIX (analysis §1): explain any deduction so points can differ from
  -- 3*wins+draws without looking like a data error.
  points_adjustment int not null default 0,
  adjustment_reason text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  unique (competition_season_id, team_id)
);

-- ===========================================================================
-- Sources
-- ===========================================================================

create table sources (
  id uuid primary key default gen_random_uuid(),
  source_type source_type not null,
  title text not null,
  author text,
  publication text,
  publication_date date,
  url text,
  file_path text,
  language text,                         -- 'ar', 'en', ...
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

-- Polymorphic attachment. entity_id is intentionally not a real FK; integrity
-- is validated in the app layer (see analysis §3).
create table source_links (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references sources on delete cascade,
  entity_type linkable_entity not null,
  entity_id uuid not null,
  snippet text,
  page_or_timestamp text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

-- ===========================================================================
-- Auth-adjacent
-- ===========================================================================

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  role user_role not null default 'viewer',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Auto-save. One active draft per user (see unique index below).
create table match_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  draft_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create unique index one_draft_per_user on match_drafts (user_id);

-- ===========================================================================
-- updated_at triggers
-- ===========================================================================
do $$
declare t text;
begin
  foreach t in array array[
    'countries','seasons','stadiums','teams','players','coaches',
    'competitions','competition_seasons','ties','matches','goals',
    'appearances','substitutions','coaching_stints','player_team_affiliations',
    'standings','sources','source_links','profiles'
  ]
  loop
    execute format(
      'create trigger set_updated_at before update on %I
         for each row execute function set_updated_at()', t);
  end loop;
end $$;
