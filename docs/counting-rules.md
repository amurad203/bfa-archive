# Counting rules

How the Bahraini Football Archive turns recorded data into statistics (admin
brief §32, §34–36). Every figure on the site is built from **documented data
only**. Where data is missing, the site leaves it out. It never fills the gap
with zero or with an assumed value.

Rules marked ✅ are checked automatically by the test suite (`npm test`,
`src/lib/counting.test.ts` and `src/lib/quality.test.ts`). A change that breaks
one fails the tests.

## Results

- ✅ A match counts towards results only when its status is "played" and **both**
  scores are recorded. A match with no score has no result. It is never
  treated as a 0–0 draw.
- ✅ Postponed, cancelled and abandoned matches never count as results.
- A **walkover** (status "walkover") is not counted as a played match. Records
  pages list walkovers and administrative results separately.
- An **awarded score** on a played match (the "score is awarded" flag) counts as
  the official result and is also listed under administrative results.
- ✅ A drawn match decided by a **penalty shootout** stays a draw in W/D/L
  figures. The shootout decides only who goes through (the match "winner" in
  knockout views).
- ✅ The **decision method** is the one recorded on the match (normal time,
  extra time, golden goal, silver goal, penalties, away goals, aggregate,
  replay, lots, administrative). If none is recorded but a shootout score is,
  the method is penalties. Otherwise it is "not recorded". It is never guessed.

## Goals

- Goals are credited to the team they count for.
- An **own goal** counts for the team that benefited. It never counts in the
  scorer's goal tally, and it is shown separately on player pages.
- A goal with an unknown scorer still counts in the score, but in no player's
  tally.
- ✅ Recording fewer goals than the score is normal (scorers unknown). Recording
  more goals than the score is flagged as an error.

## Appearances (who played)

A player has played in a match when there is **any** evidence of it, even
without a lineup (brief §35):

- ✅ a lineup entry as starter or substitute (a squad-only entry does not count)
- ✅ coming on as a substitute
- ✅ scoring, including an own goal (counted for the scorer's own team, the
  opposite of the team credited with the goal)
- ✅ an assist, except on an own goal
- ✅ a card received while on the pitch (a card on the bench does not count)
- ✅ an injury recorded for a named player (other incidents, such as crowd
  incidents, are not evidence)
- going off as a substitute

✅ However much evidence there is, one player in one match is **one**
appearance. Their role is starter or substitute when the lineup says so, and
"role unknown" otherwise.

## Minutes played

Minutes are **never assumed** (brief §36):

- ✅ A starter is credited with the full match only when that team's
  substitutions are marked **complete** (or "none, confirmed") for the match.
  Otherwise their minutes are unknown.
- ✅ A recorded substitution or sending-off gives exact minutes even when the
  substitution list is incomplete.
- ✅ The end of the match is the recorded end minute when there is one.
  Otherwise it is 120 after extra time and 90 for a normal match. It is
  **unknown** for golden-goal, silver-goal and shootout matches, so full-match
  minutes are unknown there unless the end minute is recorded.
- ✅ A player who left at an unknown minute, or a substitute whose entry minute is
  unknown, has unknown minutes. They are never given the full match.
- Re-saving a match never erases minutes already saved. When the form cannot
  work them out, the stored minutes are kept for the same player in the same
  role.
- Minute totals add up known minutes only. The admin review queue lists the
  matches that have appearances with unknown minutes.

## Ages and partial dates

- ✅ A birth date can be complete, a month and year, a year only, an
  approximate year, a range of years, or documented as unknown. It is never
  completed with an invented day or month, and the database refuses one.
- ✅ An exact age (years, months, days) comes only from a full birth date and
  a full match date. A month, a year or a range gives the possible completed
  years (born 1958, playing on 15 March 1980: 21 or 22). An approximate year
  gives an approximate age.
- ✅ Age records rank exact ages only. People with a partial birth date who
  could beat the record are listed apart with their possible ages, and the
  record says it may change.
- ✅ A year-only birth counts in searches for that year and its decade; an
  approximate year or an overlapping range is marked uncertain.
- ✅ Two people with birth years that cannot overlap are never suggested as
  duplicates.

## Cards

- A team's cards in a match come from the **documented totals** when they are
  recorded, and otherwise from the individual cards.
- Coaches' cards are kept apart from players' cards.
- ✅ A card after a sending-off for the same player is flagged for review.

## League tables and points

- ✅ Only league competitions count in the all-time table.
- ✅ For each club and season, a **recorded final table** takes precedence over
  the documented matches. Seasons without one are computed from the matches
  that are documented.
- ✅ Points follow the season's own system (for example 2 points for a win) when
  it is recorded in the season's rules. The uniform view uses 3-1-0 for every
  season. When a season's system is not recorded, 3-1-0 is used and the page
  says how many seasons that applies to.
- ✅ **Points deductions** recorded on the final table apply in both views, with
  their reason. Official points are shown alongside the computed points.

## Groups and supplementary results

- ✅ A group table counts archive matches and supplementary results together
  (a supplementary result completes a group, a matrix or a bracket, e.g. a
  match between two foreign clubs). Supplementary results never count in the
  Bahraini archive's statistics, records, head-to-heads, player, coach or
  referee figures, or "on this day"; they live in their own table.
- ✅ Points follow the edition's recorded system; ties are broken in the
  edition's recorded order (head-to-head, goal difference, goal ratio, goals
  scored, wins). Without a recorded order, goal difference then goals scored
  is used and the page says it is a default. Teams still level share a place.
- ✅ A result with an unknown score never counts and shows as "؟", never 0–0.
- ✅ "Complete the group" suggests only the pairings missing for the group's
  format (once, or home and away) and can be edited before saving.
- The official table from the sources is kept beside the computed one; a
  difference is shown with its documented reason, and no result is invented
  to make them match.
- ✅ A knockout tie joins its legs; the team through is the one the record
  names, or the one the aggregate or a shootout decides — otherwise none.

## Rules recorded per season

When rules are recorded for a competition season (golden or silver goal, away
goals, shootouts, replays, extra time), the match form warns if a match breaks
them. This is a review note only and never blocks saving. Rules that are not
recorded are not assumed either way.

## Completeness

Each type of data (results, scorers, lineups, coaches, referees, stadiums,
cards, substitutions, attendance, sources, decision method) is measured
separately: documented matches against the matches where it is expected. Low
completeness means the statistics are not a complete historical record, and
the pages say so.

## Data quality

- ✅ A missing lineup or missing events are **not** errors.
- ✅ Errors flagged for correction include more goals than the score, a played
  match without a score, several golden goals in one match, and goals after a
  golden goal.
- ✅ Possible duplicate people are matched by name, ignoring Arabic spelling
  variants and including alternative spellings. Two records with **different**
  recorded birth dates are never treated as duplicates.
- Merging duplicates (admin only) moves every link to the kept record, keeps
  the other spelling as an alternative name, and is recorded in the change
  history.
