# Bahraini Football Archive — Build Spec
## أرشيف كرة القدم البحرينية

*Finalized spec for handoff to Claude Code. Original brief by project owner (in Arabic) has been consolidated, gaps closed, and technical decisions made.*

---

## 1. Project summary

A comprehensive Arabic-language historical archive and database for Bahraini football: local competitions, national teams, clubs in external tournaments, players, coaches, stadiums, matches, goals, lineups, substitutions, statistics, and sources.

**Not** a news site — this is a reference archive. Data-entry speed and accuracy are the top priorities; browsing/discovery is secondary.

**Primary user of admin panel:** the friend (curator), working mostly from an iPad.
**Primary user of public site:** Arabic-reading football researchers and fans.

---

## 2. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 18 + Vite + TypeScript | Fast dev, familiar from دوري اللجنة |
| Styling | Tailwind CSS, RTL config, Cairo or Tajawal font | Best Arabic support, logical properties handle RTL cleanly |
| Routing | React Router v6 | Standard |
| Forms | React Hook Form + Zod | Handles the complex match-entry form well |
| Data | TanStack Query | Cache + revalidation for read-heavy pages |
| Backend | Supabase (Postgres + Auth + Storage + RLS) | One dependency covers DB, auth, files, and row-level permissions |
| Hosting | Vercel (frontend), Supabase Cloud (backend) | Free tier is enough to launch |
| Search | Postgres full-text with Arabic config; client-side fuzzy for dropdowns | Server-side FTS for global search, fast local filtering inside dropdowns |
| Draft save | localStorage first, Supabase sync on debounce | Survives closed tabs / dropped connection on iPad |

**RTL:** set `dir="rtl"` on `<html>` globally. Use Tailwind's logical properties (`ms-*`, `me-*`, `ps-*`, `pe-*`) — no manual RTL patches per component.

---

## 3. Database schema

All tables use `uuid` primary keys (Postgres `gen_random_uuid()`), `created_at`/`updated_at` timestamps, and `created_by` (auth user) on user-generated rows. Omitted below for brevity.

### `seasons`
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| label | text, unique | e.g., "2024-2025", "2001-2002" |
| start_date, end_date | date | |
| notes | text | |

### `countries`
Reference table, seeded with ISO country data + Arabic names.
| column | type |
|---|---|
| code | text PK (ISO 3166-1 alpha-2) |
| name_ar, name_en | text |
| flag_emoji | text |

### `teams` — clubs and national teams unified
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| name_ar | text, required | |
| name_en | text | |
| short_name_ar | text | e.g., "المحرق" |
| team_type | enum('club','national_team') | |
| age_category | enum('senior','olympic','u23','u20','u17','u15','other') | required if `team_type = 'national_team'` |
| country_code | text FK → countries | default 'BH' |
| founded_year | int | nullable |
| home_stadium_id | uuid FK → stadiums | nullable |
| logo_url | text | Supabase Storage path |
| colors | jsonb | `{primary, secondary}` — optional |
| notes | text | |

**Rationale:** One table means matches, appearances, and stats join to a single entity. Filter by `team_type` for club vs national views.

### `players`
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| name_ar | text, required | |
| name_en | text | |
| known_as | text | e.g., "أبو الأهداف" |
| nationality_country_code | text FK | |
| second_nationality_code | text FK | nullable |
| date_of_birth | date | nullable — do not guess |
| position | enum('GK','DF','MF','FW') | nullable |
| preferred_foot | enum('right','left','both') | nullable |
| height_cm | int | nullable |
| photo_url | text | |
| notes | text | |

### `coaches`
| column | type |
|---|---|
| id, name_ar, name_en, nationality_country_code |
| date_of_birth (nullable), photo_url, notes |

### `stadiums`
| column | type |
|---|---|
| id, name_ar, name_en |
| city, country_code |
| capacity (nullable), surface (grass/turf, nullable) |
| opened_year (nullable), notes |

### `competitions`
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| name_ar, name_en | text | |
| competition_type | enum('league','cup','super_cup','tournament','qualifier','friendly') | |
| scope | enum('local','gulf','arab','asian','world','friendly') | |
| organizer | text | e.g., 'BFA','AFC','UAFA' |
| logo_url, notes | | |

### `competition_seasons` — a competition instance in a specific season
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| competition_id | FK | |
| season_id | FK | |
| format | text | e.g., 'round_robin_2legs', 'knockout' |
| champion_team_id | FK → teams | nullable |
| runner_up_team_id | FK → teams | nullable |
| top_scorer_player_id | FK → players | nullable |
| notes | | |

Unique constraint on (competition_id, season_id).

### `matches`
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| season_id | FK | |
| competition_season_id | FK | nullable — for pure friendlies |
| stage | text | 'group_a', 'round_16', 'quarterfinal', 'semifinal', 'final', 'matchday_10' etc. |
| match_date | date | required |
| kickoff_time | time | nullable |
| home_team_id, away_team_id | FK → teams | |
| home_score, away_score | int | nullable if not played |
| home_score_ht, away_score_ht | int | half-time, nullable |
| stadium_id | FK | nullable |
| is_neutral_venue | bool | default false |
| home_coach_id, away_coach_id | FK → coaches | nullable |
| attendance | int | nullable |
| referee_name | text | nullable |
| status | enum('scheduled','played','postponed','cancelled','abandoned','walkover') | |
| verification_status | enum('verified','under_review','conflicting') | default 'under_review' |
| notes | text | |

### `goals`
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| match_id | FK | |
| team_id | FK | which team scored — needed because own goals credit the *opposing* team's score but the scorer belongs to the other team |
| scorer_player_id | FK → players | nullable — for unknown scorers |
| assist_player_id | FK → players | nullable |
| minute | int | nullable — do not guess |
| stoppage_minute | int | nullable — e.g., 45+2 → minute=45, stoppage=2 |
| goal_type | enum('open_play','header','free_kick','penalty','own_goal','other') | |
| is_penalty | bool | derived-safe: keep as explicit column for filtering |
| is_own_goal | bool | |
| notes | text | |

### `appearances` — one row per player per match
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| match_id, team_id, player_id | FK | |
| is_starter | bool | |
| shirt_number | int | nullable |
| position | text | nullable — position in this specific match |
| minute_in | int | nullable — 0 for starters played full, actual minute for subs |
| minute_out | int | nullable — 90 for full match, actual minute for subbed off |
| minutes_played | int | nullable, computed if minute_in/out known, stored if manually entered |
| participated_minute_unknown | bool | default false — for "played but exact minute unknown" case |
| yellow_card_minute | int | nullable |
| second_yellow_minute | int | nullable |
| red_card_minute | int | nullable |
| notes | text | |

Unique on (match_id, player_id).

### `substitutions`
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| match_id, team_id | FK | |
| minute, stoppage_minute | int | nullable |
| player_out_id, player_in_id | FK → players | |
| notes | | |

### `coaching_stints`
| column | type |
|---|---|
| id, coach_id, team_id |
| start_date, end_date (nullable) |
| role: enum('head','interim','assistant','caretaker') |
| notes |

### `player_team_affiliations`
| column | type |
|---|---|
| id, player_id, team_id |
| start_date, end_date (nullable) |
| shirt_number (nullable), transfer_type (nullable), notes |

### `standings` — historical league tables
Store even for seasons where match data is incomplete.
| column | type |
|---|---|
| id, competition_season_id, team_id |
| position, played, wins, draws, losses, goals_for, goals_against, points |
| notes |

### `sources`
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| source_type | enum('newspaper','book','photo','link','pdf','website','video','document','interview','archive_photo') | |
| title | text, required | |
| author | text | nullable |
| publication | text | nullable — newspaper/journal name |
| publication_date | date | nullable |
| url | text | nullable |
| file_path | text | nullable — Supabase Storage |
| language | text | 'ar','en', etc. |
| notes | text | |

### `source_links` — polymorphic attachment
| column | type | notes |
|---|---|---|
| id | uuid PK | |
| source_id | FK → sources | |
| entity_type | enum('match','goal','appearance','substitution','player','team','coach','stadium','competition','competition_season','season') | |
| entity_id | uuid | not a real FK — validate in app layer + optional Postgres trigger |
| snippet | text | relevant quote or context |
| page_or_timestamp | text | nullable |
| notes | | |

Index on (entity_type, entity_id) for fast lookup on entity pages.

### `profiles` — extends Supabase auth
| column | type |
|---|---|
| id (auth.users FK) |
| display_name |
| role: enum('viewer','editor','admin') default 'viewer' |
| notes |

### `match_drafts` — auto-save
| column | type |
|---|---|
| id, user_id (FK) |
| draft_json (jsonb) |
| updated_at |

Delete after successful match save; only one active draft per user at a time.

---

## 4. Application structure

### Public routes (no auth)
```
/                                 Home (search + top-level nav)
/search?q=...                     Global search results
/seasons                          All seasons list
/seasons/:label                   Single season page
/competitions                     All competitions
/competitions/:id                 Competition overview + season list
/competitions/:id/:seasonLabel    Competition-season (standings, matches, top scorers)
/clubs                            All clubs
/clubs/:id                        Club page (tabs: seasons, matches, squad, honors, external)
/national-teams                   Landing (senior, olympic, U20, U17)
/national-teams/:category         National team page
/players                          All players (filterable)
/players/:id                      Player page
/coaches/:id                      Coach page
/stadiums                         All stadiums
/stadiums/:id                     Stadium page
/matches/:id                      Match page (score, lineups, goals, sources)
/external-participations          Filterable list (by club/season/competition/country/stage)
/sources                          Sources browser
/head-to-head?team1=&team2=       Two-team H2H page
```

### Admin routes (auth required)
```
/admin                            Dashboard (recent matches, drafts, unverified items)
/admin/matches                    Match list + filters
/admin/matches/new                Match entry — PRIMARY PAGE
/admin/matches/:id/edit           Edit
/admin/teams, /players, /coaches, /stadiums, /competitions, /seasons, /sources
/admin/import                     Excel import
/admin/users                      (admin role only) role management
```

---

## 5. Match entry — detailed UX

**This is the most-used page. Design brief: iPad-first, keyboard-optional, no data loss.**

### Layout
Single-page form, vertically scrolling, divided into collapsible sections:

1. **Basic info** — season, section (local competition / national team / friendly / external), date, competition, stage, teams, score, stadium, match type, coaches, status, notes
2. **Goals** — auto-generated slots based on score
3. **Lineup — home** (only if section = "national team" for MVP; expand later)
4. **Lineup — away** (only for national team matches for MVP)
5. **Substitutions**
6. **Sources**

### Dropdown behavior (critical)
Every entity reference uses a **searchable combobox** with these features:

- Types-to-filter (server-side FTS for players, client-side for smaller lists)
- Shows Arabic name primary, English name as subtitle
- Recent selections at top
- **"+ إضافة جديد" ("Add new") appears as the last item** when no match, or always at the bottom of the list

**Add-new modal behavior:**
- Opens as a bottom sheet on iPad, dialog on desktop
- Form contains only the minimum required fields for that entity type (see below)
- On save: entity is created, dropdown auto-selects the new entity, modal closes, main form state is preserved
- If save fails, modal stays open with error inline — no data loss

**Minimum required fields for inline creation:**
| Entity | Required |
|---|---|
| Team | name_ar, team_type, country_code (defaults BH) |
| Player | name_ar, nationality_country_code |
| Coach | name_ar, nationality_country_code |
| Stadium | name_ar, city, country_code |
| Competition | name_ar, competition_type, scope |

All other fields defer to the entity's full edit page.

### Section = "national team" — extra field
Shows a required dropdown: **"المنتخب"** with options senior / olympic / U20 / U17 / other. This selection just filters the team dropdowns to the corresponding national team, and defaults the home team to the Bahrain team of that category.

### Auto-generated goal slots
When user enters a score, the goals section auto-renders `home_score + away_score` slots. First `home_score` are pre-tagged to home team, remaining to away team. User can:
- Reorder within a team (drag handle, or move up/down buttons)
- Delete a slot (adjusts the score)
- Leave the scorer blank (unknown scorers case)
- Set `minute` to null with a checkbox "الدقيقة غير معروفة"

If the goals section total ever mismatches the entered score, show an inline warning banner — but don't block saving. The verification workflow catches this.

### Lineup builder (national team matches)
- 11 slots pre-generated for starters
- Each slot: player dropdown (with add-new), shirt number, position, notes, cards
- "+ إضافة بديل" button adds a substitute row: player + minute in + minute out + participated_minute_unknown checkbox
- Substitution linkage: when a substitute is added, offer an optional "بديل لـ" dropdown of current starters — creates a linked row in `substitutions` table

### Auto-save
- Debounced 1.5s after any change → write to `localStorage` under key `match_draft_{user_id}`
- Every 30s → sync to `match_drafts` table
- On page load, if a draft exists: show banner "لديك مسودة لم تُحفظ من [timestamp] — استعادة | تجاهل"
- On successful save of match: delete draft

### Save flow
- Validate with Zod: only required fields (date, home_team, away_team, score if status=played, competition_season if not friendly)
- Warnings (non-blocking): score/goals mismatch, no sources attached, unusual date, duplicate detection (same date + same teams)
- On save: single Postgres transaction inserts match, goals, appearances, substitutions
- Redirect to `/matches/:id` with success toast

### Delete confirmation
Always double-confirm with typed team name for matches, and simple confirm modal for other entities. Never delete without confirmation.

---

## 6. Auto-calculations

**Approach:** store raw facts (matches, goals, appearances) — compute aggregates via Postgres **views** and **materialized views**. TanStack Query caches per-entity aggregates on the frontend.

### Views (real-time)
- `v_player_stats` — per (player_id, season_id?, team_id?): apps, starts, sub_apps, minutes, goals, yellows, reds
- `v_player_international_stats` — filtered to national team appearances
- `v_coach_stats` — per (coach_id, team_id?): matches, W/D/L, GF, GA, titles
- `v_team_head_to_head` — per (team_a_id, team_b_id): played, W/D/L, GF, GA
- `v_stadium_stats` — per stadium: matches, goals, top team, top scorer
- `v_top_scorers` — per competition_season: player, goals

### Materialized views (rebuild on write)
- `mv_player_career_totals` — all-time totals per player, refreshed on match/goal/appearance insert (via trigger, debounced)
- `mv_team_all_time` — team all-time record

### Computed at query time
- Head-to-head between any two teams (accepts filters: competition, stadium, season range)
- "Players who started most often together" — this needs a self-join on appearances; a dedicated view or scheduled job

---

## 7. Sources system

Every historical fact can be linked to one or more sources via `source_links`. On any entity page (match, player, goal, etc.), a "المصادر" tab lists all linked sources, grouped by source type, with snippets.

**Verification status flow:**
- New records default `verification_status = 'under_review'`
- Editor can mark `verified` after linking ≥1 source
- If two sources conflict, editor marks `conflicting` and adds a note explaining the disagreement — do not silently pick one
- Admin dashboard has a "قيد المراجعة" queue

**Unknown information rule (from brief):** never guess. Every nullable field remains null until a source is found. UI displays "—" or "غير معروف" for null values.

---

## 8. Auth & roles

Supabase Auth with email/password only for MVP (magic-link optional later).

Three roles in `profiles.role`:
- **viewer** — public site only, cannot access `/admin/*`
- **editor** — full read/write on all archive data, cannot manage users
- **admin** — everything, including user role management

### Row-Level Security policies
- Public tables (matches, players, teams, etc.): `SELECT` open to `anon`, `INSERT/UPDATE/DELETE` requires role ≥ editor
- `profiles`: user can read own row; admin can read/update all
- `match_drafts`: user can only see/modify their own
- `sources`: same as public tables

Public site fetches with the anon key. Admin panel uses authenticated session.

---

## 9. MVP build order

Split into phases so the friend gets value fast and you don't build a giant thing before validating the UX.

### Phase 1 — Foundational MVP (target: friend can enter matches end-to-end)
1. Supabase project, schema migrations, seed reference data (countries, Bahraini clubs, Bahrain stadiums, national teams, common competitions)
2. Auth + role setup
3. Admin shell with navigation
4. Entity admin pages: teams, players, coaches, stadiums, competitions, seasons (basic CRUD)
5. **Match entry page** — the priority; searchable dropdowns with inline add-new; auto-generated goal slots; auto-save; sources attachment; **optional lineup section** (11 starter slots + subs, all fields optional, section can be skipped entirely and filled in later)
6. Match detail public page (`/matches/:id`) — renders whatever data exists; missing sections just don't render
7. Home page with search + latest matches

### Phase 2 — Public browsing
8. Club, player, coach, stadium, competition, competition-season pages
9. National teams section (public pages)
10. Season page with aggregated views
11. Global search
12. Head-to-head page

### Phase 3 — Archive-grade features
13. External participations filterable browser
14. Standings entry for historical seasons where matches aren't fully populated
15. Verification workflow UI (queue, conflict resolution)
16. **Filter-based advanced search** — a builder UI (`team = X AND opponent = Y AND stadium = Z AND player scored`) that answers the sample questions in the brief without natural-language parsing
17. Advanced stats (top scorers per competition-season, "played together most" query)
18. User management UI

### Phase 4 — Polish and later niceties
19. Print-friendly match report layout
20. Sitemap + basic SEO
21. Automated backup job (Supabase → S3/Drive)
22. Excel import/export (deferred — no historical Excel data to import; export becomes useful once the archive has volume)

---

## 10. Open questions — status

Resolved with the friend:
- ✅ **No existing historical data** — no Excel/Word/notebook to import. Import feature dropped from Phase 1, deferred to Phase 4 as export-only.
- ✅ **Everything optional** — lineup, goals, coaches, stadium, sources all optional per match. Only date + two teams + status required. See section 12.
- ✅ **Seed data** — Bahraini clubs and Bahrain stadiums are seeded on day one (see section 11).
- ✅ **Advanced search** — filter-based only. No natural-language interface. Phase 3, item 16.

Not blocking Phase 1 — decide during or after:
- **Bilingual names** — safe default: Arabic required, English optional per entity. Confirm with friend when convenient.
- **Multiple editors on day one** — safe default: single editor (the friend). RLS is in place regardless, so adding editors later is a role change, not a rewrite.
- **Public or invite-only** — safe default: public site (anon read), admin behind auth. Flip to invite-only is one RLS policy change.
- **Photos** — safe default: `photo_url`/`logo_url` fields exist and accept Supabase Storage paths. Uploading UI can wait; the friend can paste URLs in the meantime.
- **Domain** — start on `vercel.app` subdomain. Register a real domain when ready — Vercel makes swapping trivial.
- **Backups** — Supabase free tier is fine for MVP. Add a scheduled `pg_dump` to Drive/S3 in Phase 4.

---

## 11. Seed data plan

Before first match entry, seed these:

- **Countries** — full ISO list with Arabic names (~250 rows) — generate from a static JSON
- **Seasons** — 1970-1971 through 2025-2026 as a starter (~55 rows)
- **Bahraini clubs** — seed the full current Premier League + First Division set. Starter list (confirm/adjust with friend before running the seed migration):
  المحرق، الرفاع، النجمة، المنامة، الحد، البسيتين، الشباب، الأهلي، الحالة، مالكية، الرفاع الشرقي، سترة، الاتحاد، البحرين، التضامن، بني جمرة، الخالدية، قلالي، عالي، مدينة عيسى
- **National teams** — Bahrain senior, olympic, U23, U20, U17 (5 rows in `teams` with `team_type='national_team'`)
- **Bahrain stadiums** — seed all currently-used Bahraini stadiums. Starter list:
  استاد البحرين الوطني، مدينة خليفة الرياضية، استاد النادي الأهلي، استاد المحرق، استاد الرفاع، استاد مدينة عيسى الوطني، استاد النجمة، ملعب نادي البحرين
  (Friend to confirm exact names + capacities before seeding — do not guess.)
- **Common competitions**:
  - الدوري الممتاز (league, local)
  - كأس جلالة الملك (cup, local)
  - كأس السوبر (super_cup, local)
  - كأس الاتحاد (cup, local)
  - دوري الدرجة الأولى (league, local)
  - كأس الاتحاد الآسيوي (cup, asian)
  - دوري أبطال آسيا (league, asian) — historically qualification only
  - كأس الخليج للأندية (cup, gulf)
  - كأس محمد السادس للأندية (cup, arab)

Seed via SQL migration files so environment setup is repeatable.

---

## 12. Non-negotiables (from friend's brief — worth restating)

- **Everything is optional except the bare minimum.** For a match, the only required fields are `match_date`, `home_team_id`, `away_team_id`, and `status`. Score, goals, lineups, coaches, stadium, sources — all optional and can be filled in at any time later. A match can be saved with just a date and two teams, and enriched over weeks or years. No form on the site should block save on anything except those four fields.
- **Never guess.** Unknown = null, always.
- **Never lose data.** Auto-save + explicit save + delete-confirm + soft-delete-with-audit (later).
- **iPad-first for admin.** Tap targets ≥ 44px, dropdowns full-width on narrow screens, no hover-only affordances.
- **Fast dropdowns with inline add-new** across every entity reference.
- **IDs are internal.** Never surface a UUID to the user.
- **Arabic RTL, throughout.** Numbers stay LTR by default, dates in Arabic locale.

---

## 13. Handoff notes for Claude Code

When you paste this into Claude Code:

- Start with `supabase init` + migrations for the schema in section 3
- Scaffold the Vite + React + TS + Tailwind project with RTL config
- Build Phase 1 items 1-4 first — get the shell running with auth and one entity CRUD (teams) end-to-end before touching the match entry page
- The match entry page (Phase 1, item 5) is the biggest piece — plan it as its own multi-day sub-project with the searchable combobox as a shared component that all other admin pages will also use
- Write Postgres migrations, not ORM migrations — keep the schema portable and reviewable
- Set up ESLint + Prettier + a `check` script from day one; enforce it before every commit

Good luck.
