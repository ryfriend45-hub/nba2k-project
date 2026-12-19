import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncLeague } from '../src/sync.js';
import { openArchive } from '../src/archive.js';
import { playerCard, playerCards, leagueLeaders, teamLeaders, lineText } from '../src/gen/players.js';
import { tmpDir, writeExport, player } from './helpers.js';

// Two invented games: AAA at BBB (10-12), then BBB at AAA (9-11). Ann Invented
// (AAA) and Cy Fiction (BBB) start both.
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

async function twoGames() {
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await writeExport(ex, { games: GAMES, lines: LINES, players: [player({ id: 1, name: 'Ann Invented', team: 'AAA', draftYear: '2026' }), player({ id: 3, name: 'Cy Fiction', team: 'BBB', draftYear: '2021' })] });
  await syncLeague({ exportsDir: ex, dataDir: data });
  return openArchive(data);
}

const BIO = { id: 1, team: 'AAA', position: 'PG', position2: 'SG', jersey: 7, height: '1.91 m · 6\'3"', weight: '185.91 lb', birthYear: 2005, yearsPro: 0,
  overall: 80, potential: 90, draft: { year: 2027, round: 0, pick: 0 }, injuries: [] };

test('playerCard: bio from the roster snapshot, season from the box scores, game log with results', async () => {
  const a = await twoGames();
  const c = playerCard(a, '2026-27', 'Ann Invented', null, BIO, { draftFallback: { year: 2026, round: 1, pick: 18 } });
  assert.equal(c.team, 'AAA');
  assert.equal(c.teamName, 'Alpha Owls');
  assert.equal(c.year, '2026-27');
  assert.deepEqual(c.bio, { position: 'PG / SG', jersey: 7, height: '6\'3"', weight: '186 lb', born: 2005, experience: 'Rookie',
    overall: 80, potential: 90, draft: { year: 2026, round: 1, pick: 18 }, injury: null }); // export's 0/0 draft slot -> fallback
  assert.equal(c.gamesPlayed, 2);
  assert.equal(c.gamesStarted, 2);
  assert.deepEqual(c.season, { ppg: 9.5, rpg: 3, apg: 4, spg: 0, bpg: 0, mpg: 30, fgPct: 53.8, tpPct: 50, ftPct: 75 }); // 7/13 FG, 2/4 3PT, 3/4 FT
  assert.deepEqual(c.log.map((g) => [g.date, g.opp, g.home, g.result]), [['2026-10-20', 'BBB', false, 'L 10-12'], ['2026-10-22', 'BBB', true, 'W 11-9']]);
  assert.equal(c.log[1].line, '30 min, 11 pts, 3 reb, 4 ast, 4-7 FG, 1-2 3PT, 2-2 FT');
  assert.deepEqual(c.career, []);
  a.close();
});

test('playerCard: asOf scopes the season; null with no games and no bio', async () => {
  const a = await twoGames();
  assert.equal(playerCard(a, '2026-27', 'Ann Invented', '2026-10-20', null).gamesPlayed, 1);
  assert.equal(playerCard(a, '2026-27', 'Nobody Here', null, null), null);
  a.close();
});

test('leagueLeaders: per-game ranks, shooting needs attempts per game, the team\'s own top-25 list', async () => {
  const a = await twoGames();
  const nl = leagueLeaders(a, '2026-27', null, 'AAA', { positions: new Map([['Ann Invented', 'PG']]) });
  assert.equal(nl.players, 2);
  assert.deepEqual(nl.categories.pts.leaders, [
    { rank: 1, tied: false, name: 'Cy Fiction', team: 'BBB', position: null, value: 10.5 },
    { rank: 2, tied: false, name: 'Ann Invented', team: 'AAA', position: 'PG', value: 9.5 },
  ]);
  assert.equal(nl.categories.pts.unit, 'PPG');
  assert.deepEqual(nl.categories.fgPct.leaders.map((x) => [x.name, x.value]), [['Ann Invented', 53.8], ['Cy Fiction', 47.1]]);
  // Cy took 2 free throws in 2 games: under 2 attempts a game, so he isn't ranked.
  assert.deepEqual(nl.categories.ftPct.leaders.map((x) => x.name), ['Ann Invented']);
  assert.equal(nl.ours.length, 11);
  assert.deepEqual(nl.ours[0], { rank: 1, tied: false, name: 'Ann Invented', label: '3-point %', value: 50 });
  a.close();
});

test('leagueLeaders: a player in under 70% of his team\'s games does not qualify; ties share a rank', async () => {
  const a = await twoGames();
  const nl = leagueLeaders(a, '2026-27', null, 'AAA');
  assert.deepEqual(nl.categories.tpm.leaders.map((x) => [x.rank, x.value]), [[1, 1.5], [2, 1]]);
  assert.deepEqual(nl.categories.blk.leaders.map((x) => x.name), ['Cy Fiction', 'Ann Invented']);
  a.close();
  const one = await twoGames();
  // Through G1 only, both still played 1 of 1: both qualify; nobody at 0 games.
  assert.equal(leagueLeaders(one, '2026-27', '2026-10-20', 'AAA').players, 2);
  assert.equal(leagueLeaders(one, '2026-27', '2026-10-01', 'AAA'), null);
  one.close();
});

test('teamLeaders: the team\'s own players per game, with positions', async () => {
  const a = await twoGames();
  const t = teamLeaders(a, '2026-27', 'AAA', null, { positions: new Map([['Ann Invented', 'PG']]) });
  assert.equal(t.length, 1);
  assert.equal(t[0].name, 'Ann Invented');
  assert.equal(t[0].position, 'PG');
  assert.equal(t[0].pts, 9.5);
  assert.equal(t[0].orb, 1);
  assert.equal(t[0].fgPct, 53.8);
  a.close();
});

test('lineText: drops zero steals/blocks and attempt-less shooting splits', () => {
  assert.equal(lineText({ min: 12, pts: 2, reb: 1, ast: 0, stl: 0, blk: 0, fgm: 1, fga: 3, tpm: 0, tpa: 0, ftm: 0, fta: 0 }), '12 min, 2 pts, 1 reb, 0 ast, 1-3 FG');
});

test('playerCards: every player on the team plus the names given, keyed by name; a given card wins', async () => {
  const a = await twoGames();
  assert.deepEqual(Object.keys(playerCards(a, '2026-27', 'AAA', null)), ['Ann Invented']);
  const cards = playerCards(a, '2026-27', 'AAA', null, { names: ['Cy Fiction', 'Nobody Here'], cards: { 'Ann Invented': { name: 'Ann Invented', canon: true } } });
  assert.deepEqual(Object.keys(cards), ['Ann Invented', 'Cy Fiction']); // no games and no bio: no card
  assert.equal(cards['Ann Invented'].canon, true);
  assert.equal(cards['Cy Fiction'].team, 'BBB');
  a.close();
});
