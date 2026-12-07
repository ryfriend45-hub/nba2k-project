import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { syncLeague } from '../src/sync.js';
import { openArchive } from '../src/archive.js';
import { verifyClaims } from '../src/gen/verify-claims.js';
import { tmpDir } from './helpers.js';

const fx = path.join(import.meta.dirname, 'fixtures');

// G1 (2026-10-20): AAA 10 @ BBB 12 (AAA loses). G2 (2026-10-22, OT): BBB 9 @ AAA 11 (AAA wins).
// Ann Invented (player 1) plays for AAA in both games.
async function archiveTwoGames() {
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await fs.mkdir(ex, { recursive: true });
  await fs.copyFile(path.join(fx, 'games.csv'), path.join(ex, '2026-27_games.csv'));
  await fs.copyFile(path.join(fx, 'lines.csv'), path.join(ex, '2026-27_lines.csv'));
  await fs.writeFile(path.join(ex, 'players.json'), JSON.stringify({ format: 'sigil-2k27/players', players: [] }));
  await syncLeague({ exportsDir: ex, dataDir: data });
  return openArchive(data);
}

test('final: passes on the real score, fails on a wrong one or wrong overtimes', async () => {
  const a = await archiveTwoGames();
  assert.equal(verifyClaims(a, [{ type: 'final', gameId: 'G1', away: 'AAA', home: 'BBB', awayPts: 10, homePts: 12 }]).ok, true);
  const bad = verifyClaims(a, [{ type: 'final', gameId: 'G1', away: 'AAA', home: 'BBB', awayPts: 11, homePts: 12 }]);
  assert.equal(bad.ok, false);
  assert.match(bad.results[0].reason, /archive has AAA 10 @ BBB 12/);
  assert.equal(verifyClaims(a, [{ type: 'final', gameId: 'G2', away: 'BBB', home: 'AAA', awayPts: 9, homePts: 11, overtimes: 2 }]).ok, false);
  a.close();
});

test('final: an unknown game id fails, not throws', async () => {
  const a = await archiveTwoGames();
  const r = verifyClaims(a, [{ type: 'final', gameId: 'G9', away: 'AAA', home: 'BBB', awayPts: 1, homePts: 2 }]);
  assert.equal(r.ok, false);
  assert.match(r.results[0].reason, /no game G9/);
  a.close();
});

test('statline and shooting splits: match the real line, catch a wrong number', async () => {
  const a = await archiveTwoGames();
  const good = verifyClaims(a, [
    { type: 'statline', gameId: 'G1', playerId: 1, pts: 8, reb: 3, ast: 4, min: 30 },
    { type: 'shootingSplit', gameId: 'G1', playerId: 1, kind: 'fg', makes: 3, attempts: 6 },
    { type: 'shootingSplit', gameId: 'G1', playerId: 1, kind: '3p', makes: 1, attempts: 2 },
  ]);
  assert.equal(good.ok, true);
  assert.equal(verifyClaims(a, [{ type: 'statline', gameId: 'G1', playerId: 1, pts: 9 }]).ok, false);
  assert.equal(verifyClaims(a, [{ type: 'shootingSplit', gameId: 'G1', playerId: 1, kind: 'fg', makes: 4, attempts: 6 }]).ok, false);
  a.close();
});

test('triple-double: fails when fewer than three stats reach double figures', async () => {
  const a = await archiveTwoGames();
  const r = verifyClaims(a, [{ type: 'tripleDouble', gameId: 'G1', playerId: 1 }]);
  assert.equal(r.ok, false);
  assert.match(r.results[0].reason, /only 0 stat/);
  a.close();
});

test('plus-minus and overtime-game claims', async () => {
  const a = await archiveTwoGames();
  assert.equal(verifyClaims(a, [{ type: 'plusMinus', gameId: 'G1', playerId: 1, value: -2 }]).ok, true);
  assert.equal(verifyClaims(a, [{ type: 'plusMinus', gameId: 'G1', playerId: 1, value: 2 }]).ok, false);
  assert.equal(verifyClaims(a, [{ type: 'overtimeGame', gameId: 'G2', overtimes: 1 }]).ok, true);
  assert.equal(verifyClaims(a, [{ type: 'overtimeGame', gameId: 'G2', overtimes: 2 }]).ok, false);
  a.close();
});

test('record and streak: respect asOf so a claim never sees its own future', async () => {
  const a = await archiveTwoGames();
  assert.equal(verifyClaims(a, [{ type: 'record', season: '2026-27', team: 'AAA', asOf: '2026-10-20', wins: 0, losses: 1 }]).ok, true);
  assert.equal(verifyClaims(a, [{ type: 'record', season: '2026-27', team: 'AAA', asOf: '2026-10-22', wins: 1, losses: 1 }]).ok, true);
  assert.equal(verifyClaims(a, [{ type: 'streak', season: '2026-27', team: 'AAA', asOf: '2026-10-22', kind: 'win', length: 1 }]).ok, true);
  assert.equal(verifyClaims(a, [{ type: 'streak', season: '2026-27', team: 'BBB', asOf: '2026-10-22', kind: 'loss', length: 1 }]).ok, true);
  // Claiming the 1-1 record as of G1 (before G2 was even played) must fail, not read ahead.
  assert.equal(verifyClaims(a, [{ type: 'record', season: '2026-27', team: 'AAA', asOf: '2026-10-20', wins: 1, losses: 1 }]).ok, false);
  a.close();
});

test('games back: two tied teams with no real conference are both 0 back of each other', async () => {
  const a = await archiveTwoGames();
  assert.equal(verifyClaims(a, [{ type: 'gamesBack', season: '2026-27', team: 'BBB', asOf: '2026-10-22', value: 0 }]).ok, true);
  assert.equal(verifyClaims(a, [{ type: 'gamesBack', season: '2026-27', team: 'BBB', asOf: '2026-10-22', value: 1 }]).ok, false);
  a.close();
});

test('quarter score: checks a specific quarter from the stored away/home_quarters arrays', async () => {
  const a = await archiveTwoGames();
  assert.equal(verifyClaims(a, [{ type: 'quarterScore', gameId: 'G1', side: 'home', quarter: 1, points: 3 }]).ok, true);
  const bad = verifyClaims(a, [{ type: 'quarterScore', gameId: 'G1', side: 'home', quarter: 1, points: 99 }]);
  assert.equal(bad.ok, false);
  assert.match(bad.results[0].reason, /not 99/);
  a.close();
});

test('team stat: reads a value out of the stored team_stats JSON', async () => {
  const head = 'Game,Season,Date,Tip-off,Stage,NBA Cup,Away Tm,Away Team,Away PTS,Home Tm,Home Team,Home PTS,OT,' +
    'Away Q1,Away Q2,Away Q3,Away Q4,Away OT PTS,Home Q1,Home Q2,Home Q3,Home Q4,Home OT PTS,Attendance,National TV,' +
    'Away Bench points,Home Bench points';
  const row = 'G1,2026-27,2026-10-20,7:00 PM,Regular season,,AAA,Alpha Owls,10,BBB,Beta Bears,12,0,' +
    '2,3,2,3,0,3,3,3,3,0,15000,1,9,6';
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await fs.mkdir(ex, { recursive: true });
  await fs.writeFile(path.join(ex, '2026-27_games.csv'), `${head}\n${row}\n`);
  await fs.writeFile(path.join(ex, '2026-27_lines.csv'), await fs.readFile(path.join(fx, 'lines.csv'), 'utf8'));
  await fs.writeFile(path.join(ex, 'players.json'), JSON.stringify({ format: 'sigil-2k27/players', players: [] }));
  await syncLeague({ exportsDir: ex, dataDir: data });
  const a = await openArchive(data);
  assert.equal(verifyClaims(a, [{ type: 'teamStat', gameId: 'G1', side: 'home', stat: 'Bench points', value: 6 }]).ok, true);
  assert.equal(verifyClaims(a, [{ type: 'teamStat', gameId: 'G1', side: 'away', stat: 'Bench points', value: 9 }]).ok, true);
  assert.equal(verifyClaims(a, [{ type: 'teamStat', gameId: 'G1', side: 'home', stat: 'Bench points', value: 1 }]).ok, false);
  a.close();
});

test('an unknown claim type fails closed instead of being silently skipped', async () => {
  const a = await archiveTwoGames();
  const r = verifyClaims(a, [{ type: 'madeUpClaim', value: 1 }]);
  assert.equal(r.ok, false);
  assert.match(r.results[0].reason, /unknown claim type/);
  a.close();
});
