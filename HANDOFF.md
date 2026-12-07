# CourtSide (working name): an NBA 2K PressBox, the handoff

This is the starting brief for a **new project in a new repo**: PressBox's living sports newspaper, rebuilt for an **NBA 2K MyNBA (MyLeague) franchise**. Read this first. Then read PressBox's own `HANDOFF.md` and `docs/COACHING-CHANGE.md` in the `ryfriend45-hub/CFB-project` repo for how the pieces work; this document says what to take, what to change, and what we learned the hard way.

**New session? Read `docs/START-HERE.md` first**: the short version, the data flow, the context rules, and the open task (wiring the schedule into the app). The paper is named The Box Score.

## 0. Scope correction (December 2026) - read this before anything below

**Not every PressBox feature is being taken.** This supersedes any "take as-is"
or "adapt" row below that names one of the dropped features - those rows are
left in place as a record of what PressBox has, not as a build target.

**In scope:** a league-wide look around (standings, power rankings, around-
the-league notes), the shows (*The Rebuttal*, *The Night Shift*, *The Ten-
Day*), featured articles (the front-page game story, the notebook, the
column), player stats, and awards (MVP/ROY/DPOY/etc. ladders and the end-of-
season awards).

**Out of scope:** the Hall of Fame (panel, show, voting), recruiting and the
draft (lottery, mock drafts, draft night, the draft-analyst specialist), social
media (*The Feed*, stat accounts, a highlights account), and a coach tab or
any GM/coach-facing tooling - the paper is **player-focused**, built around
Ryan Friend as a player, not a front office. Trades and free agency as plain
facts (a transaction happened) stay in scope if they come up; a dedicated
trade-deadline/cap desk does not, absent a later decision to add one.

## 1. What the owner decided (December 2026)

| Decision | Choice |
|---|---|
| Mode | **MyNBA / MyLeague**: the owner runs a franchise (GM and coach) through seasons, trades, the draft and free agency. MyCareer is out of scope. |
| Data | **Research first.** NBA 2K saves are not known to be readable the way CFB 27's are. Step 0 is a research spike (section 4) that decides how data gets in before anything else is built. |
| Repo | **A new repo.** Copy PressBox's design and reusable code, adapted. Not a shared engine. |
| Save | **Never modify the save.** Read-only, always from a copy. |
| Contracts and the cap | **In scope.** Unlike CFB's NIL rule, money is core to MyNBA: contracts, cap space, the tax, trades and free agency can be read and covered. |

### Decided in the first session (December 2026)

| Decision | Choice |
|---|---|
| Real people | **Removed (decided December 2026, full removal).** Real NBA players and coaches get the same creative freedom as the invented cast: fully invented quotes, personalities and storylines, on-court and off. The invented media cast still replaces real media people (that part wasn't changed). |
| Whose press room | **Both, by occasion**: the head coach after games and at each edition's availability; the GM at the trade deadline, draft night, free agency and coaching changes. |
| Paper cadence | **Revised (December 2026).** An edition triggers **every 3-4 Hornets games played**, not a calendar week — CFB's weekly cadence doesn't fit the NBA's faster pace (3-4 games/team a week, 82 a season). The Hornets average ~3.15 games/week, so this usually lands close to "weekly" anyway, but stays anchored to what's actually happened rather than the calendar (no forced edition in a light week, no overstuffed one in a heavy week). Full details and the reasoning: `docs/STYLE-GUIDE.md` section 0. A full postgame press conference only for marquee games (rivals, national TV, playoffs, a big night), a short postgame item for the rest. |
| Platform | NBA 2K27 on PC (Steam). No community tools. Plays his own games and sims stretches; autosave on. |

| Data (Step 0 result) | The MyNBA save is encrypted. Data comes from **Sigil 2K27** (Daex's free tool) reading the running game with EAC off: its player JSON and box-score CSVs. Daex gave permission to build a reader from Sigil. See `docs/DATA-SPIKE.md`. |

| Newsroom (owner, December 2026) | Two beat writers on his team; a national columnist (power rankings); an analytics writer (MVP and Rookie ladders); an insider, local and rival radio hosts; **three shows**: a morning debate show, a late-night studio show with former players, and a streaming guest show like Tanner Voss's. Research and the proposed names: `docs/MEDIA-RESEARCH.md`. (The draft analyst named there was later cut from scope — section 0.) |

| Owner's player (December 2026) | The owner is adding **a created player of himself**, and the paper gives him a special focus: his own tracker (line, season averages, minutes, role, milestones), a running storyline across the papers, and a place on every show and ladder his numbers earn. He is quoted only from words the owner gives him (his answers in a presser or a show interview), never invented quotes, and nothing about the owner's real life. He is **Ryan Friend**, drafted by the **Charlotte Hornets**, the franchise the owner runs. Found in the export by name once he exists. |

| National cast (December 2026) | **Approved** as proposed in `docs/MEDIA-RESEARCH.md` section 6: Dorian Fairbanks, Nadia Brightwater, Wes Calloway; *The Rebuttal*, *The Night Shift*, *The Ten-Day*. (Ingrid Solberg, the draft analyst, was later cut from scope — section 0.) |

| Rival rookie (owner, December 2026) | **Kingston Flemings**, Atlanta Hawks (real player, player_id 10612, round 1 pick 8, 2026 draft, PG/SG) — a rookie rival storyline alongside Ryan Friend, already in the save. Settles the rival team as **Atlanta (ATL)**. |

| The paper's name and local voices (owner, December 2026) | **Approved** as proposed in chat: the paper is **The Box Score**; lead beat writer **Priya Sandoval**; notebook beat writer **Theo Whitfield**; local (Charlotte) radio host **Gus Pemberton**; rival (Atlanta) radio host **Dex Honeycutt**. All checked against the league, draft class and NBA history: no name matches. |

Franchise: **Charlotte Hornets (CHA)**; head coach in the save **Charles Lee** (confirmed against Sigil's own staff export data and the owner's in-game screen; Sigil's `role` field mislabels him "General manager" — see `docs/DATA-SPIKE.md` 2i — but his coaching fields and badges, including Guard Guru, Wing Whisperer, Mentor and Perimeter D Master, match the real job). Backstory: `docs/BACKSTORIES.md`. Rival: **Atlanta Hawks (ATL)**. Paper: **The Box Score**. Nothing left open from section 1 — newsroom and names are fully decided; building the writers can start.

### Decisions still open (ask the owner before building the writers)

1. ~~Real people~~ — decided (see table above: removed, full creative freedom for real players and coaches).
2. **Whose quotes are the owner's.** Resolved above (both, by occasion), kept here as the one place PressBox's equivalent question lived.
3. ~~Name, cast and city~~ — decided (see table above: The Box Score, Priya Sandoval, Theo Whitfield, Gus Pemberton, Dex Honeycutt).

## 2. What PressBox is, in one paragraph

A private Windows Electron app that reads one CFB 27 dynasty save after every game, archives everything in SQLite, and has Claude write a newspaper: a front page game story, a national wire, a debate show and radio show transcript, a social feed, storylines that carry across weeks and seasons, a Hall of Fame, a season in review. The owner answers a press conference **before** the paper is written; his answers are his only quotes and they shape the coverage. Every sentence is fact-checked by code against the save before it's published. It remembers everything: takes the cast made are settled later as receipts, promises the coach made are graded, canon builds up in a lore file.

## 3. What to take from PressBox

Paths are PressBox's (`src/...`).

### Take as-is (sport-neutral)

| Piece | Where | Notes |
|---|---|---|
| Claude client | `gen/claude.js` | Structured outputs, FACTS in cached parts (1-hour cache on the first part, 5-minute on the rest), response cache on disk, usage and cost per call. |
| Two-stage edition | `pipeline.js` `prepareEdition` / `publishEdition` | Read, diff, storylines, interview; then the owner answers; then the paper. Holds (`waiting-data`) for missing data. |
| Store and registry | `store.js` | JSON per dynasty (snapshots, editions, ledger, lore, pressers, stances, shows), a registry that links renamed saves to one dynasty. |
| Service, IPC, server | `core/service.js`, `electron/*`, `server.js` | One service used by the desktop app and the dev server. Encrypted API key (Electron `safeStorage`). |
| Lore and cast | `lore.js`, `gen/stances.js`, `gen/record.js`, `gen/promises.js` | Canon facts with seasons (articles only see canon up to their own season), the cast, takes and receipts, the coach's promises graded. |
| Storyline ledger | `gen/signals.js`, `gen/storylineguard.js`, ledger merge in `pipeline.js` | Heat, gone-quiet, resolved; carried into next season by the owner's picks. |
| The fact gate | `gen/verify.js` | The most valuable piece: code (no model) checks every published sentence against the data. The claim patterns (finals, records, ranks, streaks, stat lines) need a basketball rewrite (section 5), but the structure stays. |
| Writing standard | `gen/style.js`, `gen/craft.js` | The owner's style rules and the length bands. Rewrite the craft guides for basketball (game story, column, feature, preview). |
| Press room | `gen/pressroom.js`, interview UI in `web/index.html` | Three ready-made answers in different tones, or his own words, or decline. Postgame mandatory, weekly optional. Key questions that put something on the record. |
| Room and meetings | `gen/room.js`, `gen/scenes.js`, `gen/sitdown.js` | Locker-room temperature, team meetings, one-on-ones. |
| ~~Hall of Fame and shows~~ | ~~`gen/halloffame.js`, `gen/hallshow.js`~~ | **Out of scope (section 0).** |
| Paper UI | `web/index.html` | Masthead, scoreboard strip, Home, Wire, Storylines, Lore, paper picker. No Feed, Hall, or Coach tab (section 0). Restyle and relabel. |
| Build stamp, installer | `.github/workflows/windows-app.yml`, `src/build.js` | One installer link that rebuilds on every push; Settings shows the build so the owner knows which one he has. |

### Adapt (the idea carries, the sport changes it)

| PressBox | NBA version |
|---|---|
| Weekly paper, one game a week | **Papers by stretch, not by game.** An NBA team plays 3-4 games a week and 82 a season. One paper per game is too many (and too expensive). **Decided (December 2026):** an edition every 3-4 Hornets games played, not a calendar week — see section 1's "Paper cadence" row — a postgame press conference only for marquee games (rivals, national TV, playoff games, a big night), and a quick postgame item for the rest. |
| Postgame/weekly press conference | Postgame after the games that get one; a weekly media availability otherwise; trade-deadline and draft-night pressers. |
| AP poll, CFP | **Standings, seeds, the play-in, power rankings.** The columnist's power rankings already exist. |
| Playoff predictor (`predict/playoff.js`) | Seed and series odds: best-of-seven series, the play-in, home court. |
| Bye weeks, conference title games | All-Star break, the trade deadline, the play-in, rounds of the playoffs, the Finals. |
| Rivalries (named, from the save) | Division and conference rivals, playoff-series history (who knocked whom out), the owner's own picks. |
| ~~Recruiting desk~~ | ~~The draft: lottery odds, mock drafts, draft night.~~ **Out of scope (section 0).** |
| Transfer portal, coaching carousel | **Trades and free agency as plain facts**, when they come up. No dedicated cap/tax desk unless the owner later asks for one (section 0). |
| Two-way players, former players tracker | Traded-away players (the "former players" tracker becomes "the ones we traded"), revenge games. |
| Heisman and award races | MVP, ROY, DPOY, Sixth Man, MIP, Coach of the Year, All-NBA, All-Defense, All-Star selections. |
| Season in Review, Championship edition | Same, plus a Finals edition. ~~A draft-lottery edition~~ is out of scope (section 0). |
| Coaching change (`gen/coachchange.js`) | Firing and hiring a coach, or the owner taking over another franchise. Tenures by season carry over as written. |

### Leave behind (CFB only)

Polls and the CFP committee, recruiting stars and visits, NIL, the bowl system, conference championship games, DynastyOS/EASN-specific code, the mid-game save tool integration (unless 2K has an equivalent), the box-score field names and the save schema reader.

## 4. Step 0: the data spike (do this before anything else)

PressBox works because CFB 27 saves can be opened (the community knows the format and the schema files exist). **Assume nothing of the kind for NBA 2K.** The spike answers, in writing, for the owner's platform:

1. **Where the MyNBA save lives and what it is.** Path, file names, whether it's compressed or encrypted, how big, when the game writes it (after every game? only on a manual save?).
2. **Whether it can be read.** Look for community tools for the current 2K (roster editors, league editors, save viewers, modding communities) and whether any can export a league: teams, rosters, ratings, contracts, schedule, results, box scores, player season stats, standings, awards, transactions. Check their licenses and ask the owner before using anyone's code; PressBox studied DynastyOS only with its author's permission.
3. **Fallbacks, ranked:**
   - a community tool's export (CSV/JSON) that the owner runs, which the app watches and imports;
   - the game's own in-game screens captured as screenshots and read with Claude's vision, with the owner confirming the numbers (slow, needs a check step, but works on any platform);
   - manual entry for what nothing else gives (keep it minimal: final scores and a few lines).
4. **What's in it and what isn't.** For each feature in section 3, mark: available, derivable, or missing. PressBox learned the hard way that a save can store one side of a stat and derive the other (sacks allowed was always 0 in games the user didn't play), keep only the latest week of play-by-play, drop data when the season moves on, and carry a spectating plugin's second user team. Expect surprises like these and write them down in a `docs/SAVE-DATA.md` as PressBox did.
5. **Go / no-go.** If nothing reads the league, tell the owner before building, with the fallback's cost in his time per game.

Deliverable: `docs/DATA-SPIKE.md` and a tiny reader that prints one game's box score and the standings from the owner's real file. Personal saves and exports are read in-session and never committed.

## 5. Build order after the spike

1. **Reader and archive:** snapshot (season, standings, schedule, results, rosters, the owner's team), the diff between syncs, SQLite archive (games, box scores, player game lines, team seasons, awards, transactions). Tests against a real file that skip without one (PressBox uses `PRESSBOX_TEST_SAVES`).
2. **The paper's skeleton:** one game story and the scoreboard, the interview before it, the fact gate on basketball claims (finals, records like 41-12, streaks, seeds and games back, stat lines like 31 points, 12 rebounds, 9 assists, shooting splits like 11-of-19, triple-doubles, plus-minus, double-overtime).
3. **The cast and the shows:** the beat writer, the columnist's power rankings, the debate show, the radio show, the social feed. The invented cast from the owner.
4. **Storylines and memory:** the ledger, receipts, promises, lore.
5. **The season's shape:** standings race and seeds, the trade deadline, the All-Star break, awards races, the play-in and playoff series coverage, the Finals edition, the season in review.
6. **The offseason:** free agency and trades as facts, next season's storylines. ~~Lottery, draft, the Hall of Fame~~ are out of scope (section 0).

## 6. Lessons from PressBox (each one cost a bug)

**Data timing**
- The app must be **open and syncing when the game writes the save after each game**, or data the game drops later is gone (CFB keeps play-by-play for the latest week only). Offer "start with Windows" from day one.
- Never fold a new game into an older paper because "nothing new was played" by some key: check that **each game has a paper whose diff contains its final**. PressBox wrote a weekly press conference instead of the Alabama postgame because the snapshot it compared against already had the game.
- When a paper is held (waiting for data) and later picked up again, **it must not count itself** as already covering the game.
- Name papers after **what they cover** (the game, the opponent, the result), not the save's internal week. The owner was confused by "Week 3" meaning "after the week 2 game".
- A **build number in Settings** and in every sync message. Without it you can't tell whether the owner is running the fix.

**Data quality**
- A stat can be stored for one side and derived for the other; make each game's two team lines agree (the larger count wins; blank stays unknown, not zero).
- A spectating or second user-controlled team can appear in the save; the owner's team is the one his coach controls.
- A test copy of the save can get linked to the dynasty; give the owner a "Not this dynasty" button.
- Counts like "second straight" need the history the writers were given; give them a list of how each season ended and have the copy desk check streak claims across seasons.

**Changing teams (the owner left Michigan for Florida)**
- Record **tenures** (team, first season, last season) when the move is confirmed, and resolve every per-season view through them: the season page, the coach's career, legends, awards. Date the first tenure from the earliest season the archive shows him there, not from the app's first paper.
- Every "history" query must filter by **that team's** games (PressBox listed Michigan's playoff games as Florida's).
- The coach's career is the sum of his stops, each counted inside his years there.

**Writing**
- The postgame press conference must be told plainly it's about the game just played, even when the save has already moved on, or the questions drift forward.
- The copy desk (a model) misses things; the fact gate (code) is what makes the paper trustworthy. Measure it on real editions.
- Repeated sentences from a copy-desk fix that overran: fold doubled runs before publishing.

**Cost**
- Cache the big facts block (1-hour cache on the first part only), answer repeated requests from disk, show a budget panel with cost per edition and per desk. The owner watches cost; an NBA season has many more games, so decide the paper cadence with cost in mind.

## 7. How the owner works

- He asks for features in plain words and expects to be **asked about requirements** with a short multiple-choice question set before building ("You should be asking me about the requirements").
- **Commit and push after each change**, with the session trailers; give him the **installer link** every time; tell him the build number to check in Settings; **message him when the build is ready**.
- He tests on his PC and sends screenshots. When something's wrong, ask for the exact message and screenshot rather than guessing, and when guessing fails, ask for the files (PressBox's editions folder settled a bug that three guesses didn't).
- Personal files (saves, exports, screenshots, his data folder) are never committed. **Owner, December 2026: "use this real data, don't delete it".** Keep his Sigil exports for the whole session in `exports/` (gitignored) and run the real-data tests on them (`COURTSIDE_TEST_EXPORTS=exports`); don't delete them after one look. Cloud sessions don't keep files between sessions, so ask for a fresh upload in a new one. API keys are never committed.
- No pull requests unless he asks. No model identifiers in commits.

## 8. Rules for the new project (starting set)

1. Never modify the save; read a copy. A test hashes the file before and after a read.
2. Facts come from data: writers may invent color and invented people's quotes, never scores, stats, streaks, standings, ranks, injuries or transactions.
3. The owner's quotes come only from his own answers, verbatim (shortening allowed).
4. Real people: no restriction (decided December 2026) — real players and coaches get the same creative freedom as invented characters.
5. Contracts, the cap and trades may be read and covered, as facts from the data.
6. Canon carries a season; nothing written sees canon from its own future.
7. Every published sentence passes the fact gate or is cut.

## 9. Build status (December 2026)

- **Step 0, the data spike: done, go.** `docs/DATA-SPIKE.md`. The save is encrypted; Sigil 2K27's exports carry everything so far checked (box scores for every league game, players with contracts, injuries, season stats and awards, the draft class).
- **Step 1, reader and archive: first cut built** on the exports (owner's choice: exports first, a direct memory reader later that hands over the same data).
  - `src/ingest/sigil.js`: reads the box-score CSVs and the players JSON; checks every game (quarters, player points and shooting add up to the final; rebounds; result margin); standings.
  - `src/ingest/exportdir.js`: finds the newest export set in the folder (read-only).
  - `src/ingest/snapshot.js`: the snapshot and the diff between syncs (new finals, roster moves, injuries, new contracts, conflicting finals).
  - `src/archive.js`: SQLite (sql.js) per league: syncs, games, player game lines, players, roster moves, player seasons, awards, team seasons. Games are never deleted or overwritten; standings count every archived game.
  - `src/sync.js`, `src/cli.js`: one sync; `unchanged` when the files haven't changed; `conflict` (nothing written) when a game id already has a different final, which is how another league (a TEST copy) gets caught.
  - Tests on invented data; `COURTSIDE_TEST_EXPORTS` runs them on the owner's real exports.
  - Checked on the owner's real exports (December 2026, `exports/`, gitignored): all tests pass, a full sync archives 56 games, 1,142 lines, 546 players (423 on rosters), 2,825 player seasons and 928 awards; 2025-26's awards come out right (SGA MVP, Flagg ROY, Wembanyama DPOY, Brunson Finals MVP). The real file corrected one guess: the team is `subject.team = { abbrev, name }` and pointers read `Philadelphia 76ers (PHI)`.
  - Still to confirm: which team a traded player's season line names (after a trade in the league), and the cap and tax figures.
- History before the league: `seeds/nba-history.json`, real NBA champions (80 seasons) and awards (MVP, Finals MVP, ROY, DPOY, Sixth Man, MIP, Coach of the Year, All-NBA) from Wikipedia (CC BY-SA), rebuilt with `tools/build-history-seed.py`; all 254 awards the owner's game records for active players match it. Loaded into the archive once (`champions`, `history_awards`).
- The direct memory reader's real use (owner asked): what Sigil shows but can't export, transactions and the schedule. History doesn't need it.
- The schedule: MyNBA plays the **real** regular-season schedule (all 56 of the owner's played games are on it, same dates and home teams). `seeds/schedule-2026-27.json` (1,230 games, from ESPN's schedule pages, schedule only: no real-world results ever) is rebuilt with `tools/build-schedule-seed.py`. **Dynamic in the league (owner):** the playoffs (never from the seed, only from the league's box scores) and the NBA Cup knockout rounds (Dec 7-11, 2026 marked tentative). Each sync checks the season's games against it (played games off the schedule; firm games whose date passed without a final). `node src/cli.js next PHI` lists a team's next games.
- The sync caught a real conflict (December 2026): the owner's first post-draft box-score export turned out to be a different league/save (same game ids, different finals). The sync correctly wrote nothing and reported the conflict; the owner confirmed it was a different save, so the prior archive (pre-Ryan-Friend, 56 games) was set aside rather than mixed in, and a fresh archive was started for the current Hornets league. First real sync on that league: 14 games, then 28 after a second export, 545 players, no conflicts, every game on the real schedule.
- Ryan Friend's first game line (October 23, 2026): 40 pts, 7 reb, 8 ast, 17-31 FG, 37 min, starting, in a 118-113 OT win over Atlanta.
- Rival rookie confirmed: Kingston Flemings (Atlanta, real player) played in that same game (7 pts, 8 reb off the bench) — the rivalry's first head-to-head data point.
- Next: transactions from Sigil (exports or screens), then step 2 (the paper's skeleton) — the game story and fact gate, likely starting with Ryan Friend's debut as the first real test case. The paper's name and the local voices (two beat writers, local and rival radio hosts) are still unpicked.

