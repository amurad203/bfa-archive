-- Undo 0018_entity_profiles.sql. Kept outside migrations/ on purpose.
-- WARNING: drops any data entered in the new fields / tables.
begin;
drop table if exists individual_awards;
drop table if exists stadium_capacities;
alter table standings drop column if exists movement;
alter table competitions
  drop column if exists former_names,
  drop column if exists founded_year,
  drop column if exists tier;
alter table stadiums
  drop column if exists former_names,
  drop column if exists photo_url,
  drop column if exists status,
  drop column if exists closed_year,
  drop column if exists latitude,
  drop column if exists longitude;
alter table referees
  drop column if exists birth_place,
  drop column if exists alt_names,
  drop column if exists career_start_year,
  drop column if exists career_end_year,
  drop column if exists international_from,
  drop column if exists international_to;
drop index if exists coaches_player;
alter table coaches
  drop column if exists birth_place,
  drop column if exists death_date,
  drop column if exists alt_names,
  drop column if exists player_id;
alter table players
  drop column if exists birth_place,
  drop column if exists death_date,
  drop column if exists alt_names,
  drop column if exists other_positions,
  drop column if exists career_status;
commit;
