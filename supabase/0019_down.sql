-- Undo 0019_rivalries_families_lineage.sql. Kept outside migrations/ on purpose.
-- WARNING: drops any derbies, families and club lineage entered since.
begin;
drop table if exists team_lineage;
alter table teams
  drop column if exists status,
  drop column if exists dissolved_year,
  drop column if exists revived_year;
drop table if exists family_members;
drop table if exists families;
drop index if exists rivalries_pair;
drop table if exists rivalries;
commit;
