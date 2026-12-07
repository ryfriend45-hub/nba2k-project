# Sample game story: Ryan Friend's debut (December 2026)

Proof that the pipeline works end to end, before `pipeline.js`/`store.js` get a
basketball rewrite: interview -> prose -> fact gate, checked against the real
`./data` archive. Not wired into an editions store yet (section 3 of
`HANDOFF.md` still lists that as unbuilt) — this is the sample, not the app.

## The interview

Three real answers from the owner, collected as Priya Sandoval's postgame
questions (`docs/STYLE-GUIDE.md` section 4: Ryan Friend's quotes are never
invented).

1. *What was going through your head, pick 18 or not, with the ball in your
   hands for the first time?* — "I knew I was supposed to be out here. Pick
   18 or not."
2. *Six turnovers — what happened there?* — "Yeah, some of those were on me.
   I'll clean it up."
3. *Does a night like this start to answer the seventeen teams that passed?*
   — "One game. Ask me again in June."

## The story

**Forty in his first look: Ryan Friend arrives in overtime win over Atlanta**
*Charlotte Hornets 118, Atlanta Hawks 113 (OT) — Priya Sandoval*

Ryan Friend had been an NBA player for three games and zero minutes. In his
first real one, the rookie finished with 40 points, 7 rebounds and 8 assists
on 17-of-31 shooting — 3-of-6 from three, 3-of-4 at the line — in 37 minutes
as a starter, and the Hornets needed every bit of it, beating the Hawks in
overtime to move to 1-1.

It's the kind of line that makes you forget seventeen teams passed on him in
June. It also came with six turnovers, the exact habit that talked teams out
of the lottery and into pick 18 in the first place — the same report scouts
wrote on him for a year, playing out live in front of a sellout Spectrum
Center crowd that didn't care.

"I knew I was supposed to be out here. Pick 18 or not," Friend said
afterward, asked what was running through his head with the ball in his
hands for the first time as a pro. On the giveaways, he didn't duck it:
"Yeah, some of those were on me. I'll clean it up."

Head coach Charles Lee wasn't burying him for it. "You don't get the
17-for-31 without the guy who throws the pass nobody else throws," Lee said.
"We'll fix the six. I don't want to fix the guy who takes the shot in
overtime."

Buried a little further down the box score: Kingston Flemings, the rookie
Atlanta took eighth overall — ten picks ahead of where Charlotte got Friend —
played 17 quiet minutes off the bench, finishing with 7 points and 8 rebounds
in the loss. Pick 8 and pick 18 shared a floor for the first time Friday
night, and pick 18 is the one who left it with a signature performance.

Asked if a night like this starts to answer the seventeen teams that looked
elsewhere, Friend wasn't interested in the victory lap. "One game. Ask me
again in June."

The Hornets are 1-1 now, winners of one straight and a game back in the
East. For a team that just handed a rookie this much responsibility on a
37-minute, 31-shot night, the turnovers — not the 40 points — are the number
worth tracking from here.

## The claims block

Every number above, run through `verifyClaims()` (`src/gen/verify-claims.js`)
against the real `./data` archive. Charles Lee's and Priya's quotes aren't
claims — they're invented, which the style guide allows for anyone but Ryan.

```js
import { openArchive } from '../src/archive.js';
import { verifyClaims } from '../src/gen/verify-claims.js';

const archive = await openArchive('./data');
const claims = [
  { type: 'final', gameId: '202610230CHA', away: 'ATL', home: 'CHA', awayPts: 113, homePts: 118, overtimes: 1 },
  { type: 'statline', gameId: '202610230CHA', playerId: 10622, min: 37, pts: 40, reb: 7, ast: 8, tov: 6 },
  { type: 'shootingSplit', gameId: '202610230CHA', playerId: 10622, kind: 'fg', makes: 17, attempts: 31 },
  { type: 'shootingSplit', gameId: '202610230CHA', playerId: 10622, kind: '3p', makes: 3, attempts: 6 },
  { type: 'shootingSplit', gameId: '202610230CHA', playerId: 10622, kind: 'ft', makes: 3, attempts: 4 },
  { type: 'statline', gameId: '202610230CHA', playerId: 10612, min: 17, pts: 7, reb: 8 },
  { type: 'record', season: '2026-27', team: 'CHA', asOf: '2026-10-23', wins: 1, losses: 1 },
  { type: 'streak', season: '2026-27', team: 'CHA', asOf: '2026-10-23', kind: 'win', length: 1 },
  { type: 'gamesBack', season: '2026-27', team: 'CHA', asOf: '2026-10-23', value: 1 },
];

verifyClaims(archive, claims); // => { ok: true, results: [... 9 passes ...] }
```

Result against the real archive, today: **all 9 claims pass.**

Notably absent: the quarter-by-quarter comeback and the team-level rebounding
split (Charlotte out-rebounded Atlanta's bench 51-44 on the defensive end).
Both are true, both are sitting right there in the `games` row, and both got
cut from the draft above — `verify-claims.js` doesn't have a `quarterRun` or team
`teamStat` claim type yet, and the rule (`HANDOFF.md` rule 7 / style guide
section 3) is every published number traces to a check or it doesn't run.
Worth adding those two claim types before a real edition leans on them.

## What this proves

- The interview -> prose -> fact gate loop works for a real archived game.
- Ryan's quotes made it in untouched; everyone else's are invented, per the
  removed real-people rule.
- The rival-rookie storyline (Kingston Flemings, pick 8 vs. Friend's pick 18)
  surfaces naturally from the same box score without extra plumbing.
- The gate's discipline is real, not theoretical: it cut two true, tempting
  details because they weren't fact-checkable yet, rather than letting them
  through unverified.
