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
