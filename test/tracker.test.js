import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncLeague } from '../src/sync.js';
import { openArchive } from '../src/archive.js';
import { playerTracker } from '../src/gen/tracker.js';
import { rookiesLine } from '../src/gen/boxfacts.js';
import { tmpDir, writeExport, player, GAMES_HEAD, LINES_HEAD } from './helpers.js';

const GAMES = [
  'G1,2026-27,2026-10-20,7:00 PM,Regular season,,AAA,Alpha Owls,10,BBB,Beta Bears,12,0,2,3,2,3,0,3,3,3,3,0,15000,1',
  'G2,2026-27,2026-10-22,7:00 PM,Regular season,,BBB,Beta Bears,9,AAA,Alpha Owls,11,1,2,2,2,2,1,2,2,2,2,3,15000,0',
];
const LINES = [
  'G1,2026-27,2026-10-20,Regular season,,AAA,BBB,Away,L (-2),Ann Invented,1,ANN,1,30,3,6,.500,1,2,.500,1,2,.500,1,2,3,4,0,0,1,2,8,-2',
  'G1,2026-27,2026-10-20,Regular season,,BBB,AAA,Home,W (+2),Cy Fiction,3,CY,1,40,4,8,.500,2,4,.500,2,2,1.000,0,5,5,1,1,1,1,1,12,2',
  'G2,2026-27,2026-10-22,Regular season,,BBB,AAA,Away,L (-2),Cy Fiction,3,CY,1,40,4,9,.444,1,3,.333,0,0,,0,5,5,1,1,1,1,1,9,-2',
  'G2,2026-27,2026-10-22,Regular season,,AAA,BBB,Home,W (+2),Ann Invented,1,ANN,1,30,4,7,.571,1,2,.500,2,2,1.000,1,2,3,4,0,0,1,2,11,2',
];

async function archiveWithRookies() {
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await writeExport(ex, {
    games: GAMES, lines: LINES,
    players: [
      player({ id: 1, name: 'Ann Invented', team: 'AAA', draftYear: '2026' }), // this season's rookie, has played
      player({ id: 3, name: 'Cy Fiction', team: 'BBB', draftYear: '2021' }),   // veteran, has played
      player({ id: 9, name: 'Dee Freeagent', team: 'AAA', draftYear: '2026' }), // rookie, hasn't played
    ],
  });
  await syncLeague({ exportsDir: ex, dataDir: data });
  return openArchive(data);
}

test('playerTracker: season averages, role, latest line and milestones from real game lines', async () => {
  const a = await archiveWithRookies();
  const t = playerTracker(a, '2026-27', 'Ann Invented', null);
  assert.equal(t.name, 'Ann Invented');
  assert.equal(t.team, 'AAA');
  assert.equal(t.gamesPlayed, 2);
  assert.equal(t.role, 'starter');
  assert.equal(t.averages.pts, 9.5);
  assert.equal(t.averages.reb, 3);
  assert.equal(t.averages.ast, 4);
  assert.equal(t.latest.date, '2026-10-22');
  assert.equal(t.latest.opp, 'BBB');
  assert.match(t.latest.line, /11 pts/);
  assert.ok(t.milestones.some((m) => /Season-high 11 points/.test(m)));
  a.close();
});

test('playerTracker: null for a name with no logged games', async () => {
  const a = await archiveWithRookies();
  assert.equal(playerTracker(a, '2026-27', 'Nobody Here', null), null);
  a.close();
});

test('playerTracker: asOf scopes out games after that date', async () => {
  const a = await archiveWithRookies();
  const t = playerTracker(a, '2026-27', 'Ann Invented', '2026-10-20');
  assert.equal(t.gamesPlayed, 1);
  assert.equal(t.averages.pts, 8);
  a.close();
});

test('rookiesLine: lists only this season\'s draft class who have actually played', async () => {
  const a = await archiveWithRookies();
  const line = rookiesLine(a, '2026-27', null);
  assert.match(line, /Ann Invented \(AAA\)/);
  assert.doesNotMatch(line, /Cy Fiction/);       // veteran, draft_year 2021
  assert.doesNotMatch(line, /Dee Freeagent/);    // rookie, but never logged a game
  a.close();
});
