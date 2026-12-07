import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../src/core/service.js';
import { setClientForTests } from '../src/gen/claude.js';
import { openArchive } from '../src/archive.js';
import { tmpDir, writeFourGameExport, fakeGenerator } from './helpers.js';

function makeService(config, overrides = {}) {
  const statuses = [];
  const readyEvents = [];
  const root = overrides.storeRoot ?? config.dataDir;
  return {
    service: createService({
      getConfig: () => config, storeRoot: root,
      onStatus: (s) => statuses.push(s),
      onReady: (r) => readyEvents.push(r),
    }),
    statuses, readyEvents,
  };
}

test('service.run: refuses without an exports folder configured', async () => {
  const dataDir = await tmpDir('svc-data');
  const { service } = makeService({ dataDir, exportsDir: null, team: 'AAA', models: { main: 'claude-sonnet-5' } });
  await assert.rejects(() => service.run(), /Choose your Sigil export folder/);
});

test('service.sync: reports no-exports-dir with nothing configured', async () => {
  const dataDir = await tmpDir('svc-data');
  const { service } = makeService({ dataDir, exportsDir: null });
  const r = await service.sync();
  assert.equal(r.status, 'no-exports-dir');
});

test('service.run: syncs then writes an edition once there is one worth of games, and fires onReady', async () => {
  const { exportsDir, dataDir } = await writeFourGameExport();
  const { service, readyEvents } = makeService({ dataDir, exportsDir, team: 'AAA', models: { main: 'claude-sonnet-5' } });
  setClientForTests(fakeGenerator());
  const result = await service.run();
  setClientForTests(null);

  assert.equal(result.ready, true);
  assert.equal(result.number, 1);
  assert.equal(readyEvents.length, 1);
  assert.match(readyEvents[0].title, /Edition 1/);

  const state = await service.getState();
  assert.equal(state.current, 1);
  assert.equal(state.editions.length, 1);
  assert.ok(state.edition.frontPage.lead);
  assert.equal(state.edition.number, 1);
  assert.equal(state.hasExportsDir, true);
  // AAA isn't on the real NBA schedule seed, so the block exists but is empty -
  // the Schedule tab's shape is there even before any game's been seeded for it.
  assert.deepEqual(state.schedule, { team: 'AAA', season: '2026-27', games: [], nextDate: null, nextDaySlate: [] });
});

test('service.getState: schedule block has a played game\'s real final, the next unplayed one, and that day\'s league slate', async () => {
  const { exportsDir, dataDir } = await writeFourGameExport();
  const { service } = makeService({ dataDir, exportsDir, team: 'AAA', models: { main: 'claude-sonnet-5' } });
  setClientForTests(fakeGenerator());
  await service.run();
  setClientForTests(null);

  const a = await openArchive(dataDir);
  a.seedSchedule({ season: '2026-27', games: [
    { date: '2026-10-20', away: { abbr: 'AAA', name: 'Alpha Owls' }, home: { abbr: 'BBB', name: 'Beta Bears' }, nationalTv: [], tentative: false },
    { date: '2026-11-05', away: { abbr: 'AAA', name: 'Alpha Owls' }, home: { abbr: 'BBB', name: 'Beta Bears' }, nationalTv: [], tentative: false },
    { date: '2026-11-05', away: { abbr: 'CCC', name: 'Gamma Giants' }, home: { abbr: 'BBB', name: 'Beta Bears' }, nationalTv: ['TNT'], tentative: false },
  ] });
  await a.save();
  a.close();

  const state = await service.getState();
  assert.equal(state.schedule.games.length, 2);
  assert.deepEqual(state.schedule.games[0].result, { gameId: 'G1', awayPts: 10, homePts: 12, overtimes: 0 });
  assert.equal(state.schedule.games[1].result, null);
  assert.equal(state.schedule.nextDate, '2026-11-05');
  // Real NBA games auto-seeded by syncLeague fall on the same date too; check ours are there.
  const invented = state.schedule.nextDaySlate.filter((g) => g.away === 'AAA' || g.away === 'CCC');
  assert.deepEqual(invented.map((g) => `${g.away}@${g.home}`).sort(), ['AAA@BBB', 'CCC@BBB']);
});

test('service.run: not ready with too few games, and getState then has no editions', async () => {
  const ex = await tmpDir('svc-ex'), dataDir = await tmpDir('svc-data');
  const { writeExport } = await import('./helpers.js');
  await writeExport(ex, {
    games: ['G1,2026-27,2026-10-20,7:00 PM,Regular season,,AAA,Alpha Owls,10,BBB,Beta Bears,12,0,2,3,2,3,0,3,3,3,3,0,15000,1'],
    lines: ['G1,2026-27,2026-10-20,Regular season,,AAA,BBB,Away,L (-2),Ann Invented,1,ANN,1,30,3,6,.500,1,2,.500,1,2,.500,1,2,3,4,0,0,1,2,8,-2'],
  });
  const { service } = makeService({ dataDir, exportsDir: ex, team: 'AAA', models: { main: 'claude-sonnet-5' } });
  const result = await service.run();
  assert.equal(result.ready, false);
  assert.match(result.reason, /only 1 AAA game/);

  const state = await service.getState();
  assert.equal(state.current, null);
  assert.equal(state.edition, null);
  assert.equal(state.hasExportsDir, true);
});

test('service.getState: demo mode returns the sample edition without touching the archive', async () => {
  const dataDir = await tmpDir('svc-data');
  const demoEdition = { number: 1, frontPage: {}, shows: {} };
  const { service } = makeService({ dataDir, exportsDir: null }, {});
  const demoService = createService({ getConfig: () => ({ dataDir }), storeRoot: dataDir, demo: { edition: demoEdition } });
  const state = await demoService.getState();
  assert.equal(state.demo, true);
  assert.equal(state.edition, demoEdition);
  void service; // unused in this test beyond constructing above helper shape
});

test('service.usageReport: reads back each written edition\'s usage summary', async () => {
  const { exportsDir, dataDir } = await writeFourGameExport();
  const { service } = makeService({ dataDir, exportsDir, team: 'AAA', models: { main: 'claude-sonnet-5' } });
  setClientForTests(fakeGenerator());
  await service.run();
  setClientForTests(null);
  const report = await service.usageReport();
  assert.equal(report.editions.length, 1);
  assert.equal(report.editions[0].number, 1);
  assert.ok(report.editions[0].calls > 0);
});
