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
