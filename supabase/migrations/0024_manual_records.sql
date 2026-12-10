-- 0024_manual_records.sql
-- Admin brief §9 / §27: records entered by hand from sources, for what the
-- documented matches cannot (yet) show. A manual record can be attached to a
-- calculated record (record_key = its id, e.g. 'scorers') and is then shown
-- beside the calculated figure, always marked as entered by hand — it never
-- replaces it. Removal is a soft delete. Also updates merge_players() and
-- merge_coaches() to move these links. No existing data changes.
-- Undo: supabase/0024_down.sql
begin;

create table if not exists manual_records (
  id uuid primary key default gen_random_uuid(),
  record_key text,                          -- calculated record it belongs to
  title text not null,
  holder text not null,                     -- as it should read
  value text not null,                      -- e.g. '125 هدفًا', '7 ألقاب'
  player_id uuid references players on delete set null,
  team_id uuid references teams on delete set null,
  coach_id uuid references coaches on delete set null,
  match_id uuid references matches on delete set null,
  period text,                              -- e.g. '1975–1990'
  scope text,                               -- e.g. 'الدوري البحريني'
  record_date date,
  notes text,
  source_id uuid references sources on delete set null,
  sort_order int not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);
create index if not exists manual_records_key on manual_records (record_key);

drop trigger if exists set_updated_at on manual_records;
create trigger set_updated_at before update on manual_records
  for each row execute function set_updated_at();
alter table manual_records enable row level security;
drop policy if exists "authenticated read" on manual_records;
create policy "authenticated read" on manual_records for select
  using (auth.uid() is not null);
drop policy if exists "editor insert" on manual_records;
create policy "editor insert" on manual_records for insert
  with check (is_editor_or_admin());
drop policy if exists "editor update" on manual_records;
create policy "editor update" on manual_records for update
  using (is_editor_or_admin()) with check (is_editor_or_admin());
drop policy if exists "editor delete" on manual_records;
create policy "editor delete" on manual_records for delete
  using (is_editor_or_admin());
drop trigger if exists audit_manual_records on manual_records;
create trigger audit_manual_records after insert or update or delete on manual_records
  for each row execute function log_audit();

-- Merging duplicate players or coaches carries their manual records along.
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
  update manual_records set player_id = keep_id where player_id = drop_id;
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
  update manual_records set coach_id = keep_id where coach_id = drop_id;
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

commit;
