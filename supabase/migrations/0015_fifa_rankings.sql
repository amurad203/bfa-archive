-- 0015_fifa_rankings.sql
-- Phase 5 of the ksa-team.com parity work.
--   * fifa_rankings: one row per national team per FIFA ranking release
--     (world rank, points, and optional Asian / Arab rank).
--   * countries.continent, so venue records can group by continent.

-- ---------------------------------------------------------------------------
-- Continents
-- ---------------------------------------------------------------------------
alter table countries
  add column if not exists continent text
  check (continent in ('asia', 'africa', 'europe', 'north_america', 'south_america', 'oceania'));

-- Geographic continent of the seeded countries (not the football
-- confederation — Australia stays in Oceania even though it plays in AFC).
update countries c
   set continent = v.continent
  from (values
    ('BH','asia'),('SA','asia'),('AE','asia'),('KW','asia'),('QA','asia'),
    ('OM','asia'),('YE','asia'),('IQ','asia'),('JO','asia'),('SY','asia'),
    ('LB','asia'),('PS','asia'),('IR','asia'),('JP','asia'),('KR','asia'),
    ('CN','asia'),('TH','asia'),('IN','asia'),('UZ','asia'),('ID','asia'),
    ('MY','asia'),
    ('EG','africa'),('LY','africa'),('TN','africa'),('DZ','africa'),
    ('MA','africa'),('SD','africa'),('NG','africa'),('GH','africa'),
    ('SN','africa'),('CM','africa'),
    ('FR','europe'),('DE','europe'),('ES','europe'),('GB','europe'),
    ('PT','europe'),('IT','europe'),
    ('BR','south_america'),('AR','south_america'),
    ('AU','oceania')
  ) as v(code, continent)
 where c.code = v.code
   and c.continent is null;

-- ---------------------------------------------------------------------------
-- FIFA rankings
-- ---------------------------------------------------------------------------
create table if not exists fifa_rankings (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams on delete cascade,
  ranking_date date not null,           -- the release date FIFA published
  world_rank int not null check (world_rank > 0),
  points numeric(8, 2),                 -- nullable — never guess
  confederation_rank int check (confederation_rank > 0), -- e.g. rank within AFC
  arab_rank int check (arab_rank > 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users,
  unique (team_id, ranking_date)
);
create index if not exists fifa_rankings_team_date
  on fifa_rankings (team_id, ranking_date desc);

drop trigger if exists set_updated_at on fifa_rankings;
create trigger set_updated_at before update on fifa_rankings
  for each row execute function set_updated_at();

alter table fifa_rankings enable row level security;
drop policy if exists "authenticated read" on fifa_rankings;
create policy "authenticated read" on fifa_rankings for select
  using (auth.uid() is not null);
drop policy if exists "editor insert" on fifa_rankings;
create policy "editor insert" on fifa_rankings for insert
  with check (is_editor_or_admin());
drop policy if exists "editor update" on fifa_rankings;
create policy "editor update" on fifa_rankings for update
  using (is_editor_or_admin()) with check (is_editor_or_admin());
drop policy if exists "editor delete" on fifa_rankings;
create policy "editor delete" on fifa_rankings for delete
  using (is_editor_or_admin());

drop trigger if exists audit_fifa_rankings on fifa_rankings;
create trigger audit_fifa_rankings after insert or update or delete on fifa_rankings
  for each row execute function log_audit();
