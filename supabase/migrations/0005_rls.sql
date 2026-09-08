-- 0005_rls.sql
-- Row-Level Security. Public site reads with the anon key; writes require the
-- editor/admin role from profiles (analysis §8).

-- Role helpers (defined here, after profiles exists — a SQL function's body is
-- validated at creation time, so it cannot reference profiles any earlier).
-- SECURITY DEFINER so policies can call them without recursing into the
-- profiles policy.
create or replace function current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role::text from public.profiles where id = auth.uid();
$$;

create or replace function is_editor_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() in ('editor', 'admin'), false);
$$;

-- Auto-create a profile row for every new auth user (default role: viewer).
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', new.email))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ---------------------------------------------------------------------------
-- Group A: public archive tables — anyone reads, editors/admins write.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'countries','seasons','stadiums','teams','team_name_history','players',
    'coaches','competitions','competition_seasons','ties','coaching_stints',
    'player_team_affiliations','standings','sources','source_links'
  ]
  loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy "public read" on %I for select using (true)', t);
    execute format(
      'create policy "editor insert" on %I for insert with check (is_editor_or_admin())', t);
    execute format(
      'create policy "editor update" on %I for update using (is_editor_or_admin()) with check (is_editor_or_admin())', t);
    execute format(
      'create policy "editor delete" on %I for delete using (is_editor_or_admin())', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Group B: soft-deletable tables — public sees non-deleted rows; editors see
-- and manage everything (so deletes can be reviewed/restored).
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['matches','goals','appearances','substitutions']
  loop
    execute format('alter table %I enable row level security', t);
    execute format(
      'create policy "public read live" on %I for select using (deleted_at is null or is_editor_or_admin())', t);
    execute format(
      'create policy "editor insert" on %I for insert with check (is_editor_or_admin())', t);
    execute format(
      'create policy "editor update" on %I for update using (is_editor_or_admin()) with check (is_editor_or_admin())', t);
    execute format(
      'create policy "editor delete" on %I for delete using (is_editor_or_admin())', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- profiles: user reads/updates own row; admin reads/updates all.
-- ---------------------------------------------------------------------------
alter table profiles enable row level security;

create policy "read own or admin" on profiles for select
  using (id = auth.uid() or current_user_role() = 'admin');

create policy "update own basic" on profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "admin manage profiles" on profiles for all
  using (current_user_role() = 'admin')
  with check (current_user_role() = 'admin');

-- Prevent privilege escalation: a non-admin cannot change their own role
-- through the "update own basic" policy.
create or replace function guard_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Block an authenticated non-admin from changing roles. When auth.uid() is
  -- null the change comes from the service role / SQL editor (a trusted admin
  -- context, and the only way to bootstrap the first admin), so allow it.
  if new.role is distinct from old.role
     and auth.uid() is not null
     and coalesce(current_user_role(), 'viewer') <> 'admin' then
    raise exception 'only admins can change roles';
  end if;
  return new;
end;
$$;

create trigger profiles_guard_role
  before update on profiles
  for each row execute function guard_profile_role();

-- ---------------------------------------------------------------------------
-- match_drafts: strictly per-user.
-- ---------------------------------------------------------------------------
alter table match_drafts enable row level security;

create policy "own drafts" on match_drafts for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
