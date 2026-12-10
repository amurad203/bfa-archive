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
