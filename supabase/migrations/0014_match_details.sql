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
