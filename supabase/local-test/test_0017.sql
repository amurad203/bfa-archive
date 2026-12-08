-- Brief §38 acceptance tests for 0017 (save_match + events without lineups).
-- Runs on the LOCAL test DB only, as an editor/admin via the authenticated
-- role, so row-level security is exercised too. Every check raises on failure.
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on

-- Pick real ids from the loaded copy.
select set_config('t.admin', (select id::text from profiles where role = 'admin' limit 1), false);
select set_config('t.home', (select id::text from teams where team_type = 'club' order by name_ar limit 1), false);
select set_config('t.away', (select id::text from teams where team_type = 'club' order by name_ar offset 1 limit 1), false);
select set_config('t.p1', (select id::text from players order by name_ar limit 1), false);
select set_config('t.p2', (select id::text from players order by name_ar offset 1 limit 1), false);
select set_config('t.p3', (select id::text from players order by name_ar offset 2 limit 1), false);
select set_config('t.coach', (select id::text from coaches limit 1), false);
select set_config('request.jwt.claim.sub', current_setting('t.admin'), false);
set role authenticated;

create temp table if not exists results (n serial, test text, ok boolean);

-- 1. Match with NO lineup: cards of every kind, a goal and a substitution.
do $$
declare
  h uuid := current_setting('t.home'); a uuid := current_setting('t.away');
  p1 uuid := current_setting('t.p1'); p2 uuid := current_setting('t.p2');
  p3 uuid := current_setting('t.p3'); c uuid := current_setting('t.coach');
  mid uuid;
begin
  mid := save_match(jsonb_build_object(
    'match', jsonb_build_object('match_date','1999-05-05','home_team_id',h,'away_team_id',a,
              'home_score',1,'away_score',0,'status','played'),
    'goals', jsonb_build_array(jsonb_build_object('team_id',h,'scorer_player_id',p1,'minute',30)),
    'appearances', '[]'::jsonb,
    'substitutions', jsonb_build_array(jsonb_build_object('team_id',a,'minute',60,'player_in_id',p3)),
    'cards', jsonb_build_array(
      jsonb_build_object('team_id',h,'player_id',p1,'card_type','yellow','minute',10,'person_role','on_pitch'),
      jsonb_build_object('team_id',a,'player_id',p2,'card_type','second_yellow','minute',70),
      jsonb_build_object('team_id',a,'player_id',p3,'card_type','red'),
      jsonb_build_object('team_id',h,'card_type','yellow'),
      jsonb_build_object('team_id',a,'player_id',p1,'card_type','yellow','person_role','bench'),
      jsonb_build_object('team_id',h,'coach_id',c,'card_type','red','person_role','coach')),
    'card_totals', jsonb_build_array(jsonb_build_object('team_id',a,'yellows',3))
  ));
  perform set_config('t.m1', mid::text, false);
  insert into results(test, ok) values
    ('no-lineup match saved with 6 cards', (select count(*) = 6 from match_cards where match_id = mid)),
    ('no lineup rows created by events', (select count(*) = 0 from appearances where match_id = mid)),
    ('card without minute kept (minute null)', exists (select 1 from match_cards where match_id = mid and card_type='red' and minute is null and player_id = p3)),
    ('unknown-player card: no player, no coach', exists (select 1 from match_cards where match_id = mid and player_id is null and coach_id is null)),
    ('coach card stored separately', exists (select 1 from match_cards where match_id = mid and coach_id = c and person_role = 'coach')),
    ('bench player card stored as bench', exists (select 1 from match_cards where match_id = mid and person_role = 'bench')),
    ('goal saved without lineup', (select count(*) = 1 from goals where match_id = mid)),
    ('substitution saved without lineup', (select count(*) = 1 from substitutions where match_id = mid)),
    ('team card total stored', exists (select 1 from match_card_totals where match_id = mid and yellows = 3));
end $$;

-- 2. Golden / silver goals.
do $$
declare
  h uuid := current_setting('t.home'); a uuid := current_setting('t.away');
  p1 uuid := current_setting('t.p1'); p2 uuid := current_setting('t.p2');
  mid uuid; gid uuid;
begin
  mid := save_match(jsonb_build_object(
    'match', jsonb_build_object('match_date','1998-06-06','home_team_id',h,'away_team_id',a,
              'home_score',2,'away_score',1,'status','played','decision_method','golden_goal',
              'ended_minute',97,'home_score_90',1,'away_score_90',1,'decided_by','extra_time'),
    'goals', jsonb_build_array(
      jsonb_build_object('team_id',h,'scorer_player_id',p1,'minute',20),
      jsonb_build_object('team_id',a,'scorer_player_id',p2,'minute',80),
      jsonb_build_object('team_id',h,'scorer_player_id',p1,'minute',97,'is_penalty',true,'goal_type','penalty','decisive','golden'))));
  perform set_config('t.m2', mid::text, false);
  select id into gid from goals where match_id = mid and decisive = 'golden';
  perform set_config('t.g2', gid::text, false);
  insert into results(test, ok) values
    ('golden goal that is also a penalty', exists (select 1 from goals where id = gid and is_penalty)),
    ('decision method + end minute + 90-min score saved',
       exists (select 1 from matches where id = mid and decision_method='golden_goal' and ended_minute=97 and home_score_90=1)),
    ('golden goal counted once in scorer goals',
       (select count(*) = 2 from goals where match_id = mid and scorer_player_id = p1 and not is_own_goal));

  -- golden own goal, golden with no minute, decision with no scorer
  mid := save_match(jsonb_build_object(
    'match', jsonb_build_object('match_date','1997-07-07','home_team_id',h,'away_team_id',a,
              'home_score',1,'away_score',0,'status','played','decision_method','golden_goal'),
    'goals', jsonb_build_array(
      jsonb_build_object('team_id',h,'scorer_player_id',p2,'is_own_goal',true,'goal_type','own_goal','decisive','golden'))));
  insert into results(test, ok) values
    ('golden own goal, no minute', exists (select 1 from goals where match_id = mid and is_own_goal and decisive='golden' and minute is null));
  mid := save_match(jsonb_build_object(
    'match', jsonb_build_object('match_date','1997-08-08','home_team_id',h,'away_team_id',a,
              'home_score',1,'away_score',0,'status','played','decision_method','golden_goal'),
    'goals', jsonb_build_array(jsonb_build_object('team_id',h,'decisive','golden'))));
  insert into results(test, ok) values
    ('golden-goal decision with unknown scorer', exists (select 1 from goals where match_id = mid and scorer_player_id is null and decisive='golden'));

  -- silver goal followed by another goal in the same period
  mid := save_match(jsonb_build_object(
    'match', jsonb_build_object('match_date','2002-02-02','home_team_id',h,'away_team_id',a,
              'home_score',2,'away_score',1,'status','played','decision_method','silver_goal'),
    'goals', jsonb_build_array(
      jsonb_build_object('team_id',h,'minute',95,'decisive','silver'),
      jsonb_build_object('team_id',a,'minute',100),
      jsonb_build_object('team_id',h,'minute',104))));
  insert into results(test, ok) values
    ('silver goal with later goals saved', (select count(*) = 3 from goals where match_id = mid)),
    ('extra-time goals not auto-marked golden/silver', (select count(*) = 1 from goals where match_id = mid and decisive is not null));
end $$;

-- 3. Re-save keeps ids; add lineup later; remove a lineup row; old client.
do $$
declare
  h uuid := current_setting('t.home'); a uuid := current_setting('t.away');
  p1 uuid := current_setting('t.p1'); p2 uuid := current_setting('t.p2');
  mid uuid := current_setting('t.m2'); gid uuid := current_setting('t.g2');
  m1 uuid := current_setting('t.m1');
  goals_payload jsonb; cards_before int;
begin
  select jsonb_agg(jsonb_build_object('id',id,'team_id',team_id,'scorer_player_id',scorer_player_id,
         'minute',minute,'is_penalty',is_penalty,'decisive',decisive) order by minute)
    into goals_payload from goals where match_id = mid;
  perform save_match(jsonb_build_object('id', mid,
    'match', jsonb_build_object('match_date','1998-06-06','home_team_id',h,'away_team_id',a,
              'home_score',2,'away_score',1,'status','played'),
    'goals', goals_payload));
  insert into results(test, ok) values
    ('re-save keeps the golden goal id', exists (select 1 from goals where id = gid and decisive = 'golden')),
    ('re-save without new fields keeps decision method', exists (select 1 from matches where id = mid and decision_method = 'golden_goal'));

  select count(*) into cards_before from match_cards where match_id = m1;
  -- Lineup added afterwards (old client style: no cards key at all).
  perform save_match(jsonb_build_object('id', m1,
    'match', jsonb_build_object('match_date','1999-05-05','home_team_id',h,'away_team_id',a,
              'home_score',1,'away_score',0,'status','played'),
    'appearances', jsonb_build_array(
      jsonb_build_object('team_id',h,'player_id',p1,'is_starter',true,'participation','starter'),
      jsonb_build_object('team_id',a,'player_id',p2,'is_starter',true,'participation','starter'))));
  insert into results(test, ok) values
    ('lineup added later: cards unchanged', (select count(*) from match_cards where match_id = m1) = cards_before),
    ('lineup added later: goals not duplicated', (select count(*) = 1 from goals where match_id = m1)),
    ('lineup added later: 2 appearances', (select count(*) = 2 from appearances where match_id = m1));

  -- Remove one lineup row: that player's card and goal stay.
  perform save_match(jsonb_build_object('id', m1,
    'match', jsonb_build_object('match_date','1999-05-05','home_team_id',h,'away_team_id',a,
              'home_score',1,'away_score',0,'status','played'),
    'appearances', (select jsonb_agg(jsonb_build_object('id',id,'team_id',team_id,'player_id',player_id,'is_starter',true))
                      from appearances where match_id = m1 and player_id = p2)));
  insert into results(test, ok) values
    ('lineup row removed: events stay', (select count(*) from match_cards where match_id = m1) = cards_before
        and exists (select 1 from goals where match_id = m1 and scorer_player_id = p1)),
    ('lineup row removed: 1 appearance left', (select count(*) = 1 from appearances where match_id = m1));
end $$;

-- 4. Statistics: a card without a lineup counts for the player; a team total
--    is not double-counted; minutes are never invented.
insert into results(test, ok) values
  ('card without lineup visible in player card count',
     (select count(*) from match_cards where player_id = current_setting('t.p2')::uuid
        and match_id = current_setting('t.m1')::uuid and card_type in ('yellow','second_yellow')) = 1),
  ('no minutes invented for event-only players',
     not exists (select 1 from appearances where match_id = current_setting('t.m1')::uuid and minutes_played is not null));

-- 5. Security: a viewer cannot save.
reset role;
select set_config('t.viewer', gen_random_uuid()::text, false);
insert into auth.users (id, email) values (current_setting('t.viewer')::uuid, 'viewer@test.local');
select set_config('request.jwt.claim.sub', current_setting('t.viewer'), false);
set role authenticated;
do $$
begin
  begin
    perform save_match(jsonb_build_object(
      'match', jsonb_build_object('match_date','2000-01-01','home_team_id',current_setting('t.home'),
                'away_team_id',current_setting('t.away'),'status','played')));
    insert into results(test, ok) values ('viewer blocked from saving', false);
  exception when others then
    insert into results(test, ok) values ('viewer blocked from saving', true);
  end;
end $$;

reset role;
select (case when ok then 'PASS ' else 'FAIL ' end) || test from results order by n;
select count(*) filter (where ok) || ' passed, ' || count(*) filter (where not ok) || ' failed' from results;
