-- 0004_indexes.sql
-- Trigram indexes for name search (analysis §4) + hot-path FK lookups.

-- Trigram on normalized Arabic names — typo-tolerant fuzzy search.
create index teams_name_ar_trgm on teams using gin (name_ar_normalized gin_trgm_ops);
create index players_name_ar_trgm on players using gin (name_ar_normalized gin_trgm_ops);
create index coaches_name_ar_trgm on coaches using gin (name_ar_normalized gin_trgm_ops);
create index stadiums_name_ar_trgm on stadiums using gin (name_ar_normalized gin_trgm_ops);
create index competitions_name_ar_trgm on competitions using gin (name_ar_normalized gin_trgm_ops);

-- English names too, where present.
create index teams_name_en_trgm on teams using gin (name_en gin_trgm_ops);
create index players_name_en_trgm on players using gin (name_en gin_trgm_ops);

-- source_links: fast lookup on entity pages.
create index source_links_entity on source_links (entity_type, entity_id);
create index source_links_source on source_links (source_id);

-- Match browsing / joins.
create index matches_date on matches (match_date);
create index matches_competition_season on matches (competition_season_id);
create index matches_home_team on matches (home_team_id);
create index matches_away_team on matches (away_team_id);
create index matches_tie on matches (tie_id);
create index matches_not_deleted on matches (match_date) where deleted_at is null;

create index goals_match on goals (match_id);
create index goals_scorer on goals (scorer_player_id);
create index appearances_match on appearances (match_id);
create index appearances_player on appearances (player_id);
create index substitutions_match on substitutions (match_id);

create index competition_seasons_season on competition_seasons (season_id);
create index standings_competition_season on standings (competition_season_id);
create index coaching_stints_coach on coaching_stints (coach_id);
create index player_team_affiliations_player on player_team_affiliations (player_id);
