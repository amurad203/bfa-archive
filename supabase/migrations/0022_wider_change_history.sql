-- 0022_wider_change_history.sql
-- Admin brief §27 / §31: put the remaining archive tables under the change
-- history, so edits to goals, lineups, officials, competitions, stadiums,
-- sources and the rest leave a trace. save_match() re-writes every event row
-- on each save, so log_audit() now skips updates that change nothing but
-- updated_at (for every audited table) — only real changes are recorded. profiles stay out (the history is readable
-- by every signed-in user; profiles are private), as do autosave drafts.
-- No data changes. Undo: supabase/0022_down.sql
begin;

create or replace function log_audit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and (to_jsonb(old) - 'updated_at') = (to_jsonb(new) - 'updated_at') then
    return new;
  end if;
  insert into audit_log (table_name, row_id, action, old_data, new_data, changed_by)
  values (
    tg_table_name,
    case when tg_op = 'DELETE' then old.id else new.id end,
    tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end,
    auth.uid()
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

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
      execute format(
        'create trigger audit_%1$s after insert or update or delete on %1$I
           for each row execute function log_audit()', t);
    end if;
  end loop;
end $$;

commit;
