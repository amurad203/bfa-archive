-- 0002_enums.sql
-- All enum types used by the schema.

create type team_type as enum ('club', 'national_team');
create type age_category as enum ('senior', 'olympic', 'u23', 'u20', 'u17', 'u15', 'other');
create type player_position as enum ('GK', 'DF', 'MF', 'FW');
create type preferred_foot as enum ('right', 'left', 'both');

create type competition_type as enum ('league', 'cup', 'super_cup', 'tournament', 'qualifier', 'friendly');
create type competition_scope as enum ('local', 'gulf', 'arab', 'asian', 'world', 'friendly');

create type match_status as enum ('scheduled', 'played', 'postponed', 'cancelled', 'abandoned', 'walkover');
create type verification_status as enum ('verified', 'under_review', 'conflicting');
-- FIX (analysis §1): how a result was decided — needed to distinguish
-- regulation / extra time / penalty shootout / walkover.
create type decided_by as enum ('regulation', 'extra_time', 'penalties', 'walkover');

create type goal_type as enum ('open_play', 'header', 'free_kick', 'penalty', 'own_goal', 'other');

create type coach_role as enum ('head', 'interim', 'assistant', 'caretaker');

create type source_type as enum (
  'newspaper', 'book', 'photo', 'link', 'pdf', 'website',
  'video', 'document', 'interview', 'archive_photo'
);

create type linkable_entity as enum (
  'match', 'goal', 'appearance', 'substitution', 'player', 'team',
  'coach', 'stadium', 'competition', 'competition_season', 'season'
);

create type user_role as enum ('viewer', 'editor', 'admin');

create type stadium_surface as enum ('grass', 'turf');
