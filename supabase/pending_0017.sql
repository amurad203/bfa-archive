-- 0017_events_and_decisions.sql
-- Urgent phase of the admin's development brief (§34–36):
--   * golden / silver goals, goal period
--   * how a match was decided (decision_method), actual end minute,
--     score after regulation time
--   * cards as their own records (match_cards), independent of lineups,
--     plus documented team totals when names are unknown
--   * per-match, per-type data status (lineup status per team included)
--   * historical rules per competition season
--   * participation status on lineup rows
--   * save_match updates children by id instead of delete + recreate
--
-- Additive only: no table or column is dropped or renamed, no existing value
-- is overwritten. Existing lineup cards are COPIED into match_cards; the old
-- appearance columns are left as they are (no longer written by the form).
-- Runs as ONE transaction: it applies completely or not at all.
-- Undo: 0017_down.sql. New value lists use text + check, not enums, so they
-- can change later.

begin;

-- ---------------------------------------------------------------------------
-- Goals: decisive property (golden / silver) and period
-- ---------------------------------------------------------------------------
alter table goals
  add column if not exists decisive text
    check (decisive in ('golden', 'silver')),
  add column if not exists period text
    check (period in ('first_half', 'second_half', 'extra_time_1', 'extra_time_2'));

-- ---------------------------------------------------------------------------
-- Matches: decision method, end minute, score after regulation
-- ---------------------------------------------------------------------------
alter table matches
  add column if not exists decision_method text
    check (decision_method in (
      'regulation', 'extra_time', 'penalties', 'golden_goal', 'silver_goal',
      'away_goals', 'aggregate', 'replay', 'lots', 'administrative',
      'awarded', 'other', 'unknown')),
  add column if not exists ended_minute int check (ended_minute > 0),
  add column if not exists home_score_90 int check (home_score_90 >= 0),
  add column if not exists away_score_90 int check (away_score_90 >= 0);

-- Backfill only from what was already recorded; nothing is inferred.
update matches
   set decision_method = case decided_by
         when 'regulation' then 'regulation'
         when 'extra_time' then 'extra_time'
         when 'penalties'  then 'penalties'
         when 'walkover'   then 'awarded'
       end
 where decision_method is null
   and decided_by is not null;

-- ---------------------------------------------------------------------------
-- Appearances: participation status
-- ---------------------------------------------------------------------------
alter table appearances
  add column if not exists participation text
    check (participation in ('starter', 'substitute', 'played_role_unknown', 'squad_only'));

update appearances
   set participation = case when is_starter then 'starter' else 'substitute' end
 where participation is null;

-- ---------------------------------------------------------------------------
-- Cards
-- ---------------------------------------------------------------------------
create table if not exists match_cards (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  team_id uuid references teams,          -- nullable — side unknown
  player_id uuid references players,      -- null + coach_id null = unknown player
  coach_id uuid references coaches,
  card_type text not null
    check (card_type in ('yellow', 'second_yellow', 'red')),
  minute int check (minute >= 0),          -- nullable — never guess
  stoppage_minute int check (stoppage_minute >= 0),
  period text
    check (period in ('first_half', 'second_half', 'extra_time_1', 'extra_time_2', 'after_final_whistle')),
  person_role text not null default 'unknown'
    check (person_role in ('on_pitch', 'bench', 'substituted_off', 'coach', 'staff', 'unknown')),
  reason text,
  notes text,
  verification_status verification_status,
  migrated_from_appearance_id uuid,       -- set only for cards copied by 0017
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  constraint card_one_person check (player_id is null or coach_id is null)
);
create index if not exists match_cards_match on match_cards (match_id);
create index if not exists match_cards_player on match_cards (player_id);
create index if not exists match_cards_coach on match_cards (coach_id);

-- A documented team total when the carded players are not known.
create table if not exists match_card_totals (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  team_id uuid not null references teams,
  yellows int check (yellows >= 0),       -- nullable — unknown
  reds int check (reds >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  unique (match_id, team_id)
);

-- Copy every card recorded on a lineup row (idempotent).
-- Second-yellow sendoffs were stored as red = second yellow minute; they
-- become ONE 'second_yellow' card (which is itself the sending-off).
insert into match_cards (match_id, team_id, player_id, card_type, minute,
                         person_role, migrated_from_appearance_id, created_by)
select a.match_id, a.team_id, a.player_id, c.card_type, c.minute,
       'on_pitch', a.id, a.created_by
  from appearances a
  cross join lateral (values
    ('yellow', a.yellow_card_minute, a.yellow_card_minute is not null),
    ('second_yellow', a.second_yellow_minute, a.second_yellow_minute is not null),
    ('red', a.red_card_minute,
       a.red_card_minute is not null
       and (a.second_yellow_minute is null or a.red_card_minute <> a.second_yellow_minute))
  ) as c(card_type, minute, present)
 where c.present
   and a.deleted_at is null
   and not exists (
     select 1 from match_cards mc
      where mc.migrated_from_appearance_id = a.id
        and mc.card_type = c.card_type);

-- ---------------------------------------------------------------------------
-- Data status per match and type (lineup status per team lives here too)
-- ---------------------------------------------------------------------------
create table if not exists match_data_status (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches on delete cascade,
  team_id uuid references teams,          -- set for per-team types (lineup)
  data_type text not null
    check (data_type in ('goals', 'cards', 'substitutions', 'lineup', 'referees',
                         'coaches', 'attendance', 'penalties', 'shootout')),
  status text not null
    check (status in (
      -- every type
      'complete', 'partial', 'unavailable', 'none_confirmed', 'under_review',
      -- lineup only
      'starters_only', 'some_names', 'bench_only')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);
create unique index if not exists match_data_status_unique
  on match_data_status (match_id, data_type,
                        coalesce(team_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ---------------------------------------------------------------------------
-- Historical rules per competition season
-- ---------------------------------------------------------------------------
create table if not exists competition_rules (
  id uuid primary key default gen_random_uuid(),
  competition_season_id uuid not null unique references competition_seasons on delete cascade,
  match_minutes int check (match_minutes > 0),
  extra_time_minutes int check (extra_time_minutes >= 0),
  golden_goal boolean,                    -- null = not documented
  silver_goal boolean,
  away_goals boolean,
  penalty_shootout boolean,
  replays boolean,
  points_win numeric(4, 1),
  points_draw numeric(4, 1),
  points_loss numeric(4, 1),
  substitutions_allowed int check (substitutions_allowed >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users
);

-- A source can point at a single card (goals and substitutions already can).
alter type linkable_entity add value if not exists 'card';

-- ---------------------------------------------------------------------------
-- updated_at, RLS (authenticated read, editor/admin write), audit
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'match_cards', 'match_card_totals', 'match_data_status', 'competition_rules'
  ]
  loop
    execute format('drop trigger if exists set_updated_at on %I', t);
    execute format(
      'create trigger set_updated_at before update on %I
         for each row execute function set_updated_at()', t);
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "authenticated read" on %I', t);
    execute format(
      'create policy "authenticated read" on %I for select
         using (auth.uid() is not null)', t);
    execute format('drop policy if exists "editor insert" on %I', t);
    execute format(
      'create policy "editor insert" on %I for insert
         with check (is_editor_or_admin())', t);
    execute format('drop policy if exists "editor update" on %I', t);
    execute format(
      'create policy "editor update" on %I for update
         using (is_editor_or_admin()) with check (is_editor_or_admin())', t);
    execute format('drop policy if exists "editor delete" on %I', t);
    execute format(
      'create policy "editor delete" on %I for delete
         using (is_editor_or_admin())', t);
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format(
      'create trigger audit_%1$s after insert or update or delete on %1$s
         for each row execute function log_audit()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- v_player_stats: cards now come from match_cards (same columns as before)
-- ---------------------------------------------------------------------------
create or replace view v_player_stats
with (security_invoker = on) as
select
  a.player_id,
  a.team_id,
  m.season_id,
  count(*)                                             as appearances,
  count(*) filter (where a.is_starter)                as starts,
  count(*) filter (where not a.is_starter)            as sub_apps,
  sum(coalesce(a.minutes_played, 0))                  as minutes,
  coalesce(sum(c.yellows), 0)::bigint                 as yellows,
  coalesce(sum(c.reds), 0)::bigint                    as reds,
  coalesce(sum(g.goals), 0)                           as goals
from appearances a
join matches m on m.id = a.match_id and m.deleted_at is null
left join lateral (
  select count(*) as goals
  from goals g
  where g.match_id = a.match_id
    and g.scorer_player_id = a.player_id
    and g.is_own_goal = false
    and g.deleted_at is null
) g on true
left join lateral (
  -- A second yellow counts as a yellow AND a sending-off.
  select count(*) filter (where card_type in ('yellow', 'second_yellow')) as yellows,
         count(*) filter (where card_type in ('second_yellow', 'red'))    as reds
  from match_cards mc
  where mc.match_id = a.match_id and mc.player_id = a.player_id
) c on true
where a.deleted_at is null
group by a.player_id, a.team_id, m.season_id;

-- ---------------------------------------------------------------------------
-- save_match: children are matched by id (update / insert / delete the ones
-- no longer sent) instead of being deleted and recreated on every save, so
-- ids — and anything linked to them — survive. A child list that is absent
-- from the payload is left untouched (older clients keep working).
-- ---------------------------------------------------------------------------
create or replace function save_match(payload jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid := nullif(payload->>'id', '')::uuid;
  m jsonb := payload->'match';
  v_uid uuid := auth.uid();
begin
  if v_id is null then
    insert into matches (
      season_id, competition_season_id, tie_id, stage, match_date, kickoff_time,
      home_team_id, away_team_id, home_score, away_score, home_score_ht,
      away_score_ht, home_pens, away_pens, decided_by, score_is_awarded,
      stadium_id, is_neutral_venue, home_coach_id, away_coach_id, attendance,
      referee_name, status, verification_status, notes, photo_url,
      decision_method, ended_minute, home_score_90, away_score_90, created_by
    )
    values (
      nullif(m->>'season_id','')::uuid,
      nullif(m->>'competition_season_id','')::uuid,
      nullif(m->>'tie_id','')::uuid,
      nullif(m->>'stage',''),
      (m->>'match_date')::date,
      nullif(m->>'kickoff_time','')::time,
      (m->>'home_team_id')::uuid,
      (m->>'away_team_id')::uuid,
      nullif(m->>'home_score','')::int,
      nullif(m->>'away_score','')::int,
      nullif(m->>'home_score_ht','')::int,
      nullif(m->>'away_score_ht','')::int,
      nullif(m->>'home_pens','')::int,
      nullif(m->>'away_pens','')::int,
      nullif(m->>'decided_by','')::decided_by,
      coalesce((m->>'score_is_awarded')::boolean, false),
      nullif(m->>'stadium_id','')::uuid,
      coalesce((m->>'is_neutral_venue')::boolean, false),
      nullif(m->>'home_coach_id','')::uuid,
      nullif(m->>'away_coach_id','')::uuid,
      nullif(m->>'attendance','')::int,
      nullif(m->>'referee_name',''),
      coalesce(nullif(m->>'status','')::match_status, 'scheduled'),
      coalesce(nullif(m->>'verification_status','')::verification_status, 'under_review'),
      nullif(m->>'notes',''),
      nullif(m->>'photo_url',''),
      nullif(m->>'decision_method',''),
      nullif(m->>'ended_minute','')::int,
      nullif(m->>'home_score_90','')::int,
      nullif(m->>'away_score_90','')::int,
      v_uid
    )
    returning id into v_id;
  else
    update matches set
      season_id = nullif(m->>'season_id','')::uuid,
      competition_season_id = nullif(m->>'competition_season_id','')::uuid,
      tie_id = nullif(m->>'tie_id','')::uuid,
      stage = nullif(m->>'stage',''),
      match_date = (m->>'match_date')::date,
      kickoff_time = nullif(m->>'kickoff_time','')::time,
      home_team_id = (m->>'home_team_id')::uuid,
      away_team_id = (m->>'away_team_id')::uuid,
      home_score = nullif(m->>'home_score','')::int,
      away_score = nullif(m->>'away_score','')::int,
      home_score_ht = nullif(m->>'home_score_ht','')::int,
      away_score_ht = nullif(m->>'away_score_ht','')::int,
      home_pens = nullif(m->>'home_pens','')::int,
      away_pens = nullif(m->>'away_pens','')::int,
      decided_by = nullif(m->>'decided_by','')::decided_by,
      score_is_awarded = coalesce((m->>'score_is_awarded')::boolean, false),
      stadium_id = nullif(m->>'stadium_id','')::uuid,
      is_neutral_venue = coalesce((m->>'is_neutral_venue')::boolean, false),
      home_coach_id = nullif(m->>'home_coach_id','')::uuid,
      away_coach_id = nullif(m->>'away_coach_id','')::uuid,
      attendance = nullif(m->>'attendance','')::int,
      referee_name = nullif(m->>'referee_name',''),
      status = coalesce(nullif(m->>'status','')::match_status, 'scheduled'),
      verification_status = coalesce(nullif(m->>'verification_status','')::verification_status, 'under_review'),
      notes = nullif(m->>'notes',''),
      photo_url = nullif(m->>'photo_url',''),
      -- New fields: only when the client sends them.
      decision_method = case when m ? 'decision_method'
                             then nullif(m->>'decision_method','') else decision_method end,
      ended_minute = case when m ? 'ended_minute'
                          then nullif(m->>'ended_minute','')::int else ended_minute end,
      home_score_90 = case when m ? 'home_score_90'
                           then nullif(m->>'home_score_90','')::int else home_score_90 end,
      away_score_90 = case when m ? 'away_score_90'
                           then nullif(m->>'away_score_90','')::int else away_score_90 end
    where id = v_id;

    -- Match-level source links are plain rows without children: rebuild.
    if payload ? 'source_links' then
      delete from source_links where entity_type = 'match' and entity_id = v_id;
    end if;
  end if;

  -- ---- goals ---------------------------------------------------------------
  if payload ? 'goals' then
    delete from goals
     where match_id = v_id
       and id not in (select (x->>'id')::uuid
                        from jsonb_array_elements(payload->'goals') x
                       where nullif(x->>'id','') is not null);
    insert into goals (
      id, match_id, team_id, scorer_player_id, assist_player_id, minute,
      stoppage_minute, goal_type, is_penalty, is_own_goal, decisive, period,
      notes, created_by
    )
    select
      coalesce(nullif(g->>'id','')::uuid, gen_random_uuid()), v_id,
      (g->>'team_id')::uuid, nullif(g->>'scorer_player_id','')::uuid,
      nullif(g->>'assist_player_id','')::uuid, nullif(g->>'minute','')::int,
      nullif(g->>'stoppage_minute','')::int, nullif(g->>'goal_type','')::goal_type,
      coalesce((g->>'is_penalty')::boolean, false),
      coalesce((g->>'is_own_goal')::boolean, false),
      nullif(g->>'decisive',''), nullif(g->>'period',''),
      nullif(g->>'notes',''), v_uid
    from jsonb_array_elements(payload->'goals') as g
    on conflict (id) do update set
      team_id = excluded.team_id,
      scorer_player_id = excluded.scorer_player_id,
      assist_player_id = excluded.assist_player_id,
      minute = excluded.minute,
      stoppage_minute = excluded.stoppage_minute,
      goal_type = excluded.goal_type,
      is_penalty = excluded.is_penalty,
      is_own_goal = excluded.is_own_goal,
      decisive = excluded.decisive,
      period = excluded.period,
      notes = excluded.notes,
      deleted_at = null
    where goals.match_id = v_id;
  end if;

  -- ---- appearances (lineup) --------------------------------------------------
  -- Card columns are no longer written here; cards live in match_cards.
  if payload ? 'appearances' then
    delete from appearances
     where match_id = v_id
       and id not in (select (x->>'id')::uuid
                        from jsonb_array_elements(payload->'appearances') x
                       where nullif(x->>'id','') is not null);
    insert into appearances (
      id, match_id, team_id, player_id, is_starter, is_captain, participation,
      shirt_number, position, minute_in, minute_out, minutes_played,
      participated_minute_unknown, notes, created_by
    )
    select
      coalesce(nullif(a->>'id','')::uuid, gen_random_uuid()), v_id,
      (a->>'team_id')::uuid, (a->>'player_id')::uuid,
      coalesce((a->>'is_starter')::boolean, true),
      coalesce((a->>'is_captain')::boolean, false),
      nullif(a->>'participation',''),
      nullif(a->>'shirt_number','')::int, nullif(a->>'position',''),
      nullif(a->>'minute_in','')::int, nullif(a->>'minute_out','')::int,
      nullif(a->>'minutes_played','')::int,
      coalesce((a->>'participated_minute_unknown')::boolean, false),
      nullif(a->>'notes',''), v_uid
    from jsonb_array_elements(payload->'appearances') as a
    on conflict (id) do update set
      team_id = excluded.team_id,
      player_id = excluded.player_id,
      is_starter = excluded.is_starter,
      is_captain = excluded.is_captain,
      participation = excluded.participation,
      shirt_number = excluded.shirt_number,
      position = excluded.position,
      minute_in = excluded.minute_in,
      minute_out = excluded.minute_out,
      minutes_played = excluded.minutes_played,
      participated_minute_unknown = excluded.participated_minute_unknown,
      notes = excluded.notes,
      deleted_at = null
    where appearances.match_id = v_id;
  end if;

  -- ---- substitutions -----------------------------------------------------------
  if payload ? 'substitutions' then
    delete from substitutions
     where match_id = v_id
       and id not in (select (x->>'id')::uuid
                        from jsonb_array_elements(payload->'substitutions') x
                       where nullif(x->>'id','') is not null);
    insert into substitutions (
      id, match_id, team_id, minute, stoppage_minute, player_out_id,
      player_in_id, notes, created_by
    )
    select
      coalesce(nullif(s->>'id','')::uuid, gen_random_uuid()), v_id,
      (s->>'team_id')::uuid, nullif(s->>'minute','')::int,
      nullif(s->>'stoppage_minute','')::int, nullif(s->>'player_out_id','')::uuid,
      nullif(s->>'player_in_id','')::uuid, nullif(s->>'notes',''), v_uid
    from jsonb_array_elements(payload->'substitutions') as s
    on conflict (id) do update set
      team_id = excluded.team_id,
      minute = excluded.minute,
      stoppage_minute = excluded.stoppage_minute,
      player_out_id = excluded.player_out_id,
      player_in_id = excluded.player_in_id,
      notes = excluded.notes,
      deleted_at = null
    where substitutions.match_id = v_id;
  end if;

  -- ---- cards -------------------------------------------------------------------
  if payload ? 'cards' then
    delete from match_cards
     where match_id = v_id
       and id not in (select (x->>'id')::uuid
                        from jsonb_array_elements(payload->'cards') x
                       where nullif(x->>'id','') is not null);
    insert into match_cards (
      id, match_id, team_id, player_id, coach_id, card_type, minute,
      stoppage_minute, period, person_role, reason, notes, created_by
    )
    select
      coalesce(nullif(c->>'id','')::uuid, gen_random_uuid()), v_id,
      nullif(c->>'team_id','')::uuid, nullif(c->>'player_id','')::uuid,
      nullif(c->>'coach_id','')::uuid, c->>'card_type',
      nullif(c->>'minute','')::int, nullif(c->>'stoppage_minute','')::int,
      nullif(c->>'period',''), coalesce(nullif(c->>'person_role',''), 'unknown'),
      nullif(c->>'reason',''), nullif(c->>'notes',''), v_uid
    from jsonb_array_elements(payload->'cards') as c
    on conflict (id) do update set
      team_id = excluded.team_id,
      player_id = excluded.player_id,
      coach_id = excluded.coach_id,
      card_type = excluded.card_type,
      minute = excluded.minute,
      stoppage_minute = excluded.stoppage_minute,
      period = excluded.period,
      person_role = excluded.person_role,
      reason = excluded.reason,
      notes = excluded.notes
    where match_cards.match_id = v_id;
  end if;

  if payload ? 'card_totals' then
    delete from match_card_totals where match_id = v_id;
    insert into match_card_totals (match_id, team_id, yellows, reds, notes, created_by)
    select v_id, (t->>'team_id')::uuid, nullif(t->>'yellows','')::int,
           nullif(t->>'reds','')::int, nullif(t->>'notes',''), v_uid
    from jsonb_array_elements(payload->'card_totals') as t
    where nullif(t->>'yellows','') is not null or nullif(t->>'reds','') is not null;
  end if;

  -- ---- officials, shootout, missed penalties, data status (no child links) ----
  if payload ? 'officials' then
    delete from match_officials where match_id = v_id;
    insert into match_officials (match_id, referee_id, role, created_by)
    select v_id, (o->>'referee_id')::uuid, (o->>'role')::official_role, v_uid
    from jsonb_array_elements(payload->'officials') as o
    where nullif(o->>'referee_id','') is not null;
  end if;

  if payload ? 'shootout' then
    delete from shootout_kicks where match_id = v_id;
    insert into shootout_kicks (match_id, team_id, player_id, kick_order, scored, created_by)
    select v_id, (k->>'team_id')::uuid, nullif(k->>'player_id','')::uuid,
           (k->>'kick_order')::int, coalesce((k->>'scored')::boolean, false), v_uid
    from jsonb_array_elements(payload->'shootout') as k;
  end if;

  if payload ? 'missed_penalties' then
    delete from missed_penalties where match_id = v_id;
    insert into missed_penalties (match_id, team_id, player_id, minute, stoppage_minute, outcome, created_by)
    select v_id, (p->>'team_id')::uuid, nullif(p->>'player_id','')::uuid,
           nullif(p->>'minute','')::int, nullif(p->>'stoppage_minute','')::int,
           nullif(p->>'outcome','')::missed_penalty_outcome, v_uid
    from jsonb_array_elements(payload->'missed_penalties') as p;
  end if;

  if payload ? 'data_status' then
    delete from match_data_status where match_id = v_id;
    insert into match_data_status (match_id, team_id, data_type, status, notes, created_by)
    select v_id, nullif(d->>'team_id','')::uuid, d->>'data_type', d->>'status',
           nullif(d->>'notes',''), v_uid
    from jsonb_array_elements(payload->'data_status') as d
    where nullif(d->>'status','') is not null;
  end if;

  if payload ? 'source_links' then
    insert into source_links (
      source_id, entity_type, entity_id, snippet, page_or_timestamp, created_by
    )
    select
      (sl->>'source_id')::uuid, 'match', v_id, nullif(sl->>'snippet',''),
      nullif(sl->>'page_or_timestamp',''), v_uid
    from jsonb_array_elements(payload->'source_links') as sl;
  end if;

  return v_id;
end;
$$;

commit;
