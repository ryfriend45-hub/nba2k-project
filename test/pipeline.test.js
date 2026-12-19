import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { syncLeague } from '../src/sync.js';
import { openArchive } from '../src/archive.js';
import { setClientForTests } from '../src/gen/claude.js';
import { prepareEdition, publishEdition, applyFixes, gateSection, matchupContext, nextGameContext, heroGameDetail, friendVsFlemings, rivalRookieStoryline } from '../src/pipeline.js';
import { buildIndex } from '../src/gen/verify.js';
import { tmpDir, writeFourGameExport, fakeGenerator } from './helpers.js';

const fx = path.join(import.meta.dirname, 'fixtures');

async function archiveFourGames() {
  const { exportsDir, dataDir } = await writeFourGameExport();
  await syncLeague({ exportsDir, dataDir });
  return openArchive(dataDir);
}

test('prepareEdition: not ready with fewer than 3 games; the first edition takes every game, later ones cap at 4', async () => {
  const twoGame = await openArchive(await (async () => {
    const ex = await tmpDir('ex'), data = await tmpDir('data');
    await fs.mkdir(ex, { recursive: true });
    await fs.copyFile(path.join(fx, 'games.csv'), path.join(ex, '2026-27_games.csv'));
    await fs.copyFile(path.join(fx, 'lines.csv'), path.join(ex, '2026-27_lines.csv'));
    await fs.writeFile(path.join(ex, 'players.json'), JSON.stringify({ format: 'sigil-2k27/players', players: [] }));
    await syncLeague({ exportsDir: ex, dataDir: data });
    return data;
  })());
  const notReady = prepareEdition({ archive: twoGame, season: '2026-27', team: 'AAA' });
  assert.equal(notReady.ready, false);
  twoGame.close();

  const a = await archiveFourGames();
  const ready = prepareEdition({ archive: a, season: '2026-27', team: 'AAA' });
  assert.equal(ready.ready, true);
  assert.equal(ready.games.length, 4);
  assert.equal(ready.asOf, '2026-10-26');
  // Six games: edition 1 takes all six; once an edition exists, the next takes 4.
  const six = [...ready.games, ...ready.games.map((g, i) => ({ ...g, id: `X${i}`, date: `2026-11-0${i + 1}` }))].slice(0, 6);
  const fake = (meta) => ({ seasonGames: () => six, getMeta: (k) => meta[k] ?? null });
  const first = prepareEdition({ archive: fake({}), season: '2026-27', team: 'AAA' });
  assert.deepEqual([first.number, first.games.length, first.asOf], [1, 6, '2026-11-02']);
  const later = prepareEdition({ archive: fake({ last_edition_number: 1 }), season: '2026-27', team: 'AAA', asOfLast: '2026-10-01' });
  assert.deepEqual([later.number, later.games.length], [2, 4]);
  a.close();
});

test('matchupContext: first meeting of the season has no series or last-meeting box, a rematch does', async () => {
  const a = await archiveFourGames();
  const first = matchupContext(a, '2026-27', 'G1', '2026-10-20');
  assert.equal(first.away.abbr, 'AAA');
  assert.equal(first.home.abbr, 'BBB');
  assert.equal(first.away.record, '0-1'); // G1 is AAA's only game so far, and they lost it
  assert.equal(first.seriesThisSeason, null);
  assert.equal(first.lastMeeting, null);

  const rematch = matchupContext(a, '2026-27', 'G2', '2026-10-22');
  assert.equal(rematch.away.abbr, 'BBB'); // G2: BBB at AAA
  assert.equal(rematch.home.abbr, 'AAA');
  assert.deepEqual(rematch.seriesThisSeason, { away: 1, home: 0 }); // BBB won G1, the only prior meeting
  assert.equal(rematch.lastMeeting.date, '2026-10-20');
  assert.equal(rematch.lastMeeting.awayAbbr, 'AAA');
  assert.equal(rematch.lastMeeting.awayPts, 10);
  assert.equal(rematch.lastMeeting.homePts, 12);
  a.close();
});

test('matchupContext: an unknown game id returns null instead of throwing', async () => {
  const a = await archiveFourGames();
  assert.equal(matchupContext(a, '2026-27', 'nope', '2026-10-20'), null);
  a.close();
});

test('nextGameContext: no schedule table seeded means no next game, not a throw', async () => {
  const a = await archiveFourGames();
  assert.equal(nextGameContext(a, '2026-27', 'AAA', '2026-10-26'), null);
  a.close();
});

test('heroGameDetail: line score by quarter and stars of the game ranked by box-score weight', async () => {
  const a = await archiveFourGames();
  const raw = a.all('SELECT * FROM games WHERE game_id = ?', ['G3'])[0];
  const lines = a.all('SELECT * FROM player_game_lines WHERE game_id = ?', ['G3']);
  const detail = heroGameDetail(raw, lines);
  assert.deepEqual(detail.away, { abbr: 'AAA', quarters: [25, 25, 25, 25], ot: false });
  assert.deepEqual(detail.home, { abbr: 'CCC', quarters: [24, 24, 24, 23], ot: false });
  // Ann Invented: 20+5*1.2+6*1.5+2*2+0*2-2=37; Dee Charming: 18+10*1.2+2*1.5+0*2+1*2-3=32.
  assert.equal(detail.stars[0].name, 'Ann Invented');
  assert.equal(detail.stars[0].pts, 20);
  assert.equal(detail.stars[1].name, 'Dee Charming');
  a.close();
});

test('heroGameDetail: an overtime game appends the OT points onto the quarters, not just a flag', async () => {
  const a = await archiveFourGames();
  const raw = a.all('SELECT * FROM games WHERE game_id = ?', ['G2'])[0];
  const lines = a.all('SELECT * FROM player_game_lines WHERE game_id = ?', ['G2']);
  const detail = heroGameDetail(raw, lines);
  assert.deepEqual(detail.away, { abbr: 'BBB', quarters: [2, 2, 2, 2, 1], ot: true });
  assert.deepEqual(detail.home, { abbr: 'AAA', quarters: [2, 2, 2, 2, 3], ot: true });
  a.close();
});

test('heroGameDetail: no game means no detail, not a throw', () => {
  assert.equal(heroGameDetail(null, []), null);
});

test('friendVsFlemings: season averages and every head-to-head meeting, by invented stand-ins for the real pair', async () => {
  const a = await archiveFourGames();
  const rivals = friendVsFlemings(a, '2026-27', '2026-10-26', {
    friend: { name: 'Ann Invented', team: 'AAA', pick: 18 },
    flemings: { name: 'Cy Fiction', team: 'BBB', pick: 8 },
  });
  assert.deepEqual(rivals.friend, { name: 'Ann Invented', team: 'AAA', pick: 18, gamesPlayed: 4, firstGame: '2026-10-20', averages: { pts: 16, reb: 3.8, ast: 5.8 } });
  assert.deepEqual(rivals.flemings, { name: 'Cy Fiction', team: 'BBB', pick: 8, gamesPlayed: 2, firstGame: '2026-10-20', averages: { pts: 10.5, reb: 5, ast: 1 } });
  assert.equal(rivals.openedOn, '2026-10-20');
  assert.equal(rivals.nextMeeting, null); // AAA isn't on the real schedule seed
  // Only G1/G2 are AAA-vs-BBB; G3/G4 are AAA-vs-CCC and don't count as a meeting.
  assert.equal(rivals.meetings.length, 2);
  assert.deepEqual(rivals.meetings[0], {
    date: '2026-10-20', awayAbbr: 'AAA', homeAbbr: 'BBB', awayPts: 10, homePts: 12,
    friend: { pts: 8, reb: 3, ast: 4, min: 30 }, flemings: { pts: 12, reb: 5, ast: 1, min: 40 },
  });
  assert.deepEqual(rivals.meetings[1], {
    date: '2026-10-22', awayAbbr: 'BBB', homeAbbr: 'AAA', awayPts: 9, homePts: 11,
    friend: { pts: 11, reb: 3, ast: 4, min: 30 }, flemings: { pts: 9, reb: 5, ast: 1, min: 40 },
  });
  a.close();
});

test('rivalRookieStoryline: PressBox storyCard shape, every sentence built from the real numbers', async () => {
  const a = await archiveFourGames();
  a.seedSchedule({ season: '2026-27', games: [
    { date: '2026-11-05', away: { abbr: 'BBB', name: 'Beta Bears' }, home: { abbr: 'AAA', name: 'Alpha Owls' }, nationalTv: [], tentative: false },
  ] });
  const s = rivalRookieStoryline(friendVsFlemings(a, '2026-27', '2026-10-26', {
    friend: { name: 'Ann Invented', team: 'AAA', pick: 18 },
    flemings: { name: 'Cy Fiction', team: 'BBB', pick: 8 },
  }));
  assert.equal(s.status, 'open');
  assert.equal(s.heat, null);
  assert.equal(s.title, 'Pick 8 vs. pick 18: Cy Fiction and Ann Invented');
  assert.equal(s.summary, 'The same draft, 10 picks apart. Ann Invented is averaging 16 points, 3.8 rebounds and 5.8 assists over 4 games; Cy Fiction is averaging 10.5 points, 5 rebounds and 1 assist over 2 games.');
  assert.equal(s.next, 'BBB at AAA, 2026-11-05.');
  assert.deepEqual(s.teams, ['AAA', 'BBB']);
  assert.equal(s.openedIn, '2026-10-20');
  assert.equal(s.history.length, 2);
  assert.equal(s.history[0].beat, 'BBB won 12-10. Ann Invented 8 pts, 3 reb, 4 ast; Cy Fiction 12 pts, 5 reb, 1 ast.');
  assert.deepEqual(s.history[1].games, [{ date: '2026-10-22', away: 'BBB', awayPts: 9, home: 'AAA', homePts: 11 }]);
  assert.equal(rivalRookieStoryline(null), null);
  a.close();
});

test('friendVsFlemings: neither player has a game yet returns null, not a throw', async () => {
  const a = await archiveFourGames();
  const rivals = friendVsFlemings(a, '2026-27', '2026-10-26', {
    friend: { name: 'Nobody Here', team: 'AAA', pick: 18 },
    flemings: { name: 'Nobody Else', team: 'BBB', pick: 8 },
  });
  assert.equal(rivals, null);
  a.close();
});

test('applyFixes: replaces a flagged claim with the copy desk\'s correction, and skips dismissed issues', () => {
  const draft = { body: ['Ann Invented scored 99 points in the opener.'] };
  const { corrected } = applyFixes(draft, [{ claim: 'Ann Invented scored 99 points in the opener.', fix: 'Ann Invented scored 8 points in the opener.', why: 'archive has 8' }]);
  assert.equal(corrected.body[0], 'Ann Invented scored 8 points in the opener.');

  const { corrected: unchanged } = applyFixes({ body: ['The real line stands.'] }, [{ claim: 'The real line stands.', fix: 'The real line stands.', why: 'this is actually correct' }]);
  assert.equal(unchanged.body[0], 'The real line stands.');
});

test('gateSection: a fabricated sentence is fixed by a mocked copy desk', async () => {
  const a = await archiveFourGames();
  const idx = buildIndex(a, { season: '2026-27', asOf: '2026-10-20' });
  setClientForTests({
    messages: {
      create: async () => ({
        stop_reason: 'end_turn',
        usage: { input_tokens: 10, output_tokens: 10 },
        content: [{ type: 'text', text: JSON.stringify({ issues: [{ claim: 'Ann Invented dropped 99 points.', fix: 'Ann Invented dropped 8 points.', why: 'archive has 8' }] }) }],
      }),
    },
  });
  const draft = { body: ['Ann Invented dropped 99 points.'] };
  const { section, report } = await gateSection('test', draft, { idx, facts: 'FACTS', model: 'claude-sonnet-5', ctx: { usage: [] } });
  assert.equal(report.flagged, 1);
  assert.equal(report.fixed, 1);
  assert.equal(section.body[0], 'Ann Invented dropped 8 points.');
  setClientForTests(null);
  a.close();
});

test('gateSection: cuts what the copy desk can\'t fix (no model configured)', async () => {
  const a = await archiveFourGames();
  const idx = buildIndex(a, { season: '2026-27', asOf: '2026-10-20' });
  const draft = { body: ['Ann Invented scored 8 points. She also had 99 rebounds, which never happened.'] };
  const { section, report } = await gateSection('test', draft, { idx });
  assert.equal(report.fixed, 0);
  assert.equal(report.cut.length, 1);
  assert.match(section.body[0], /8 points/);
  assert.doesNotMatch(section.body[0], /99 rebounds/);
  a.close();
});

test('publishEdition: the whole pipeline runs end to end against a mocked model', async () => {
  const a = await archiveFourGames();
  const { ready, games, asOf, number } = prepareEdition({ archive: a, season: '2026-27', team: 'AAA' });
  assert.equal(ready, true);
  assert.equal(number, 1); // first edition ever - too early for the ladders (STYLE-GUIDE.md: from the 3rd on)
  setClientForTests(fakeGenerator());
  const { edition, usage, reports } = await publishEdition({
    archive: a, season: '2026-27', games, asOf, number,
    config: { models: { main: 'claude-sonnet-5' } },
    ryanAnswers: ['I felt good out there.', 'We know what we have to do.'],
  });
  setClientForTests(null);
  a.close();

  assert.ok(edition.frontPage.lead);
  assert.ok(edition.frontPage.routine);
  assert.ok(edition.frontPage.matchup);
  assert.equal(edition.frontPage.matchup.away.abbr, 'AAA');
  assert.ok(edition.frontPage.heroDetail);
  assert.ok(Array.isArray(edition.frontPage.heroDetail.away.quarters) && edition.frontPage.heroDetail.away.quarters.length > 0);
  assert.ok(edition.frontPage.heroDetail.stars.length > 0);
  assert.ok(edition.notebook);
  assert.ok(edition.column);
  assert.equal(edition.fairbanks30.teams.length, 30);
  assert.ok(edition.shows.rebuttal);
  assert.ok(edition.shows.nightShift);
  assert.ok(edition.shows.tenDay);
  assert.ok(edition.shows.ryanSegment);
  assert.equal(edition.shows.tenDay.guests.length, 3);
  assert.equal(edition.shows.ryanSegment.qas.length, 6);
  assert.equal(edition.awards, undefined); // edition 1: no ladders yet
  assert.equal(edition.playerTracker, null); // default focusPlayer 'Ryan Friend' has no games in this fixture
  assert.deepEqual(edition.storylines, []); // the real Ryan Friend/Kingston Flemings have no games in this fixture either
  assert.ok(edition.standings.League.length >= 2); // no CONFERENCE entry for AAA/BBB/CCC, so they land in 'League'
  // syncLeague auto-seeds the real 2026-27 schedule (seeds/schedule-2026-27.json),
  // so the default team 'CHA' always has a real next game, independent of the fixture.
  assert.equal(edition.nextGame.team, 'CHA');
  assert.ok(edition.nextGame.opponent);
  assert.ok(edition.leaders.categories.pts.leaders.some((x) => x.name === 'Ann Invented'));
  assert.equal(edition.fairbanks30.previous, false); // first board: no movement column
  assert.ok(edition.fairbanks30.teams.every((t) => t.prev === null && t.lastRank === t.rank));
  assert.equal(edition.playerCard, null); // no Ryan Friend games and no roster snapshot passed in
  assert.deepEqual(edition.teamLeaders, []); // default team 'CHA' has no lines in this fixture
  assert.ok(usage.length > 0);
  // Placeholder text has no real numbers in it, so nothing should have been flagged.
  for (const r of Object.values(reports)) assert.equal(r.flagged, 0, JSON.stringify(r));
});

test('publishEdition: MVP/Rookie ladders start on the 3rd edition, and the focus player\'s tracker is always deterministic (no model call)', async () => {
  const a = await archiveFourGames();
  const { games, asOf } = prepareEdition({ archive: a, season: '2026-27', team: 'AAA' });
  setClientForTests(fakeGenerator());
  const { edition } = await publishEdition({
    archive: a, season: '2026-27', games, asOf, number: 3,
    config: { models: { main: 'claude-sonnet-5' }, focusPlayer: 'Ann Invented' },
    // The last edition's MVP board, to measure each name's move against (PressBox's lastWeekRank).
    previous: { awards: { mvpLadder: { entries: [{ rank: 4, name: 'A placeholder line with no numbers in it.' }] } },
      fairbanks30: { teams: [{ rank: 7, abbr: 'A placeholder line with no numbers in it.', team: 'Placeholder' }] } },
  });
  setClientForTests(null);
  a.close();

  assert.equal(edition.awards.mvpLadder.entries.length, 10);
  assert.equal(edition.awards.mvpLadder.entries[0].lastRank, 4); // the fake desk names everyone the placeholder
  assert.equal(edition.awards.rookieLadder.entries[0].lastRank, null); // no previous rookie board: new to it
  assert.ok(edition.honors.length > 0); // default team CHA: the record book's Charlotte honors
  assert.equal(edition.seasonAwards, null);
  // The Fairbanks 30's move comes from the last edition's board, not the model's lastRank.
  assert.equal(edition.fairbanks30.previous, true);
  assert.equal(edition.fairbanks30.teams[0].prev, 7);
  assert.equal(edition.fairbanks30.teams[0].lastRank, 7);
  assert.equal(edition.awards.rookieLadder.entries.length, 10);
  assert.equal(edition.playerTracker.name, 'Ann Invented');
  assert.equal(edition.playerTracker.gamesPlayed, 4);
});

test('publishEdition: Settings > Budget turns a desk off, turns the copy desk off and thinking on, and one failing desk never sinks the paper', async () => {
  const a = await archiveFourGames();
  const { games, asOf, number } = prepareEdition({ archive: a, season: '2026-27', team: 'AAA' });
  const base = fakeGenerator();
  const sent = [];
  setClientForTests({ messages: { create: async (req) => {
    sent.push(req);
    if (/The Night Shift/.test(req.messages[0].content)) throw new Error('overloaded');
    return base.messages.create(req);
  } } });
  const { edition, usage } = await publishEdition({
    archive: a, season: '2026-27', games, asOf, number,
    config: { models: { main: 'claude-sonnet-5' }, budget: { desks: { column: false }, copyDesk: 'off', thinking: true } },
  });
  setClientForTests(null);
  a.close();

  assert.ok(edition.frontPage.lead);
  assert.ok(edition.notebook);
  assert.equal(edition.column, null); // turned off: never asked for
  assert.ok(!sent.some((r) => /Write the Column/.test(r.messages[0].content)));
  assert.equal(edition.shows.nightShift, null); // failed on its own...
  assert.match(edition.errors.nightShift, /overloaded/);
  assert.ok(edition.shows.rebuttal && edition.shows.tenDay); // ...and the rest of the paper still came out
  assert.ok(!usage.some((u) => u.label.startsWith('factGate:'))); // copy desk off
  assert.ok(sent.every((r) => !r.thinking)); // deeper thinking: never disabled
});

test('publishEdition: a rewrite writes only the sections asked for, with the owner\'s note, and keeps the rest as it was', async () => {
  const a = await archiveFourGames();
  const { games, asOf, number } = prepareEdition({ archive: a, season: '2026-27', team: 'AAA' });
  setClientForTests(fakeGenerator());
  const config = { models: { main: 'claude-sonnet-5' }, budget: { desks: { nightShift: false } } };
  const { edition: first } = await publishEdition({ archive: a, season: '2026-27', games, asOf, number, config });
  const existing = { ...first, errors: { notebook: 'an old failure' } };
  const base = fakeGenerator();
  const sent = [];
  setClientForTests({ messages: { create: async (req) => { sent.push(req.messages[0].content); return base.messages.create(req); } } });
  const { edition, usage } = await publishEdition({ archive: a, season: '2026-27', games, asOf, number, config,
    only: ['column', 'nightShift'], note: 'Angrier about the bench', existing });
  setClientForTests(null);
  a.close();

  assert.equal(edition.frontPage, existing.frontPage); // kept: the same object, never asked for
  assert.equal(edition.notebook, existing.notebook);
  assert.equal(edition.fairbanks30, existing.fairbanks30);
  assert.equal(edition.shows.rebuttal, existing.shows.rebuttal);
  assert.equal(edition.shows.tenDay, existing.shows.tenDay);
  assert.equal(edition.errors.notebook, 'an old failure'); // a kept section keeps why it's missing
  assert.notEqual(edition.column, existing.column);
  assert.ok(edition.column);
  assert.ok(edition.shows.nightShift); // asked for by name: written even though Settings has it off
  assert.ok(sent.some((c) => /Write the Column/.test(c) && c.includes('Angrier about the bench')));
  assert.ok(usage.every((u) => ['column', 'nightShift'].includes(u.label.replace(/^factGate:/, ''))), usage.map((u) => u.label).join());
  assert.ok(edition.standings && edition.scores); // the arithmetic is always recomputed
});
