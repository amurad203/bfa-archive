-- Undo 0024_manual_records.sql. Kept outside migrations/ on purpose.
-- WARNING: drops every manual record entered since.
begin;
-- Restore the merge functions as in 0023 / 0021.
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

drop table if exists manual_records;
commit;
