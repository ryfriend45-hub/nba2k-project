import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncLeague } from '../src/sync.js';
import { openArchive } from '../src/archive.js';
import { leagueTeams, teamMentions } from '../src/gen/teams.js';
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

test('leagueTeams: every team\'s season, league ranks, the meetings with the owner\'s team and nothing past asOf', async () => {
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await writeExport(ex, { games: GAMES, lines: LINES, players: [player({ id: 1, name: 'Ann Invented', team: 'AAA' })] });
  await syncLeague({ exportsDir: ex, dataDir: data });
  const a = await openArchive(data);
  const t = leagueTeams(a, '2026-27', '2026-10-22', 'AAA');
  assert.deepEqual(Object.keys(t).sort(), ['AAA', 'BBB']);
  const b = t.BBB;
  assert.deepEqual([b.w, b.l, b.hw, b.al], [1, 1, 1, 1]);
  assert.deepEqual(b.games.map((g) => [g.id, g.home, g.pts, g.oppPts, g.overtimes]), [['G1', true, 12, 10, 0], ['G2', false, 9, 11, 1]]);
  // Points: AAA 10.5 a game, BBB 10.5 - tied at #1; allowed the same.
  assert.equal(b.ranks.points.rank, 1);
  assert.equal(b.ranks.points.of, 2);
  assert.equal(b.ranks.margin.text, '0');
  // Against the owner's team, from the owner's side.
  assert.deepEqual(b.vsUs.map((g) => [g.id, g.usPts, g.themPts]), [['G1', 10, 12], ['G2', 11, 9]]);
  assert.deepEqual(t.AAA.vsUs, []);
  assert.deepEqual(t.AAA.keyPlayers.map((p) => [p.name, p.gp, p.ppg]), [['Ann Invented', 2, 9.5]]);
  // As of the first game only.
  const early = leagueTeams(a, '2026-27', '2026-10-20', 'AAA');
  assert.equal(early.BBB.games.length, 1);
  assert.equal(early.BBB.vsUs.length, 1);
  a.close();
});

test('teamMentions: the Fairbanks 30, the front page, storylines and a show line, newest edition first', () => {
  const ed = (number, extra) => ({ number, edition: { fairbanks30: { teams: [{ rank: 4, team: 'Beta Bears', abbr: 'BBB', record: '1-1', blurb: 'Fine.' }] }, ...extra } });
  const list = teamMentions([
    ed(1, { frontPage: { lead: { headline: 'Owls edge the Bears', dek: 'Close.', body: [] }, matchup: { away: { abbr: 'AAA' }, home: { abbr: 'BBB' } } } }),
    ed(2, { storylines: [{ title: 'A rivalry', summary: 'It grows.', teams: ['AAA', 'BBB'] }], shows: { rebuttal: { title: 'The Rebuttal', subtitle: 'Owls?', lines: [{ speaker: 'Dana', text: 'The Bears are real.' }] } } }),
  ], 'BBB', { name: 'Beta Bears', nick: 'Bears' });
  assert.deepEqual(list.map((x) => [x.number, x.where]), [[2, 'The Fairbanks 30'], [2, 'Storylines'], [2, 'On The Rebuttal'], [1, 'The Fairbanks 30'], [1, 'Front page']]);
  assert.equal(list[2].title, 'Dana: The Bears are real.');
  // A word that only contains the nickname is not a mention.
  assert.deepEqual(teamMentions([{ number: 1, edition: { column: { headline: 'Bearsville', body: ['Unbearable.'] } } }], 'BBB', { name: 'Beta Bears', nick: 'Bears' }), []);
});
