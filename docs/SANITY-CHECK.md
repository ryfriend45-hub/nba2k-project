# The Box Score: sanity and full schematic check

December 19, 2026. Run against the code as of commit `cc177be`, on a copy of your real league data. No paid calls were made: every model call went to a fake writer, and the API key was kept out of every test.

## Verdict

The app is sound. Every feature is wired end to end, and every one ran on your real data without an error. Five small bugs turned up and are fixed (listed below). 136 tests pass, up from 112; the new ones check every desk on every run.

## What was checked

| # | Check | How | Result |
|---|---|---|---|
| 1 | Wiring | A script matched every page call against the routes, the desktop bridge and the service | All 34 service functions are reachable from both the browser preview and the desktop app. No dead calls. |
| 2 | Desks | All 24 desks: their schemas, a minimal reply through the real reply checker, and their task text | 1 bug (fixed). Now a permanent test: `test/desks.test.js`. |
| 3 | Dry run | 37 steps on a copy of your league: sync, a whole new edition, rewrite, press room, locker room, team meeting, lore picks, the lore draft, verdicts, receipts, the season review, awards, the banquet, next season, pins, photos | All pass. 23 fake model calls. |
| 4 | Every tab | Clicked all 17 tabs and their sub-views; opened the team, player and game cards, Past papers and Settings; switched light and dark | No script errors. No "undefined", "NaN" or blank values on any page. 1 wording bug (fixed). |
| 5 | Phone width | Every tab at 375px | Every tab was 530px wide (fixed). |
| 6 | Desktop app | Started the real Electron app on a throwaway profile, with no key, beside your installed copy, and drove it through its own bridge | All 36 bridges answer, all 17 tabs load, photos display, and path tricks are refused. 2 bugs (fixed). |
| 7 | Tests | `npm test`, the smoke test, and syntax checks on the desktop files | 136 pass, 0 fail. |

## Bugs found and fixed

1. **Locker Room:** asking a question on a story that had no chapter yet would have crashed. The desk read the last chapter without checking there was one.
2. **Player cards** said "1 yrs pro". They now say "1 yr pro", and older papers are cleaned up when they load.
3. **Phone widths:** PressBox has a header rule for narrow screens that was never copied over, so every tab ran wider than a phone. It's ported now. The League top 10 and the Awards honors cards also shrink properly.
4. **Desktop test profile:** a test copy of the app couldn't run while your installed app was open, because the test setting was applied too late to get its own single-instance lock. This only affects testing, not normal use.
5. **Desktop photos:** asking for a photo that doesn't exist logged an error in the app's main process. It's now a clean "not found".

## The schematic

How a paper gets made:

```
Sigil exports (BoxScores/)  ──sync──▶  archive.sqlite (every game, line, roster, award)
                                              │
                         a paper's worth of games (3-4 Hornets games)
                                              ▼
                 publishEdition: facts from the archive ──▶ desks (Claude) ──▶ fact gate
                                              │                    (cuts what the archive can't back)
                                              ▼
                                   edition-NNN.json  ──▶  the page (17 tabs)
```

Every feature, from the button to where it's saved:

| Feature (tab) | Service function | Browser route | Desktop channel | Desks (paid) | Saved in |
|---|---|---|---|---|---|
| Sync | `sync` | POST /api/sync | sync:run | none | archive.sqlite |
| Write the next paper | `run` | POST /api/run | edition:run | gameStory, notebook, column, preview, fairbanks30, featured, rebuttal, nightShift, tenDay, tenDayRyan, ladder, presser, lorePicks | edition-NNN.json |
| Rewrite (header) | `rewrite` | POST /api/rewrite | rewrite | whichever sections you tick | edition-NNN.json |
| Every tab's data | `getState` | GET /api/state | state:get | none | reads everything |
| Past papers | `frontPages` | GET /api/frontpages | frontpages | none | reads the editions |
| Team card | `teamStory` | GET /api/teamstory | teamstory | none | the archive |
| Playoff, Preview odds | `predict` | POST /api/predict | predict | none (simulation) | not saved |
| Rivals | `rivalry` | GET /api/rivalry | rivalry | none | the archive |
| Press Room | `press`, `pressRecord` | POST /api/press, GET /api/pressrecord | press, pressRecord | presser, presserGrade, mailbag | the edition, press-record.json, lore (mailbag) |
| Locker Room | `lockerRoom`, `teamMeeting` | POST /api/locker, POST /api/meeting | lockerRoom, teamMeeting | lockerRoom, lockerAsk, meeting, meetingReact | scenes.json, room.json, the edition |
| Key players' voices | `saveVoice` | POST /api/voice | saveVoice | none | player-voices.json |
| Storyline Edit / Close | `editStoryline` | POST /api/storyline | editStoryline | none | storyline-edits.json |
| Shows: receipts, "Who actually won?" | `receipts`, `setVerdict` | GET /api/receipts, POST /api/verdict | receipts, setVerdict | none (settled by the archive) | the edition |
| Lore: edit | `getLore`, `saveLore` | GET/POST /api/lore | lore:get, lore:save | none | the lore file |
| Lore picks | `findLorePicks`, `settleLorePicks` | POST /api/lorepicks | findLorePicks, settleLorePicks | lorePicks (also runs with each paper) | the edition, the lore file |
| Lore: Draft an update | `draftLore` | POST /api/loredraft | draftLore | loreNarrative | only once you click Save lore |
| Season in review | `seasonReview` | GET/POST /api/season | seasonReview | seasonReview (fact-gated) | season-YYYY-YY.json |
| Carry storylines / open next season's | `carryStorylines`, `openNextSeason` | POST /api/carry | carryStorylines, openNextSeason | none | carried-storylines.json |
| Next season's storylines | `nextSeason` | POST /api/nextseason | nextSeason | nextSeason | season-YYYY-YY.json |
| The Box Score awards, team awards | `seasonAwards` | POST /api/seasonawards | seasonAwards | awardsNight, banquet | season-YYYY-YY.json |
| League: Pin | `setPins` | POST /api/pins | setPins | featured (with the next paper) | featured-pins.json |
| Settings > Photos | `listPhotos`, `addPhotos`, `removePhoto` | GET/POST /api/photos, POST /api/photos/remove, GET /photos/… | photos:list, photos:add, photos:remove | none | the photos/ folder |
| Budget numbers | `usageReport` | GET /api/usage | usage:report | none | reads the editions |

The desks that run with each paper can be turned off in Settings > Budget, except the front page and the lore picks (about a cent). The press room, locker room, lore draft and season-end desks run only when you click their buttons.

## Worth knowing

- **The desktop app and the browser preview keep separate data.** The installed app uses `AppData\Roaming\courtside`. The preview uses `.courtside\league` in your user folder. Today both hold the same edition 1, byte for byte. But lore, pins, voices or photos you set in one won't show in the other.
- **Your installed app is the old build.** It doesn't have this work until the commits are pushed and the installer rebuilds.
- **One log line went untraced.** The desktop test logged one "file not found" from Chromium's network layer that I couldn't tie to anything. Every check around it passed: photos load, and missing photos and path tricks are refused.

## Not covered

- Real paid writing: the quality of what Claude writes for the new desks hasn't been seen yet.
- The season-end buttons on a finished season (yours is 6 games in). They were run on your real data with the season marked in progress, and in the browser with a finished season faked.
- The installer build itself.
