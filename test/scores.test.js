import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncLeague } from '../src/sync.js';
import { openArchive } from '../src/archive.js';
import { scoreboard } from '../src/gen/scores.js';
import { gameFacts, weekday } from '../src/gen/boxfacts.js';
import { tmpDir, writeExport, player } from './helpers.js';

// Two invented games: AAA at BBB (10-12), then BBB at AAA in overtime (9-11).
const GAMES = [
  'G1,2026-27,2026-10-20,7:00 PM,Regular season,,AAA,Alpha Owls,10,BBB,Beta Bears,12,0,2,3,2,3,0,3,3,3,3,0,15000,1',
  'G2,2026-27,2026-10-22,7:00 PM,Regular season,,BBB,Beta Bears,9,AAA,Alpha Owls,11,1,2,2,2,2,1,2,2,2,2,3,15000,0',
];
const LINES = [
  'G1,2026-27,2026-10-20,Regular season,,AAA,BBB,Away,L (-2),Ann Invented,1,ANN,1,30,3,6,.500,1,2,.500,1,2,.500,1,2,3,4,0,0,1,2,8,-2',
  'G2,2026-27,2026-10-22,Regular season,,AAA,BBB,Home,W (+2),Ann Invented,1,ANN,1,30,4,7,.571,1,2,.500,2,2,1.000,1,2,3,4,0,0,1,2,11,2',
];

test('scoreboard: the games after the last edition, quarters with overtime, box score lines', async () => {
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await writeExport(ex, { games: GAMES, lines: LINES, players: [player({ id: 1, name: 'Ann Invented', team: 'AAA' })] });
  await syncLeague({ exportsDir: ex, dataDir: data });
  const a = await openArchive(data);
  const all = scoreboard(a, '2026-27', { through: '2026-10-22', team: 'AAA' });
  assert.deepEqual([all.from, all.through, all.games.length], ['2026-10-20', '2026-10-22', 2]);
  const sb = scoreboard(a, '2026-27', { from: '2026-10-20', through: '2026-10-22', team: 'AAA' });
  assert.equal(sb.games.length, 1);
  const g = sb.games[0];
  assert.equal(g.mine, true);
  assert.equal(g.overtimes, 1);
  assert.deepEqual(g.home.quarters, [2, 2, 2, 2, 3]); // the overtime points close the line
  assert.equal(g.home.pts, 11);
  assert.deepEqual({ name: g.players[0].name, pts: g.players[0].pts, starter: g.players[0].starter }, { name: 'Ann Invented', pts: 11, starter: true });
  assert.equal(scoreboard(a, '2026-27', { from: '2026-10-22', through: '2026-10-22', team: 'AAA' }), null);
  a.close();
});

test("gameFacts: the day of the week, and each team's record right after that game (not the edition's end)", async () => {
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await writeExport(ex, { games: GAMES, lines: LINES, players: [player({ id: 1, name: 'Ann Invented', team: 'AAA' })] });
  await syncLeague({ exportsDir: ex, dataDir: data });
  const a = await openArchive(data);
  assert.equal(weekday('2026-10-23'), 'Friday');
  const g1 = a.one('SELECT * FROM games WHERE game_id = ?', ['G1']);
  const text = gameFacts(g1, [], { seasonGames: a.seasonGames('2026-27') });
  assert.match(text, /\(Tuesday 2026-10-20,/);
  // After G1 AAA is 0-1 (L1), though by G2 it has won: the later game must not leak in.
  assert.match(text, /Records right after this game: .*\(AAA\): 0-1, streak L1.*\(BBB\): 1-0, streak W1/);
  a.close();
});
