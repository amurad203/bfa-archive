# Database

Plain Postgres migrations in `migrations/`, applied in filename order. They run
on Supabase via the CLI or by pasting into the SQL editor.

## With the Supabase CLI

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

## Without the CLI

Open the Supabase dashboard → SQL Editor and run each file in `migrations/` in
order (0001 → 0007).

## Migration map

| File | Contents |
|------|----------|
| 0001 | Extensions (`pgcrypto`, `pg_trgm`) + `normalize_ar()` + role helpers |
| 0002 | Enum types |
| 0003 | Tables (with the schema fixes — see below) |
| 0004 | Indexes (trigram name search + FK lookups) |
| 0005 | Row-Level Security policies + auth-user → profile trigger |
| 0006 | Aggregate views + `mv_player_career_totals` |
| 0007 | Seed reference data (countries subset, seasons, clubs, national teams, stadiums, competitions) |
| 0008 | `save_match(payload)` — atomic match + children write |
| 0009 | Private site: reads require a logged-in user |
| 0010 | Storage bucket + photo columns |
| 0011 | `audit_log` + change-history triggers |
| 0012 | `save_match` hard-deletes children on re-save |
| 0013 | Default null nationality/country to BH |
| 0014 | Match details: `referees` + `match_officials`, captain flag, `shootout_kicks`, `missed_penalties`; `save_match` writes them |
| 0015 | `fifa_rankings` (world / confederation / Arab rank per release) + `countries.continent` |
| 0016 | All countries (ISO 3166-1 + Kosovo + England/Scotland/Wales/N. Ireland) with Arabic names, flags, continents |
| 0017 | Golden/silver goals, decision method, end minute, 90-min score; `match_cards` + `match_card_totals` (cards without lineups); `match_data_status`; `competition_rules`; `appearances.participation`; `save_match` keeps child ids. Undo: `supabase/0017_down.sql`. Tested with `supabase/local-test/` |
| 0018 | Phase 2 profile fields: players (birthplace, death date, alt names, other positions, status), coaches (+ link to player page), referees (career and international years), stadiums (former names, photo, status, location), competitions (former names, founded year, tier), `standings.movement`; new `individual_awards` and `stadium_capacities`. Additive only. Undo: `supabase/0018_down.sql` |
| 0019 | Admin-designated records: `rivalries` (derbies), `families` + `family_members`, `teams.status/dissolved_year/revived_year`, `team_lineage` (merger/split/rename/revival; records combined only when flagged). Additive only. Undo: `supabase/0019_down.sql` |
| 0020 | Sources and archive: `source_links.verification/image_path`, `data_claims` (conflicting accounts with an accepted version and reason), `media_items` + `media_links` (photo/press archive; items without cleared rights readable by editors only), `conflicting` data status, admin-only `merge_players()`. Additive. Undo: `supabase/0020_down.sql` (enum values stay) |
| 0021 | Admin-only `merge_coaches()` and `merge_referees()` (same safeguards as `merge_players()`: all links moved, spellings kept as alternative names, audited); change history now covers `coaches`. No data changes. Undo: `supabase/0021_down.sql` |
| 0022 | Change history for 18 more tables (goals, lineups, substitutions, officials, missed penalties, shootouts, sources and links, stadiums, competitions, editions, seasons, standings, coaching stints, affiliations, name history, ties, countries); `log_audit()` now skips updates that change only `updated_at`. `profiles` and drafts excluded. No data changes. Undo: `supabase/0022_down.sql` |
| 0023 | `match_incidents`: injuries (with whether the player left the pitch), interruptions, crowd incidents and other events, recorded without a lineup; soft delete, audited. `merge_players()` now moves incidents and no longer fails for two records with the same name and no alternative spellings. Undo: `supabase/0023_down.sql` |
| 0024 | `manual_records`: records entered by hand from sources, optionally attached to a calculated record (shown beside it, never replacing it); soft delete, audited. `merge_players()` / `merge_coaches()` move their links. Undo: `supabase/0024_down.sql` |
| 0025 | Partial historical dates (Phase 2 §3): `partial_date_ok()` plus `<x>_precision/_year/_month` (and `birth_year_to`, `birth_source_id`, `birth_note`) for birth dates of players, coaches and referees, death dates of players and coaches, and the two ends of transfers, coaching spells and former club names. A check constraint refuses any inconsistent or invented date. Additive; existing values unchanged. Undo: `supabase/0025_down.sql` |
| 0026 | Groups and supplementary results (Phase 2 §2): `edition_groups`, `edition_group_teams`, `group_standings` (official group tables with a note on differences), `supplementary_results` (results recorded only to complete groups, matrices and brackets — a separate table, so never in the Bahraini statistics; dates optional and partial), `competition_rules.tiebreakers`, optional `matches.group_id`, and `convert_supplementary()` (to an archive match, keeping result and source, no duplicate). Additive. Undo: `supabase/0026_down.sql` |

## Schema fixes applied on top of the spec

These came out of the pre-build analysis:

- **Penalty shootouts** — `matches.home_pens` / `away_pens` + `decided_by` enum,
  kept out of `goals` so top-scorer stats never count shootout kicks.
- **Score provenance** — `matches.score_is_awarded` distinguishes an awarded
  walkover score from one played on the pitch.
- **Points deductions** — `standings.points_adjustment` + `adjustment_reason`.
- **Two-legged ties** — optional `ties` table + `matches.tie_id`.
- **Name history** — optional `team_name_history` so old match pages can show a
  club's period-correct name.
- **Soft delete** — `deleted_at` on `matches`, `goals`, `appearances`,
  `substitutions` (honors the "never lose data" non-negotiable); public reads
  hide deleted rows, editors can still see/restore them.
- **Role escalation guard** — trigger blocks non-admins from changing their own
  `profiles.role`.
- **Arabic search** — `normalize_ar()` + trigram indexes instead of a
  non-existent built-in `arabic` FTS config.

## After first setup

Create your own user in Supabase Auth, then promote it in the SQL editor:

```sql
update profiles set role = 'admin' where id = '<your-auth-user-id>';
```
