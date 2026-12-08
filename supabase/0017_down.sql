-- 0017_down.sql
-- Undo for 0017_events_and_decisions.sql. Run ONLY to roll back, after the
-- app has been reverted to the pre-0017 release (which reads cards from the
-- appearance columns again — those were never changed by 0017).
--
-- Removes only what 0017 added. Not reversible here: the enum value 'card'
-- on linkable_entity (Postgres cannot drop an enum value; it is unused).
-- Data entered AFTER 0017 into the new tables/columns (cards entered without
-- a lineup, golden/silver marks, decision methods, data status, rules) is
-- lost by this script — export it first if it matters.

begin;

-- Restore the 0014 version of save_match (delete + recreate children).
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

-- Restore the original v_player_stats (cards from appearance columns).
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

drop table if exists match_cards;
drop table if exists match_card_totals;
drop table if exists match_data_status;
drop table if exists competition_rules;

alter table goals
  drop column if exists decisive,
  drop column if exists period;

alter table matches
  drop column if exists decision_method,
  drop column if exists ended_minute,
  drop column if exists home_score_90,
  drop column if exists away_score_90;

alter table appearances
  drop column if exists participation;

commit;
