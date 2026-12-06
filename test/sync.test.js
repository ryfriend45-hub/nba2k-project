import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { syncLeague, latestSnapshot } from '../src/sync.js';
import { openArchive } from '../src/archive.js';
import { readPlayers } from '../src/ingest/sigil.js';
import { tmpDir, writeExport, player, season, playersDoc } from './helpers.js';

const fx = path.join(import.meta.dirname, 'fixtures');
const week1 = async (dir) => {
  await fs.mkdir(dir, { recursive: true });
  await fs.copyFile(path.join(fx, 'games.csv'), path.join(dir, '2026-27_games.csv'));
  await fs.copyFile(path.join(fx, 'lines.csv'), path.join(dir, '2026-27_lines.csv'));
  await fs.writeFile(path.join(dir, 'roster and free agents.json'), JSON.stringify(playersDoc([
    player({ id: 1, name: 'Ann Invented', team: 'AAA', seasons: [season('2025-26', 'AAA Alpha Owls', { GP: 70, PTS: 1400, MVP: 1, ALL_NBA: 1 })] }),
    player({ id: 3, name: 'Cy Fiction', team: 'BBB' }),
    player({ id: 9, name: 'Dee Freeagent' }),
  ])));
};
const hashDir = async (dir) => {
  const h = createHash('sha256');
  for (const n of (await fs.readdir(dir)).sort()) h.update(n).update(await fs.readFile(path.join(dir, n)));
  return h.digest('hex');
};

test('players JSON: team, contract, injuries, seasons and awards', () => {
  const { players } = readPlayers(playersDoc([player({ id: 1, name: 'Ann Invented', team: 'AAA', injury: 'Sprained Ankle', injuryDays: '12 days',
    seasons: [season('2025-26', 'AAA Alpha Owls', { GP: 70, PTS: 1400, ALL_NBA: 2 }), { label: '2019-20', team: 'BBB Beta Bears', problem: 'does not add up' }] })]));
  const [p] = players;
  assert.equal(p.team, 'AAA');
  assert.deepEqual(p.contract.salaries, [10_000_000, 10_000_000]);
  assert.deepEqual(p.injuries, [{ type: 'Sprained Ankle', days: 12 }]);
  assert.equal(p.seasons[0].stats.PTS, 1400);
  assert.deepEqual(p.seasons[0].awards, { ALL_NBA: 2 });
  assert.equal(p.seasons[1].stats, null);
  assert.equal(p.seasons[1].problem, 'does not add up');
});

test('first sync archives games, lines, players and awards; a repeat is unchanged', async () => {
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await week1(ex);
  const r = await syncLeague({ exportsDir: ex, dataDir: data });
  assert.equal(r.status, 'synced');
  assert.equal(r.games, 2);
  assert.equal(r.diff.newGames.length, 2);
  assert.deepEqual(r.problems, []);
  const a = await openArchive(data);
  assert.equal(a.one('SELECT COUNT(*) AS n FROM player_game_lines').n, 5);
  assert.deepEqual(a.one("SELECT award, value, name FROM awards WHERE award = 'MVP'"), { award: 'MVP', value: 1, name: 'Ann Invented' });
  assert.equal(a.one("SELECT w FROM team_seasons WHERE team = 'AAA'").w, 1);
  a.close();
  assert.equal((await syncLeague({ exportsDir: ex, dataDir: data })).status, 'unchanged');
});

test('never writes to the export folder', async () => {
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await week1(ex);
  const before = await hashDir(ex);
  await syncLeague({ exportsDir: ex, dataDir: data });
  assert.equal(await hashDir(ex), before);
});

test('next week: new games, a trade, an injury, a new contract; old games kept', async () => {
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await week1(ex);
  await syncLeague({ exportsDir: ex, dataDir: data });
  // Week 2's export no longer lists G1 (as if dropped) and adds G3.
  await writeExport(ex, {
    games: ['G2,2026-27,2026-10-22,7:00 PM,Regular season,,BBB,Beta Bears,9,AAA,Alpha Owls,11,1,2,2,2,2,1,2,2,2,2,3,15000,0',
      'G3,2026-27,2026-10-29,7:00 PM,Regular season,,AAA,Alpha Owls,7,BBB,Beta Bears,5,0,2,2,2,1,0,1,1,1,2,0,15000,0'],
    lines: ['G2,2026-27,2026-10-22,Regular season,,BBB,AAA,Away,L (-2),Cy Fiction,3,CY,1,40,4,9,.444,1,3,.333,0,0,,0,5,5,1,1,1,1,1,9,-2',
      'G2,2026-27,2026-10-22,Regular season,,AAA,BBB,Home,W (+2),Ann Invented,1,ANN,1,30,4,7,.571,1,2,.500,2,2,1.000,1,2,3,4,0,0,1,2,11,2',
      'G3,2026-27,2026-10-29,Regular season,,AAA,BBB,Away,W (+2),Dee Freeagent,9,DEE,1,30,3,5,.600,1,2,.500,0,0,,0,1,1,0,0,0,0,0,7,2',
      'G3,2026-27,2026-10-29,Regular season,,BBB,AAA,Home,L (-2),Ann Invented,1,ANN,1,30,2,6,.333,1,3,.333,0,0,,0,2,2,1,0,0,1,1,5,-2'],
    players: [player({ id: 1, name: 'Ann Invented', team: 'BBB', injury: 'Sore Knee', injuryDays: '5 days' }),
      player({ id: 3, name: 'Cy Fiction', team: 'BBB', salary: '$25.50M' }),
      player({ id: 9, name: 'Dee Freeagent', team: 'AAA' })],
  });
  const r = await syncLeague({ exportsDir: ex, dataDir: data });
  assert.equal(r.status, 'synced');
  assert.deepEqual(r.diff.newGames, ['G3']);
  assert.deepEqual(r.diff.rosterMoves.map((m) => `${m.name}:${m.from}>${m.to}:${m.kind}`).sort(),
    ['Ann Invented:AAA>BBB:moved', 'Dee Freeagent:null>AAA:signed']);
  assert.equal(r.diff.injuries[0].name, 'Ann Invented');
  assert.equal(r.diff.contracts[0].now.salaries[0], 25_500_000);
  const a = await openArchive(data);
  assert.equal(a.one('SELECT COUNT(*) AS n FROM games').n, 3, 'G1 stays in the archive');
  const t = a.one("SELECT w, l FROM team_seasons WHERE team = 'AAA'");
  assert.deepEqual(t, { w: 2, l: 1 }, 'standings count the archived game the export dropped');
  assert.equal(a.one('SELECT COUNT(*) AS n FROM roster_moves').n, 2);
  a.close();
  assert.equal((await latestSnapshot(data)).asOf, '2026-10-29');
});

test('an export from a different league (same game id, different final) writes nothing', async () => {
  const ex = await tmpDir('ex'), data = await tmpDir('data'), other = await tmpDir('other');
  await week1(ex);
  await syncLeague({ exportsDir: ex, dataDir: data });
  await writeExport(other, { games: ['G1,2026-27,2026-10-20,7:00 PM,Regular season,,AAA,Alpha Owls,20,BBB,Beta Bears,12,0,5,5,5,5,0,3,3,3,3,0,15000,1'], lines: [] });
  const r = await syncLeague({ exportsDir: other, dataDir: data });
  assert.equal(r.status, 'conflict');
  assert.equal(r.conflicts[0].id, 'G1');
  const a = await openArchive(data);
  assert.equal(a.one('SELECT COUNT(*) AS n FROM syncs').n, 1);
  a.close();
});

test('an empty export folder', async () => {
  assert.equal((await syncLeague({ exportsDir: await tmpDir('ex'), dataDir: await tmpDir('data') })).status, 'empty');
});

// The owner's real exports: set COURTSIDE_TEST_EXPORTS to a folder with Sigil's box scores and the
// players JSON (unzipped). Skips without it. Never commit those files.
const real = process.env.COURTSIDE_TEST_EXPORTS;
test('real exports: sync, no problems, players on teams', { skip: !real }, async () => {
  const data = await tmpDir('real');
  const r = await syncLeague({ exportsDir: real, dataDir: data });
  assert.equal(r.status, 'synced');
  assert.deepEqual(r.problems, []);
  if (r.players) {
    const snap = await latestSnapshot(data);
    const rostered = snap.players.filter((p) => p.team);
    assert.ok(rostered.length >= 30 * 13, `only ${rostered.length} players have a team: check the team field in the players JSON`);
    assert.ok(rostered.every((p) => /^[A-Z]{2,4}$/.test(p.team)), 'teams should be abbreviations like PHI');
  }
});

test('players JSON: team from the Roster team pointer when the subject has none', () => {
  const doc = playersDoc([player({ id: 1, name: 'Ann Invented', team: 'AAA' })]);
  delete doc.players[0].subject.team;
  assert.equal(readPlayers(doc).players[0].team, 'AAA');
});

test('the history seed goes into a new archive once', async () => {
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await week1(ex);
  await syncLeague({ exportsDir: ex, dataDir: data });
  const a = await openArchive(data);
  assert.deepEqual(a.one("SELECT champion, runner_up, series, finals_mvp FROM champions WHERE season = '2025-26'"),
    { champion: 'New York Knicks', runner_up: 'San Antonio Spurs', series: '4-1', finals_mvp: 'Jalen Brunson' });
  assert.equal(a.one("SELECT name FROM history_awards WHERE season = '1990-91' AND award = 'MVP'").name, 'Michael Jordan');
  a.close();
});

test('real exports: every played game is on the real schedule', { skip: !real }, async () => {
  const data = await tmpDir('real-sched');
  const r = await syncLeague({ exportsDir: real, dataDir: data });
  assert.ok(r.scheduleCheck.scheduled > 1200);
  assert.deepEqual(r.scheduleCheck.unscheduled, []);
  assert.deepEqual(r.scheduleCheck.missing, []);
});

test('schedule check flags a game off the schedule and a firm game that never happened', async () => {
  const data = await tmpDir('sched');
  const a = await openArchive(data);
  a.seedSchedule({ season: '2026-27', games: [
    { date: '2026-10-20', away: { abbr: 'AAA', name: 'Alpha Owls' }, home: { abbr: 'BBB', name: 'Beta Bears' }, nationalTv: [], tentative: false },
    { date: '2026-10-21', away: { abbr: 'BBB', name: 'Beta Bears' }, home: { abbr: 'AAA', name: 'Alpha Owls' }, nationalTv: [], tentative: false },
    { date: '2026-12-08', away: { abbr: 'AAA', name: 'Alpha Owls' }, home: { abbr: 'BBB', name: 'Beta Bears' }, nationalTv: [], tentative: true },
  ] });
  const played = [{ date: '2026-10-20', stage: 'Regular season', away: { abbr: 'AAA' }, home: { abbr: 'BBB' } },
    { date: '2026-10-23', stage: 'Regular season', away: { abbr: 'BBB' }, home: { abbr: 'AAA' } }];
  const c = a.scheduleCheck('2026-27', played, '2026-12-20');
  assert.deepEqual(c.unscheduled, ['2026-10-23 BBB@AAA']);
  assert.deepEqual(c.missing, ['2026-10-21 BBB@AAA'], 'the tentative Cup-window game is not reported missing');
  assert.equal(a.upcoming('2026-27', 'AAA', '2026-10-20').length, 2);
  a.close();
});
