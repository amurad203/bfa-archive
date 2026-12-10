-- Undo 0022_wider_change_history.sql. Kept outside migrations/ on purpose.
-- Removes the new history triggers and restores log_audit() as in 0011;
-- history rows already recorded stay.
begin;
do $$
declare t text;
begin
  foreach t in array array[
    'goals', 'appearances', 'substitutions', 'match_officials',
    'missed_penalties', 'shootout_kicks', 'source_links', 'sources',
    'stadiums', 'competitions', 'competition_seasons', 'seasons', 'standings',
    'coaching_stints', 'player_team_affiliations', 'team_name_history',
    'ties', 'countries'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists audit_%1$s on %1$I', t);
    end if;
  end loop;
end $$;
-- Restore the original log_audit() from 0011 (records every update).
create or replace function log_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  rid uuid;
begin
  if tg_op = 'DELETE' then
    rid := old.id;
  else
    rid := new.id;
  end if;

  insert into audit_log (table_name, row_id, action, old_data, new_data, changed_by)
  values (
    tg_table_name,
    rid,
    tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end,
    auth.uid()
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
commit;
