-- Undo 0025_partial_dates.sql. Kept outside migrations/ on purpose.
-- WARNING: drops partial dates entered since (years, months, ranges, notes).
-- Full dates live in the original date columns and are kept.
begin;
do $$
declare t text;
begin
  foreach t in array array['players', 'coaches', 'referees'] loop
    execute format('alter table %1$I drop constraint if exists %1$s_birth_partial', t);
    execute format('drop index if exists %1$s_birth_year', t);
    execute format('alter table %1$I drop column if exists birth_precision, drop column if exists birth_year, drop column if exists birth_month, drop column if exists birth_year_to, drop column if exists birth_source_id, drop column if exists birth_note', t);
  end loop;
  foreach t in array array['players', 'coaches'] loop
    execute format('alter table %1$I drop constraint if exists %1$s_death_partial', t);
    execute format('alter table %1$I drop column if exists death_precision, drop column if exists death_year, drop column if exists death_month', t);
  end loop;
end $$;
do $$
declare
  spec text[];
  specs text[][] := array[
    array['player_team_affiliations', 'start'], array['player_team_affiliations', 'end'],
    array['coaching_stints', 'start'], array['coaching_stints', 'end'],
    array['team_name_history', 'from'], array['team_name_history', 'to']
  ];
begin
  foreach spec slice 1 in array specs loop
    execute format('alter table %1$I drop constraint if exists %1$s_%2$s_partial', spec[1], spec[2]);
    execute format('alter table %1$I drop column if exists %2$s_precision, drop column if exists %2$s_year, drop column if exists %2$s_month', spec[1], spec[2]);
  end loop;
end $$;
drop function if exists partial_date_ok(date, text, int, int, int);
commit;
