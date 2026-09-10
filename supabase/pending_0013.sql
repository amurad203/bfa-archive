-- 0013_default_bh_nationality.sql
-- Fix: existing rows with a null country were showing as أجنبي in the UI.
-- Default null nationality/country to BH across all entities (safer for a
-- Bahrain-first archive; foreign entries always have an explicit country
-- picked when added).

update players
   set nationality_country_code = 'BH'
 where nationality_country_code is null;

update coaches
   set nationality_country_code = 'BH'
 where nationality_country_code is null;

update stadiums
   set country_code = 'BH'
 where country_code is null;

update teams
   set country_code = 'BH'
 where country_code is null;
