import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncLeague } from '../src/sync.js';
import { openArchive } from '../src/archive.js';
import { setClientForTests } from '../src/gen/claude.js';
import { prepareEdition, publishEdition } from '../src/pipeline.js';
import { computeRecords, recordsFacts } from '../src/gen/records.js';
import { tmpDir, writeExport, writeFourGameExport, player, fill } from './helpers.js';

// Two invented games: AAA loses G1 10-12 at BBB (Ann Invented 8 points), then
// wins G2 11-9 at home (Ann 11).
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
  await writeExport(ex, { games: GAMES, lines: LINES, players: [player({ id: 1, name: 'Ann Invented', team: 'AAA' }), player({ id: 3, name: 'Cy Fiction', team: 'BBB' })] });
  await syncLeague({ exportsDir: ex, dataDir: data });
  return openArchive(data);
}

test('computeRecords: game, season and career marks since the archive began, from the game lines', async () => {
  const a = await twoGames();
  const r = computeRecords(a, 'AAA', '2026-10-22', { nowIds: ['G2'], season: '2026-27' });
  a.close();
  assert.equal(r.since, '2026-27');
  const rec = (stat, scope) => r.records.find((x) => x.stat === stat && x.scope === scope);
  assert.deepEqual({ ...rec('pts', 'game') }, { stat: 'pts', label: 'Points', scope: 'game', value: 11, id: 1, name: 'Ann Invented', current: true, season: '2026-27', date: '2026-10-22', opponent: 'BBB' });
  assert.equal(rec('pts', 'season').value, 19);
  assert.equal(rec('pts', 'career').value, 19);
  assert.ok(!r.records.some((x) => x.name === 'Cy Fiction')); // the other team's lines never count
  // Broken in this edition: 11 beats the 8 from before it. Season and career
  // were already hers, so adding to them isn't a new record.
  assert.deepEqual(r.broken.map((x) => [x.stat, x.scope, x.value, x.previous?.value]), [['pts', 'game', 11, 8]]);
  const team = Object.fromEntries(r.teamRecords.map((t) => [t.key, t]));
  assert.equal(team.points.value, 11);
  assert.equal(team.points.isNew, true); // 11 beats G1's 10
  assert.equal(team.margin.isNew, false); // the first win: nothing to beat
  assert.deepEqual(r.totals, { w: 1, l: 1 });
  assert.equal(r.current.streak, 1);
});

test('computeRecords: the first edition sets nothing (no earlier mark to beat), and no games means null', async () => {
  const a = await twoGames();
  const r = computeRecords(a, 'AAA', '2026-10-22', { nowIds: ['G1', 'G2'], season: '2026-27' });
  assert.deepEqual(r.broken, []);
  assert.ok(r.teamRecords.every((t) => !t.isNew));
  assert.equal(computeRecords(a, 'ZZZ', '2026-10-22'), null);
  a.close();
});

test('recordsFacts: never franchise records, and what was set this edition', async () => {
  const a = await twoGames();
  const f = recordsFacts(computeRecords(a, 'AAA', '2026-10-22', { nowIds: ['G2'], season: '2026-27' }), 'AAA');
  a.close();
  assert.match(f, /^ARCHIVE RECORDS \(AAA since 2026-27/);
  assert.match(f, /never "franchise record"/);
  assert.match(f, /SET THIS EDITION: Ann Invented single-game points: 11 \(passing Ann Invented's 8 from 2026-27\)/);
  assert.match(f, /SET THIS EDITION \(team\): Most points in a game: 11/);
  assert.equal(recordsFacts(null, 'AAA'), '');
});

test('publishEdition: the records ride along to every desk and onto the edition', async () => {
  const { exportsDir, dataDir } = await writeFourGameExport();
  await syncLeague({ exportsDir, dataDir });
  const a = await openArchive(dataDir);
  const { games, asOf } = prepareEdition({ archive: a, season: '2026-27', team: 'AAA' });
  const asks = [];
  setClientForTests({ messages: { create: async (req) => {
    const ask = req.messages[0].content;
    asks.push([].concat(req.system ?? []).map((b) => b.text ?? b).join('\n'));
    return { stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify(fill(JSON.parse(ask.slice(ask.indexOf('{'))))) }] };
  } } });
  const { edition } = await publishEdition({ archive: a, season: '2026-27', games, asOf, number: 1, config: { team: 'AAA', models: { main: 'claude-sonnet-5' } } });
  setClientForTests(null);
  a.close();
  assert.ok(asks.length >= 7);
  for (const ask of asks) assert.match(ask, /ARCHIVE RECORDS \(AAA since 2026-27/);
  assert.equal(edition.records.since, '2026-27');
});
