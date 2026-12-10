-- Undo 0020_sources_media_claims.sql. Kept outside migrations/ on purpose.
-- WARNING: drops media items, claims and per-link verification entered since.
-- The enum values 'media' and 'referee' on linkable_entity cannot be removed
-- (Postgres limitation); they are harmless if unused.
begin;
drop function if exists merge_players(uuid, uuid);
drop table if exists media_links;
drop table if exists media_items;
drop table if exists data_claims;
delete from match_data_status where status = 'conflicting';
alter table match_data_status drop constraint if exists match_data_status_status_check;
alter table match_data_status add constraint match_data_status_status_check
  check (status in ('complete', 'partial', 'unavailable', 'none_confirmed', 'under_review',
                    'starters_only', 'some_names', 'bench_only'));
alter table source_links
  drop column if exists verification,
  drop column if exists image_path;
commit;
