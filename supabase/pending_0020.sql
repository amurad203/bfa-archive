-- 0020_sources_media_claims.sql
-- Admin brief §20, §25, §27. Additive: per-link verification, conflicting
-- accounts with an accepted version, a photo / press archive, a 'conflicting'
-- data status, and safe merging of duplicate people.
-- Undo: supabase/0020_down.sql
begin;

-- ---------------------------------------------------------------------------
-- §25 Sources: verification per link and a document image
-- ---------------------------------------------------------------------------
alter table source_links
  add column if not exists verification text
    check (verification in ('confirmed', 'incomplete', 'under_review', 'conflicting', 'unavailable')),
  add column if not exists image_path text;   -- scan / photo of the document

-- Media items can carry sources too.
alter type linkable_entity add value if not exists 'media';
alter type linkable_entity add value if not exists 'referee';

-- A data type can be marked as conflicting between sources.
alter table match_data_status drop constraint if exists match_data_status_status_check;
alter table match_data_status add constraint match_data_status_status_check
  check (status in ('complete', 'partial', 'unavailable', 'none_confirmed', 'under_review',
                    'conflicting', 'starters_only', 'some_names', 'bench_only'));

-- ---------------------------------------------------------------------------
-- §25 Conflicting accounts: each version kept, one accepted with a reason
-- ---------------------------------------------------------------------------
create table if not exists data_claims (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,                -- 'match', 'goal', 'card', 'player', …
  entity_id uuid not null,
  field text not null,                      -- e.g. 'النتيجة', 'الهداف', 'تاريخ الميلاد'
  claim text not null,                      -- the version as the source gives it
  source_id uuid references sources on delete set null,
  is_accepted boolean not null default false,
  acceptance_reason text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);
create index if not exists data_claims_entity on data_claims (entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- §20 Photo and press archive
-- ---------------------------------------------------------------------------
create table if not exists media_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in (
    'match_photo', 'player_photo', 'team_photo', 'person_photo', 'stadium_photo',
    'trophy_photo', 'clipping', 'cover', 'document', 'programme', 'ticket',
    'logo', 'kit', 'other')),
  title text not null,
  description text,
  file_path text,                           -- storage path or external URL
  taken_date date,                          -- date of the event / photo, if known
  published_date date,
  source_id uuid references sources on delete set null,
  source_text text,                         -- photographer / newspaper when no source row
  rights text not null default 'unknown'
    check (rights in ('owned', 'permitted', 'public_domain', 'unknown', 'not_permitted')),
  rights_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

create table if not exists media_links (
  id uuid primary key default gen_random_uuid(),
  media_id uuid not null references media_items on delete cascade,
  entity_type text not null check (entity_type in (
    'match', 'team', 'player', 'coach', 'referee', 'stadium', 'competition',
    'competition_season', 'season')),
  entity_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  unique (media_id, entity_type, entity_id)
);
create index if not exists media_links_entity on media_links (entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- updated_at, RLS (authenticated read, editor/admin write), audit
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['data_claims', 'media_items', 'media_links']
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
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format(
      'create trigger audit_%1$s after insert or update or delete on %1$s
         for each row execute function log_audit()', t);
  end loop;
end $$;

-- Items whose rights are not cleared are visible to editors only (§20:
-- "عدم نشر مواد غير مصرح باستخدامها").
drop policy if exists "authenticated read" on media_items;
create policy "authenticated read" on media_items for select
  using (auth.uid() is not null and (rights in ('owned', 'permitted', 'public_domain') or is_editor_or_admin()));

-- ---------------------------------------------------------------------------
-- §27 Safe merge of a duplicate player into the one kept.
-- Admin only. Every reference moves to the kept player; where both appear in
-- the same match lineup the kept player's row stays. The merged player's
-- names are kept as alternative names. Fully audited (row triggers).
-- ---------------------------------------------------------------------------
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
     set alt_names = (
       select array_agg(distinct n) from unnest(
         players.alt_names || dropped.alt_names || array[dropped.name_ar]
       ) n where n is not null and n <> players.name_ar)
   where id = keep_id;

  delete from players where id = drop_id;
end $$;

commit;
