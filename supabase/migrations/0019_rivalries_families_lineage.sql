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
