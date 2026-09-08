-- 0011_audit_log.sql
-- Change history for key records (spec §63). A trigger records every
-- insert/update/delete with the full old/new row and who made the change.

create table if not exists audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id uuid,
  action text not null, -- INSERT | UPDATE | DELETE
  old_data jsonb,
  new_data jsonb,
  changed_by uuid references auth.users,
  changed_at timestamptz not null default now()
);

create index if not exists audit_log_row
  on audit_log (table_name, row_id, changed_at desc);

-- SECURITY DEFINER so the insert bypasses audit_log's read-only RLS.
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

-- Attach to the records worth tracking.
do $$
declare t text;
begin
  foreach t in array array['matches', 'players', 'teams'] loop
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format(
      'create trigger audit_%1$s after insert or update or delete on %1$s
         for each row execute function log_audit()', t);
  end loop;
end $$;

-- Read-only to authenticated users; writes happen only through the trigger.
alter table audit_log enable row level security;
drop policy if exists "authenticated read audit" on audit_log;
create policy "authenticated read audit" on audit_log
  for select using (auth.uid() is not null);
