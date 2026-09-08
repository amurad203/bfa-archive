-- 0009_private_read.sql
-- Make the whole archive private: reads now require an authenticated user
-- (any logged-in account). Replaces the earlier anon-readable policies.
-- Writes still require editor/admin.

-- Group A: public archive tables — was "public read" (using true).
do $$
declare t text;
begin
  foreach t in array array[
    'countries','seasons','stadiums','teams','team_name_history','players',
    'coaches','competitions','competition_seasons','ties','coaching_stints',
    'player_team_affiliations','standings','sources','source_links'
  ]
  loop
    execute format('drop policy if exists "public read" on %I', t);
    execute format('drop policy if exists "authenticated read" on %I', t);
    execute format(
      'create policy "authenticated read" on %I for select
         using (auth.uid() is not null)', t);
  end loop;
end $$;

-- Group B: soft-deletable tables — was "public read live".
do $$
declare t text;
begin
  foreach t in array array['matches','goals','appearances','substitutions']
  loop
    execute format('drop policy if exists "public read live" on %I', t);
    execute format('drop policy if exists "authenticated read live" on %I', t);
    execute format(
      'create policy "authenticated read live" on %I for select
         using (auth.uid() is not null
                and (deleted_at is null or is_editor_or_admin()))', t);
  end loop;
end $$;

-- Materialized view is protected by GRANT (RLS doesn't apply): drop anon read.
revoke select on mv_player_career_totals from anon;
