-- Undo 0026_groups_supplementary.sql. Kept outside migrations/ on purpose.
-- WARNING: drops groups, their teams, official group tables and every
-- supplementary result entered since. Archive matches created by converting
-- a supplementary result stay (they are ordinary matches).
begin;
drop function if exists convert_supplementary(uuid);
drop table if exists supplementary_results;
drop index if exists matches_group;
alter table matches drop column if exists group_id;
alter table competition_rules drop column if exists tiebreakers;
drop table if exists group_standings;
drop table if exists edition_group_teams;
drop table if exists edition_groups;
commit;
