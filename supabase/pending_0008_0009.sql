-- Pending migrations only: run these two (0001-0007 already applied).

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
