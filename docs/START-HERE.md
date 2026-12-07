# Start here (for any new session)

Short on purpose. Read this whole file; read the long docs **only by section** when a
task needs them. The project is The Box Score: a living newspaper for the owner's NBA 2K27
MyNBA league (Charlotte Hornets; his created player Ryan Friend, #18).

## Context budget (the sessions have run out of room before)

- **Never open** `exports/*.json` (57 MB), `seeds/schedule-2026-27.json` (1,231 games) or
  `seeds/nba-history.json` whole. Query them with a one-line `node -e` or `python3 -c`.
- `HANDOFF.md` (25 KB) and `docs/MEDIA-RESEARCH.md` (23 KB): read sections 0 and 1 of
  the handoff; grep the rest for the heading you need. Don't re-read PressBox's repo:
  what was taken from it is already ported.
- Read code by line range after a grep, not whole files. Don't paste big JSON into chat.
- One task per session; commit and push when it's done, then start a fresh session.

## How the data flows

```
Sigil exports folder  ->  src/ingest/exportdir.js + sigil.js (read-only)
                      ->  src/sync.js  (archive guards: never overwrite, conflict = write nothing)
                      ->  src/archive.js  (SQLite via sql.js, <data>/league/archive.sqlite)
                      ->  src/pipeline.js  (prepareEdition: every 3-4 Hornets games; publishEdition)
                      ->  src/gen/*  (desks, Claude calls, fact gate verify.js)
                      ->  editions/edition-NNN.json
                      ->  src/core/service.js  ->  electron/main.mjs (IPC) or src/server.js (HTTP)
                      ->  www/app.js  (tabs: Home, Rankings, Shows, Storylines, Player Stats, Awards, Lore)
```

Commands: `npm test`; `node src/cli.js sync --exports <dir> --team CHA`;
`node src/cli.js standings`; `node src/cli.js next CHA --n 5`.

## The schedule: it exists, but nothing uses it yet

**Already done (don't rebuild):**
- `seeds/schedule-2026-27.json`: the real 2026-27 regular season, 1,230 games plus a TBD
  NBA Cup final, from ESPN (schedule only). Fields per game: `date`, `tipoffUtc`,
  `away {abbr,name}`, `home {abbr,name}`, `nationalTv []`, `tentative`, `tbd`.
  Rebuild with `tools/build-schedule-seed.py` (needs network; normally never).
- Every sync loads it once into the archive's `schedule` table
  (`season, date, away, home, away_name, home_name, tipoff_utc, national_tv, tentative`);
  meta key `schedule_seed_2026-27` marks it done. Verified: all played games match it.
- `archive.upcoming(season, team, afterDate, n)`: a team's next n games.
- `archive.scheduleCheck(season, games, asOf)`: played games not on the schedule, and
  firm games whose date passed without a final. Each sync stores it on the snapshot.

**Rules:** the schedule gives dates and matchups only, **never real-world results**.
Results come only from the league's box scores. The playoffs and play-in are never in the
schedule (they're dynamic, from box scores). The NBA Cup knockout games (Dec 7-11, 2026)
are `tentative`, and the Cup final is TBD and skipped.

**Not wired (the open task):**
1. `service.getState()` returns no schedule. Add a `schedule` block for the user's team:
   every scheduled game in date order, each joined to the archive's final where it has
   been played (W/L, score, game id), else upcoming (date, tip-off, home or away,
   national TV, tentative). Also the league's games on the next game day.
2. `www/app.js` has no Schedule tab. Add one after Home: the Hornets' season, results
   and upcoming, next game highlighted. Keep PressBox's look (the existing CSS).
3. `src/pipeline.js` writes with no look ahead. Pass the next 3-4 Hornets games from
   `archive.upcoming` into the edition's facts (for "next up" in the notebook and the
   column), and the league-wide slate for those dates into *The Ten-Day* (its locks need
   next week's games, as Tanner Voss's show does in PressBox).
4. Tests with the invented fixtures (`test/helpers.js`, teams AAA/BBB): a played game shows
   its real final, an unplayed one shows as upcoming, and a tentative one is marked.
   Never put real NBA results in a test.

## Where decisions live

- `HANDOFF.md` section 1: every owner decision (the cast, Charlotte, Atlanta as the rival,
  the cadence, the real-people decision, scope in section 0).
- `docs/STYLE-GUIDE.md`: the cadence (every 3-4 Hornets games) and Ryan's quote rule
  (only the owner's own words).
- `docs/DATA-SPIKE.md`: what Sigil can and can't export (no transactions export).
- Owner's real exports and the archive live on his PC only; they are never committed.
