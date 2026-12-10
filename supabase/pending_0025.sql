-- 0025_partial_dates.sql
-- Phase 2 brief §3: partial and uncertain historical dates. A date can be
-- known in full, to the month, to the year, as an approximate year, as a
-- range of years, or be documented as unknown — and it is never completed
-- with an invented day or month.
--
-- Each partial date keeps its existing date column (used only for a full
-- date) plus companion columns: <x>_precision, <x>_year, <x>_month and, for
-- birth dates, birth_year_to (end of a range). A check constraint, through
-- partial_date_ok(), makes the database itself refuse any inconsistent
-- combination — e.g. a full date stored as "year only", or a made-up
-- 1 January. A row whose precision is empty keeps working exactly as
-- before (a full date or nothing), so existing forms and data are valid.
-- Additive only; no existing value changes. Undo: supabase/0025_down.sql
begin;

create or replace function partial_date_ok(
  d date, prec text, y int, m int, y_to int
) returns boolean
language sql immutable
as $$
  -- coalesce: a comparison with a missing value is NULL, which a check
  -- constraint would let through; NULL here means "not valid".
  select coalesce(case
    when prec is null then y is null and m is null and y_to is null
    when prec = 'full' then d is not null and y is null and m is null and y_to is null
    when prec = 'month' then d is null and y between 1800 and 2100
      and m between 1 and 12 and y_to is null
    when prec in ('year', 'approx_year') then d is null and y between 1800 and 2100
      and m is null and y_to is null
    when prec = 'year_range' then d is null and y between 1800 and 2100
      and y_to between y + 1 and 2100 and m is null
    when prec = 'unknown' then d is null and y is null and m is null and y_to is null
    else false
  end, false)
$$;

-- ---- People: birth (players, coaches, referees) and death (players, coaches)
do $$
declare t text;
begin
  foreach t in array array['players', 'coaches', 'referees'] loop
    execute format($f$
      alter table %1$I
        add column if not exists birth_precision text,
        add column if not exists birth_year int,
        add column if not exists birth_month int,
        add column if not exists birth_year_to int,
        add column if not exists birth_source_id uuid references sources on delete set null,
        add column if not exists birth_note text$f$, t);
    execute format('alter table %1$I drop constraint if exists %1$s_birth_partial', t);
    execute format(
      'alter table %1$I add constraint %1$s_birth_partial check (partial_date_ok(date_of_birth, birth_precision, birth_year, birth_month, birth_year_to))', t);
    execute format('create index if not exists %1$s_birth_year on %1$I (birth_year) where birth_year is not null', t);
  end loop;
  foreach t in array array['players', 'coaches'] loop
    execute format($f$
      alter table %1$I
        add column if not exists death_precision text,
        add column if not exists death_year int,
        add column if not exists death_month int$f$, t);
    execute format('alter table %1$I drop constraint if exists %1$s_death_partial', t);
    execute format(
      'alter table %1$I add constraint %1$s_death_partial check (partial_date_ok(death_date, death_precision, death_year, death_month, null))', t);
  end loop;
end $$;

-- ---- Periods: transfers / registrations, coaching spells, former club names
do $$
declare
  spec text[];
  specs text[][] := array[
    array['player_team_affiliations', 'start', 'start_date'],
    array['player_team_affiliations', 'end', 'end_date'],
    array['coaching_stints', 'start', 'start_date'],
    array['coaching_stints', 'end', 'end_date'],
    array['team_name_history', 'from', 'from_date'],
    array['team_name_history', 'to', 'to_date']
  ];
begin
  foreach spec slice 1 in array specs loop
    execute format($f$
      alter table %1$I
        add column if not exists %2$s_precision text,
        add column if not exists %2$s_year int,
        add column if not exists %2$s_month int$f$, spec[1], spec[2]);
    execute format('alter table %1$I drop constraint if exists %1$s_%2$s_partial', spec[1], spec[2]);
    execute format(
      'alter table %1$I add constraint %1$s_%2$s_partial check (partial_date_ok(%3$I, %2$s_precision, %2$s_year, %2$s_month, null))',
      spec[1], spec[2], spec[3]);
  end loop;
end $$;

commit;
