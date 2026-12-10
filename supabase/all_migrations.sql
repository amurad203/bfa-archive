-- Combined migrations. Run once on a fresh project (idempotent-ish).

-- >>> migrations/0001_extensions_and_helpers.sql
-- 0001_extensions_and_helpers.sql
-- Extensions and shared helper functions.

-- gen_random_uuid()
create extension if not exists pgcrypto;
-- trigram search for Arabic/English names (typo-tolerant, substring-friendly)
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------------
-- Arabic normalization
--
-- Postgres ships no built-in `arabic` FTS config, and Arabic name search must
-- ignore tashkeel/tatweel and fold alef/ya/ta-marbuta variants. We normalize
-- into a separate generated column and search that with pg_trgm — proper nouns
-- want fuzzy matching, not stemming. This function is IMMUTABLE so it can back
-- a GENERATED column and a trigram index.
-- ---------------------------------------------------------------------------
create or replace function normalize_ar(input text)
returns text
language sql
immutable
strict
as $$
  select lower(
    btrim(
      regexp_replace(
        translate(
          -- strip tashkeel (harakat, superscript alef) and tatweel
          regexp_replace(coalesce(input, ''), E'[ً-ٰٟـ]', '', 'g'),
          -- fold: أإآٱ→ا, ى→ي, ة→ه, ؤ→و, ئ→ي, ء→(removed)
          E'أإآٱىةؤئء',
          E'اااايهوي'
        ),
        '\s+', ' ', 'g'
      )
    )
  );
$$;

-- Auto-maintain updated_at on any table that has the column.
create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- NOTE: the role helpers current_user_role() / is_editor_or_admin() depend on
-- the profiles table and are defined in 0005_rls.sql, after profiles exists.

-- >>> migrations/0002_enums.sql
-- 0002_enums.sql
-- All enum types used by the schema.

create type team_type as enum ('club', 'national_team');
create type age_category as enum ('senior', 'olympic', 'u23', 'u20', 'u17', 'u15', 'other');
create type player_position as enum ('GK', 'DF', 'MF', 'FW');
create type preferred_foot as enum ('right', 'left', 'both');

create type competition_type as enum ('league', 'cup', 'super_cup', 'tournament', 'qualifier', 'friendly');
create type competition_scope as enum ('local', 'gulf', 'arab', 'asian', 'world', 'friendly');

create type match_status as enum ('scheduled', 'played', 'postponed', 'cancelled', 'abandoned', 'walkover');
create type verification_status as enum ('verified', 'under_review', 'conflicting');
-- FIX (analysis §1): how a result was decided — needed to distinguish
-- regulation / extra time / penalty shootout / walkover.
create type decided_by as enum ('regulation', 'extra_time', 'penalties', 'walkover');

create type goal_type as enum ('open_play', 'header', 'free_kick', 'penalty', 'own_goal', 'other');

create type coach_role as enum ('head', 'interim', 'assistant', 'caretaker');

create type source_type as enum (
  'newspaper', 'book', 'photo', 'link', 'pdf', 'website',
  'video', 'document', 'interview', 'archive_photo'
);

create type linkable_entity as enum (
  'match', 'goal', 'appearance', 'substitution', 'player', 'team',
  'coach', 'stadium', 'competition', 'competition_season', 'season'
);

create type user_role as enum ('viewer', 'editor', 'admin');

create type stadium_surface as enum ('grass', 'turf');

-- >>> migrations/0003_schema.sql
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

-- >>> migrations/0004_indexes.sql
-- 0004_indexes.sql
-- Trigram indexes for name search (analysis §4) + hot-path FK lookups.

-- Trigram on normalized Arabic names — typo-tolerant fuzzy search.
create index teams_name_ar_trgm on teams using gin (name_ar_normalized gin_trgm_ops);
create index players_name_ar_trgm on players using gin (name_ar_normalized gin_trgm_ops);
create index coaches_name_ar_trgm on coaches using gin (name_ar_normalized gin_trgm_ops);
create index stadiums_name_ar_trgm on stadiums using gin (name_ar_normalized gin_trgm_ops);
create index competitions_name_ar_trgm on competitions using gin (name_ar_normalized gin_trgm_ops);

-- English names too, where present.
create index teams_name_en_trgm on teams using gin (name_en gin_trgm_ops);
create index players_name_en_trgm on players using gin (name_en gin_trgm_ops);

-- source_links: fast lookup on entity pages.
create index source_links_entity on source_links (entity_type, entity_id);
create index source_links_source on source_links (source_id);

-- Match browsing / joins.
create index matches_date on matches (match_date);
create index matches_competition_season on matches (competition_season_id);
create index matches_home_team on matches (home_team_id);
create index matches_away_team on matches (away_team_id);
create index matches_tie on matches (tie_id);
create index matches_not_deleted on matches (match_date) where deleted_at is null;

create index goals_match on goals (match_id);
create index goals_scorer on goals (scorer_player_id);
create index appearances_match on appearances (match_id);
create index appearances_player on appearances (player_id);
create index substitutions_match on substitutions (match_id);

create index competition_seasons_season on competition_seasons (season_id);
create index standings_competition_season on standings (competition_season_id);
create index coaching_stints_coach on coaching_stints (coach_id);
create index player_team_affiliations_player on player_team_affiliations (player_id);

-- >>> migrations/0005_rls.sql
-- 0005_rls.sql
-- Row-Level Security. Public site reads with the anon key; writes require the
-- editor/admin role from profiles (analysis §8).

-- Role helpers (defined here, after profiles exists — a SQL function's body is
-- validated at creation time, so it cannot reference profiles any earlier).
-- SECURITY DEFINER so policies can call them without recursing into the
-- profiles policy.
create or replace function current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role::text from public.profiles where id = auth.uid();
$$;

create or replace function is_editor_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() in ('editor', 'admin'), false);
$$;

-- Auto-create a profile row for every new auth user (default role: viewer).
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', new.email))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ---------------------------------------------------------------------------
-- Group A: public archive tables — anyone reads, editors/admins write.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'countries','seasons','stadiums','teams','team_name_history','players',
    'coaches','competitions','competition_seasons','ties','coaching_stints',
    'player_team_affiliations','standings','sources','source_links'
  ]
  loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy "public read" on %I for select using (true)', t);
    execute format(
      'create policy "editor insert" on %I for insert with check (is_editor_or_admin())', t);
    execute format(
      'create policy "editor update" on %I for update using (is_editor_or_admin()) with check (is_editor_or_admin())', t);
    execute format(
      'create policy "editor delete" on %I for delete using (is_editor_or_admin())', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Group B: soft-deletable tables — public sees non-deleted rows; editors see
-- and manage everything (so deletes can be reviewed/restored).
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['matches','goals','appearances','substitutions']
  loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy "public read live" on %I for select using (deleted_at is null or is_editor_or_admin())', t);
    execute format(
      'create policy "editor insert" on %I for insert with check (is_editor_or_admin())', t);
    execute format(
      'create policy "editor update" on %I for update using (is_editor_or_admin()) with check (is_editor_or_admin())', t);
    execute format(
      'create policy "editor delete" on %I for delete using (is_editor_or_admin())', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- profiles: user reads/updates own row; admin reads/updates all.
-- ---------------------------------------------------------------------------
alter table profiles enable row level security;

create policy "read own or admin" on profiles for select
  using (id = auth.uid() or current_user_role() = 'admin');

create policy "update own basic" on profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "admin manage profiles" on profiles for all
  using (current_user_role() = 'admin')
  with check (current_user_role() = 'admin');

-- Prevent privilege escalation: a non-admin cannot change their own role
-- through the "update own basic" policy.
create or replace function guard_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Block an authenticated non-admin from changing roles. When auth.uid() is
  -- null the change comes from the service role / SQL editor (a trusted admin
  -- context, and the only way to bootstrap the first admin), so allow it.
  if new.role is distinct from old.role
     and auth.uid() is not null
     and coalesce(current_user_role(), 'viewer') <> 'admin' then
    raise exception 'only admins can change roles';
  end if;
  return new;
end;
$$;

create trigger profiles_guard_role
  before update on profiles
  for each row execute function guard_profile_role();

-- ---------------------------------------------------------------------------
-- match_drafts: strictly per-user.
-- ---------------------------------------------------------------------------
alter table match_drafts enable row level security;

create policy "own drafts" on match_drafts for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- >>> migrations/0006_views.sql
-- 0006_views.sql
-- Aggregates computed from raw facts (analysis §6 / spec §6).
-- security_invoker=on so underlying-table RLS applies to the querying role.

-- Per (player, team, season): appearances, starts, minutes, goals, cards.
create view v_player_stats
with (security_invoker = on) as
select
  a.player_id,
  a.team_id,
  m.season_id,
  count(*)                                             as appearances,
  count(*) filter (where a.is_starter)                as starts,
  count(*) filter (where not a.is_starter)            as sub_apps,
  sum(coalesce(a.minutes_played, 0))                  as minutes,
  count(*) filter (where a.yellow_card_minute is not null)               as yellows,
  count(*) filter (where a.red_card_minute is not null
                     or a.second_yellow_minute is not null)              as reds,
  coalesce(sum(g.goals), 0)                           as goals
from appearances a
join matches m on m.id = a.match_id and m.deleted_at is null
left join lateral (
  select count(*) as goals
  from goals g
  where g.match_id = a.match_id
    and g.scorer_player_id = a.player_id
    and g.is_own_goal = false
    and g.deleted_at is null
) g on true
where a.deleted_at is null
group by a.player_id, a.team_id, m.season_id;

-- Per competition_season: player goal counts (excludes own goals).
create view v_top_scorers
with (security_invoker = on) as
select
  m.competition_season_id,
  g.scorer_player_id as player_id,
  count(*) as goals
from goals g
join matches m on m.id = g.match_id and m.deleted_at is null
where g.is_own_goal = false
  and g.scorer_player_id is not null
  and g.deleted_at is null
  and m.competition_season_id is not null
group by m.competition_season_id, g.scorer_player_id;

-- Symmetric head-to-head: one row per (team, opponent).
create view v_team_head_to_head
with (security_invoker = on) as
with per_team as (
  select home_team_id as team_id, away_team_id as opponent_id,
         home_score as gf, away_score as ga
  from matches
  where status = 'played' and deleted_at is null
    and home_score is not null and away_score is not null
  union all
  select away_team_id, home_team_id, away_score, home_score
  from matches
  where status = 'played' and deleted_at is null
    and home_score is not null and away_score is not null
)
select
  team_id, opponent_id,
  count(*)                          as played,
  count(*) filter (where gf > ga)   as wins,
  count(*) filter (where gf = ga)   as draws,
  count(*) filter (where gf < ga)   as losses,
  sum(gf)                           as goals_for,
  sum(ga)                           as goals_against
from per_team
group by team_id, opponent_id;

-- Per (coach, team): W/D/L record.
create view v_coach_stats
with (security_invoker = on) as
with per as (
  select home_coach_id as coach_id, home_team_id as team_id,
         home_score as gf, away_score as ga
  from matches
  where status = 'played' and deleted_at is null and home_coach_id is not null
    and home_score is not null and away_score is not null
  union all
  select away_coach_id, away_team_id, away_score, home_score
  from matches
  where status = 'played' and deleted_at is null and away_coach_id is not null
    and home_score is not null and away_score is not null
)
select
  coach_id, team_id,
  count(*)                          as matches,
  count(*) filter (where gf > ga)   as wins,
  count(*) filter (where gf = ga)   as draws,
  count(*) filter (where gf < ga)   as losses,
  sum(gf)                           as goals_for,
  sum(ga)                           as goals_against
from per
group by coach_id, team_id;

-- All-time totals per player. Materialized because it fans out over the whole
-- archive; refreshed via refresh_player_career_totals() rather than on every
-- write (analysis §3 — per-write concurrent refresh would contend under load).
create materialized view mv_player_career_totals as
select
  player_id,
  sum(appearances) as appearances,
  sum(starts)      as starts,
  sum(sub_apps)    as sub_apps,
  sum(minutes)     as minutes,
  sum(goals)       as goals,
  sum(yellows)     as yellows,
  sum(reds)        as reds
from v_player_stats
group by player_id;

create unique index mv_player_career_totals_pk on mv_player_career_totals (player_id);

create or replace function refresh_player_career_totals()
returns void
language sql
security definer
set search_path = public
as $$
  refresh materialized view concurrently mv_player_career_totals;
$$;

-- Grants: anon/authenticated read the derived objects.
grant select on v_player_stats, v_top_scorers, v_team_head_to_head,
  v_coach_stats, mv_player_career_totals to anon, authenticated;

-- >>> migrations/0007_seed.sql
-- 0007_seed.sql
-- Reference/seed data (spec §11). Idempotent where a unique key exists.
-- NOTE: the full ~250-country ISO list is intended to load from a static JSON
-- seed later; this seeds the football-relevant subset so the app is usable now.

-- ---------------------------------------------------------------------------
-- Countries (subset)
-- ---------------------------------------------------------------------------
insert into countries (code, name_ar, name_en, flag_emoji) values
  ('BH', 'البحرين', 'Bahrain', '🇧🇭'),
  ('SA', 'السعودية', 'Saudi Arabia', '🇸🇦'),
  ('AE', 'الإمارات', 'United Arab Emirates', '🇦🇪'),
  ('KW', 'الكويت', 'Kuwait', '🇰🇼'),
  ('QA', 'قطر', 'Qatar', '🇶🇦'),
  ('OM', 'عُمان', 'Oman', '🇴🇲'),
  ('YE', 'اليمن', 'Yemen', '🇾🇪'),
  ('IQ', 'العراق', 'Iraq', '🇮🇶'),
  ('JO', 'الأردن', 'Jordan', '🇯🇴'),
  ('SY', 'سوريا', 'Syria', '🇸🇾'),
  ('LB', 'لبنان', 'Lebanon', '🇱🇧'),
  ('PS', 'فلسطين', 'Palestine', '🇵🇸'),
  ('EG', 'مصر', 'Egypt', '🇪🇬'),
  ('LY', 'ليبيا', 'Libya', '🇱🇾'),
  ('TN', 'تونس', 'Tunisia', '🇹🇳'),
  ('DZ', 'الجزائر', 'Algeria', '🇩🇿'),
  ('MA', 'المغرب', 'Morocco', '🇲🇦'),
  ('SD', 'السودان', 'Sudan', '🇸🇩'),
  ('IR', 'إيران', 'Iran', '🇮🇷'),
  ('JP', 'اليابان', 'Japan', '🇯🇵'),
  ('KR', 'كوريا الجنوبية', 'South Korea', '🇰🇷'),
  ('CN', 'الصين', 'China', '🇨🇳'),
  ('AU', 'أستراليا', 'Australia', '🇦🇺'),
  ('TH', 'تايلاند', 'Thailand', '🇹🇭'),
  ('IN', 'الهند', 'India', '🇮🇳'),
  ('UZ', 'أوزبكستان', 'Uzbekistan', '🇺🇿'),
  ('ID', 'إندونيسيا', 'Indonesia', '🇮🇩'),
  ('MY', 'ماليزيا', 'Malaysia', '🇲🇾'),
  ('BR', 'البرازيل', 'Brazil', '🇧🇷'),
  ('AR', 'الأرجنتين', 'Argentina', '🇦🇷'),
  ('FR', 'فرنسا', 'France', '🇫🇷'),
  ('DE', 'ألمانيا', 'Germany', '🇩🇪'),
  ('ES', 'إسبانيا', 'Spain', '🇪🇸'),
  ('GB', 'بريطانيا', 'United Kingdom', '🇬🇧'),
  ('PT', 'البرتغال', 'Portugal', '🇵🇹'),
  ('IT', 'إيطاليا', 'Italy', '🇮🇹'),
  ('NG', 'نيجيريا', 'Nigeria', '🇳🇬'),
  ('GH', 'غانا', 'Ghana', '🇬🇭'),
  ('SN', 'السنغال', 'Senegal', '🇸🇳'),
  ('CM', 'الكاميرون', 'Cameroon', '🇨🇲')
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Seasons 1970-1971 .. 2025-2026
-- ---------------------------------------------------------------------------
insert into seasons (label, start_date, end_date)
select
  y::text || '-' || (y + 1)::text,
  make_date(y, 8, 1),
  make_date(y + 1, 6, 30)
from generate_series(1970, 2025) as y
on conflict (label) do nothing;

-- ---------------------------------------------------------------------------
-- Bahraini clubs (starter list — confirm/adjust with curator)
-- ---------------------------------------------------------------------------
insert into teams (name_ar, team_type, country_code)
select v.name_ar, 'club'::team_type, 'BH'
from (values
  ('المحرق'), ('الرفاع'), ('النجمة'), ('المنامة'), ('الحد'),
  ('البسيتين'), ('الشباب'), ('الأهلي'), ('الحالة'), ('مالكية'),
  ('الرفاع الشرقي'), ('سترة'), ('الاتحاد'), ('البحرين'), ('التضامن'),
  ('بني جمرة'), ('الخالدية'), ('قلالي'), ('عالي'), ('مدينة عيسى')
) as v(name_ar)
where not exists (
  select 1 from teams t where t.name_ar = v.name_ar and t.team_type = 'club'
);

-- ---------------------------------------------------------------------------
-- Bahrain national teams
-- ---------------------------------------------------------------------------
insert into teams (name_ar, name_en, team_type, age_category, country_code)
select v.name_ar, v.name_en, 'national_team'::team_type, v.cat::age_category, 'BH'
from (values
  ('منتخب البحرين', 'Bahrain', 'senior'),
  ('منتخب البحرين الأولمبي', 'Bahrain Olympic', 'olympic'),
  ('منتخب البحرين تحت 23', 'Bahrain U23', 'u23'),
  ('منتخب البحرين تحت 20', 'Bahrain U20', 'u20'),
  ('منتخب البحرين تحت 17', 'Bahrain U17', 'u17')
) as v(name_ar, name_en, cat)
where not exists (
  select 1 from teams t
  where t.team_type = 'national_team' and t.age_category = v.cat::age_category
    and t.country_code = 'BH'
);

-- ---------------------------------------------------------------------------
-- Bahrain stadiums (names only — capacities left null; curator to confirm)
-- ---------------------------------------------------------------------------
insert into stadiums (name_ar, city, country_code)
select v.name_ar, 'البحرين', 'BH'
from (values
  ('استاد البحرين الوطني'),
  ('مدينة خليفة الرياضية'),
  ('استاد النادي الأهلي'),
  ('استاد المحرق'),
  ('استاد الرفاع'),
  ('استاد مدينة عيسى الوطني'),
  ('استاد النجمة'),
  ('ملعب نادي البحرين')
) as v(name_ar)
where not exists (select 1 from stadiums s where s.name_ar = v.name_ar);

-- ---------------------------------------------------------------------------
-- Common competitions
-- ---------------------------------------------------------------------------
insert into competitions (name_ar, competition_type, scope, organizer)
select v.name_ar, v.ctype::competition_type, v.cscope::competition_scope, v.org
from (values
  ('الدوري الممتاز', 'league', 'local', 'BFA'),
  ('كأس جلالة الملك', 'cup', 'local', 'BFA'),
  ('كأس السوبر', 'super_cup', 'local', 'BFA'),
  ('كأس الاتحاد', 'cup', 'local', 'BFA'),
  ('دوري الدرجة الأولى', 'league', 'local', 'BFA'),
  ('كأس الاتحاد الآسيوي', 'cup', 'asian', 'AFC'),
  ('دوري أبطال آسيا', 'league', 'asian', 'AFC'),
  ('كأس الخليج للأندية', 'cup', 'gulf', 'AGCFF'),
  ('كأس محمد السادس للأندية', 'cup', 'arab', 'UAFA')
) as v(name_ar, ctype, cscope, org)
where not exists (
  select 1 from competitions c where c.name_ar = v.name_ar
);

-- >>> migrations/0008_save_match.sql
-- 0008_save_match.sql
-- Atomic match save. Writes the match and all its children (goals, appearances,
-- substitutions, source links) in a single transaction so a match is never left
-- half-saved (spec §5 "single Postgres transaction"; analysis §3 "never lose
-- data"). SECURITY INVOKER (default) so RLS still enforces editor/admin.
--
-- Payload shape (jsonb):
-- {
--   "id": uuid | null,                 -- null = insert, else update
--   "match": { ...match columns... },
--   "goals": [ { team_id, scorer_player_id, assist_player_id, minute,
--                stoppage_minute, goal_type, is_penalty, is_own_goal, notes } ],
--   "appearances": [ { team_id, player_id, is_starter, shirt_number, position,
--                      minute_in, minute_out, minutes_played,
--                      participated_minute_unknown, yellow_card_minute,
--                      second_yellow_minute, red_card_minute, notes } ],
--   "substitutions": [ { team_id, minute, stoppage_minute, player_out_id,
--                        player_in_id, notes } ],
--   "source_links": [ { source_id, snippet, page_or_timestamp } ]
-- }

create or replace function save_match(payload jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := nullif(payload->>'id', '')::uuid;
  m jsonb := payload->'match';
  v_uid uuid := auth.uid();
begin
  if v_id is null then
    insert into matches (
      season_id, competition_season_id, tie_id, stage, match_date, kickoff_time,
      home_team_id, away_team_id, home_score, away_score, home_score_ht,
      away_score_ht, home_pens, away_pens, decided_by, score_is_awarded,
      stadium_id, is_neutral_venue, home_coach_id, away_coach_id, attendance,
      referee_name, status, verification_status, notes, created_by
    )
    values (
      nullif(m->>'season_id','')::uuid,
      nullif(m->>'competition_season_id','')::uuid,
      nullif(m->>'tie_id','')::uuid,
      nullif(m->>'stage',''),
      (m->>'match_date')::date,
      nullif(m->>'kickoff_time','')::time,
      (m->>'home_team_id')::uuid,
      (m->>'away_team_id')::uuid,
      nullif(m->>'home_score','')::int,
      nullif(m->>'away_score','')::int,
      nullif(m->>'home_score_ht','')::int,
      nullif(m->>'away_score_ht','')::int,
      nullif(m->>'home_pens','')::int,
      nullif(m->>'away_pens','')::int,
      nullif(m->>'decided_by','')::decided_by,
      coalesce((m->>'score_is_awarded')::boolean, false),
      nullif(m->>'stadium_id','')::uuid,
      coalesce((m->>'is_neutral_venue')::boolean, false),
      nullif(m->>'home_coach_id','')::uuid,
      nullif(m->>'away_coach_id','')::uuid,
      nullif(m->>'attendance','')::int,
      nullif(m->>'referee_name',''),
      coalesce(nullif(m->>'status','')::match_status, 'scheduled'),
      coalesce(nullif(m->>'verification_status','')::verification_status, 'under_review'),
      nullif(m->>'notes',''),
      v_uid
    )
    returning id into v_id;
  else
    update matches set
      season_id = nullif(m->>'season_id','')::uuid,
      competition_season_id = nullif(m->>'competition_season_id','')::uuid,
      tie_id = nullif(m->>'tie_id','')::uuid,
      stage = nullif(m->>'stage',''),
      match_date = (m->>'match_date')::date,
      kickoff_time = nullif(m->>'kickoff_time','')::time,
      home_team_id = (m->>'home_team_id')::uuid,
      away_team_id = (m->>'away_team_id')::uuid,
      home_score = nullif(m->>'home_score','')::int,
      away_score = nullif(m->>'away_score','')::int,
      home_score_ht = nullif(m->>'home_score_ht','')::int,
      away_score_ht = nullif(m->>'away_score_ht','')::int,
      home_pens = nullif(m->>'home_pens','')::int,
      away_pens = nullif(m->>'away_pens','')::int,
      decided_by = nullif(m->>'decided_by','')::decided_by,
      score_is_awarded = coalesce((m->>'score_is_awarded')::boolean, false),
      stadium_id = nullif(m->>'stadium_id','')::uuid,
      is_neutral_venue = coalesce((m->>'is_neutral_venue')::boolean, false),
      home_coach_id = nullif(m->>'home_coach_id','')::uuid,
      away_coach_id = nullif(m->>'away_coach_id','')::uuid,
      attendance = nullif(m->>'attendance','')::int,
      referee_name = nullif(m->>'referee_name',''),
      status = coalesce(nullif(m->>'status','')::match_status, 'scheduled'),
      verification_status = coalesce(nullif(m->>'verification_status','')::verification_status, 'under_review'),
      notes = nullif(m->>'notes','')
    where id = v_id;

    -- Replace children (soft delete existing, then re-insert current set).
    update goals set deleted_at = now() where match_id = v_id and deleted_at is null;
    update appearances set deleted_at = now() where match_id = v_id and deleted_at is null;
    update substitutions set deleted_at = now() where match_id = v_id and deleted_at is null;
    delete from source_links where entity_type = 'match' and entity_id = v_id;
  end if;

  -- Goals
  insert into goals (
    match_id, team_id, scorer_player_id, assist_player_id, minute,
    stoppage_minute, goal_type, is_penalty, is_own_goal, notes, created_by
  )
  select
    v_id,
    (g->>'team_id')::uuid,
    nullif(g->>'scorer_player_id','')::uuid,
    nullif(g->>'assist_player_id','')::uuid,
    nullif(g->>'minute','')::int,
    nullif(g->>'stoppage_minute','')::int,
    nullif(g->>'goal_type','')::goal_type,
    coalesce((g->>'is_penalty')::boolean, false),
    coalesce((g->>'is_own_goal')::boolean, false),
    nullif(g->>'notes',''),
    v_uid
  from jsonb_array_elements(coalesce(payload->'goals', '[]'::jsonb)) as g;

  -- Appearances
  insert into appearances (
    match_id, team_id, player_id, is_starter, shirt_number, position,
    minute_in, minute_out, minutes_played, participated_minute_unknown,
    yellow_card_minute, second_yellow_minute, red_card_minute, notes, created_by
  )
  select
    v_id,
    (a->>'team_id')::uuid,
    (a->>'player_id')::uuid,
    coalesce((a->>'is_starter')::boolean, true),
    nullif(a->>'shirt_number','')::int,
    nullif(a->>'position',''),
    nullif(a->>'minute_in','')::int,
    nullif(a->>'minute_out','')::int,
    nullif(a->>'minutes_played','')::int,
    coalesce((a->>'participated_minute_unknown')::boolean, false),
    nullif(a->>'yellow_card_minute','')::int,
    nullif(a->>'second_yellow_minute','')::int,
    nullif(a->>'red_card_minute','')::int,
    nullif(a->>'notes',''),
    v_uid
  from jsonb_array_elements(coalesce(payload->'appearances', '[]'::jsonb)) as a;

  -- Substitutions
  insert into substitutions (
    match_id, team_id, minute, stoppage_minute, player_out_id, player_in_id,
    notes, created_by
  )
  select
    v_id,
    (s->>'team_id')::uuid,
    nullif(s->>'minute','')::int,
    nullif(s->>'stoppage_minute','')::int,
    nullif(s->>'player_out_id','')::uuid,
    nullif(s->>'player_in_id','')::uuid,
    nullif(s->>'notes',''),
    v_uid
  from jsonb_array_elements(coalesce(payload->'substitutions', '[]'::jsonb)) as s;

  -- Source links (entity_type = 'match')
  insert into source_links (
    source_id, entity_type, entity_id, snippet, page_or_timestamp, created_by
  )
  select
    (sl->>'source_id')::uuid,
    'match',
    v_id,
    nullif(sl->>'snippet',''),
    nullif(sl->>'page_or_timestamp',''),
    v_uid
  from jsonb_array_elements(coalesce(payload->'source_links', '[]'::jsonb)) as sl;

  return v_id;
end;
$$;

-- >>> migrations/0009_private_read.sql
-- 0009_private_read.sql
-- Make the whole archive private: reads now require an authenticated user
-- (any logged-in account). Replaces the earlier anon-readable policies.
-- Writes still require editor/admin.

-- Group A: public archive tables — was "public read" (using true).
do $$
declare t text;
begin
  foreach t in array array[
    'countries','seasons','stadiums','teams','team_name_history','players',
    'coaches','competitions','competition_seasons','ties','coaching_stints',
    'player_team_affiliations','standings','sources','source_links'
  ]
  loop
    execute format('drop policy if exists "public read" on %I', t);
    execute format('drop policy if exists "authenticated read" on %I', t);
    execute format(
      'create policy "authenticated read" on %I for select
         using (auth.uid() is not null)', t);
  end loop;
end $$;

-- Group B: soft-deletable tables — was "public read live".
do $$
declare t text;
begin
  foreach t in array array['matches','goals','appearances','substitutions']
  loop
    execute format('drop policy if exists "public read live" on %I', t);
    execute format('drop policy if exists "authenticated read live" on %I', t);
    execute format(
      'create policy "authenticated read live" on %I for select
         using (auth.uid() is not null
                and (deleted_at is null or is_editor_or_admin()))', t);
  end loop;
end $$;

-- Materialized view is protected by GRANT (RLS doesn't apply): drop anon read.
revoke select on mv_player_career_totals from anon;

-- >>> migrations/0010_storage_and_photos.sql
-- 0010_storage_and_photos.sql
-- Private media storage (logos + photos) and a match photo column.

-- Single private bucket; paths namespace by kind (logos/, players/, matches/…).
insert into storage.buckets (id, name, public)
values ('media', 'media', false)
on conflict (id) do nothing;

-- Storage access mirrors the archive: authenticated read, editor/admin write.
drop policy if exists "media authenticated read" on storage.objects;
drop policy if exists "media editor insert" on storage.objects;
drop policy if exists "media editor update" on storage.objects;
drop policy if exists "media editor delete" on storage.objects;
create policy "media authenticated read" on storage.objects
  for select using (bucket_id = 'media' and auth.uid() is not null);
create policy "media editor insert" on storage.objects
  for insert with check (bucket_id = 'media' and public.is_editor_or_admin());
create policy "media editor update" on storage.objects
  for update using (bucket_id = 'media' and public.is_editor_or_admin());
create policy "media editor delete" on storage.objects
  for delete using (bucket_id = 'media' and public.is_editor_or_admin());

-- One photo per match.
alter table matches add column if not exists photo_url text;

-- Recreate save_match to persist photo_url (rest unchanged from 0008).
create or replace function save_match(payload jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := nullif(payload->>'id', '')::uuid;
  m jsonb := payload->'match';
  v_uid uuid := auth.uid();
begin
  if v_id is null then
    insert into matches (
      season_id, competition_season_id, tie_id, stage, match_date, kickoff_time,
      home_team_id, away_team_id, home_score, away_score, home_score_ht,
      away_score_ht, home_pens, away_pens, decided_by, score_is_awarded,
      stadium_id, is_neutral_venue, home_coach_id, away_coach_id, attendance,
      referee_name, status, verification_status, notes, photo_url, created_by
    )
    values (
      nullif(m->>'season_id','')::uuid,
      nullif(m->>'competition_season_id','')::uuid,
      nullif(m->>'tie_id','')::uuid,
      nullif(m->>'stage',''),
      (m->>'match_date')::date,
      nullif(m->>'kickoff_time','')::time,
      (m->>'home_team_id')::uuid,
      (m->>'away_team_id')::uuid,
      nullif(m->>'home_score','')::int,
      nullif(m->>'away_score','')::int,
      nullif(m->>'home_score_ht','')::int,
      nullif(m->>'away_score_ht','')::int,
      nullif(m->>'home_pens','')::int,
      nullif(m->>'away_pens','')::int,
      nullif(m->>'decided_by','')::decided_by,
      coalesce((m->>'score_is_awarded')::boolean, false),
      nullif(m->>'stadium_id','')::uuid,
      coalesce((m->>'is_neutral_venue')::boolean, false),
      nullif(m->>'home_coach_id','')::uuid,
      nullif(m->>'away_coach_id','')::uuid,
      nullif(m->>'attendance','')::int,
      nullif(m->>'referee_name',''),
      coalesce(nullif(m->>'status','')::match_status, 'scheduled'),
      coalesce(nullif(m->>'verification_status','')::verification_status, 'under_review'),
      nullif(m->>'notes',''),
      nullif(m->>'photo_url',''),
      v_uid
    )
    returning id into v_id;
  else
    update matches set
      season_id = nullif(m->>'season_id','')::uuid,
      competition_season_id = nullif(m->>'competition_season_id','')::uuid,
      tie_id = nullif(m->>'tie_id','')::uuid,
      stage = nullif(m->>'stage',''),
      match_date = (m->>'match_date')::date,
      kickoff_time = nullif(m->>'kickoff_time','')::time,
      home_team_id = (m->>'home_team_id')::uuid,
      away_team_id = (m->>'away_team_id')::uuid,
      home_score = nullif(m->>'home_score','')::int,
      away_score = nullif(m->>'away_score','')::int,
      home_score_ht = nullif(m->>'home_score_ht','')::int,
      away_score_ht = nullif(m->>'away_score_ht','')::int,
      home_pens = nullif(m->>'home_pens','')::int,
      away_pens = nullif(m->>'away_pens','')::int,
      decided_by = nullif(m->>'decided_by','')::decided_by,
      score_is_awarded = coalesce((m->>'score_is_awarded')::boolean, false),
      stadium_id = nullif(m->>'stadium_id','')::uuid,
      is_neutral_venue = coalesce((m->>'is_neutral_venue')::boolean, false),
      home_coach_id = nullif(m->>'home_coach_id','')::uuid,
      away_coach_id = nullif(m->>'away_coach_id','')::uuid,
      attendance = nullif(m->>'attendance','')::int,
      referee_name = nullif(m->>'referee_name',''),
      status = coalesce(nullif(m->>'status','')::match_status, 'scheduled'),
      verification_status = coalesce(nullif(m->>'verification_status','')::verification_status, 'under_review'),
      notes = nullif(m->>'notes',''),
      photo_url = nullif(m->>'photo_url','')
    where id = v_id;

    update goals set deleted_at = now() where match_id = v_id and deleted_at is null;
    update appearances set deleted_at = now() where match_id = v_id and deleted_at is null;
    update substitutions set deleted_at = now() where match_id = v_id and deleted_at is null;
    delete from source_links where entity_type = 'match' and entity_id = v_id;
  end if;

  insert into goals (
    match_id, team_id, scorer_player_id, assist_player_id, minute,
    stoppage_minute, goal_type, is_penalty, is_own_goal, notes, created_by
  )
  select
    v_id, (g->>'team_id')::uuid, nullif(g->>'scorer_player_id','')::uuid,
    nullif(g->>'assist_player_id','')::uuid, nullif(g->>'minute','')::int,
    nullif(g->>'stoppage_minute','')::int, nullif(g->>'goal_type','')::goal_type,
    coalesce((g->>'is_penalty')::boolean, false),
    coalesce((g->>'is_own_goal')::boolean, false), nullif(g->>'notes',''), v_uid
  from jsonb_array_elements(coalesce(payload->'goals', '[]'::jsonb)) as g;

  insert into appearances (
    match_id, team_id, player_id, is_starter, shirt_number, position,
    minute_in, minute_out, minutes_played, participated_minute_unknown,
    yellow_card_minute, second_yellow_minute, red_card_minute, notes, created_by
  )
  select
    v_id, (a->>'team_id')::uuid, (a->>'player_id')::uuid,
    coalesce((a->>'is_starter')::boolean, true), nullif(a->>'shirt_number','')::int,
    nullif(a->>'position',''), nullif(a->>'minute_in','')::int,
    nullif(a->>'minute_out','')::int, nullif(a->>'minutes_played','')::int,
    coalesce((a->>'participated_minute_unknown')::boolean, false),
    nullif(a->>'yellow_card_minute','')::int, nullif(a->>'second_yellow_minute','')::int,
    nullif(a->>'red_card_minute','')::int, nullif(a->>'notes',''), v_uid
  from jsonb_array_elements(coalesce(payload->'appearances', '[]'::jsonb)) as a;

  insert into substitutions (
    match_id, team_id, minute, stoppage_minute, player_out_id, player_in_id,
    notes, created_by
  )
  select
    v_id, (s->>'team_id')::uuid, nullif(s->>'minute','')::int,
    nullif(s->>'stoppage_minute','')::int, nullif(s->>'player_out_id','')::uuid,
    nullif(s->>'player_in_id','')::uuid, nullif(s->>'notes',''), v_uid
  from jsonb_array_elements(coalesce(payload->'substitutions', '[]'::jsonb)) as s;

  insert into source_links (
    source_id, entity_type, entity_id, snippet, page_or_timestamp, created_by
  )
  select
    (sl->>'source_id')::uuid, 'match', v_id, nullif(sl->>'snippet',''),
    nullif(sl->>'page_or_timestamp',''), v_uid
  from jsonb_array_elements(coalesce(payload->'source_links', '[]'::jsonb)) as sl;

  return v_id;
end;
$$;

-- >>> migrations/0011_audit_log.sql
-- 0011_audit_log.sql
-- Change history for key records (spec §63). A trigger records every
-- insert/update/delete with the full old/new row and who made the change.

create table if not exists audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id uuid,
  action text not null, -- INSERT | UPDATE | DELETE
  old_data jsonb,
  new_data jsonb,
  changed_by uuid references auth.users,
  changed_at timestamptz not null default now()
);

create index if not exists audit_log_row
  on audit_log (table_name, row_id, changed_at desc);

-- SECURITY DEFINER so the insert bypasses audit_log's read-only RLS.
create or replace function log_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  rid uuid;
begin
  if tg_op = 'DELETE' then
    rid := old.id;
  else
    rid := new.id;
  end if;

  insert into audit_log (table_name, row_id, action, old_data, new_data, changed_by)
  values (
    tg_table_name,
    rid,
    tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end,
    auth.uid()
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

-- Attach to the records worth tracking.
do $$
declare t text;
begin
  foreach t in array array['matches', 'players', 'teams'] loop
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format(
      'create trigger audit_%1$s after insert or update or delete on %1$s
         for each row execute function log_audit()', t);
  end loop;
end $$;

-- Read-only to authenticated users; writes happen only through the trigger.
alter table audit_log enable row level security;
drop policy if exists "authenticated read audit" on audit_log;
create policy "authenticated read audit" on audit_log
  for select using (auth.uid() is not null);

-- >>> migrations/0012_save_match_hard_delete_children.sql
-- 0012_save_match_hard_delete_children.sql
-- Fix: re-saving a match failed with a unique-constraint violation on
-- appearances(match_id, player_id). The RPC soft-deleted old children (set
-- deleted_at) but the unique constraint ignores deleted_at, so re-inserting the
-- same player collided. Children are fully rebuilt on every save, so hard-delete
-- them instead. This also clears any soft-deleted rows left by earlier saves.

create or replace function save_match(payload jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := nullif(payload->>'id', '')::uuid;
  m jsonb := payload->'match';
  v_uid uuid := auth.uid();
begin
  if v_id is null then
    insert into matches (
      season_id, competition_season_id, tie_id, stage, match_date, kickoff_time,
      home_team_id, away_team_id, home_score, away_score, home_score_ht,
      away_score_ht, home_pens, away_pens, decided_by, score_is_awarded,
      stadium_id, is_neutral_venue, home_coach_id, away_coach_id, attendance,
      referee_name, status, verification_status, notes, photo_url, created_by
    )
    values (
      nullif(m->>'season_id','')::uuid,
      nullif(m->>'competition_season_id','')::uuid,
      nullif(m->>'tie_id','')::uuid,
      nullif(m->>'stage',''),
      (m->>'match_date')::date,
      nullif(m->>'kickoff_time','')::time,
      (m->>'home_team_id')::uuid,
      (m->>'away_team_id')::uuid,
      nullif(m->>'home_score','')::int,
      nullif(m->>'away_score','')::int,
      nullif(m->>'home_score_ht','')::int,
      nullif(m->>'away_score_ht','')::int,
      nullif(m->>'home_pens','')::int,
      nullif(m->>'away_pens','')::int,
      nullif(m->>'decided_by','')::decided_by,
      coalesce((m->>'score_is_awarded')::boolean, false),
      nullif(m->>'stadium_id','')::uuid,
      coalesce((m->>'is_neutral_venue')::boolean, false),
      nullif(m->>'home_coach_id','')::uuid,
      nullif(m->>'away_coach_id','')::uuid,
      nullif(m->>'attendance','')::int,
      nullif(m->>'referee_name',''),
      coalesce(nullif(m->>'status','')::match_status, 'scheduled'),
      coalesce(nullif(m->>'verification_status','')::verification_status, 'under_review'),
      nullif(m->>'notes',''),
      nullif(m->>'photo_url',''),
      v_uid
    )
    returning id into v_id;
  else
    update matches set
      season_id = nullif(m->>'season_id','')::uuid,
      competition_season_id = nullif(m->>'competition_season_id','')::uuid,
      tie_id = nullif(m->>'tie_id','')::uuid,
      stage = nullif(m->>'stage',''),
      match_date = (m->>'match_date')::date,
      kickoff_time = nullif(m->>'kickoff_time','')::time,
      home_team_id = (m->>'home_team_id')::uuid,
      away_team_id = (m->>'away_team_id')::uuid,
      home_score = nullif(m->>'home_score','')::int,
      away_score = nullif(m->>'away_score','')::int,
      home_score_ht = nullif(m->>'home_score_ht','')::int,
      away_score_ht = nullif(m->>'away_score_ht','')::int,
      home_pens = nullif(m->>'home_pens','')::int,
      away_pens = nullif(m->>'away_pens','')::int,
      decided_by = nullif(m->>'decided_by','')::decided_by,
      score_is_awarded = coalesce((m->>'score_is_awarded')::boolean, false),
      stadium_id = nullif(m->>'stadium_id','')::uuid,
      is_neutral_venue = coalesce((m->>'is_neutral_venue')::boolean, false),
      home_coach_id = nullif(m->>'home_coach_id','')::uuid,
      away_coach_id = nullif(m->>'away_coach_id','')::uuid,
      attendance = nullif(m->>'attendance','')::int,
      referee_name = nullif(m->>'referee_name',''),
      status = coalesce(nullif(m->>'status','')::match_status, 'scheduled'),
      verification_status = coalesce(nullif(m->>'verification_status','')::verification_status, 'under_review'),
      notes = nullif(m->>'notes',''),
      photo_url = nullif(m->>'photo_url','')
    where id = v_id;

    -- Rebuild children: hard-delete (avoids the unique-constraint clash that
    -- soft-delete caused, and clears any earlier soft-deleted rows).
    delete from goals where match_id = v_id;
    delete from appearances where match_id = v_id;
    delete from substitutions where match_id = v_id;
    delete from source_links where entity_type = 'match' and entity_id = v_id;
  end if;

  insert into goals (
    match_id, team_id, scorer_player_id, assist_player_id, minute,
    stoppage_minute, goal_type, is_penalty, is_own_goal, notes, created_by
  )
  select
    v_id, (g->>'team_id')::uuid, nullif(g->>'scorer_player_id','')::uuid,
    nullif(g->>'assist_player_id','')::uuid, nullif(g->>'minute','')::int,
    nullif(g->>'stoppage_minute','')::int, nullif(g->>'goal_type','')::goal_type,
    coalesce((g->>'is_penalty')::boolean, false),
    coalesce((g->>'is_own_goal')::boolean, false), nullif(g->>'notes',''), v_uid
  from jsonb_array_elements(coalesce(payload->'goals', '[]'::jsonb)) as g;

  insert into appearances (
    match_id, team_id, player_id, is_starter, shirt_number, position,
    minute_in, minute_out, minutes_played, participated_minute_unknown,
    yellow_card_minute, second_yellow_minute, red_card_minute, notes, created_by
  )
  select
    v_id, (a->>'team_id')::uuid, (a->>'player_id')::uuid,
    coalesce((a->>'is_starter')::boolean, true), nullif(a->>'shirt_number','')::int,
    nullif(a->>'position',''), nullif(a->>'minute_in','')::int,
    nullif(a->>'minute_out','')::int, nullif(a->>'minutes_played','')::int,
    coalesce((a->>'participated_minute_unknown')::boolean, false),
    nullif(a->>'yellow_card_minute','')::int, nullif(a->>'second_yellow_minute','')::int,
    nullif(a->>'red_card_minute','')::int, nullif(a->>'notes',''), v_uid
  from jsonb_array_elements(coalesce(payload->'appearances', '[]'::jsonb)) as a;

  insert into substitutions (
    match_id, team_id, minute, stoppage_minute, player_out_id, player_in_id,
    notes, created_by
  )
  select
    v_id, (s->>'team_id')::uuid, nullif(s->>'minute','')::int,
    nullif(s->>'stoppage_minute','')::int, nullif(s->>'player_out_id','')::uuid,
    nullif(s->>'player_in_id','')::uuid, nullif(s->>'notes',''), v_uid
  from jsonb_array_elements(coalesce(payload->'substitutions', '[]'::jsonb)) as s;

  insert into source_links (
    source_id, entity_type, entity_id, snippet, page_or_timestamp, created_by
  )
  select
    (sl->>'source_id')::uuid, 'match', v_id, nullif(sl->>'snippet',''),
    nullif(sl->>'page_or_timestamp',''), v_uid
  from jsonb_array_elements(coalesce(payload->'source_links', '[]'::jsonb)) as sl;

  return v_id;
end;
$$;

-- >>> migrations/0013_default_bh_nationality.sql
-- 0013_default_bh_nationality.sql
-- Fix: existing rows with a null country were showing as أجنبي in the UI.
-- Default null nationality/country to BH across all entities (safer for a
-- Bahrain-first archive; foreign entries always have an explicit country
-- picked when added).

update players
   set nationality_country_code = 'BH'
 where nationality_country_code is null;

update coaches
   set nationality_country_code = 'BH'
 where nationality_country_code is null;

update stadiums
   set country_code = 'BH'
 where country_code is null;

update teams
   set country_code = 'BH'
 where country_code is null;

-- >>> migrations/0014_match_details.sql
-- 0014_match_details.sql
-- Phase 1 of the ksa-team.com parity work: capture the match detail that the
-- records/statistics pages are built on.
--   * referees as real entities + per-match officials (referee, assistants,
--     fourth official, VAR)
--   * captain flag on appearances
--   * penalty-shootout kicks (taker, order, scored/missed)
--   * penalties missed during play
--   * save_match() extended to write all of the above, plus the half-time
--     score, attendance and penalty/stoppage details on goals.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
do $$ begin
  create type official_role as enum (
    'referee', 'assistant_1', 'assistant_2', 'fourth', 'var', 'avar'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type missed_penalty_outcome as enum ('saved', 'off_target', 'woodwork');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Referees
-- ---------------------------------------------------------------------------
create table if not exists referees (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,
  name_ar_normalized text generated always as (normalize_ar(name_ar)) stored,
  name_en text,
  nationality_country_code text references countries default 'BH',
  date_of_birth date, -- nullable — never guess
  photo_url text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);
create index if not exists referees_name_trgm
  on referees using gin (name_ar_normalized gin_trgm_ops);

create table if not exists match_officials (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  referee_id uuid not null references referees,
  role official_role not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  unique (match_id, role)
);
create index if not exists match_officials_referee on match_officials (referee_id);

-- ---------------------------------------------------------------------------
-- Captain
-- ---------------------------------------------------------------------------
alter table appearances
  add column if not exists is_captain boolean not null default false;

-- ---------------------------------------------------------------------------
-- Penalty shootout kicks (kept out of goals so scorer stats never count them)
-- ---------------------------------------------------------------------------
create table if not exists shootout_kicks (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  team_id uuid not null references teams,
  player_id uuid references players, -- nullable — unknown taker
  kick_order int not null,
  scored boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);
create index if not exists shootout_kicks_match on shootout_kicks (match_id);
create index if not exists shootout_kicks_player on shootout_kicks (player_id);

-- ---------------------------------------------------------------------------
-- Penalties missed during play
-- ---------------------------------------------------------------------------
create table if not exists missed_penalties (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  team_id uuid not null references teams, -- the team that took the kick
  player_id uuid references players,
  minute int,
  stoppage_minute int,
  outcome missed_penalty_outcome,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);
create index if not exists missed_penalties_match on missed_penalties (match_id);
create index if not exists missed_penalties_player on missed_penalties (player_id);

-- ---------------------------------------------------------------------------
-- updated_at, RLS (authenticated read, editor/admin write), audit
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'referees', 'match_officials', 'shootout_kicks', 'missed_penalties'
  ]
  loop
    execute format('drop trigger if exists set_updated_at on %I', t);
    execute format(
      'create trigger set_updated_at before update on %I
         for each row execute function set_updated_at()', t);

    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "authenticated read" on %I', t);
    execute format(
      'create policy "authenticated read" on %I for select
         using (auth.uid() is not null)', t);
    execute format('drop policy if exists "editor insert" on %I', t);
    execute format(
      'create policy "editor insert" on %I for insert
         with check (is_editor_or_admin())', t);
    execute format('drop policy if exists "editor update" on %I', t);
    execute format(
      'create policy "editor update" on %I for update
         using (is_editor_or_admin()) with check (is_editor_or_admin())', t);
    execute format('drop policy if exists "editor delete" on %I', t);
    execute format(
      'create policy "editor delete" on %I for delete
         using (is_editor_or_admin())', t);
  end loop;
end $$;

drop trigger if exists audit_referees on referees;
create trigger audit_referees after insert or update or delete on referees
  for each row execute function log_audit();

-- ---------------------------------------------------------------------------
-- save_match: now also writes officials, captain, shootout kicks, missed
-- penalties, second yellows and goal penalty/stoppage details.
-- ---------------------------------------------------------------------------
create or replace function save_match(payload jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := nullif(payload->>'id', '')::uuid;
  m jsonb := payload->'match';
  v_uid uuid := auth.uid();
begin
  if v_id is null then
    insert into matches (
      season_id, competition_season_id, tie_id, stage, match_date, kickoff_time,
      home_team_id, away_team_id, home_score, away_score, home_score_ht,
      away_score_ht, home_pens, away_pens, decided_by, score_is_awarded,
      stadium_id, is_neutral_venue, home_coach_id, away_coach_id, attendance,
      referee_name, status, verification_status, notes, photo_url, created_by
    )
    values (
      nullif(m->>'season_id','')::uuid,
      nullif(m->>'competition_season_id','')::uuid,
      nullif(m->>'tie_id','')::uuid,
      nullif(m->>'stage',''),
      (m->>'match_date')::date,
      nullif(m->>'kickoff_time','')::time,
      (m->>'home_team_id')::uuid,
      (m->>'away_team_id')::uuid,
      nullif(m->>'home_score','')::int,
      nullif(m->>'away_score','')::int,
      nullif(m->>'home_score_ht','')::int,
      nullif(m->>'away_score_ht','')::int,
      nullif(m->>'home_pens','')::int,
      nullif(m->>'away_pens','')::int,
      nullif(m->>'decided_by','')::decided_by,
      coalesce((m->>'score_is_awarded')::boolean, false),
      nullif(m->>'stadium_id','')::uuid,
      coalesce((m->>'is_neutral_venue')::boolean, false),
      nullif(m->>'home_coach_id','')::uuid,
      nullif(m->>'away_coach_id','')::uuid,
      nullif(m->>'attendance','')::int,
      nullif(m->>'referee_name',''),
      coalesce(nullif(m->>'status','')::match_status, 'scheduled'),
      coalesce(nullif(m->>'verification_status','')::verification_status, 'under_review'),
      nullif(m->>'notes',''),
      nullif(m->>'photo_url',''),
      v_uid
    )
    returning id into v_id;
  else
    update matches set
      season_id = nullif(m->>'season_id','')::uuid,
      competition_season_id = nullif(m->>'competition_season_id','')::uuid,
      tie_id = nullif(m->>'tie_id','')::uuid,
      stage = nullif(m->>'stage',''),
      match_date = (m->>'match_date')::date,
      kickoff_time = nullif(m->>'kickoff_time','')::time,
      home_team_id = (m->>'home_team_id')::uuid,
      away_team_id = (m->>'away_team_id')::uuid,
      home_score = nullif(m->>'home_score','')::int,
      away_score = nullif(m->>'away_score','')::int,
      home_score_ht = nullif(m->>'home_score_ht','')::int,
      away_score_ht = nullif(m->>'away_score_ht','')::int,
      home_pens = nullif(m->>'home_pens','')::int,
      away_pens = nullif(m->>'away_pens','')::int,
      decided_by = nullif(m->>'decided_by','')::decided_by,
      score_is_awarded = coalesce((m->>'score_is_awarded')::boolean, false),
      stadium_id = nullif(m->>'stadium_id','')::uuid,
      is_neutral_venue = coalesce((m->>'is_neutral_venue')::boolean, false),
      home_coach_id = nullif(m->>'home_coach_id','')::uuid,
      away_coach_id = nullif(m->>'away_coach_id','')::uuid,
      attendance = nullif(m->>'attendance','')::int,
      referee_name = nullif(m->>'referee_name',''),
      status = coalesce(nullif(m->>'status','')::match_status, 'scheduled'),
      verification_status = coalesce(nullif(m->>'verification_status','')::verification_status, 'under_review'),
      notes = nullif(m->>'notes',''),
      photo_url = nullif(m->>'photo_url','')
    where id = v_id;

    -- Children are fully rebuilt on every save.
    delete from goals where match_id = v_id;
    delete from appearances where match_id = v_id;
    delete from substitutions where match_id = v_id;
    delete from match_officials where match_id = v_id;
    delete from shootout_kicks where match_id = v_id;
    delete from missed_penalties where match_id = v_id;
    delete from source_links where entity_type = 'match' and entity_id = v_id;
  end if;

  insert into goals (
    match_id, team_id, scorer_player_id, assist_player_id, minute,
    stoppage_minute, goal_type, is_penalty, is_own_goal, notes, created_by
  )
  select
    v_id, (g->>'team_id')::uuid, nullif(g->>'scorer_player_id','')::uuid,
    nullif(g->>'assist_player_id','')::uuid, nullif(g->>'minute','')::int,
    nullif(g->>'stoppage_minute','')::int, nullif(g->>'goal_type','')::goal_type,
    coalesce((g->>'is_penalty')::boolean, false),
    coalesce((g->>'is_own_goal')::boolean, false), nullif(g->>'notes',''), v_uid
  from jsonb_array_elements(coalesce(payload->'goals', '[]'::jsonb)) as g;

  insert into appearances (
    match_id, team_id, player_id, is_starter, is_captain, shirt_number, position,
    minute_in, minute_out, minutes_played, participated_minute_unknown,
    yellow_card_minute, second_yellow_minute, red_card_minute, notes, created_by
  )
  select
    v_id, (a->>'team_id')::uuid, (a->>'player_id')::uuid,
    coalesce((a->>'is_starter')::boolean, true),
    coalesce((a->>'is_captain')::boolean, false),
    nullif(a->>'shirt_number','')::int,
    nullif(a->>'position',''), nullif(a->>'minute_in','')::int,
    nullif(a->>'minute_out','')::int, nullif(a->>'minutes_played','')::int,
    coalesce((a->>'participated_minute_unknown')::boolean, false),
    nullif(a->>'yellow_card_minute','')::int, nullif(a->>'second_yellow_minute','')::int,
    nullif(a->>'red_card_minute','')::int, nullif(a->>'notes',''), v_uid
  from jsonb_array_elements(coalesce(payload->'appearances', '[]'::jsonb)) as a;

  insert into substitutions (
    match_id, team_id, minute, stoppage_minute, player_out_id, player_in_id,
    notes, created_by
  )
  select
    v_id, (s->>'team_id')::uuid, nullif(s->>'minute','')::int,
    nullif(s->>'stoppage_minute','')::int, nullif(s->>'player_out_id','')::uuid,
    nullif(s->>'player_in_id','')::uuid, nullif(s->>'notes',''), v_uid
  from jsonb_array_elements(coalesce(payload->'substitutions', '[]'::jsonb)) as s;

  insert into match_officials (match_id, referee_id, role, created_by)
  select v_id, (o->>'referee_id')::uuid, (o->>'role')::official_role, v_uid
  from jsonb_array_elements(coalesce(payload->'officials', '[]'::jsonb)) as o
  where nullif(o->>'referee_id','') is not null;

  insert into shootout_kicks (
    match_id, team_id, player_id, kick_order, scored, created_by
  )
  select
    v_id, (k->>'team_id')::uuid, nullif(k->>'player_id','')::uuid,
    (k->>'kick_order')::int, coalesce((k->>'scored')::boolean, false), v_uid
  from jsonb_array_elements(coalesce(payload->'shootout', '[]'::jsonb)) as k;

  insert into missed_penalties (
    match_id, team_id, player_id, minute, stoppage_minute, outcome, created_by
  )
  select
    v_id, (p->>'team_id')::uuid, nullif(p->>'player_id','')::uuid,
    nullif(p->>'minute','')::int, nullif(p->>'stoppage_minute','')::int,
    nullif(p->>'outcome','')::missed_penalty_outcome, v_uid
  from jsonb_array_elements(coalesce(payload->'missed_penalties', '[]'::jsonb)) as p;

  insert into source_links (
    source_id, entity_type, entity_id, snippet, page_or_timestamp, created_by
  )
  select
    (sl->>'source_id')::uuid, 'match', v_id, nullif(sl->>'snippet',''),
    nullif(sl->>'page_or_timestamp',''), v_uid
  from jsonb_array_elements(coalesce(payload->'source_links', '[]'::jsonb)) as sl;

  return v_id;
end;
$$;

-- >>> migrations/0015_fifa_rankings.sql
-- 0015_fifa_rankings.sql
-- Phase 5 of the ksa-team.com parity work.
--   * fifa_rankings: one row per national team per FIFA ranking release
--     (world rank, points, and optional Asian / Arab rank).
--   * countries.continent, so venue records can group by continent.

-- ---------------------------------------------------------------------------
-- Continents
-- ---------------------------------------------------------------------------
alter table countries
  add column if not exists continent text
  check (continent in ('asia', 'africa', 'europe', 'north_america', 'south_america', 'oceania'));

-- Geographic continent of the seeded countries (not the football
-- confederation — Australia stays in Oceania even though it plays in AFC).
update countries c
   set continent = v.continent
  from (values
    ('BH','asia'),('SA','asia'),('AE','asia'),('KW','asia'),('QA','asia'),
    ('OM','asia'),('YE','asia'),('IQ','asia'),('JO','asia'),('SY','asia'),
    ('LB','asia'),('PS','asia'),('IR','asia'),('JP','asia'),('KR','asia'),
    ('CN','asia'),('TH','asia'),('IN','asia'),('UZ','asia'),('ID','asia'),
    ('MY','asia'),
    ('EG','africa'),('LY','africa'),('TN','africa'),('DZ','africa'),
    ('MA','africa'),('SD','africa'),('NG','africa'),('GH','africa'),
    ('SN','africa'),('CM','africa'),
    ('FR','europe'),('DE','europe'),('ES','europe'),('GB','europe'),
    ('PT','europe'),('IT','europe'),
    ('BR','south_america'),('AR','south_america'),
    ('AU','oceania')
  ) as v(code, continent)
 where c.code = v.code
   and c.continent is null;

-- ---------------------------------------------------------------------------
-- FIFA rankings
-- ---------------------------------------------------------------------------
create table if not exists fifa_rankings (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams on delete cascade,
  ranking_date date not null,           -- the release date FIFA published
  world_rank int not null check (world_rank > 0),
  points numeric(8, 2),                 -- nullable — never guess
  confederation_rank int check (confederation_rank > 0), -- e.g. rank within AFC
  arab_rank int check (arab_rank > 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  unique (team_id, ranking_date)
);
create index if not exists fifa_rankings_team_date
  on fifa_rankings (team_id, ranking_date desc);

drop trigger if exists set_updated_at on fifa_rankings;
create trigger set_updated_at before update on fifa_rankings
  for each row execute function set_updated_at();

alter table fifa_rankings enable row level security;
drop policy if exists "authenticated read" on fifa_rankings;
create policy "authenticated read" on fifa_rankings for select
  using (auth.uid() is not null);
drop policy if exists "editor insert" on fifa_rankings;
create policy "editor insert" on fifa_rankings for insert
  with check (is_editor_or_admin());
drop policy if exists "editor update" on fifa_rankings;
create policy "editor update" on fifa_rankings for update
  using (is_editor_or_admin()) with check (is_editor_or_admin());
drop policy if exists "editor delete" on fifa_rankings;
create policy "editor delete" on fifa_rankings for delete
  using (is_editor_or_admin());

drop trigger if exists audit_fifa_rankings on fifa_rankings;
create trigger audit_fifa_rankings after insert or update or delete on fifa_rankings
  for each row execute function log_audit();

-- >>> migrations/0016_all_countries.sql
-- 0016_all_countries.sql
-- The seed (0007) only had ~40 countries, so most nationalities couldn't be
-- picked. This adds every ISO 3166-1 country/territory (249) plus Kosovo
-- and FIFA's four UK associations (England, Scotland, Wales, Northern
-- Ireland), each with Arabic + English name, flag and continent (UN M49
-- geographic region; null for Antarctic territories).
--
-- Existing rows are left exactly as they are (names you may have edited stay);
-- only a missing flag or continent is filled in.

-- Safe if 0015 hasn't been run yet.
alter table countries
  add column if not exists continent text
  check (continent in ('asia', 'africa', 'europe', 'north_america', 'south_america', 'oceania'));

insert into countries (code, name_ar, name_en, flag_emoji, continent)
values
  ('AD', 'أندورا', 'Andorra', '🇦🇩', 'europe'),
  ('AE', 'الإمارات', 'United Arab Emirates', '🇦🇪', 'asia'),
  ('AF', 'أفغانستان', 'Afghanistan', '🇦🇫', 'asia'),
  ('AG', 'أنتيغوا وباربودا', 'Antigua and Barbuda', '🇦🇬', 'north_america'),
  ('AI', 'أنغويلا', 'Anguilla', '🇦🇮', 'north_america'),
  ('AL', 'ألبانيا', 'Albania', '🇦🇱', 'europe'),
  ('AM', 'أرمينيا', 'Armenia', '🇦🇲', 'asia'),
  ('AO', 'أنغولا', 'Angola', '🇦🇴', 'africa'),
  ('AQ', 'أنتاركتيكا', 'Antarctica', '🇦🇶', null),
  ('AR', 'الأرجنتين', 'Argentina', '🇦🇷', 'south_america'),
  ('AS', 'ساموا الأمريكية', 'American Samoa', '🇦🇸', 'oceania'),
  ('AT', 'النمسا', 'Austria', '🇦🇹', 'europe'),
  ('AU', 'أستراليا', 'Australia', '🇦🇺', 'oceania'),
  ('AW', 'أروبا', 'Aruba', '🇦🇼', 'north_america'),
  ('AX', 'جزر أولاند', 'Åland Islands', '🇦🇽', 'europe'),
  ('AZ', 'أذربيجان', 'Azerbaijan', '🇦🇿', 'asia'),
  ('BA', 'البوسنة والهرسك', 'Bosnia and Herzegovina', '🇧🇦', 'europe'),
  ('BB', 'باربادوس', 'Barbados', '🇧🇧', 'north_america'),
  ('BD', 'بنغلاديش', 'Bangladesh', '🇧🇩', 'asia'),
  ('BE', 'بلجيكا', 'Belgium', '🇧🇪', 'europe'),
  ('BF', 'بوركينا فاسو', 'Burkina Faso', '🇧🇫', 'africa'),
  ('BG', 'بلغاريا', 'Bulgaria', '🇧🇬', 'europe'),
  ('BH', 'البحرين', 'Bahrain', '🇧🇭', 'asia'),
  ('BI', 'بوروندي', 'Burundi', '🇧🇮', 'africa'),
  ('BJ', 'بنين', 'Benin', '🇧🇯', 'africa'),
  ('BL', 'سان بارتيلمي', 'Saint Barthélemy', '🇧🇱', 'north_america'),
  ('BM', 'برمودا', 'Bermuda', '🇧🇲', 'north_america'),
  ('BN', 'بروناي', 'Brunei', '🇧🇳', 'asia'),
  ('BO', 'بوليفيا', 'Bolivia', '🇧🇴', 'south_america'),
  ('BQ', 'الجزر الكاريبية الهولندية', 'Caribbean Netherlands', '🇧🇶', 'north_america'),
  ('BR', 'البرازيل', 'Brazil', '🇧🇷', 'south_america'),
  ('BS', 'جزر البهاما', 'Bahamas', '🇧🇸', 'north_america'),
  ('BT', 'بوتان', 'Bhutan', '🇧🇹', 'asia'),
  ('BV', 'جزيرة بوفيه', 'Bouvet Island', '🇧🇻', null),
  ('BW', 'بوتسوانا', 'Botswana', '🇧🇼', 'africa'),
  ('BY', 'بيلاروسيا', 'Belarus', '🇧🇾', 'europe'),
  ('BZ', 'بليز', 'Belize', '🇧🇿', 'north_america'),
  ('CA', 'كندا', 'Canada', '🇨🇦', 'north_america'),
  ('CC', 'جزر كوكوس', 'Cocos (Keeling) Islands', '🇨🇨', 'oceania'),
  ('CD', 'الكونغو الديمقراطية', 'DR Congo', '🇨🇩', 'africa'),
  ('CF', 'جمهورية أفريقيا الوسطى', 'Central African Republic', '🇨🇫', 'africa'),
  ('CG', 'الكونغو', 'Congo', '🇨🇬', 'africa'),
  ('CH', 'سويسرا', 'Switzerland', '🇨🇭', 'europe'),
  ('CI', 'ساحل العاج', 'Côte d''Ivoire', '🇨🇮', 'africa'),
  ('CK', 'جزر كوك', 'Cook Islands', '🇨🇰', 'oceania'),
  ('CL', 'تشيلي', 'Chile', '🇨🇱', 'south_america'),
  ('CM', 'الكاميرون', 'Cameroon', '🇨🇲', 'africa'),
  ('CN', 'الصين', 'China', '🇨🇳', 'asia'),
  ('CO', 'كولومبيا', 'Colombia', '🇨🇴', 'south_america'),
  ('CR', 'كوستاريكا', 'Costa Rica', '🇨🇷', 'north_america'),
  ('CU', 'كوبا', 'Cuba', '🇨🇺', 'north_america'),
  ('CV', 'الرأس الأخضر', 'Cabo Verde', '🇨🇻', 'africa'),
  ('CW', 'كوراساو', 'Curaçao', '🇨🇼', 'north_america'),
  ('CX', 'جزيرة كريسماس', 'Christmas Island', '🇨🇽', 'oceania'),
  ('CY', 'قبرص', 'Cyprus', '🇨🇾', 'asia'),
  ('CZ', 'التشيك', 'Czechia', '🇨🇿', 'europe'),
  ('DE', 'ألمانيا', 'Germany', '🇩🇪', 'europe'),
  ('DJ', 'جيبوتي', 'Djibouti', '🇩🇯', 'africa'),
  ('DK', 'الدنمارك', 'Denmark', '🇩🇰', 'europe'),
  ('DM', 'دومينيكا', 'Dominica', '🇩🇲', 'north_america'),
  ('DO', 'جمهورية الدومينيكان', 'Dominican Republic', '🇩🇴', 'north_america'),
  ('DZ', 'الجزائر', 'Algeria', '🇩🇿', 'africa'),
  ('EC', 'الإكوادور', 'Ecuador', '🇪🇨', 'south_america'),
  ('EE', 'إستونيا', 'Estonia', '🇪🇪', 'europe'),
  ('EG', 'مصر', 'Egypt', '🇪🇬', 'africa'),
  ('EH', 'الصحراء الغربية', 'Western Sahara', '🇪🇭', 'africa'),
  ('ER', 'إريتريا', 'Eritrea', '🇪🇷', 'africa'),
  ('ES', 'إسبانيا', 'Spain', '🇪🇸', 'europe'),
  ('ET', 'إثيوبيا', 'Ethiopia', '🇪🇹', 'africa'),
  ('FI', 'فنلندا', 'Finland', '🇫🇮', 'europe'),
  ('FJ', 'فيجي', 'Fiji', '🇫🇯', 'oceania'),
  ('FK', 'جزر فوكلاند', 'Falkland Islands', '🇫🇰', 'south_america'),
  ('FM', 'ميكرونيزيا', 'Micronesia', '🇫🇲', 'oceania'),
  ('FO', 'جزر فارو', 'Faroe Islands', '🇫🇴', 'europe'),
  ('FR', 'فرنسا', 'France', '🇫🇷', 'europe'),
  ('GA', 'الغابون', 'Gabon', '🇬🇦', 'africa'),
  ('GB', 'بريطانيا', 'United Kingdom', '🇬🇧', 'europe'),
  ('GB-ENG', 'إنجلترا', 'England', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'europe'),
  ('GB-NIR', 'أيرلندا الشمالية', 'Northern Ireland', '🇬🇧', 'europe'),
  ('GB-SCT', 'اسكتلندا', 'Scotland', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', 'europe'),
  ('GB-WLS', 'ويلز', 'Wales', '🏴󠁧󠁢󠁷󠁬󠁳󠁿', 'europe'),
  ('GD', 'غرينادا', 'Grenada', '🇬🇩', 'north_america'),
  ('GE', 'جورجيا', 'Georgia', '🇬🇪', 'asia'),
  ('GF', 'غويانا الفرنسية', 'French Guiana', '🇬🇫', 'south_america'),
  ('GG', 'غيرنزي', 'Guernsey', '🇬🇬', 'europe'),
  ('GH', 'غانا', 'Ghana', '🇬🇭', 'africa'),
  ('GI', 'جبل طارق', 'Gibraltar', '🇬🇮', 'europe'),
  ('GL', 'غرينلاند', 'Greenland', '🇬🇱', 'north_america'),
  ('GM', 'غامبيا', 'Gambia', '🇬🇲', 'africa'),
  ('GN', 'غينيا', 'Guinea', '🇬🇳', 'africa'),
  ('GP', 'غوادلوب', 'Guadeloupe', '🇬🇵', 'north_america'),
  ('GQ', 'غينيا الاستوائية', 'Equatorial Guinea', '🇬🇶', 'africa'),
  ('GR', 'اليونان', 'Greece', '🇬🇷', 'europe'),
  ('GS', 'جورجيا الجنوبية وجزر ساندويتش الجنوبية', 'South Georgia and the South Sandwich Islands', '🇬🇸', null),
  ('GT', 'غواتيمالا', 'Guatemala', '🇬🇹', 'north_america'),
  ('GU', 'غوام', 'Guam', '🇬🇺', 'oceania'),
  ('GW', 'غينيا بيساو', 'Guinea-Bissau', '🇬🇼', 'africa'),
  ('GY', 'غيانا', 'Guyana', '🇬🇾', 'south_america'),
  ('HK', 'هونغ كونغ', 'Hong Kong', '🇭🇰', 'asia'),
  ('HM', 'جزيرة هيرد وجزر ماكدونالد', 'Heard Island and McDonald Islands', '🇭🇲', null),
  ('HN', 'هندوراس', 'Honduras', '🇭🇳', 'north_america'),
  ('HR', 'كرواتيا', 'Croatia', '🇭🇷', 'europe'),
  ('HT', 'هايتي', 'Haiti', '🇭🇹', 'north_america'),
  ('HU', 'المجر', 'Hungary', '🇭🇺', 'europe'),
  ('ID', 'إندونيسيا', 'Indonesia', '🇮🇩', 'asia'),
  ('IE', 'أيرلندا', 'Ireland', '🇮🇪', 'europe'),
  ('IL', 'إسرائيل', 'Israel', '🇮🇱', 'asia'),
  ('IM', 'جزيرة مان', 'Isle of Man', '🇮🇲', 'europe'),
  ('IN', 'الهند', 'India', '🇮🇳', 'asia'),
  ('IO', 'إقليم المحيط الهندي البريطاني', 'British Indian Ocean Territory', '🇮🇴', 'africa'),
  ('IQ', 'العراق', 'Iraq', '🇮🇶', 'asia'),
  ('IR', 'إيران', 'Iran', '🇮🇷', 'asia'),
  ('IS', 'آيسلندا', 'Iceland', '🇮🇸', 'europe'),
  ('IT', 'إيطاليا', 'Italy', '🇮🇹', 'europe'),
  ('JE', 'جيرسي', 'Jersey', '🇯🇪', 'europe'),
  ('JM', 'جامايكا', 'Jamaica', '🇯🇲', 'north_america'),
  ('JO', 'الأردن', 'Jordan', '🇯🇴', 'asia'),
  ('JP', 'اليابان', 'Japan', '🇯🇵', 'asia'),
  ('KE', 'كينيا', 'Kenya', '🇰🇪', 'africa'),
  ('KG', 'قيرغيزستان', 'Kyrgyzstan', '🇰🇬', 'asia'),
  ('KH', 'كمبوديا', 'Cambodia', '🇰🇭', 'asia'),
  ('KI', 'كيريباتي', 'Kiribati', '🇰🇮', 'oceania'),
  ('KM', 'جزر القمر', 'Comoros', '🇰🇲', 'africa'),
  ('KN', 'سانت كيتس ونيفيس', 'Saint Kitts and Nevis', '🇰🇳', 'north_america'),
  ('KP', 'كوريا الشمالية', 'North Korea', '🇰🇵', 'asia'),
  ('KR', 'كوريا الجنوبية', 'South Korea', '🇰🇷', 'asia'),
  ('KW', 'الكويت', 'Kuwait', '🇰🇼', 'asia'),
  ('KY', 'جزر كايمان', 'Cayman Islands', '🇰🇾', 'north_america'),
  ('KZ', 'كازاخستان', 'Kazakhstan', '🇰🇿', 'asia'),
  ('LA', 'لاوس', 'Laos', '🇱🇦', 'asia'),
  ('LB', 'لبنان', 'Lebanon', '🇱🇧', 'asia'),
  ('LC', 'سانت لوسيا', 'Saint Lucia', '🇱🇨', 'north_america'),
  ('LI', 'ليختنشتاين', 'Liechtenstein', '🇱🇮', 'europe'),
  ('LK', 'سريلانكا', 'Sri Lanka', '🇱🇰', 'asia'),
  ('LR', 'ليبيريا', 'Liberia', '🇱🇷', 'africa'),
  ('LS', 'ليسوتو', 'Lesotho', '🇱🇸', 'africa'),
  ('LT', 'ليتوانيا', 'Lithuania', '🇱🇹', 'europe'),
  ('LU', 'لوكسمبورغ', 'Luxembourg', '🇱🇺', 'europe'),
  ('LV', 'لاتفيا', 'Latvia', '🇱🇻', 'europe'),
  ('LY', 'ليبيا', 'Libya', '🇱🇾', 'africa'),
  ('MA', 'المغرب', 'Morocco', '🇲🇦', 'africa'),
  ('MC', 'موناكو', 'Monaco', '🇲🇨', 'europe'),
  ('MD', 'مولدوفا', 'Moldova', '🇲🇩', 'europe'),
  ('ME', 'الجبل الأسود', 'Montenegro', '🇲🇪', 'europe'),
  ('MF', 'سان مارتن', 'Saint Martin', '🇲🇫', 'north_america'),
  ('MG', 'مدغشقر', 'Madagascar', '🇲🇬', 'africa'),
  ('MH', 'جزر مارشال', 'Marshall Islands', '🇲🇭', 'oceania'),
  ('MK', 'مقدونيا الشمالية', 'North Macedonia', '🇲🇰', 'europe'),
  ('ML', 'مالي', 'Mali', '🇲🇱', 'africa'),
  ('MM', 'ميانمار', 'Myanmar', '🇲🇲', 'asia'),
  ('MN', 'منغوليا', 'Mongolia', '🇲🇳', 'asia'),
  ('MO', 'ماكاو', 'Macau', '🇲🇴', 'asia'),
  ('MP', 'جزر ماريانا الشمالية', 'Northern Mariana Islands', '🇲🇵', 'oceania'),
  ('MQ', 'مارتينيك', 'Martinique', '🇲🇶', 'north_america'),
  ('MR', 'موريتانيا', 'Mauritania', '🇲🇷', 'africa'),
  ('MS', 'مونتسرات', 'Montserrat', '🇲🇸', 'north_america'),
  ('MT', 'مالطا', 'Malta', '🇲🇹', 'europe'),
  ('MU', 'موريشيوس', 'Mauritius', '🇲🇺', 'africa'),
  ('MV', 'جزر المالديف', 'Maldives', '🇲🇻', 'asia'),
  ('MW', 'مالاوي', 'Malawi', '🇲🇼', 'africa'),
  ('MX', 'المكسيك', 'Mexico', '🇲🇽', 'north_america'),
  ('MY', 'ماليزيا', 'Malaysia', '🇲🇾', 'asia'),
  ('MZ', 'موزمبيق', 'Mozambique', '🇲🇿', 'africa'),
  ('NA', 'ناميبيا', 'Namibia', '🇳🇦', 'africa'),
  ('NC', 'كاليدونيا الجديدة', 'New Caledonia', '🇳🇨', 'oceania'),
  ('NE', 'النيجر', 'Niger', '🇳🇪', 'africa'),
  ('NF', 'جزيرة نورفولك', 'Norfolk Island', '🇳🇫', 'oceania'),
  ('NG', 'نيجيريا', 'Nigeria', '🇳🇬', 'africa'),
  ('NI', 'نيكاراغوا', 'Nicaragua', '🇳🇮', 'north_america'),
  ('NL', 'هولندا', 'Netherlands', '🇳🇱', 'europe'),
  ('NO', 'النرويج', 'Norway', '🇳🇴', 'europe'),
  ('NP', 'نيبال', 'Nepal', '🇳🇵', 'asia'),
  ('NR', 'ناورو', 'Nauru', '🇳🇷', 'oceania'),
  ('NU', 'نييوي', 'Niue', '🇳🇺', 'oceania'),
  ('NZ', 'نيوزيلندا', 'New Zealand', '🇳🇿', 'oceania'),
  ('OM', 'عُمان', 'Oman', '🇴🇲', 'asia'),
  ('PA', 'بنما', 'Panama', '🇵🇦', 'north_america'),
  ('PE', 'بيرو', 'Peru', '🇵🇪', 'south_america'),
  ('PF', 'بولينيزيا الفرنسية', 'French Polynesia', '🇵🇫', 'oceania'),
  ('PG', 'بابوا غينيا الجديدة', 'Papua New Guinea', '🇵🇬', 'oceania'),
  ('PH', 'الفلبين', 'Philippines', '🇵🇭', 'asia'),
  ('PK', 'باكستان', 'Pakistan', '🇵🇰', 'asia'),
  ('PL', 'بولندا', 'Poland', '🇵🇱', 'europe'),
  ('PM', 'سان بيير وميكلون', 'Saint Pierre and Miquelon', '🇵🇲', 'north_america'),
  ('PN', 'جزر بيتكيرن', 'Pitcairn Islands', '🇵🇳', 'oceania'),
  ('PR', 'بورتوريكو', 'Puerto Rico', '🇵🇷', 'north_america'),
  ('PS', 'فلسطين', 'Palestine', '🇵🇸', 'asia'),
  ('PT', 'البرتغال', 'Portugal', '🇵🇹', 'europe'),
  ('PW', 'بالاو', 'Palau', '🇵🇼', 'oceania'),
  ('PY', 'باراغواي', 'Paraguay', '🇵🇾', 'south_america'),
  ('QA', 'قطر', 'Qatar', '🇶🇦', 'asia'),
  ('RE', 'لا ريونيون', 'Réunion', '🇷🇪', 'africa'),
  ('RO', 'رومانيا', 'Romania', '🇷🇴', 'europe'),
  ('RS', 'صربيا', 'Serbia', '🇷🇸', 'europe'),
  ('RU', 'روسيا', 'Russia', '🇷🇺', 'europe'),
  ('RW', 'رواندا', 'Rwanda', '🇷🇼', 'africa'),
  ('SA', 'السعودية', 'Saudi Arabia', '🇸🇦', 'asia'),
  ('SB', 'جزر سليمان', 'Solomon Islands', '🇸🇧', 'oceania'),
  ('SC', 'سيشل', 'Seychelles', '🇸🇨', 'africa'),
  ('SD', 'السودان', 'Sudan', '🇸🇩', 'africa'),
  ('SE', 'السويد', 'Sweden', '🇸🇪', 'europe'),
  ('SG', 'سنغافورة', 'Singapore', '🇸🇬', 'asia'),
  ('SH', 'سانت هيلينا', 'Saint Helena', '🇸🇭', 'africa'),
  ('SI', 'سلوفينيا', 'Slovenia', '🇸🇮', 'europe'),
  ('SJ', 'سفالبارد ويان ماين', 'Svalbard and Jan Mayen', '🇸🇯', 'europe'),
  ('SK', 'سلوفاكيا', 'Slovakia', '🇸🇰', 'europe'),
  ('SL', 'سيراليون', 'Sierra Leone', '🇸🇱', 'africa'),
  ('SM', 'سان مارينو', 'San Marino', '🇸🇲', 'europe'),
  ('SN', 'السنغال', 'Senegal', '🇸🇳', 'africa'),
  ('SO', 'الصومال', 'Somalia', '🇸🇴', 'africa'),
  ('SR', 'سورينام', 'Suriname', '🇸🇷', 'south_america'),
  ('SS', 'جنوب السودان', 'South Sudan', '🇸🇸', 'africa'),
  ('ST', 'ساو تومي وبرينسيب', 'São Tomé and Príncipe', '🇸🇹', 'africa'),
  ('SV', 'السلفادور', 'El Salvador', '🇸🇻', 'north_america'),
  ('SX', 'سينت مارتن', 'Sint Maarten', '🇸🇽', 'north_america'),
  ('SY', 'سوريا', 'Syria', '🇸🇾', 'asia'),
  ('SZ', 'إسواتيني', 'Eswatini', '🇸🇿', 'africa'),
  ('TC', 'جزر تركس وكايكوس', 'Turks and Caicos Islands', '🇹🇨', 'north_america'),
  ('TD', 'تشاد', 'Chad', '🇹🇩', 'africa'),
  ('TF', 'الأقاليم الجنوبية الفرنسية', 'French Southern Territories', '🇹🇫', null),
  ('TG', 'توغو', 'Togo', '🇹🇬', 'africa'),
  ('TH', 'تايلاند', 'Thailand', '🇹🇭', 'asia'),
  ('TJ', 'طاجيكستان', 'Tajikistan', '🇹🇯', 'asia'),
  ('TK', 'توكيلاو', 'Tokelau', '🇹🇰', 'oceania'),
  ('TL', 'تيمور الشرقية', 'Timor-Leste', '🇹🇱', 'asia'),
  ('TM', 'تركمانستان', 'Turkmenistan', '🇹🇲', 'asia'),
  ('TN', 'تونس', 'Tunisia', '🇹🇳', 'africa'),
  ('TO', 'تونغا', 'Tonga', '🇹🇴', 'oceania'),
  ('TR', 'تركيا', 'Türkiye', '🇹🇷', 'asia'),
  ('TT', 'ترينيداد وتوباغو', 'Trinidad and Tobago', '🇹🇹', 'north_america'),
  ('TV', 'توفالو', 'Tuvalu', '🇹🇻', 'oceania'),
  ('TW', 'تايبيه الصينية', 'Chinese Taipei', '🇹🇼', 'asia'),
  ('TZ', 'تنزانيا', 'Tanzania', '🇹🇿', 'africa'),
  ('UA', 'أوكرانيا', 'Ukraine', '🇺🇦', 'europe'),
  ('UG', 'أوغندا', 'Uganda', '🇺🇬', 'africa'),
  ('UM', 'جزر الولايات المتحدة الصغيرة النائية', 'US Minor Outlying Islands', '🇺🇲', 'oceania'),
  ('US', 'الولايات المتحدة', 'United States', '🇺🇸', 'north_america'),
  ('UY', 'الأوروغواي', 'Uruguay', '🇺🇾', 'south_america'),
  ('UZ', 'أوزبكستان', 'Uzbekistan', '🇺🇿', 'asia'),
  ('VA', 'الفاتيكان', 'Vatican City', '🇻🇦', 'europe'),
  ('VC', 'سانت فينسنت والغرينادين', 'Saint Vincent and the Grenadines', '🇻🇨', 'north_america'),
  ('VE', 'فنزويلا', 'Venezuela', '🇻🇪', 'south_america'),
  ('VG', 'جزر العذراء البريطانية', 'British Virgin Islands', '🇻🇬', 'north_america'),
  ('VI', 'جزر العذراء الأمريكية', 'US Virgin Islands', '🇻🇮', 'north_america'),
  ('VN', 'فيتنام', 'Vietnam', '🇻🇳', 'asia'),
  ('VU', 'فانواتو', 'Vanuatu', '🇻🇺', 'oceania'),
  ('WF', 'واليس وفوتونا', 'Wallis and Futuna', '🇼🇫', 'oceania'),
  ('WS', 'ساموا', 'Samoa', '🇼🇸', 'oceania'),
  ('XK', 'كوسوفو', 'Kosovo', '🇽🇰', 'europe'),
  ('YE', 'اليمن', 'Yemen', '🇾🇪', 'asia'),
  ('YT', 'مايوت', 'Mayotte', '🇾🇹', 'africa'),
  ('ZA', 'جنوب أفريقيا', 'South Africa', '🇿🇦', 'africa'),
  ('ZM', 'زامبيا', 'Zambia', '🇿🇲', 'africa'),
  ('ZW', 'زيمبابوي', 'Zimbabwe', '🇿🇼', 'africa')
on conflict (code) do update
  set flag_emoji = coalesce(countries.flag_emoji, excluded.flag_emoji),
      continent  = coalesce(countries.continent, excluded.continent),
      name_en    = coalesce(countries.name_en, excluded.name_en);

-- >>> migrations/0017_events_and_decisions.sql
-- 0017_events_and_decisions.sql
-- Urgent phase of the admin's development brief (§34–36):
--   * golden / silver goals, goal period
--   * how a match was decided (decision_method), actual end minute,
--     score after regulation time
--   * cards as their own records (match_cards), independent of lineups,
--     plus documented team totals when names are unknown
--   * per-match, per-type data status (lineup status per team included)
--   * historical rules per competition season
--   * participation status on lineup rows
--   * save_match updates children by id instead of delete + recreate
--
-- Additive only: no table or column is dropped or renamed, no existing value
-- is overwritten. Existing lineup cards are COPIED into match_cards; the old
-- appearance columns are left as they are (no longer written by the form).
-- Runs as ONE transaction: it applies completely or not at all.
-- Undo: 0017_down.sql. New value lists use text + check, not enums, so they
-- can change later.

begin;

-- ---------------------------------------------------------------------------
-- Goals: decisive property (golden / silver) and period
-- ---------------------------------------------------------------------------
alter table goals
  add column if not exists decisive text
    check (decisive in ('golden', 'silver')),
  add column if not exists period text
    check (period in ('first_half', 'second_half', 'extra_time_1', 'extra_time_2'));

-- ---------------------------------------------------------------------------
-- Matches: decision method, end minute, score after regulation
-- ---------------------------------------------------------------------------
alter table matches
  add column if not exists decision_method text
    check (decision_method in (
      'regulation', 'extra_time', 'penalties', 'golden_goal', 'silver_goal',
      'away_goals', 'aggregate', 'replay', 'lots', 'administrative',
      'awarded', 'other', 'unknown')),
  add column if not exists ended_minute int check (ended_minute > 0),
  add column if not exists home_score_90 int check (home_score_90 >= 0),
  add column if not exists away_score_90 int check (away_score_90 >= 0);

-- Backfill only from what was already recorded; nothing is inferred.
update matches
   set decision_method = case decided_by
         when 'regulation' then 'regulation'
         when 'extra_time' then 'extra_time'
         when 'penalties'  then 'penalties'
         when 'walkover'   then 'awarded'
       end
 where decision_method is null
   and decided_by is not null;

-- ---------------------------------------------------------------------------
-- Appearances: participation status
-- ---------------------------------------------------------------------------
alter table appearances
  add column if not exists participation text
    check (participation in ('starter', 'substitute', 'played_role_unknown', 'squad_only'));

update appearances
   set participation = case when is_starter then 'starter' else 'substitute' end
 where participation is null;

-- ---------------------------------------------------------------------------
-- Cards
-- ---------------------------------------------------------------------------
create table if not exists match_cards (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  team_id uuid references teams,          -- nullable — side unknown
  player_id uuid references players,      -- null + coach_id null = unknown player
  coach_id uuid references coaches,
  card_type text not null
    check (card_type in ('yellow', 'second_yellow', 'red')),
  minute int check (minute >= 0),          -- nullable — never guess
  stoppage_minute int check (stoppage_minute >= 0),
  period text
    check (period in ('first_half', 'second_half', 'extra_time_1', 'extra_time_2', 'after_final_whistle')),
  person_role text not null default 'unknown'
    check (person_role in ('on_pitch', 'bench', 'substituted_off', 'coach', 'staff', 'unknown')),
  reason text,
  notes text,
  verification_status verification_status,
  migrated_from_appearance_id uuid,       -- set only for cards copied by 0017
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  constraint card_one_person check (player_id is null or coach_id is null)
);
create index if not exists match_cards_match on match_cards (match_id);
create index if not exists match_cards_player on match_cards (player_id);
create index if not exists match_cards_coach on match_cards (coach_id);

-- A documented team total when the carded players are not known.
create table if not exists match_card_totals (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  team_id uuid not null references teams,
  yellows int check (yellows >= 0),       -- nullable — unknown
  reds int check (reds >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  unique (match_id, team_id)
);

-- Copy every card recorded on a lineup row (idempotent).
-- Second-yellow sendoffs were stored as red = second yellow minute; they
-- become ONE 'second_yellow' card (which is itself the sending-off).
insert into match_cards (match_id, team_id, player_id, card_type, minute,
                         person_role, migrated_from_appearance_id, created_by)
select a.match_id, a.team_id, a.player_id, c.card_type, c.minute,
       'on_pitch', a.id, a.created_by
  from appearances a
  cross join lateral (values
    ('yellow', a.yellow_card_minute, a.yellow_card_minute is not null),
    ('second_yellow', a.second_yellow_minute, a.second_yellow_minute is not null),
    ('red', a.red_card_minute,
       a.red_card_minute is not null
       and (a.second_yellow_minute is null or a.red_card_minute <> a.second_yellow_minute))
  ) as c(card_type, minute, present)
 where c.present
   and a.deleted_at is null
   and not exists (
     select 1 from match_cards mc
      where mc.migrated_from_appearance_id = a.id
        and mc.card_type = c.card_type);

-- ---------------------------------------------------------------------------
-- Data status per match and type (lineup status per team lives here too)
-- ---------------------------------------------------------------------------
create table if not exists match_data_status (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  team_id uuid references teams,          -- set for per-team types (lineup)
  data_type text not null
    check (data_type in ('goals', 'cards', 'substitutions', 'lineup', 'referees',
                         'coaches', 'attendance', 'penalties', 'shootout')),
  status text not null
    check (status in (
      -- every type
      'complete', 'partial', 'unavailable', 'none_confirmed', 'under_review',
      -- lineup only
      'starters_only', 'some_names', 'bench_only')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);
create unique index if not exists match_data_status_unique
  on match_data_status (match_id, data_type,
                        coalesce(team_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ---------------------------------------------------------------------------
-- Historical rules per competition season
-- ---------------------------------------------------------------------------
create table if not exists competition_rules (
  id uuid primary key default gen_random_uuid(),
  competition_season_id uuid not null unique references competition_seasons on delete cascade,
  match_minutes int check (match_minutes > 0),
  extra_time_minutes int check (extra_time_minutes >= 0),
  golden_goal boolean,                    -- null = not documented
  silver_goal boolean,
  away_goals boolean,
  penalty_shootout boolean,
  replays boolean,
  points_win numeric(4, 1),
  points_draw numeric(4, 1),
  points_loss numeric(4, 1),
  substitutions_allowed int check (substitutions_allowed >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

-- A source can point at a single card (goals and substitutions already can).
alter type linkable_entity add value if not exists 'card';

-- ---------------------------------------------------------------------------
-- updated_at, RLS (authenticated read, editor/admin write), audit
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'match_cards', 'match_card_totals', 'match_data_status', 'competition_rules'
  ]
  loop
    execute format('drop trigger if exists set_updated_at on %I', t);
    execute format(
      'create trigger set_updated_at before update on %I
         for each row execute function set_updated_at()', t);
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "authenticated read" on %I', t);
    execute format(
      'create policy "authenticated read" on %I for select
         using (auth.uid() is not null)', t);
    execute format('drop policy if exists "editor insert" on %I', t);
    execute format(
      'create policy "editor insert" on %I for insert
         with check (is_editor_or_admin())', t);
    execute format('drop policy if exists "editor update" on %I', t);
    execute format(
      'create policy "editor update" on %I for update
         using (is_editor_or_admin()) with check (is_editor_or_admin())', t);
    execute format('drop policy if exists "editor delete" on %I', t);
    execute format(
      'create policy "editor delete" on %I for delete
         using (is_editor_or_admin())', t);
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format(
      'create trigger audit_%1$s after insert or update or delete on %1$s
         for each row execute function log_audit()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- v_player_stats: cards now come from match_cards (same columns as before)
-- ---------------------------------------------------------------------------
create or replace view v_player_stats
with (security_invoker = on) as
select
  a.player_id,
  a.team_id,
  m.season_id,
  count(*)                                             as appearances,
  count(*) filter (where a.is_starter)                as starts,
  count(*) filter (where not a.is_starter)            as sub_apps,
  sum(coalesce(a.minutes_played, 0))                  as minutes,
  coalesce(sum(c.yellows), 0)::bigint                 as yellows,
  coalesce(sum(c.reds), 0)::bigint                    as reds,
  coalesce(sum(g.goals), 0)                           as goals
from appearances a
join matches m on m.id = a.match_id and m.deleted_at is null
left join lateral (
  select count(*) as goals
  from goals g
  where g.match_id = a.match_id
    and g.scorer_player_id = a.player_id
    and g.is_own_goal = false
    and g.deleted_at is null
) g on true
left join lateral (
  -- A second yellow counts as a yellow AND a sending-off.
  select count(*) filter (where card_type in ('yellow', 'second_yellow')) as yellows,
         count(*) filter (where card_type in ('second_yellow', 'red'))    as reds
  from match_cards mc
  where mc.match_id = a.match_id and mc.player_id = a.player_id
) c on true
where a.deleted_at is null
group by a.player_id, a.team_id, m.season_id;

-- ---------------------------------------------------------------------------
-- save_match: children are matched by id (update / insert / delete the ones
-- no longer sent) instead of being deleted and recreated on every save, so
-- ids — and anything linked to them — survive. A child list that is absent
-- from the payload is left untouched (older clients keep working).
-- ---------------------------------------------------------------------------
create or replace function save_match(payload jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := nullif(payload->>'id', '')::uuid;
  m jsonb := payload->'match';
  v_uid uuid := auth.uid();
begin
  if v_id is null then
    insert into matches (
      season_id, competition_season_id, tie_id, stage, match_date, kickoff_time,
      home_team_id, away_team_id, home_score, away_score, home_score_ht,
      away_score_ht, home_pens, away_pens, decided_by, score_is_awarded,
      stadium_id, is_neutral_venue, home_coach_id, away_coach_id, attendance,
      referee_name, status, verification_status, notes, photo_url,
      decision_method, ended_minute, home_score_90, away_score_90, created_by
    )
    values (
      nullif(m->>'season_id','')::uuid,
      nullif(m->>'competition_season_id','')::uuid,
      nullif(m->>'tie_id','')::uuid,
      nullif(m->>'stage',''),
      (m->>'match_date')::date,
      nullif(m->>'kickoff_time','')::time,
      (m->>'home_team_id')::uuid,
      (m->>'away_team_id')::uuid,
      nullif(m->>'home_score','')::int,
      nullif(m->>'away_score','')::int,
      nullif(m->>'home_score_ht','')::int,
      nullif(m->>'away_score_ht','')::int,
      nullif(m->>'home_pens','')::int,
      nullif(m->>'away_pens','')::int,
      nullif(m->>'decided_by','')::decided_by,
      coalesce((m->>'score_is_awarded')::boolean, false),
      nullif(m->>'stadium_id','')::uuid,
      coalesce((m->>'is_neutral_venue')::boolean, false),
      nullif(m->>'home_coach_id','')::uuid,
      nullif(m->>'away_coach_id','')::uuid,
      nullif(m->>'attendance','')::int,
      nullif(m->>'referee_name',''),
      coalesce(nullif(m->>'status','')::match_status, 'scheduled'),
      coalesce(nullif(m->>'verification_status','')::verification_status, 'under_review'),
      nullif(m->>'notes',''),
      nullif(m->>'photo_url',''),
      nullif(m->>'decision_method',''),
      nullif(m->>'ended_minute','')::int,
      nullif(m->>'home_score_90','')::int,
      nullif(m->>'away_score_90','')::int,
      v_uid
    )
    returning id into v_id;
  else
    update matches set
      season_id = nullif(m->>'season_id','')::uuid,
      competition_season_id = nullif(m->>'competition_season_id','')::uuid,
      tie_id = nullif(m->>'tie_id','')::uuid,
      stage = nullif(m->>'stage',''),
      match_date = (m->>'match_date')::date,
      kickoff_time = nullif(m->>'kickoff_time','')::time,
      home_team_id = (m->>'home_team_id')::uuid,
      away_team_id = (m->>'away_team_id')::uuid,
      home_score = nullif(m->>'home_score','')::int,
      away_score = nullif(m->>'away_score','')::int,
      home_score_ht = nullif(m->>'home_score_ht','')::int,
      away_score_ht = nullif(m->>'away_score_ht','')::int,
      home_pens = nullif(m->>'home_pens','')::int,
      away_pens = nullif(m->>'away_pens','')::int,
      decided_by = nullif(m->>'decided_by','')::decided_by,
      score_is_awarded = coalesce((m->>'score_is_awarded')::boolean, false),
      stadium_id = nullif(m->>'stadium_id','')::uuid,
      is_neutral_venue = coalesce((m->>'is_neutral_venue')::boolean, false),
      home_coach_id = nullif(m->>'home_coach_id','')::uuid,
      away_coach_id = nullif(m->>'away_coach_id','')::uuid,
      attendance = nullif(m->>'attendance','')::int,
      referee_name = nullif(m->>'referee_name',''),
      status = coalesce(nullif(m->>'status','')::match_status, 'scheduled'),
      verification_status = coalesce(nullif(m->>'verification_status','')::verification_status, 'under_review'),
      notes = nullif(m->>'notes',''),
      photo_url = nullif(m->>'photo_url',''),
      -- New fields: only when the client sends them.
      decision_method = case when m ? 'decision_method'
                             then nullif(m->>'decision_method','') else decision_method end,
      ended_minute = case when m ? 'ended_minute'
                          then nullif(m->>'ended_minute','')::int else ended_minute end,
      home_score_90 = case when m ? 'home_score_90'
                           then nullif(m->>'home_score_90','')::int else home_score_90 end,
      away_score_90 = case when m ? 'away_score_90'
                           then nullif(m->>'away_score_90','')::int else away_score_90 end
    where id = v_id;

    -- Match-level source links are plain rows without children: rebuild.
    if payload ? 'source_links' then
      delete from source_links where entity_type = 'match' and entity_id = v_id;
    end if;
  end if;

  -- ---- goals ---------------------------------------------------------------
  if payload ? 'goals' then
    delete from goals
     where match_id = v_id
       and id not in (select (x->>'id')::uuid
                        from jsonb_array_elements(payload->'goals') x
                       where nullif(x->>'id','') is not null);
    insert into goals (
      id, match_id, team_id, scorer_player_id, assist_player_id, minute,
      stoppage_minute, goal_type, is_penalty, is_own_goal, decisive, period,
      notes, created_by
    )
    select
      coalesce(nullif(g->>'id','')::uuid, gen_random_uuid()), v_id,
      (g->>'team_id')::uuid, nullif(g->>'scorer_player_id','')::uuid,
      nullif(g->>'assist_player_id','')::uuid, nullif(g->>'minute','')::int,
      nullif(g->>'stoppage_minute','')::int, nullif(g->>'goal_type','')::goal_type,
      coalesce((g->>'is_penalty')::boolean, false),
      coalesce((g->>'is_own_goal')::boolean, false),
      nullif(g->>'decisive',''), nullif(g->>'period',''),
      nullif(g->>'notes',''), v_uid
    from jsonb_array_elements(payload->'goals') as g
    on conflict (id) do update set
      team_id = excluded.team_id,
      scorer_player_id = excluded.scorer_player_id,
      assist_player_id = excluded.assist_player_id,
      minute = excluded.minute,
      stoppage_minute = excluded.stoppage_minute,
      goal_type = excluded.goal_type,
      is_penalty = excluded.is_penalty,
      is_own_goal = excluded.is_own_goal,
      decisive = excluded.decisive,
      period = excluded.period,
      notes = excluded.notes,
      deleted_at = null
    where goals.match_id = v_id;
  end if;

  -- ---- appearances (lineup) --------------------------------------------------
  -- Card columns are no longer written here; cards live in match_cards.
  if payload ? 'appearances' then
    delete from appearances
     where match_id = v_id
       and id not in (select (x->>'id')::uuid
                        from jsonb_array_elements(payload->'appearances') x
                       where nullif(x->>'id','') is not null);
    insert into appearances (
      id, match_id, team_id, player_id, is_starter, is_captain, participation,
      shirt_number, position, minute_in, minute_out, minutes_played,
      participated_minute_unknown, notes, created_by
    )
    select
      coalesce(nullif(a->>'id','')::uuid, gen_random_uuid()), v_id,
      (a->>'team_id')::uuid, (a->>'player_id')::uuid,
      coalesce((a->>'is_starter')::boolean, true),
      coalesce((a->>'is_captain')::boolean, false),
      nullif(a->>'participation',''),
      nullif(a->>'shirt_number','')::int, nullif(a->>'position',''),
      nullif(a->>'minute_in','')::int, nullif(a->>'minute_out','')::int,
      nullif(a->>'minutes_played','')::int,
      coalesce((a->>'participated_minute_unknown')::boolean, false),
      nullif(a->>'notes',''), v_uid
    from jsonb_array_elements(payload->'appearances') as a
    on conflict (id) do update set
      team_id = excluded.team_id,
      player_id = excluded.player_id,
      is_starter = excluded.is_starter,
      is_captain = excluded.is_captain,
      participation = excluded.participation,
      shirt_number = excluded.shirt_number,
      position = excluded.position,
      minute_in = excluded.minute_in,
      minute_out = excluded.minute_out,
      minutes_played = excluded.minutes_played,
      participated_minute_unknown = excluded.participated_minute_unknown,
      notes = excluded.notes,
      deleted_at = null
    where appearances.match_id = v_id;
  end if;

  -- ---- substitutions -----------------------------------------------------------
  if payload ? 'substitutions' then
    delete from substitutions
     where match_id = v_id
       and id not in (select (x->>'id')::uuid
                        from jsonb_array_elements(payload->'substitutions') x
                       where nullif(x->>'id','') is not null);
    insert into substitutions (
      id, match_id, team_id, minute, stoppage_minute, player_out_id,
      player_in_id, notes, created_by
    )
    select
      coalesce(nullif(s->>'id','')::uuid, gen_random_uuid()), v_id,
      (s->>'team_id')::uuid, nullif(s->>'minute','')::int,
      nullif(s->>'stoppage_minute','')::int, nullif(s->>'player_out_id','')::uuid,
      nullif(s->>'player_in_id','')::uuid, nullif(s->>'notes',''), v_uid
    from jsonb_array_elements(payload->'substitutions') as s
    on conflict (id) do update set
      team_id = excluded.team_id,
      minute = excluded.minute,
      stoppage_minute = excluded.stoppage_minute,
      player_out_id = excluded.player_out_id,
      player_in_id = excluded.player_in_id,
      notes = excluded.notes,
      deleted_at = null
    where substitutions.match_id = v_id;
  end if;

  -- ---- cards -------------------------------------------------------------------
  if payload ? 'cards' then
    delete from match_cards
     where match_id = v_id
       and id not in (select (x->>'id')::uuid
                        from jsonb_array_elements(payload->'cards') x
                       where nullif(x->>'id','') is not null);
    insert into match_cards (
      id, match_id, team_id, player_id, coach_id, card_type, minute,
      stoppage_minute, period, person_role, reason, notes, created_by
    )
    select
      coalesce(nullif(c->>'id','')::uuid, gen_random_uuid()), v_id,
      nullif(c->>'team_id','')::uuid, nullif(c->>'player_id','')::uuid,
      nullif(c->>'coach_id','')::uuid, c->>'card_type',
      nullif(c->>'minute','')::int, nullif(c->>'stoppage_minute','')::int,
      nullif(c->>'period',''), coalesce(nullif(c->>'person_role',''), 'unknown'),
      nullif(c->>'reason',''), nullif(c->>'notes',''), v_uid
    from jsonb_array_elements(payload->'cards') as c
    on conflict (id) do update set
      team_id = excluded.team_id,
      player_id = excluded.player_id,
      coach_id = excluded.coach_id,
      card_type = excluded.card_type,
      minute = excluded.minute,
      stoppage_minute = excluded.stoppage_minute,
      period = excluded.period,
      person_role = excluded.person_role,
      reason = excluded.reason,
      notes = excluded.notes
    where match_cards.match_id = v_id;
  end if;

  if payload ? 'card_totals' then
    delete from match_card_totals where match_id = v_id;
    insert into match_card_totals (match_id, team_id, yellows, reds, notes, created_by)
    select v_id, (t->>'team_id')::uuid, nullif(t->>'yellows','')::int,
           nullif(t->>'reds','')::int, nullif(t->>'notes',''), v_uid
    from jsonb_array_elements(payload->'card_totals') as t
    where nullif(t->>'yellows','') is not null or nullif(t->>'reds','') is not null;
  end if;

  -- ---- officials, shootout, missed penalties, data status (no child links) ----
  if payload ? 'officials' then
    delete from match_officials where match_id = v_id;
    insert into match_officials (match_id, referee_id, role, created_by)
    select v_id, (o->>'referee_id')::uuid, (o->>'role')::official_role, v_uid
    from jsonb_array_elements(payload->'officials') as o
    where nullif(o->>'referee_id','') is not null;
  end if;

  if payload ? 'shootout' then
    delete from shootout_kicks where match_id = v_id;
    insert into shootout_kicks (match_id, team_id, player_id, kick_order, scored, created_by)
    select v_id, (k->>'team_id')::uuid, nullif(k->>'player_id','')::uuid,
           (k->>'kick_order')::int, coalesce((k->>'scored')::boolean, false), v_uid
    from jsonb_array_elements(payload->'shootout') as k;
  end if;

  if payload ? 'missed_penalties' then
    delete from missed_penalties where match_id = v_id;
    insert into missed_penalties (match_id, team_id, player_id, minute, stoppage_minute, outcome, created_by)
    select v_id, (p->>'team_id')::uuid, nullif(p->>'player_id','')::uuid,
           nullif(p->>'minute','')::int, nullif(p->>'stoppage_minute','')::int,
           nullif(p->>'outcome','')::missed_penalty_outcome, v_uid
    from jsonb_array_elements(payload->'missed_penalties') as p;
  end if;

  if payload ? 'data_status' then
    delete from match_data_status where match_id = v_id;
    insert into match_data_status (match_id, team_id, data_type, status, notes, created_by)
    select v_id, nullif(d->>'team_id','')::uuid, d->>'data_type', d->>'status',
           nullif(d->>'notes',''), v_uid
    from jsonb_array_elements(payload->'data_status') as d
    where nullif(d->>'status','') is not null;
  end if;

  if payload ? 'source_links' then
    insert into source_links (
      source_id, entity_type, entity_id, snippet, page_or_timestamp, created_by
    )
    select
      (sl->>'source_id')::uuid, 'match', v_id, nullif(sl->>'snippet',''),
      nullif(sl->>'page_or_timestamp',''), v_uid
    from jsonb_array_elements(payload->'source_links') as sl;
  end if;

  return v_id;
end;
$$;

commit;

-- >>> migrations/0018_entity_profiles.sql
-- 0018_entity_profiles.sql
-- Admin brief Phase 2 (§2–§8): extra profile fields for players, coaches,
-- referees, stadiums, competitions and standings, plus individual awards and
-- stadium capacity history. Additive only: new nullable columns / empty
-- arrays and two new tables. Nothing existing is changed or removed.
-- Undo: supabase/0018_down.sql
begin;

-- ---------------------------------------------------------------------------
-- Players (§2 personal data)
-- ---------------------------------------------------------------------------
alter table players
  add column if not exists birth_place text,
  add column if not exists death_date date,               -- nullable — never guess
  add column if not exists alt_names text[] not null default '{}',   -- other spellings
  add column if not exists other_positions text[] not null default '{}',
  add column if not exists career_status text
    check (career_status in ('active', 'retired'));      -- null = not documented

-- ---------------------------------------------------------------------------
-- Coaches (§3): personal data + link to the same person's player page
-- ---------------------------------------------------------------------------
alter table coaches
  add column if not exists birth_place text,
  add column if not exists death_date date,
  add column if not exists alt_names text[] not null default '{}',
  add column if not exists player_id uuid references players;
create index if not exists coaches_player on coaches (player_id);

-- ---------------------------------------------------------------------------
-- Referees (§7): career span and international status
-- ---------------------------------------------------------------------------
alter table referees
  add column if not exists birth_place text,
  add column if not exists alt_names text[] not null default '{}',
  add column if not exists career_start_year int,
  add column if not exists career_end_year int,
  add column if not exists international_from int,     -- FIFA badge years
  add column if not exists international_to int;

-- ---------------------------------------------------------------------------
-- Stadiums (§6)
-- ---------------------------------------------------------------------------
alter table stadiums
  add column if not exists former_names text[] not null default '{}',
  add column if not exists photo_url text,
  add column if not exists status text
    check (status in ('active', 'renovation', 'closed', 'demolished')),
  add column if not exists closed_year int,
  add column if not exists latitude numeric(9, 6),
  add column if not exists longitude numeric(9, 6);

create table if not exists stadium_capacities (
  id uuid primary key default gen_random_uuid(),
  stadium_id uuid not null references stadiums on delete cascade,
  from_year int,
  capacity int not null check (capacity > 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);
create index if not exists stadium_capacities_stadium on stadium_capacities (stadium_id);

-- ---------------------------------------------------------------------------
-- Competitions (§8) and league tiers (§4 "درجات الدوري")
-- ---------------------------------------------------------------------------
alter table competitions
  add column if not exists former_names text[] not null default '{}',
  add column if not exists founded_year int,
  add column if not exists tier int check (tier > 0);    -- 1 = top division

-- Promotion / relegation per season (§4, §8)
alter table standings
  add column if not exists movement text
    check (movement in ('promoted', 'relegated', 'playoff'));

-- ---------------------------------------------------------------------------
-- Individual awards (§2 "الجوائز الفردية") — for a player, coach or referee
-- ---------------------------------------------------------------------------
create table if not exists individual_awards (
  id uuid primary key default gen_random_uuid(),
  player_id uuid references players on delete cascade,
  coach_id uuid references coaches on delete cascade,
  referee_id uuid references referees on delete cascade,
  title text not null,                       -- e.g. "أفضل لاعب في الدوري"
  competition_id uuid references competitions,
  season_id uuid references seasons,
  year int,
  awarded_by text,                           -- e.g. "الاتحاد البحريني لكرة القدم"
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  constraint award_one_person check (num_nonnulls(player_id, coach_id, referee_id) = 1)
);
create index if not exists individual_awards_player on individual_awards (player_id);
create index if not exists individual_awards_coach on individual_awards (coach_id);
create index if not exists individual_awards_referee on individual_awards (referee_id);

-- ---------------------------------------------------------------------------
-- updated_at, RLS (authenticated read, editor/admin write), audit
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['stadium_capacities', 'individual_awards']
  loop
    execute format('drop trigger if exists set_updated_at on %I', t);
    execute format(
      'create trigger set_updated_at before update on %I
         for each row execute function set_updated_at()', t);
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "authenticated read" on %I', t);
    execute format(
      'create policy "authenticated read" on %I for select
         using (auth.uid() is not null)', t);
    execute format('drop policy if exists "editor insert" on %I', t);
    execute format(
      'create policy "editor insert" on %I for insert
         with check (is_editor_or_admin())', t);
    execute format('drop policy if exists "editor update" on %I', t);
    execute format(
      'create policy "editor update" on %I for update
         using (is_editor_or_admin()) with check (is_editor_or_admin())', t);
    execute format('drop policy if exists "editor delete" on %I', t);
    execute format(
      'create policy "editor delete" on %I for delete
         using (is_editor_or_admin())', t);
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format(
      'create trigger audit_%1$s after insert or update or delete on %1$s
         for each row execute function log_audit()', t);
  end loop;
end $$;

commit;

-- >>> migrations/0019_rivalries_families_lineage.sql
-- 0019_rivalries_families_lineage.sql
-- Admin brief §14, §18, §21. Everything here is entered by the admin from
-- documented sources — nothing is inferred (no automatic derbies from match
-- counts, no family links from similar names, no automatic merging of clubs).
-- Additive only. Undo: supabase/0019_down.sql
begin;

-- ---------------------------------------------------------------------------
-- §14 Derbies and historic rivalries
-- ---------------------------------------------------------------------------
create table if not exists rivalries (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,                 -- e.g. "ديربي المحرق والرفاع"
  team_a_id uuid not null references teams,
  team_b_id uuid not null references teams,
  description text,                      -- definition and history of the rivalry
  key_events text,                       -- historical events tied to it
  sort_order int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  constraint rivalry_teams_differ check (team_a_id <> team_b_id)
);
create unique index if not exists rivalries_pair
  on rivalries (least(team_a_id, team_b_id), greatest(team_a_id, team_b_id));

-- ---------------------------------------------------------------------------
-- §18 Football families
-- ---------------------------------------------------------------------------
create table if not exists families (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,                 -- e.g. "عائلة ..."
  description text,
  source text,                           -- where the relationship is documented
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

create table if not exists family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families on delete cascade,
  player_id uuid references players on delete cascade,
  coach_id uuid references coaches on delete cascade,
  referee_id uuid references referees on delete cascade,
  relation text,                         -- e.g. "الأب", "الابن", "الأخ", "ابن العم"
  generation int,                        -- 1 = eldest generation, for ordering
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  constraint family_member_one_person check (num_nonnulls(player_id, coach_id, referee_id) = 1)
);
create index if not exists family_members_family on family_members (family_id);

-- ---------------------------------------------------------------------------
-- §21 Historical clubs: status and lineage between clubs
-- ---------------------------------------------------------------------------
alter table teams
  add column if not exists status text
    check (status in ('active', 'merged', 'dissolved', 'inactive')),  -- null = not documented
  add column if not exists dissolved_year int,
  add column if not exists revived_year int;

create table if not exists team_lineage (
  id uuid primary key default gen_random_uuid(),
  predecessor_id uuid not null references teams,
  successor_id uuid not null references teams,
  kind text not null check (kind in ('merger', 'renamed', 'split', 'revival', 'other')),
  year int,
  -- Records of the two clubs are combined only when the admin says so.
  combine_records boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  constraint lineage_differs check (predecessor_id <> successor_id)
);
create index if not exists team_lineage_pred on team_lineage (predecessor_id);
create index if not exists team_lineage_succ on team_lineage (successor_id);

-- ---------------------------------------------------------------------------
-- updated_at, RLS (authenticated read, editor/admin write), audit
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['rivalries', 'families', 'family_members', 'team_lineage']
  loop
    execute format('drop trigger if exists set_updated_at on %I', t);
    execute format(
      'create trigger set_updated_at before update on %I
         for each row execute function set_updated_at()', t);
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "authenticated read" on %I', t);
    execute format(
      'create policy "authenticated read" on %I for select
         using (auth.uid() is not null)', t);
    execute format('drop policy if exists "editor insert" on %I', t);
    execute format(
      'create policy "editor insert" on %I for insert
         with check (is_editor_or_admin())', t);
    execute format('drop policy if exists "editor update" on %I', t);
    execute format(
      'create policy "editor update" on %I for update
         using (is_editor_or_admin()) with check (is_editor_or_admin())', t);
    execute format('drop policy if exists "editor delete" on %I', t);
    execute format(
      'create policy "editor delete" on %I for delete
         using (is_editor_or_admin())', t);
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format(
      'create trigger audit_%1$s after insert or update or delete on %1$s
         for each row execute function log_audit()', t);
  end loop;
end $$;

commit;

-- >>> migrations/0020_sources_media_claims.sql
-- 0020_sources_media_claims.sql
-- Admin brief §20, §25, §27. Additive: per-link verification, conflicting
-- accounts with an accepted version, a photo / press archive, a 'conflicting'
-- data status, and safe merging of duplicate people.
-- Undo: supabase/0020_down.sql
begin;

-- ---------------------------------------------------------------------------
-- §25 Sources: verification per link and a document image
-- ---------------------------------------------------------------------------
alter table source_links
  add column if not exists verification text
    check (verification in ('confirmed', 'incomplete', 'under_review', 'conflicting', 'unavailable')),
  add column if not exists image_path text;   -- scan / photo of the document

-- Media items can carry sources too.
alter type linkable_entity add value if not exists 'media';
alter type linkable_entity add value if not exists 'referee';

-- A data type can be marked as conflicting between sources.
alter table match_data_status drop constraint if exists match_data_status_status_check;
alter table match_data_status add constraint match_data_status_status_check
  check (status in ('complete', 'partial', 'unavailable', 'none_confirmed', 'under_review',
                    'conflicting', 'starters_only', 'some_names', 'bench_only'));

-- ---------------------------------------------------------------------------
-- §25 Conflicting accounts: each version kept, one accepted with a reason
-- ---------------------------------------------------------------------------
create table if not exists data_claims (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,                -- 'match', 'goal', 'card', 'player', …
  entity_id uuid not null,
  field text not null,                      -- e.g. 'النتيجة', 'الهداف', 'تاريخ الميلاد'
  claim text not null,                      -- the version as the source gives it
  source_id uuid references sources on delete set null,
  is_accepted boolean not null default false,
  acceptance_reason text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);
create index if not exists data_claims_entity on data_claims (entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- §20 Photo and press archive
-- ---------------------------------------------------------------------------
create table if not exists media_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in (
    'match_photo', 'player_photo', 'team_photo', 'person_photo', 'stadium_photo',
    'trophy_photo', 'clipping', 'cover', 'document', 'programme', 'ticket',
    'logo', 'kit', 'other')),
  title text not null,
  description text,
  file_path text,                           -- storage path or external URL
  taken_date date,                          -- date of the event / photo, if known
  published_date date,
  source_id uuid references sources on delete set null,
  source_text text,                         -- photographer / newspaper when no source row
  rights text not null default 'unknown'
    check (rights in ('owned', 'permitted', 'public_domain', 'unknown', 'not_permitted')),
  rights_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

create table if not exists media_links (
  id uuid primary key default gen_random_uuid(),
  media_id uuid not null references media_items on delete cascade,
  entity_type text not null check (entity_type in (
    'match', 'team', 'player', 'coach', 'referee', 'stadium', 'competition',
    'competition_season', 'season')),
  entity_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  unique (media_id, entity_type, entity_id)
);
create index if not exists media_links_entity on media_links (entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- updated_at, RLS (authenticated read, editor/admin write), audit
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['data_claims', 'media_items', 'media_links']
  loop
    execute format('drop trigger if exists set_updated_at on %I', t);
    execute format(
      'create trigger set_updated_at before update on %I
         for each row execute function set_updated_at()', t);
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "authenticated read" on %I', t);
    execute format(
      'create policy "authenticated read" on %I for select
         using (auth.uid() is not null)', t);
    execute format('drop policy if exists "editor insert" on %I', t);
    execute format(
      'create policy "editor insert" on %I for insert
         with check (is_editor_or_admin())', t);
    execute format('drop policy if exists "editor update" on %I', t);
    execute format(
      'create policy "editor update" on %I for update
         using (is_editor_or_admin()) with check (is_editor_or_admin())', t);
    execute format('drop policy if exists "editor delete" on %I', t);
    execute format(
      'create policy "editor delete" on %I for delete
         using (is_editor_or_admin())', t);
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format(
      'create trigger audit_%1$s after insert or update or delete on %1$s
         for each row execute function log_audit()', t);
  end loop;
end $$;

-- Items whose rights are not cleared are visible to editors only (§20:
-- "عدم نشر مواد غير مصرح باستخدامها").
drop policy if exists "authenticated read" on media_items;
create policy "authenticated read" on media_items for select
  using (auth.uid() is not null and (rights in ('owned', 'permitted', 'public_domain') or is_editor_or_admin()));

-- ---------------------------------------------------------------------------
-- §27 Safe merge of a duplicate player into the one kept.
-- Admin only. Every reference moves to the kept player; where both appear in
-- the same match lineup the kept player's row stays. The merged player's
-- names are kept as alternative names. Fully audited (row triggers).
-- ---------------------------------------------------------------------------
create or replace function merge_players(keep_id uuid, drop_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  dropped players%rowtype;
begin
  if current_user_role() is distinct from 'admin' then
    raise exception 'admin only';
  end if;
  if keep_id = drop_id then
    raise exception 'cannot merge a player into itself';
  end if;
  select * into dropped from players where id = drop_id;
  if not found then raise exception 'player to merge not found'; end if;
  perform 1 from players where id = keep_id;
  if not found then raise exception 'player to keep not found'; end if;

  -- Lineups: drop the duplicate's row where both are in the same match.
  delete from appearances a
   where a.player_id = drop_id
     and exists (select 1 from appearances b where b.match_id = a.match_id and b.player_id = keep_id);
  update appearances set player_id = keep_id where player_id = drop_id;

  update goals set scorer_player_id = keep_id where scorer_player_id = drop_id;
  update goals set assist_player_id = keep_id where assist_player_id = drop_id;
  update substitutions set player_in_id = keep_id where player_in_id = drop_id;
  update substitutions set player_out_id = keep_id where player_out_id = drop_id;
  update match_cards set player_id = keep_id where player_id = drop_id;
  update missed_penalties set player_id = keep_id where player_id = drop_id;
  update shootout_kicks set player_id = keep_id where player_id = drop_id;
  update player_team_affiliations set player_id = keep_id where player_id = drop_id;
  update individual_awards set player_id = keep_id where player_id = drop_id;
  update family_members set player_id = keep_id where player_id = drop_id;
  update coaches set player_id = keep_id where player_id = drop_id;
  update competition_seasons set top_scorer_player_id = keep_id where top_scorer_player_id = drop_id;
  update source_links set entity_id = keep_id where entity_type = 'player' and entity_id = drop_id;
  update media_links set entity_id = keep_id
   where entity_type = 'player' and entity_id = drop_id
     and not exists (select 1 from media_links x where x.media_id = media_links.media_id and x.entity_type = 'player' and x.entity_id = keep_id);
  delete from media_links where entity_type = 'player' and entity_id = drop_id;
  update data_claims set entity_id = keep_id where entity_type = 'player' and entity_id = drop_id;

  -- Keep the duplicate's spellings as alternative names.
  update players
     set alt_names = (
       select array_agg(distinct n) from unnest(
         players.alt_names || dropped.alt_names || array[dropped.name_ar]
       ) n where n is not null and n <> players.name_ar)
   where id = keep_id;

  delete from players where id = drop_id;
end $$;

commit;

-- >>> migrations/0021_merge_coaches_referees.sql
-- 0021_merge_coaches_referees.sql
-- Admin brief §27: safe merging of duplicate coaches and referees, matching
-- merge_players() from 0020. Admin-only. Also puts the coaches table under the
-- change history (players and referees already are), so a merged or edited
-- coach record can be seen and restored. No data changes.
-- Undo: supabase/0021_down.sql
begin;

drop trigger if exists audit_coaches on coaches;
create trigger audit_coaches after insert or update or delete on coaches
  for each row execute function log_audit();

create or replace function merge_coaches(keep_id uuid, drop_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  dropped coaches%rowtype;
begin
  if current_user_role() is distinct from 'admin' then
    raise exception 'admin only';
  end if;
  if keep_id = drop_id then
    raise exception 'cannot merge a coach into itself';
  end if;
  select * into dropped from coaches where id = drop_id;
  if not found then raise exception 'coach to merge not found'; end if;
  perform 1 from coaches where id = keep_id;
  if not found then raise exception 'coach to keep not found'; end if;

  update matches set home_coach_id = keep_id where home_coach_id = drop_id;
  update matches set away_coach_id = keep_id where away_coach_id = drop_id;
  update coaching_stints set coach_id = keep_id where coach_id = drop_id;
  update match_cards set coach_id = keep_id where coach_id = drop_id;
  update individual_awards set coach_id = keep_id where coach_id = drop_id;
  update family_members set coach_id = keep_id where coach_id = drop_id;
  update source_links set entity_id = keep_id where entity_type = 'coach' and entity_id = drop_id;
  update media_links set entity_id = keep_id
   where entity_type = 'coach' and entity_id = drop_id
     and not exists (select 1 from media_links x where x.media_id = media_links.media_id and x.entity_type = 'coach' and x.entity_id = keep_id);
  delete from media_links where entity_type = 'coach' and entity_id = drop_id;
  update data_claims set entity_id = keep_id where entity_type = 'coach' and entity_id = drop_id;

  -- Keep the duplicate's spellings, and its playing-career link if the kept
  -- record has none.
  update coaches
     set alt_names = coalesce((
           select array_agg(distinct n) from unnest(
             coaches.alt_names || dropped.alt_names || array[dropped.name_ar]
           ) n where n is not null and n <> coaches.name_ar), '{}'),
         player_id = coalesce(coaches.player_id, dropped.player_id)
   where id = keep_id;

  delete from coaches where id = drop_id;
end $$;

create or replace function merge_referees(keep_id uuid, drop_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  dropped referees%rowtype;
begin
  if current_user_role() is distinct from 'admin' then
    raise exception 'admin only';
  end if;
  if keep_id = drop_id then
    raise exception 'cannot merge a referee into itself';
  end if;
  select * into dropped from referees where id = drop_id;
  if not found then raise exception 'referee to merge not found'; end if;
  perform 1 from referees where id = keep_id;
  if not found then raise exception 'referee to keep not found'; end if;

  update match_officials set referee_id = keep_id where referee_id = drop_id;
  update individual_awards set referee_id = keep_id where referee_id = drop_id;
  update family_members set referee_id = keep_id where referee_id = drop_id;
  update source_links set entity_id = keep_id where entity_type = 'referee' and entity_id = drop_id;
  update media_links set entity_id = keep_id
   where entity_type = 'referee' and entity_id = drop_id
     and not exists (select 1 from media_links x where x.media_id = media_links.media_id and x.entity_type = 'referee' and x.entity_id = keep_id);
  delete from media_links where entity_type = 'referee' and entity_id = drop_id;
  update data_claims set entity_id = keep_id where entity_type = 'referee' and entity_id = drop_id;

  update referees
     set alt_names = coalesce((
           select array_agg(distinct n) from unnest(
             referees.alt_names || dropped.alt_names || array[dropped.name_ar]
           ) n where n is not null and n <> referees.name_ar), '{}')
   where id = keep_id;

  delete from referees where id = drop_id;
end $$;

commit;

-- >>> migrations/0022_wider_change_history.sql
-- 0022_wider_change_history.sql
-- Admin brief §27 / §31: put the remaining archive tables under the change
-- history, so edits to goals, lineups, officials, competitions, stadiums,
-- sources and the rest leave a trace. save_match() re-writes every event row
-- on each save, so log_audit() now skips updates that change nothing but
-- updated_at (for every audited table) — only real changes are recorded. profiles stay out (the history is readable
-- by every signed-in user; profiles are private), as do autosave drafts.
-- No data changes. Undo: supabase/0022_down.sql
begin;

create or replace function log_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and (to_jsonb(old) - 'updated_at') = (to_jsonb(new) - 'updated_at') then
    return new;
  end if;
  insert into audit_log (table_name, row_id, action, old_data, new_data, changed_by)
  values (
    tg_table_name,
    case when tg_op = 'DELETE' then old.id else new.id end,
    tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end,
    auth.uid()
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'goals', 'appearances', 'substitutions', 'match_officials',
    'missed_penalties', 'shootout_kicks', 'source_links', 'sources',
    'stadiums', 'competitions', 'competition_seasons', 'seasons', 'standings',
    'coaching_stints', 'player_team_affiliations', 'team_name_history',
    'ties', 'countries'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists audit_%1$s on %1$I', t);
      execute format(
        'create trigger audit_%1$s after insert or update or delete on %1$I
           for each row execute function log_audit()', t);
    end if;
  end loop;
end $$;

commit;

-- >>> migrations/0023_match_incidents.sql
-- 0023_match_incidents.sql
-- Admin brief §35.1: injuries and other match events can be recorded without
-- a lineup. One table for incidents that are not goals, cards or
-- substitutions: injuries, interruptions (floodlights, weather…), crowd
-- incidents and anything else worth recording. Removal is a soft delete, like
-- goals and substitutions. Also updates merge_players() to move a merged
-- player's incidents, and fixes it failing for two records with the same
-- name and no alternative spellings. No existing data changes.
-- Undo: supabase/0023_down.sql
begin;

create table if not exists match_incidents (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  kind text not null
    check (kind in ('injury', 'interruption', 'crowd', 'other')),
  team_id uuid references teams on delete set null,
  player_id uuid references players on delete set null,
  minute int check (minute >= 0),
  stoppage_minute int check (stoppage_minute >= 0),
  left_pitch boolean,                       -- injuries: null = not documented
  description text,
  source_id uuid references sources on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);
create index if not exists match_incidents_match on match_incidents (match_id);
create index if not exists match_incidents_player on match_incidents (player_id);

drop trigger if exists set_updated_at on match_incidents;
create trigger set_updated_at before update on match_incidents
  for each row execute function set_updated_at();
alter table match_incidents enable row level security;
drop policy if exists "authenticated read" on match_incidents;
create policy "authenticated read" on match_incidents for select
  using (auth.uid() is not null);
drop policy if exists "editor insert" on match_incidents;
create policy "editor insert" on match_incidents for insert
  with check (is_editor_or_admin());
drop policy if exists "editor update" on match_incidents;
create policy "editor update" on match_incidents for update
  using (is_editor_or_admin()) with check (is_editor_or_admin());
drop policy if exists "editor delete" on match_incidents;
create policy "editor delete" on match_incidents for delete
  using (is_editor_or_admin());
drop trigger if exists audit_match_incidents on match_incidents;
create trigger audit_match_incidents after insert or update or delete on match_incidents
  for each row execute function log_audit();

-- Merging duplicate players must carry their incidents too (0020's version
-- would leave them without a player). Also fixes 0020's merge failing when
-- both records have the same name and no alternative spellings.
create or replace function merge_players(keep_id uuid, drop_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  dropped players%rowtype;
begin
  if current_user_role() is distinct from 'admin' then
    raise exception 'admin only';
  end if;
  if keep_id = drop_id then
    raise exception 'cannot merge a player into itself';
  end if;
  select * into dropped from players where id = drop_id;
  if not found then raise exception 'player to merge not found'; end if;
  perform 1 from players where id = keep_id;
  if not found then raise exception 'player to keep not found'; end if;

  -- Lineups: drop the duplicate's row where both are in the same match.
  delete from appearances a
   where a.player_id = drop_id
     and exists (select 1 from appearances b where b.match_id = a.match_id and b.player_id = keep_id);
  update appearances set player_id = keep_id where player_id = drop_id;

  update goals set scorer_player_id = keep_id where scorer_player_id = drop_id;
  update goals set assist_player_id = keep_id where assist_player_id = drop_id;
  update substitutions set player_in_id = keep_id where player_in_id = drop_id;
  update substitutions set player_out_id = keep_id where player_out_id = drop_id;
  update match_cards set player_id = keep_id where player_id = drop_id;
  update missed_penalties set player_id = keep_id where player_id = drop_id;
  update shootout_kicks set player_id = keep_id where player_id = drop_id;
  update match_incidents set player_id = keep_id where player_id = drop_id;
  update player_team_affiliations set player_id = keep_id where player_id = drop_id;
  update individual_awards set player_id = keep_id where player_id = drop_id;
  update family_members set player_id = keep_id where player_id = drop_id;
  update coaches set player_id = keep_id where player_id = drop_id;
  update competition_seasons set top_scorer_player_id = keep_id where top_scorer_player_id = drop_id;
  update source_links set entity_id = keep_id where entity_type = 'player' and entity_id = drop_id;
  update media_links set entity_id = keep_id
   where entity_type = 'player' and entity_id = drop_id
     and not exists (select 1 from media_links x where x.media_id = media_links.media_id and x.entity_type = 'player' and x.entity_id = keep_id);
  delete from media_links where entity_type = 'player' and entity_id = drop_id;
  update data_claims set entity_id = keep_id where entity_type = 'player' and entity_id = drop_id;

  -- Keep the duplicate's spellings as alternative names.
  update players
     set alt_names = coalesce((
       select array_agg(distinct n) from unnest(
         players.alt_names || dropped.alt_names || array[dropped.name_ar]
       ) n where n is not null and n <> players.name_ar), '{}')
   where id = keep_id;

  delete from players where id = drop_id;
end $$;

commit;

-- >>> migrations/0024_manual_records.sql
-- 0024_manual_records.sql
-- Admin brief §9 / §27: records entered by hand from sources, for what the
-- documented matches cannot (yet) show. A manual record can be attached to a
-- calculated record (record_key = its id, e.g. 'scorers') and is then shown
-- beside the calculated figure, always marked as entered by hand — it never
-- replaces it. Removal is a soft delete. Also updates merge_players() and
-- merge_coaches() to move these links. No existing data changes.
-- Undo: supabase/0024_down.sql
begin;

create table if not exists manual_records (
  id uuid primary key default gen_random_uuid(),
  record_key text,                          -- calculated record it belongs to
  title text not null,
  holder text not null,                     -- as it should read
  value text not null,                      -- e.g. '125 هدفًا', '7 ألقاب'
  player_id uuid references players on delete set null,
  team_id uuid references teams on delete set null,
  coach_id uuid references coaches on delete set null,
  match_id uuid references matches on delete set null,
  period text,                              -- e.g. '1975–1990'
  scope text,                               -- e.g. 'الدوري البحريني'
  record_date date,
  notes text,
  source_id uuid references sources on delete set null,
  sort_order int not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);
create index if not exists manual_records_key on manual_records (record_key);

drop trigger if exists set_updated_at on manual_records;
create trigger set_updated_at before update on manual_records
  for each row execute function set_updated_at();
alter table manual_records enable row level security;
drop policy if exists "authenticated read" on manual_records;
create policy "authenticated read" on manual_records for select
  using (auth.uid() is not null);
drop policy if exists "editor insert" on manual_records;
create policy "editor insert" on manual_records for insert
  with check (is_editor_or_admin());
drop policy if exists "editor update" on manual_records;
create policy "editor update" on manual_records for update
  using (is_editor_or_admin()) with check (is_editor_or_admin());
drop policy if exists "editor delete" on manual_records;
create policy "editor delete" on manual_records for delete
  using (is_editor_or_admin());
drop trigger if exists audit_manual_records on manual_records;
create trigger audit_manual_records after insert or update or delete on manual_records
  for each row execute function log_audit();

-- Merging duplicate players or coaches carries their manual records along.
create or replace function merge_players(keep_id uuid, drop_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  dropped players%rowtype;
begin
  if current_user_role() is distinct from 'admin' then
    raise exception 'admin only';
  end if;
  if keep_id = drop_id then
    raise exception 'cannot merge a player into itself';
  end if;
  select * into dropped from players where id = drop_id;
  if not found then raise exception 'player to merge not found'; end if;
  perform 1 from players where id = keep_id;
  if not found then raise exception 'player to keep not found'; end if;

  -- Lineups: drop the duplicate's row where both are in the same match.
  delete from appearances a
   where a.player_id = drop_id
     and exists (select 1 from appearances b where b.match_id = a.match_id and b.player_id = keep_id);
  update appearances set player_id = keep_id where player_id = drop_id;

  update goals set scorer_player_id = keep_id where scorer_player_id = drop_id;
  update goals set assist_player_id = keep_id where assist_player_id = drop_id;
  update substitutions set player_in_id = keep_id where player_in_id = drop_id;
  update substitutions set player_out_id = keep_id where player_out_id = drop_id;
  update match_cards set player_id = keep_id where player_id = drop_id;
  update missed_penalties set player_id = keep_id where player_id = drop_id;
  update shootout_kicks set player_id = keep_id where player_id = drop_id;
  update match_incidents set player_id = keep_id where player_id = drop_id;
  update manual_records set player_id = keep_id where player_id = drop_id;
  update player_team_affiliations set player_id = keep_id where player_id = drop_id;
  update individual_awards set player_id = keep_id where player_id = drop_id;
  update family_members set player_id = keep_id where player_id = drop_id;
  update coaches set player_id = keep_id where player_id = drop_id;
  update competition_seasons set top_scorer_player_id = keep_id where top_scorer_player_id = drop_id;
  update source_links set entity_id = keep_id where entity_type = 'player' and entity_id = drop_id;
  update media_links set entity_id = keep_id
   where entity_type = 'player' and entity_id = drop_id
     and not exists (select 1 from media_links x where x.media_id = media_links.media_id and x.entity_type = 'player' and x.entity_id = keep_id);
  delete from media_links where entity_type = 'player' and entity_id = drop_id;
  update data_claims set entity_id = keep_id where entity_type = 'player' and entity_id = drop_id;

  -- Keep the duplicate's spellings as alternative names.
  update players
     set alt_names = coalesce((
       select array_agg(distinct n) from unnest(
         players.alt_names || dropped.alt_names || array[dropped.name_ar]
       ) n where n is not null and n <> players.name_ar), '{}')
   where id = keep_id;

  delete from players where id = drop_id;
end $$;

create or replace function merge_coaches(keep_id uuid, drop_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  dropped coaches%rowtype;
begin
  if current_user_role() is distinct from 'admin' then
    raise exception 'admin only';
  end if;
  if keep_id = drop_id then
    raise exception 'cannot merge a coach into itself';
  end if;
  select * into dropped from coaches where id = drop_id;
  if not found then raise exception 'coach to merge not found'; end if;
  perform 1 from coaches where id = keep_id;
  if not found then raise exception 'coach to keep not found'; end if;

  update matches set home_coach_id = keep_id where home_coach_id = drop_id;
  update matches set away_coach_id = keep_id where away_coach_id = drop_id;
  update coaching_stints set coach_id = keep_id where coach_id = drop_id;
  update match_cards set coach_id = keep_id where coach_id = drop_id;
  update manual_records set coach_id = keep_id where coach_id = drop_id;
  update individual_awards set coach_id = keep_id where coach_id = drop_id;
  update family_members set coach_id = keep_id where coach_id = drop_id;
  update source_links set entity_id = keep_id where entity_type = 'coach' and entity_id = drop_id;
  update media_links set entity_id = keep_id
   where entity_type = 'coach' and entity_id = drop_id
     and not exists (select 1 from media_links x where x.media_id = media_links.media_id and x.entity_type = 'coach' and x.entity_id = keep_id);
  delete from media_links where entity_type = 'coach' and entity_id = drop_id;
  update data_claims set entity_id = keep_id where entity_type = 'coach' and entity_id = drop_id;

  -- Keep the duplicate's spellings, and its playing-career link if the kept
  -- record has none.
  update coaches
     set alt_names = coalesce((
           select array_agg(distinct n) from unnest(
             coaches.alt_names || dropped.alt_names || array[dropped.name_ar]
           ) n where n is not null and n <> coaches.name_ar), '{}'),
         player_id = coalesce(coaches.player_id, dropped.player_id)
   where id = keep_id;

  delete from coaches where id = drop_id;
end $$;

commit;

-- >>> migrations/0025_partial_dates.sql
-- 0025_partial_dates.sql
-- Phase 2 brief §3: partial and uncertain historical dates. A date can be
-- known in full, to the month, to the year, as an approximate year, as a
-- range of years, or be documented as unknown — and it is never completed
-- with an invented day or month.
--
-- Each partial date keeps its existing date column (used only for a full
-- date) plus companion columns: <x>_precision, <x>_year, <x>_month and, for
-- birth dates, birth_year_to (end of a range). A check constraint, through
-- partial_date_ok(), makes the database itself refuse any inconsistent
-- combination — e.g. a full date stored as "year only", or a made-up
-- 1 January. A row whose precision is empty keeps working exactly as
-- before (a full date or nothing), so existing forms and data are valid.
-- Additive only; no existing value changes. Undo: supabase/0025_down.sql
begin;

create or replace function partial_date_ok(
  d date, prec text, y int, m int, y_to int
) returns boolean
language sql immutable
as $$
  -- coalesce: a comparison with a missing value is NULL, which a check
  -- constraint would let through; NULL here means "not valid".
  select coalesce(case
    when prec is null then y is null and m is null and y_to is null
    when prec = 'full' then d is not null and y is null and m is null and y_to is null
    when prec = 'month' then d is null and y between 1800 and 2100
      and m between 1 and 12 and y_to is null
    when prec in ('year', 'approx_year') then d is null and y between 1800 and 2100
      and m is null and y_to is null
    when prec = 'year_range' then d is null and y between 1800 and 2100
      and y_to between y + 1 and 2100 and m is null
    when prec = 'unknown' then d is null and y is null and m is null and y_to is null
    else false
  end, false)
$$;

-- ---- People: birth (players, coaches, referees) and death (players, coaches)
do $$
declare t text;
begin
  foreach t in array array['players', 'coaches', 'referees'] loop
    execute format($f$
      alter table %1$I
        add column if not exists birth_precision text,
        add column if not exists birth_year int,
        add column if not exists birth_month int,
        add column if not exists birth_year_to int,
        add column if not exists birth_source_id uuid references sources on delete set null,
        add column if not exists birth_note text$f$, t);
    execute format('alter table %1$I drop constraint if exists %1$s_birth_partial', t);
    execute format(
      'alter table %1$I add constraint %1$s_birth_partial check (partial_date_ok(date_of_birth, birth_precision, birth_year, birth_month, birth_year_to))', t);
    execute format('create index if not exists %1$s_birth_year on %1$I (birth_year) where birth_year is not null', t);
  end loop;
  foreach t in array array['players', 'coaches'] loop
    execute format($f$
      alter table %1$I
        add column if not exists death_precision text,
        add column if not exists death_year int,
        add column if not exists death_month int$f$, t);
    execute format('alter table %1$I drop constraint if exists %1$s_death_partial', t);
    execute format(
      'alter table %1$I add constraint %1$s_death_partial check (partial_date_ok(death_date, death_precision, death_year, death_month, null))', t);
  end loop;
end $$;

-- ---- Periods: transfers / registrations, coaching spells, former club names
do $$
declare
  spec text[];
  specs text[][] := array[
    array['player_team_affiliations', 'start', 'start_date'],
    array['player_team_affiliations', 'end', 'end_date'],
    array['coaching_stints', 'start', 'start_date'],
    array['coaching_stints', 'end', 'end_date'],
    array['team_name_history', 'from', 'from_date'],
    array['team_name_history', 'to', 'to_date']
  ];
begin
  foreach spec slice 1 in array specs loop
    execute format($f$
      alter table %1$I
        add column if not exists %2$s_precision text,
        add column if not exists %2$s_year int,
        add column if not exists %2$s_month int$f$, spec[1], spec[2]);
    execute format('alter table %1$I drop constraint if exists %1$s_%2$s_partial', spec[1], spec[2]);
    execute format(
      'alter table %1$I add constraint %1$s_%2$s_partial check (partial_date_ok(%3$I, %2$s_precision, %2$s_year, %2$s_month, null))',
      spec[1], spec[2], spec[3]);
  end loop;
end $$;

commit;

-- >>> migrations/0026_groups_supplementary.sql
-- 0026_groups_supplementary.sql
-- Phase 2 brief §2: groups and supplementary results.
--
-- * edition_groups / edition_group_teams: a group of a competition edition,
--   its teams, how many times they meet (one round or home and away), how
--   many qualify, and the stage text its archive matches carry.
-- * supplementary_results: results recorded only to complete a group table,
--   a results matrix or a knockout bracket (e.g. matches between foreign
--   clubs in a group with a Bahraini club). A separate table, so they can
--   never count in the Bahraini archive's statistics. Date, stadium, scorers
--   and the rest are optional; a partial date uses the 0025 rules.
-- * group_standings: an official group table as the sources give it, beside
--   (never replacing) the table computed from results, with a note on any
--   difference.
-- * competition_rules.tiebreakers: the edition's own order for breaking ties.
-- * matches.group_id: optional link of an archive match to its group.
-- * convert_supplementary(): turns a supplementary result into an archive
--   match, keeping its result, details and source, without a duplicate.
-- Additive; no existing data changes. Undo: supabase/0026_down.sql
begin;

create table if not exists edition_groups (
  id uuid primary key default gen_random_uuid(),
  competition_season_id uuid not null references competition_seasons on delete cascade,
  name text not null,                       -- e.g. 'المجموعة أ'
  stage_label text,                         -- stage text of its matches, e.g. 'مجموعة (A)'
  legs int check (legs in (1, 2)),          -- null = another or unknown format
  qualify_count int check (qualify_count >= 0),
  notes text,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);
create index if not exists edition_groups_cs on edition_groups (competition_season_id);

create table if not exists edition_group_teams (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references edition_groups on delete cascade,
  team_id uuid not null references teams,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  unique (group_id, team_id)
);

create table if not exists group_standings (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references edition_groups on delete cascade,
  team_id uuid not null references teams,
  position int,
  played int,
  wins int,
  draws int,
  losses int,
  goals_for int,
  goals_against int,
  points numeric(5, 1),
  points_adjustment numeric(5, 1) not null default 0,
  adjustment_reason text,
  difference_note text,                     -- why it differs from the computed table
  notes text,
  source_id uuid references sources on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  unique (group_id, team_id)
);

alter table competition_rules
  add column if not exists tiebreakers text[];

alter table matches
  add column if not exists group_id uuid references edition_groups on delete set null;
create index if not exists matches_group on matches (group_id) where group_id is not null;

create table if not exists supplementary_results (
  id uuid primary key default gen_random_uuid(),
  competition_season_id uuid not null references competition_seasons on delete cascade,
  group_id uuid references edition_groups on delete set null,
  stage text,                               -- knockout round / stage text
  round text,                               -- الجولة
  home_team_id uuid not null references teams,
  away_team_id uuid not null references teams,
  home_score int check (home_score >= 0),
  away_score int check (away_score >= 0),
  home_pens int check (home_pens >= 0),
  away_pens int check (away_pens >= 0),
  status match_status not null default 'played',
  score_is_awarded boolean not null default false,
  decision_method text check (decision_method in (
    'regulation', 'extra_time', 'penalties', 'golden_goal', 'silver_goal',
    'away_goals', 'aggregate', 'replay', 'lots', 'administrative',
    'awarded', 'other', 'unknown')),
  qualified_team_id uuid references teams,
  qualification_note text,
  match_date date,
  date_precision text,
  date_year int,
  date_month int,
  is_neutral_venue boolean,
  stadium_id uuid references stadiums on delete set null,
  country_code text references countries,
  source_id uuid references sources on delete set null,
  notes text,
  converted_match_id uuid references matches on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  constraint supplementary_two_teams check (home_team_id <> away_team_id),
  constraint supplementary_date_partial
    check (partial_date_ok(match_date, date_precision, date_year, date_month, null))
);
create index if not exists supplementary_cs on supplementary_results (competition_season_id);
create index if not exists supplementary_group on supplementary_results (group_id);

do $$
declare t text;
begin
  foreach t in array array['edition_groups', 'edition_group_teams',
                           'group_standings', 'supplementary_results']
  loop
    execute format('drop trigger if exists set_updated_at on %I', t);
    execute format(
      'create trigger set_updated_at before update on %I
         for each row execute function set_updated_at()', t);
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "authenticated read" on %I', t);
    execute format(
      'create policy "authenticated read" on %I for select
         using (auth.uid() is not null)', t);
    execute format('drop policy if exists "editor insert" on %I', t);
    execute format(
      'create policy "editor insert" on %I for insert
         with check (is_editor_or_admin())', t);
    execute format('drop policy if exists "editor update" on %I', t);
    execute format(
      'create policy "editor update" on %I for update
         using (is_editor_or_admin()) with check (is_editor_or_admin())', t);
    execute format('drop policy if exists "editor delete" on %I', t);
    execute format(
      'create policy "editor delete" on %I for delete
         using (is_editor_or_admin())', t);
    execute format('drop trigger if exists audit_%1$s on %1$I', t);
    execute format(
      'create trigger audit_%1$s after insert or update or delete on %1$I
         for each row execute function log_audit()', t);
  end loop;
end $$;

-- Supplementary result → archive match (brief §2.12). One transaction: the
-- match is created with the same result, details and source, and the
-- supplementary row points to it, so it is never shown twice. An archive
-- match needs a full date (until undated matches are supported).
create or replace function convert_supplementary(sup_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  s supplementary_results%rowtype;
  v_season uuid;
  v_stage text;
  v_id uuid;
begin
  if not is_editor_or_admin() then
    raise exception 'editors only';
  end if;
  select * into s from supplementary_results where id = sup_id and deleted_at is null;
  if not found then raise exception 'supplementary result not found'; end if;
  if s.converted_match_id is not null then
    raise exception 'already converted';
  end if;
  if s.match_date is null then
    raise exception 'a full match date is needed to convert';
  end if;
  select season_id into v_season from competition_seasons where id = s.competition_season_id;
  select coalesce(s.stage, g.stage_label) into v_stage
    from (select 1) x left join edition_groups g on g.id = s.group_id;
  insert into matches (
    season_id, competition_season_id, group_id, stage, match_date,
    home_team_id, away_team_id, home_score, away_score, home_pens, away_pens,
    status, score_is_awarded, decision_method, is_neutral_venue, stadium_id,
    verification_status, notes, created_by
  ) values (
    v_season, s.competition_season_id, s.group_id, v_stage, s.match_date,
    s.home_team_id, s.away_team_id, s.home_score, s.away_score, s.home_pens, s.away_pens,
    s.status, s.score_is_awarded, s.decision_method, coalesce(s.is_neutral_venue, false),
    s.stadium_id, 'under_review', s.notes, auth.uid()
  ) returning id into v_id;
  if s.source_id is not null then
    insert into source_links (source_id, entity_type, entity_id, created_by)
    values (s.source_id, 'match', v_id, auth.uid());
  end if;
  update supplementary_results set converted_match_id = v_id where id = sup_id;
  return v_id;
end $$;

commit;
