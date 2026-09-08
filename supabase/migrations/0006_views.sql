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
