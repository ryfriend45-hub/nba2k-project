# The Box Score vs. PressBox: full audit, what went wrong, and the fix

December 19, 2026. Checked against PressBox's own code (`cfb-ref/web/index.html`,
6,889 lines, and `cfb-ref/src`), not screenshots. Every interaction PressBox's
page wires up, every page's components, every Settings section and every
writing desk is listed below with The Box Score's status.

## The numbers

| | PressBox | The Box Score before Dec 19 | The Box Score now |
|---|---|---|---|
| Interactions (every button, link and control a click handler answers) | 103 | 18 | 21 |
| Settings sections | 13 | 3 fields in a drop-down | 5 of PressBox's, plus team and player (of the other 8, 6 are CFB-only and 2 are missing: photos, lore import) |
| Writing desks (each section of the paper a model writes) | 33 | 9 | 9 |
| Pages | 18 | 10 | 10 |

Of PressBox's 103 interactions: **21 built, 52 not built yet, 17 out of
scope** (Hall of Fame, The Feed, recruiting, the coach tab: HANDOFF.md section
0), **13 with no NBA equivalent** (CFB 27's save tools, crash recovery, the AP
poll, play-by-play editing). `node scripts/pressbox-parity.mjs` prints this
list from the code itself (see fix 6).

## What went wrong

### 1. The build list came from the handoff note, not from PressBox's code
HANDOFF.md section 0 lists what's **in** (the shows, featured articles, player
stats, awards, a league look-around) and what's **out**. It names content,
not the systems around the content. Anything it didn't name was never put on
the build list: read aloud, team cards, past papers, Rewrite, the press room,
the locker room, the preview, receipts, lore picks, show verdicts. The
handoff only listed what was out, and I treated "not listed as in" as out too.
That is the main reason the app feels "not close". Fewer than a third of
PressBox's in-scope interactions were ever on the list.

**Fix:** the build list is now PressBox's code. Every one of its 103
interactions has a row below and a recorded decision in
`docs/pressbox-parity.json`. "Out" means HANDOFF.md section 0 names it.

### 2. Pages were ported one at a time; the systems spanning every page were missed
PressBox adds a lot after a page is drawn, from one place, for every page:
- Listen buttons are added to every byline by a page watcher.
- One click handler opens a team card for any `data-team`. That attribute appears 22 times in PressBox's markup and zero times in ours.
- The same handler opens a player card for any `data-player`, and a game card for any `data-game`.
- Receipts, Rewrite and "turned off in Settings" links work from any page.

None of this lives in a page's own renderer. So porting a page's renderer,
even line for line, brought the page over without the systems. Player and
game cards only came over because they were built later as their own tasks.

**Fix:** build by system as well as by page. Read aloud is done this way
now. Team cards, Papers, Rewrite, receipts and lore picks are next, each
built once for the whole app.

### 3. Features were cut on purpose, for the wrong reasons
Our own code says so:
- `electron/main.mjs` said: "scoped down: no DynastyOS portraits/logos, no TTS ... none of that applies here". TTS *is* read aloud for the shows, and the shows are in scope. That one line is why the Shows page had no voices.
- `www/app.js` Storylines: "Left out ... because this project doesn't have what it needs yet: the 'On the radar' strip, the heat sparkline, 'Around the league' and Edit/Close/Add to lore". None of these needed data we lack. Each needed something built first, such as a storyline ledger. That's a reason to build it, not to leave it out.
- The same happened with Settings. It was built as three fields (folder, team, key) instead of porting `renderSettings`. The pipeline also had no budget knobs for a Budget section to set.

**Fix:** a PressBox feature is left out only if HANDOFF.md section 0 names
it, or there is no NBA data for it. Either way, the reason goes in
`docs/pressbox-parity.json` where you can see it. "Not built yet" is a status
on the list, never a reason in a code comment.

### 4. The writing desks produce a different shape than PressBox's pages expect
PressBox's The Take comes back from its desk as titled segments, a final
take, a winner and a verdict. Its streaming show's locks come back as
structured picks (winner, loser, score, why) that get graded later. Our
desks were designed separately:
- The Rebuttal and The Night Shift come back as one flat list of lines.
- The Ten-Day's five locks come back as one sentence of prose.

Because the data had no segments or picks, the Shows page fell back to plain
lists instead of PressBox's layouts. That's also why there were no chapters,
no verdict and no lock grading.

**Fix (part done):** the Shows page now finds the chapters from each show's
own beats, and parses the locks into cards. The real fix is to change the
desk schemas to PressBox's section shapes:
- segments and a final take for The Rebuttal and The Night Shift;
- structured locks for The Ten-Day;
- keys and picks for a preview.

That way the page never has to guess. This changes `src/gen/desks.js` and
needs one paid test run.

### 5. "No NBA equivalent" was used too quickly
Some calls were right. Sigil exports no play-by-play, so PressBox's scoring
plays and their editor can't exist here. Others were wrong:
- The Preview tab is the next game, and we have the schedule and both teams' box scores.
- Betting lines need only the team ratings PressBox's predictor builds from scores.
- The playoff predictor becomes the play-in and seeding picture.
- The other paper, Rival Watch and The Other Sideline are writing desks that need nothing CFB-only.

**Fix:** each "no NBA equivalent" in the list below names the specific data
that's missing. Anything that only needs adapting (polls → standings,
rivals → the Hawks, bowl picture → play-in) is listed as "not built yet".

### 6. Checking compared how pages looked, not what they do
Each port was checked by putting a screenshot next to PressBox's page. A page
can look right with most of its buttons missing, and that check passed it.
Nothing ever compared PressBox's interactions against ours. That's how 85 of
103 went unnoticed.

**Fix (done):** `scripts/pressbox-parity.mjs` reads PressBox's page and ours
and lists every PressBox interaction ours doesn't answer. Each one must be
built or have a decision in `docs/pressbox-parity.json`. Otherwise the check
fails. Run it before calling any port done.

### 7. Work was left for later after you said not to
You said: "Build it now... if it's PressBox and we have the data to make it, do not ask me to leave it for later." Since then I still finished turns by naming the next
feature instead of building it.

**Fix:** the "not built yet" list below is the queue. Work goes down it in
order without stopping to ask. The only stops are paid generation and
pushing, which need your yes each time.

## The fix: where it stands

**Done (December 19, not committed yet):**
- **Read aloud, PressBox's code:**
  - a Listen button on every story and on The Ten-Day;
  - The Rebuttal and The Night Shift as episodes with chapters, the playing line lit;
  - the now-playing bar;
  - a steady voice per cast member, from this computer's voices or OpenAI's (`src/core/tts.js` is PressBox's, with its tests).
- **Settings as PressBox's dialog:**
  - the export folder, with auto-update and notifications;
  - team and player;
  - the full Budget section, which the pipeline now follows;
  - the API key (save on paste, check, remove);
  - read aloud (engine, speed, OpenAI key, a voice per cast member);
  - team colors.
- **The parity check,** and a decision recorded for all 103 interactions.

**The queue, in order** (each item lists the PressBox interactions it brings):
1. Team cards on every team name: record, schedule, team stats, the series, its story. Plus PressBox's tooltip, in-page jump links and the "turned off in Settings" links. (`data-team`, `data-tip`, `data-scroll`, `data-open-settings`)
2. Papers and print: past front pages, open an older edition, a printable edition, print a box score. (`data-paper`, `data-open-edition`, `data-print-edition`, `data-print-cv`)
3. Rewrite: one section or the whole edition, with a note, from the app. (`data-rewrite`)
4. Desk schemas in PressBox's shapes (what went wrong #4), then The Rebuttal's verdict, receipts and lock grading. (`data-verdict`, `data-receipts`)
5. The Press Room for Ryan Friend: postgame and pregame press conferences, the sit-down, the mailbag, on the record, the report card. Ryan's Ten-Day answers then come from the app, not a file. (`data-prtab`, `data-pregame-start`, `data-sitdown-*`, `data-mailbag-open`)
6. The Locker Room: scenes with choices, players-only meetings, the rumor mill. (`data-lr-*`, `data-tm-*`)
7. The Preview tab: the next game's story, keys, picks, tale of the tape, matchups, availability. Plus betting lines on Scores. (`data-pvtab`, `data-preview-write`)
8. The League tab: the top 10, a view per conference, pin a team. Plus Around the league, The Other Sideline and Rival Watch desks. (`data-league`, `data-pin`)
9. The Rivals tab, with the Hawks first. (`data-rival`, `data-rival-go`)
10. The playoff picture: play-in and seeding odds, force a result. (`data-po-*`)
11. Lore picks, drafting the lore account, and editing, closing and carrying storylines. (`data-lp-*`, `data-lore-draft`, `data-story-*`, `data-carry-*`)
12. Key players with editable voices, starting with Ryan Friend. (`data-voice-edit`)
13. Season end: the season in review, the paper's awards vote, the team awards banquet, next season's storylines. (`data-season`, `data-write-review`, `data-pb-vote`, `data-ta-save`, `data-next-*`)
14. Settings > Photos, and the Newsroom layout (PressBox's second, newspaper-style look for every page). (`data-photo-remove`)

## Full inventory, page by page

Status: **Done**, **Partial** (there, missing pieces, named), **Missing**
(in scope, not built), **Out** (HANDOFF.md section 0), **N/A** (no NBA
data, named).

### On every page
| PressBox | What it does | The Box Score | Status |
|---|---|---|---|
| Tab bar, #hash in the address | Switch pages; a link or reload lands on the page | Same | Done |
| Edition picker | Pick a week's paper | Same | Done |
| Papers button | Past front pages, open any, print this edition | None | Missing (queue 2) |
| Rewrite button | Rewrite chosen sections or the whole week, with a note | None (edition 1's fixes needed a script) | Missing (queue 3) |
| Sync save button | Re-read the save now | Sync now | Done |
| Look switch | Dark / Glass | Dark / Light | Done (different second look) |
| Settings button | The Settings dialog | Same | Done |
| "Try the Newsroom layout" | A second, newspaper layout of every page | None | Missing (queue 14) |
| Staff rail | One click to each person's page, red badge when something waits | Writer rail, no badges | Partial (badges come with queue 5-6; the coordinators, AD and booster are Out) |
| Player card (`data-player`) | Any player name opens their card | Same | Done |
| Team card (`data-team`, 22 uses) | Any team name opens its card and story | Team names open nothing | Missing (queue 1) |
| Game card (`data-game`, `data-open-game`, `data-ctab`) | Any game opens its box score, with tabs | Same | Done |
| Section links (`data-go`) | "All →" links jump to a page section | Same | Done |
| In-page links (`data-scroll`) | Jump within a page | None | Missing (queue 1) |
| Tooltips (`data-tip`) | Hover a chart bar or stat for its detail | None | Missing (queue 1) |
| Listen (`data-listen`) | Read any story aloud in its writer's voice | Same | Done |
| Now-playing bar | Show and chapter playing, Stop | Same | Done |
| Add to lore (`data-add-lore`, selected text) | From any story, quote or line: add it to canon with season and kind | Home's lead story only; no season or kind | Partial (queue 11) |
| Lore picks (`data-lp-*`) | After each paper, what it created worth keeping, to tick | None | Missing (queue 11) |
| Receipts (`data-receipts`) | Every take and lock on the record, and who was right | None | Missing (queue 4) |
| "Turned off in Settings" links (`data-open-settings`) | Opens Settings from the note | Notes say it, no link | Missing (queue 1) |
| Demo banner, toasts, notifications | | Same | Done |

### Home
| PressBox | What it does | The Box Score | Status |
|---|---|---|---|
| Scoreline band, line score, stars of the game | The game at the top | Same | Done |
| Scoring plays | Every score in order | | N/A: Sigil exports no play-by-play |
| Game leaders and team stats, when no story yet | The box score in place of a story | Line score and stars only | Partial (queue 1: team stats come with the team card) |
| Program card, Up next, Record watch, Top 10, standings | Left and right rails | Same | Done |
| Top headlines, Storylines card | | Same | Done |
| The other paper | The opponent's hometown paper on the same game, for big games (top-10, rival, postseason) | None | Missing (queue 8) |
| While You Were Away, rivalry week package, pregame story, season preview | Packages for those weeks | None | Missing (queue 7-8, 13) |
| Bye week package | | | N/A: NBA teams have no bye week |
| Hall of Fame show card, The Feed, your former players | | | Out |

### Preview (PressBox tab; The Box Score has none)
| PressBox | What it does | Status |
|---|---|---|
| The preview story (with Listen), keys to the game, the paper's picks | The next game | Missing (queue 7) |
| Tabs: Overview, Tale of the tape, Matchups, Availability (`data-pvtab`) | Side-by-side teams, position matchups, who's out | Missing (queue 7) |
| The series, the week ahead, the top 10's next games with lines | | Missing (queue 7) |
| Write the preview (`data-preview-write`) | When the desk didn't run | Missing (queue 7) |

### Scores
| PressBox | What it does | The Box Score | Status |
|---|---|---|---|
| Your games as heroes, the rest by day, game card popup | | Same | Done |
| Next week's lines | Point spreads from the predictor | None | Missing (queue 7) |
| Print a box score (`data-print-cv`) | | None | Missing (queue 2) |
| Fix a game's scoring, import stats.ini, crash recovery | | | N/A: no play-by-play; CFB 27's save tools |

### Program → Schedule and Player Stats
| PressBox | What it does | The Box Score | Status |
|---|---|---|---|
| Schedule with ranks at tip | | Same | Done |
| Team stats, program history, head to head this season | | Schedule only | Missing (queue 1, with the team card) |
| Key players, each with a voice you can edit (`data-voice-edit`) | The starters the paper follows and how they talk | None | Missing (queue 12) |
| Grades | Season grades, weighted by workload | None | Missing (queue 12: from box-score production) |
| Records | | Awards > Records | Done |

### Coach | Out (coach tab): the case, staff, goals, departure, legends, AD and booster meetings. Franchise honors are on Awards (Done).

### The Wire → Rankings and Shows
| PressBox | What it does | The Box Score | Status |
|---|---|---|---|
| Power rankings | Columnist's ranking with movement | The Fairbanks 30 | Done |
| The Take: segments, ▶ Play the episode, ▶ per chapter, final take | | The Rebuttal and The Night Shift | Done |
| The Take: "Who actually won?" (`data-verdict`) | Your call goes on the cast's record; next show brings it up | None | Missing (queue 4) |
| The host's show: Listen, full episode, clips, guests, locks, phones, chat (`data-show-full`) | | The Ten-Day | Done |
| The host's locks graded | Each lock marked right or wrong after the games | None | Missing (queue 4) |
| The national desk, Around the country, honors of the week, game of the week, instant classics, the week ahead, chaos meter | League stories and computed boxes | None | Missing (queue 8) |
| The Other Sideline, From the Locker Room | Opposing coaches' quotes; your players after the game | None | Missing (queue 8, 6) |

### League
| PressBox | What it does | Status |
|---|---|---|
| Top 10 view, a view per conference (`data-league`) | Standings, the race, the news, storylines, honors | Missing (queue 8) |
| Pin a team to feature (`data-pin`) | | Missing (queue 8) |
| Featured teams' full pages | The game story, their coach, the next game | Missing (queue 8) |

### Leaders | Offense, shooting, defense, top 10, all (`data-leader-tab`, `data-leader-all`) | Done |

### Recruiting | Out

### Playoff
| PressBox | What it does | Status |
|---|---|---|
| Playoff predictor: odds, focus a team, force a result, reset (`data-po-*`) | | Missing (queue 10: play-in and seeding) |
| Playoff previews desk | | Missing (queue 10) |

### The Feed | Out

### Press Room
| PressBox | What it does | Status |
|---|---|---|
| This week / On the record / Report card tabs (`data-prtab`) | | Missing (queue 5) |
| Postgame and pregame availability | Reporters' questions (each with Listen), answer by choice or in your own words, follow-ups, finish | Missing (queue 5) |
| The sit-down (`data-sitdown-start`, `-pass`) | A long interview, or an appearance on the show | Missing (queue 5) |
| The mailbag (`data-mailbag-open`) | Fans' questions | Missing (queue 5) |
| Game notes beside the questions, the grade, the report card | | Missing (queue 5) |

Today Ryan's Ten-Day segment takes answers from a JSON file through the command line.

### Locker Room
| PressBox | What it does | Status |
|---|---|---|
| Scenes: check for new ones, pick a choice, type an answer, ask a question (`data-lr-*`) | | Missing (queue 6) |
| Players-only meeting (`data-tm-*`) | | Missing (queue 6) |
| The rumor mill | | Missing (queue 6) |

### Storylines
| PressBox | What it does | The Box Score | Status |
|---|---|---|---|
| Active / Gone quiet / Resolved, cards, timelines | | Same | Done |
| Edit, close, save, cancel (`data-story-*`) | | None | Missing (queue 11: needs the storyline ledger) |
| On the radar, heat history, Around the league | | None | Missing (queue 11, 8) |
| Carry into next season, propose next season's (`data-carry-*`, `data-next-*`) | | None | Missing (queue 13) |

### Season | Season in review, pick a season, write it (`data-season`, `data-write-review`) | Missing (queue 13) |

### Rivals | A page per rival, switch rival (`data-rival`, `data-rival-go`), Rival Watch | Missing (queue 9) |

### Hall of Fame | Out

### Lore
| PressBox | What it does | The Box Score | Status |
|---|---|---|---|
| Canon, background, cast, unsettled; add, delete, save, revert, filter | | Same | Done |
| Draft the account from canon (`data-lore-draft`) | | None | Missing (queue 11) |
| Import a lore file (Settings) | | None | Missing (queue 11) |

### Awards (The Box Score's tab; PressBox's are spread over Wire and Season)
| PressBox | What it does | The Box Score | Status |
|---|---|---|---|
| Award races, franchise honors, records | | Same | Done |
| The paper's awards vote (`data-pb-vote`) | | None | Missing (queue 13) |
| Team awards banquet (`data-ta-save`) | You hand out the team's awards; the beat writer covers it | None | Missing (queue 13) |

## Settings, section by section
| PressBox section | The Box Score | Status |
|---|---|---|
| Dynasty save: choose, update when the game saves, notifications | Sigil export folder: choose, update on new exports, notifications, Sync now, Write the next edition | Done |
| Dynasty linking (renamed saves) | | N/A: one export folder, no renamed saves |
| Budget: last, average, saved; cost per desk; budget; copy desk model; a checkbox per desk; deeper thinking | All of it; the pipeline follows each | Done |
| Anthropic API key: save on paste, check, Remove | Same | Done |
| Polls | | N/A: the NBA has no poll |
| Read aloud: on/off, engine, speed, OpenAI key, a voice per cast member, Test voice | Same | Done |
| Player headshots | | N/A: Sigil exports no faces |
| Photos | None | Missing (queue 14) |
| Schema file, mid-game save tool, look inside the save | | N/A: CFB 27 save tooling |
| Dynasty lore: import a file | None | Missing (queue 11) |
| Team colors | Same | Done |
| (ours) Your team and player | Team picker, the player the tracker follows | Ours only |

## The writing desks
PressBox's 33 desks (its Settings > Budget list) and ours.

| PressBox desk | The Box Score | Status |
|---|---|---|
| Front page | Marquee and routine game stories | Done |
| The Take | The Rebuttal, The Night Shift | Done (schemas: queue 4) |
| The host's show | The Ten-Day, Ryan's segment | Done (schemas: queue 4) |
| Power rankings | The Fairbanks 30 | Done |
| Storylines | Rival-rookie storyline, computed | Partial (queue 11) |
| (no PressBox desk) | The Notebook, The Column, MVP and Rookie ladders | Ours |
| Interview questions, interview grade, pregame story | | Missing (queue 5) |
| From the Locker Room | | Missing (queue 6) |
| The Preview, rivalry week | | Missing (queue 7, 9) |
| The Wire (national desk), Around the Top 10, league storylines, featured teams, The Other Sideline, Rival Watch, the other paper | | Missing (queue 8, 9) |
| While You Were Away (catch-up) | | Missing (queue 7) |
| Lore picks | | Missing (queue 11) |
| Playoff previews, the championship story | | Missing (queue 10) |
| Season preview, way-too-early top 10, season in review, headed into next season, the paper's awards, team awards banquet | | Missing (queue 13) |
| The bye week | | N/A: no bye weeks |
| The Feed, Recruiting, The Board, the Hall of Fame show | | Out |
