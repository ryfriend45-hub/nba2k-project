# Step 0: the data spike (in progress)

Owner's setup (December 2026): **NBA 2K27 on PC (Steam, app 4356430)**, MyNBA,
no community tools installed, plays his own team's games and sims stretches,
autosave on. Started from the current season (not Eras).

Status: **GO** through Sigil 2K27's exports (verdict after section 2e). The save
file itself is encrypted (1b), so the save paths below stay unverified.

## 1. Where the save lives and what it is

| Question | What we know | Status |
|---|---|---|
| Path | Guides point at Steam cloud storage (`Steam\userdata\<account id>\4356430\remote\`) or `%APPDATA%\2K Sports\NBA 2K27\`. Neither is official. | unverified |
| File names | The league is `MyLEAGUE0001` (no extension). | verified |
| Compressed / encrypted | **Encrypted** (8-byte block cipher in ECB mode, magic `EBNH`). See 1b. | verified on the owner's file |
| Size, when written | Unknown. Autosave is on, so probably after each game or sim stretch. | unverified |

To find out on the PC: list both folders with sizes and times, play or sim one
game, list again, and look at the changed file's first bytes (zlib, a known
header, or noise).

## 1b. The owner's real file (December 2026)

`MyLEAGUE0001` (the MyNBA league), 6,577,472 bytes (a multiple of 16), uploaded
by the owner. Read in-session and deleted; never committed.

- Starts with the ASCII magic `EBNH`; everything after it looks random
  (about 7.997 bits per byte in every 64 KB window). No zlib, zstd or LZ4
  stream anywhere.
- **It's encrypted, with an 8-byte block cipher in ECB mode.** ECB encrypts each
  8-byte block on its own with the same key, so identical plaintext blocks come
  out identical. 10,921 of the 822k blocks repeat (random data would have
  none), they repeat only on 8-byte boundaries, and one block
  (`822adb62867731d0`) appears 1,052 times, in long runs. That's what runs of
  zero bytes look like after encryption. XORing with that block shows zero runs
  but leaves everything else random, so it's a real cipher, not an XOR mask.
- So the layout can be seen (padding, the size and spacing of records) but none
  of the content can be read without the key, which lives in the game.

**Verdict on reading the save file: no-go**, unless someone extracts the key
from the game, which we are not doing (it means breaking the game's
encryption; and the PC build runs Easy Anti-Cheat). No public tool reads it.

## 2. Can it be read?

No public tool reads a 2K27 **MyNBA save file**. The community tools for
current 2K on PC read and edit **the running game's memory** instead:

| Tool | What it does | Notes |
|---|---|---|
| Sigil 2K27 (NLSC forum) | Attaches to the running game; roster editor, asset tools, mod manager. Works on MyNBA and Eras; v1.6.x added league history. | Closer than anything else to a league reader. License and source not checked. |
| 2KVenueLab 2.1 | Live memory roster editing, roster catalogs exported as CSV/JSON, trade reports. | Guide says to start 2K **without Easy Anti-Cheat**. |
| Mr.Star 2K27 Roster Editor (Ko-fi) | Live-mode roster editor; paid edition does more. | Commercial. |
| discobisco's 2k26-Editor (GitHub) | Python, memory offsets for 2K22-2K26. | Not 2K27; offsets change every year. |

What this means:
- Memory reading only works **while the game is running with the league
  loaded**, and the data is whatever the game holds in memory at that moment
  (likely the roster, ratings, contracts and season stats; box scores and
  history unknown).
- The tools tell users to run the game **with Easy Anti-Cheat off**. That needs
  the owner's call: it's his account, and memory tools stop working after
  every patch until offsets are updated.
- We would be **reading**, never writing, but we'd still depend on someone
  else's offsets. Per the handoff, we ask the owner (and the author) before
  using anyone's code.

The NLSC forum (`forums.nba-live.com`) is blocked from this cloud session, so the
tools' own pages were not read; findings come from search summaries.

## 2b. The memory route (owner, December 2026)

The owner can run the game with Easy Anti-Cheat off. So the next test is a
**read-only memory reader**: with MyNBA loaded, what can be read from the
running game?

Plan:
1. The owner installs Sigil 2K27 (the tool closest to a league reader), attaches
   it to his loaded league, and sends screenshots of what it shows: league
   history, season and game stats, box scores, standings, schedule and results,
   contracts, transactions, awards, draft class. **No edits, ever.** We only look.
2. Check Sigil's license and ask its author before we use its offsets or code
   (as PressBox did with DynastyOS).
3. Decide: use the tool's export (if it has one), or write our own small
   read-only reader (Windows `ReadProcessMemory`, run by the desktop app) from
   the offsets, with the author's OK.
4. Write down what it gives per feature (section 4), and what breaks on a 2K
   patch.

Rules for this route: the app only reads memory, never writes it; it reads
only while MyNBA is loaded offline; it stops on a game version it doesn't
know, with a message, instead of guessing.

## 2c. Verdict from the research: GO, through Sigil 2K27's exports

Read December 2026: Sigil's README (from the owner's download) and its NLSC
thread, release notes 1.0 to 1.7.3
(https://forums.nba-live.com/viewtopic.php?t=117607).

What Sigil reads from a running MyNBA league (offline, EAC off):
| Feature | Sigil | Evidence |
|---|---|---|
| Box scores, every league game this season | **Export** | Thread, v1.6.x: "export box scores"; it refuses to export when player lines don't add up to the final (fixed for the game's Normalize sim option in 1.6.2) |
| Player season stats, career rows | Read | First post: Season stats |
| Players: ratings, contract, vitals, game highs | **Export** JSON/CSV | First post: Import and export |
| Staff (coaches) | **Export** | 1.7.1: Export staff |
| Draft class | **Export** | 1.7.1: Export players can export draft classes |
| Transactions (releases, trades) | Read | Uses the game's Transaction Report |
| League history, retirements | Read | 1.7.2: Retirements tab next to League history |
| Morale, relationships | Read | 1.7.2 (one reported bug in 1.7.2, fix promised) |
| Schedule, the league clock, league settings | Read | 1.7.0: Game mode tab; Career page reads the schedule and follows every game |
| Standings, awards | not seen | Standings can be built from the box scores; awards to check on the owner's PC |

Licence (README): free to use and to make mods with, nothing sold or paid.
PressBox-for-NBA is private and free, so **reading Sigil's export files** is
fine. Using Sigil's code or memory map in our own reader needs the author's
(Daex's) permission first.

Risks:
- **Every 2K patch can break it** until Sigil updates (1.7.2 came out right
  after a 2K patch that added new encryption). The app must say "no new data"
  rather than guess.
- It's a desktop tool: the owner clicks the exports before each paper (a
  minute or two a week), unless Daex adds an automatic or command-line export.
- Writes: keep "Arm writes" off and "Arm writes when Sigil attaches" off. Our
  rule is read-only. The Asset Loader (version.dll in the game folder) is not
  needed for this.
- Offline only, EAC off; take mods out before going online (Sigil's own advice).

Next: the owner exports from his own league (box scores, players, staff,
draft class, and screenshots of League history, Transactions and the
schedule), so we can check the files against what 2K shows.

## 2d. The owner's first Sigil exports (December 2026, preseason)

Sigil 1.7.x attached to the owner's league before opening night (5,633
records, 71 teams, EAC off, read-only). Files read in-session and deleted.

**Players (CSV, every team and the free agents): 546 players x 659 columns.**
- Identity: `player_id` (stable), name, `team` (abbreviation; blank = free
  agent, 123 of them), position, birth year, years pro, draft year, round, pick,
  `Is Generated` (real vs created).
- Contracts: salary years 1-6 (`$40.77M`), years left, option (`none`,
  `player`, `team 2`), type, Bird years, no-trade, two-way games left. Enough
  for payroll, the cap and the tax, with the league's cap figures still to find.
- Injuries: type and days out, for two injuries (`Healthy`, `0 days`).
- Ratings: overall, every attribute, tendencies, badges, potential.
- Season and career highs (points, rebounds, assists, ...), PER ranks.
- Personality traits and loyalty, play-for-winner, financial security.
- No season stats in the CSV: those are only in the JSON (`career.seasons`).

**Draft class (JSON, 150 prospects).** Format `sigil-2k27/players` v2:
`subject` (player id, name, season 2027), `blocks` (528 fields as key, raw
value and shown text), `pointers` (team references: roster team, draft team,
previous team, from), `career` (`seasons`, empty for prospects). All 150 are
`Is Generated: yes`, but names include real prospects (Luigi Suigo), so the
real-people rule applies to names it recognizes.

Size: the full league JSON is 57 MB; zipped it uploads fine.

**Players (JSON, every team and the free agents): season stats and awards.**
476 of 546 players have `career.seasons`, one row per season with `label`
(`2025-26`), `team` (`PHI Philadelphia 76ers`), `team_id` and `values`: GP, GS,
MIN, PTS, FGM/FGA, 3PM/3PA, FTM/FTA, OREB, DREB, AST, STL, BLK, TOV, PF, PM
(plus-minus), DD, TD, 40PT/50PT/60PT, OVR that season, and **awards per season**:
MVP, ALL_NBA (1st/2nd/3rd team as 1/2/3), ALL_STAR_START, ALL_STAR_RES,
ALL_DEFENSE, ALL_ROOKIE, ROY, SIXMOY, DPOY, MIP, CLUTCH, FINALS_MVP, CHAMPION,
NBA_CUP. Real history goes back to 2020-21 (464 rows for 2025-26).
- No player has two rows for one season, so a season traded mid-year is one
  line (to check after a trade in the owner's league: which team it names).
- **Sigil checks the lines itself**: one 2019-20 row came back without values
  and with `problem: "this season line contradicts itself (PTS 8 != 2*FGM 33 +
  3PM 15 + FTM 6 = 87)"`. Our archive keeps that flag and never uses the row.
- That gives the awards history, the Hall of Fame and records from day one.
- No game-by-game lines here: those come from the box scores.

Still to check: box scores (after games are
played), transactions, league history, standings, awards.

## 2e. Box scores (December 2026, the owner's league after a week of sims)

Sigil's Box Scores tab lists **every league game** (not only the owner's) and
**Export box scores...** writes two CSVs per season:

- `2026-27_games.csv`: one row per game. Game id (`202610270LAL`), season,
  date, tip-off, stage (`Regular season`), NBA Cup, both teams (abbreviation
  and name) and points, OT count, **quarter scores and OT points**, attendance,
  **national TV**, and team stats from the Advanced tab: fast-break, paint,
  second-chance, off-turnover and bench points, biggest lead, possessions, time
  of possession, offensive and defensive rebounds.
- `2026-27_lines.csv`: one row per player who played. Game id, team, opponent,
  home/away, result (`W (+13)`), player, **player id** (same as the players
  export), roster key, started, minutes, FG/FGA, 3P/3PA, FT/FTA (with
  percentages), ORB/DRB/TRB, AST, STL, BLK, TOV, PF, PTS, +/-, and matchup
  defense (Def FG, Def FGA, Def FG%, Def PTS). DNPs aren't listed (Sigil's tab
  shows them).

Checked on the owner's export: **56 games, 1,142 player lines, 0 problems.**
For every game and side: quarters + OT = final, player points = final,
2 x FGM + 3PM + FTM = final, ORB + DRB = TRB for every player, and the result
margin matches. The Blazers-Lakers (Oct 27) and Bucks-76ers (Oct 24) games
match Sigil's screens line for line, including the Advanced tab.

**One export holds the whole season so far**, so a weekly export covers every
game since the last one, simmed or played. No per-game step.

The reader (`src/ingest/sigil.js`, `node src/spike.js <games> <lines> [game]`)
prints one game's box score and both conferences' standings (W-L, games back,
home, road, streak, last 10), built from the finals.

Still missing (not blockers): **upcoming schedule** (needed for previews:
Sigil reads it, export to check), **transactions** (Transactions tab), **league
history**, the cap and tax figures, and a check of one game against 2K's own
box-score screen.

## 2f. Transactions (December 2026, the owner's league)

Sigil's Transactions tab ("N transactions, newest first"): Date, Type, and a
sentence. Seen so far:

| Type | Sentence |
|---|---|
| Signing | `Boston Celtics signed Jaden Ivey to a 1-year contract worth $11,636,000.` |
| Call Up | `Houston Rockets call up Oscar Tshiebwe from G League.` |
| Firing | `Philadelphia 76ers fired Tyler Jameson.` (staff) |

Trades, waivers, releases, extensions and hires are still to be seen. No
export button seen yet; asked the owner about an export or copying the table.
Until then, roster moves come from the diff between syncs (team changes), which
can't tell a trade from a release-and-signing or give the terms.

## 2g. League history (December 2026, the owner's league)

Sigil's League history tab (read-only) has sub-tabs **Champions** (season,
champion, series result, Finals opponent, Finals MVP; back to the 1990s at
least), **Awards**, **All-League teams**, **Stat leaders**, and **Coach,
Executive, Most wins**. 2025-26: Knicks over Spurs 4-1, Brunson Finals MVP,
which matches the players JSON's FINALS_MVP flag. No export button seen; Daex
has said Sigil keeps league history in its own folder (`leagues\history.json`).
Asked the owner to look for it. Going forward, the archive builds this itself
from playoff box scores and season awards; the tab is for the years before.

The Transactions tab has no export, and Ctrl+C copies one cell; a request to
Daex for a transactions export (and an automatic export) is drafted for the owner.

## 2h. The schedule (December 2026)

Sigil shows no schedule outside its Career page (which needs a career player,
and creating one writes to the league). It isn't needed: the league plays the
real NBA regular-season schedule. All 56 played games match ESPN's 2026-27
schedule (date, away, home), and no firm game due by Oct 27 is missing. The
playoffs and the NBA Cup knockout rounds are dynamic in the league (owner), so
they come only from the league's own box scores. See `seeds/schedule-2026-27.json`.

Sigil's Game mode tab gives the league clock ("2026-27 · Oct 28, 2026 ·
season"); its Apply / Hold / Turn off / Load buttons change the league and are
never used.

## Permission (December 2026)

Sigil's author (Daex) gave the owner permission to create a reader from Sigil:
"this tool is a sandbox for fans to continue their ideation from it" (as the
owner relayed it). The project is private and free, which also fits Sigil's
licence (nothing sold, paid or ad-gated). Where we borrow Sigil's approach or
data (its memory map, field names, checks), say so in a comment. Keep a copy
of his words in the owner's records; ask the owner for the exact wording if a
question ever comes up.

## 2i. Staff export: role labels are unreliable (December 2026)

Sigil's staff export (`staff.csv`/`staff.json`) lists `role` per person per team.
For the Hornets it says **Charles Lee is "General manager"** and **Blaine Mueller
is "Head coach."** The owner's own in-game Coach Profile screen says the opposite:
**Charles Lee is the Head Coach.** Checked against Charles Lee's own export record:
it carries coaching-specific fields (Run Plays Frequency, Zone Usage, Bench Depth,
Help Defense, shot tendencies, coaching badges like Guard Guru and Perimeter D
Master) matching the game's own Coach Profile sliders field-for-field — a GM
record wouldn't have these. So the underlying block data is right; the `role`
label in the export is wrong, at least for this team.

**Lesson:** don't trust the staff export's `role` field alone for who holds which
job. Cross-check against the game's own screen when a role matters for a
storyline (as PressBox learned the hard way with its own save quirks). Blaine
Mueller's actual role is now unconfirmed — he may be the real GM, or something
else; not used for any backstory until confirmed.

## Verdict: GO

Data comes in through Sigil 2K27's exports, about a minute a week for the
owner: players JSON (zipped) and box scores, into one folder the app watches.
Next: ask Daex about an automatic export (and permission, if we ever read
memory ourselves), then build step 1 of the handoff, the archive.

## 3. Fallbacks, ranked (to be costed after the PC check)

1. **The save file itself**, if it turns out to be readable (a known
   container, decodable tables). Best: no game running, no anti-cheat question.
2. **A memory reader** (our own or a tool's export), run while the game is
   open. Fragile across patches; anti-cheat question.
3. **Screenshots read with Claude's vision**: box score, standings, league
   leaders, transactions screens, captured by the owner, with a confirm step.
   Works on any version; costs the owner's time per paper.
4. **Manual entry** for whatever nothing else gives.

## 4. What's available (to fill in per feature after the PC check)

| Feature | Save | Memory | Screens |
|---|---|---|---|
| Scores, schedule | ? | ? | yes |
| Box scores, player game lines | ? | ? | yes (box score screen) |
| Standings, seeds | ? | ? | yes |
| Rosters, ratings | ? | likely | yes |
| Contracts, cap, tax | ? | likely | yes |
| Transactions, trades | ? | ? | yes (transactions screen) |
| Awards, races | ? | ? | yes |
| Draft class, lottery | ? | ? | yes |

## 5. Go / no-go

GO through Sigil's exports (section 2e). The save file itself is encrypted (1b).

## Sources

- https://www.magicgameworld.com/?p=148176 and https://pixelnitro.com/?p=17646 (save paths)
- https://store.steampowered.com/app/4356430/NBA_2K27/ (app id)
- https://forums.nba-live.com/viewtopic.php?t=117607 (Sigil 2K27)
- https://forums.nba-live.com/viewtopic.php?f=297&t=117401 (2KVenueLab)
- https://ko-fi.com/s/df836a59e2 (Mr.Star editor)
- https://forums.nba-live.com/viewtopic.php?p=2100234 (discobisco 2k26-Editor)
