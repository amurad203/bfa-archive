-- 0023_match_incidents.sql
-- Admin brief §35.1: injuries and other match events can be recorded without
-- a lineup. One table for incidents that are not goals, cards or
-- substitutions: injuries, interruptions (floodlights, weather…), crowd
-- incidents and anything else worth recording. Removal is a soft delete, like
-- goals and substitutions. Also updates merge_players() to move a merged
-- player's incidents, and fixes it failing for two records with the same
-- name and no alternative spellings. No existing data changes.
-- Undo: supabase/0023_down.sql
begin;

create table if not exists match_incidents (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  kind text not null
    check (kind in ('injury', 'interruption', 'crowd', 'other')),
  team_id uuid references teams on delete set null,
  player_id uuid references players on delete set null,
  minute int check (minute >= 0),
  stoppage_minute int check (stoppage_minute >= 0),
  left_pitch boolean,                       -- injuries: null = not documented
  description text,
  source_id uuid references sources on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);
create index if not exists match_incidents_match on match_incidents (match_id);
create index if not exists match_incidents_player on match_incidents (player_id);

drop trigger if exists set_updated_at on match_incidents;
create trigger set_updated_at before update on match_incidents
  for each row execute function set_updated_at();
alter table match_incidents enable row level security;
drop policy if exists "authenticated read" on match_incidents;
create policy "authenticated read" on match_incidents for select
  using (auth.uid() is not null);
drop policy if exists "editor insert" on match_incidents;
create policy "editor insert" on match_incidents for insert
  with check (is_editor_or_admin());
drop policy if exists "editor update" on match_incidents;
create policy "editor update" on match_incidents for update
  using (is_editor_or_admin()) with check (is_editor_or_admin());
drop policy if exists "editor delete" on match_incidents;
create policy "editor delete" on match_incidents for delete
  using (is_editor_or_admin());
drop trigger if exists audit_match_incidents on match_incidents;
create trigger audit_match_incidents after insert or update or delete on match_incidents
  for each row execute function log_audit();

-- Merging duplicate players must carry their incidents too (0020's version
-- would leave them without a player). Also fixes 0020's merge failing when
-- both records have the same name and no alternative spellings.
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

commit;
