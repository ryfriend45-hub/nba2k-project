import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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

test('service.rewrite: rewrites the chosen sections, keeps the rest and a backup, and adds the cost on top; frontPages lists the shelf', async () => {
  const fsx = await import('node:fs');
  const pathx = await import('node:path');
  const { exportsDir, dataDir } = await writeFourGameExport();
  const { service, readyEvents } = makeService({ dataDir, exportsDir, team: 'AAA', models: { main: 'claude-sonnet-5' } });
  setClientForTests(fakeGenerator());
  await service.run();
  const before = (await service.getState(1)).edition;
  await assert.rejects(() => service.rewrite(1, { sections: [] }), /Pick at least one section/);
  await assert.rejects(() => service.rewrite(9, { sections: ['column'] }), /no longer exists/);
  const r = await service.rewrite(1, { sections: ['column'], note: 'More on the bench' });
  assert.equal(r.started, 'sections');
  for (let i = 0; i < 200 && readyEvents.length < 2; i++) await new Promise((res) => setTimeout(res, 10));
  setClientForTests(null);

  assert.match(readyEvents[1].title, /Edition 1 is rewritten/);
  const after = (await service.getState(1)).edition;
  assert.deepEqual(after.frontPage, before.frontPage);
  assert.deepEqual(after.notebook, before.notebook);
  assert.equal(after.rewrites.length, 1);
  assert.deepEqual(after.rewrites[0].sections, ['column']);
  assert.equal(after.rewrites[0].note, 'More on the bench');
  assert.ok(fsx.existsSync(pathx.join(dataDir, 'editions', 'edition-001.rewrite-1.bak.json')));
  const usage = (await service.usageReport()).editions[0];
  assert.ok(Object.keys(usage.byDesk).some((k) => k === 'rewrite:column'));
  assert.ok(Object.keys(usage.byDesk).some((k) => k === 'column'));
  assert.equal((await service.getState()).editions.length, 1); // the backup isn't an edition

  const shelf = await service.frontPages();
  assert.equal(shelf.length, 1);
  assert.equal(shelf[0].number, 1);
  assert.equal(shelf[0].headline, before.frontPage.lead.headline);
  assert.ok(Array.isArray(shelf[0].dateRange));
});

test('service.editStoryline: the owner edits or closes a storyline; the edit is kept for later editions', async () => {
  const fsx = await import('node:fs');
  const pathx = await import('node:path');
  const { applyStoryEdits } = await import('../src/pipeline.js');
  const { exportsDir, dataDir } = await writeFourGameExport();
  const { service } = makeService({ dataDir, exportsDir, team: 'AAA', models: { main: 'claude-sonnet-5' } });
  setClientForTests(fakeGenerator());
  await service.run();
  setClientForTests(null);
  const file = pathx.join(dataDir, 'editions', 'edition-001.json');
  const x = JSON.parse(fsx.readFileSync(file, 'utf8'));
  x.edition.storylines = [{ id: 'rookie-race', title: 'The race', summary: 'Two rookies.', next: 'March.', status: 'open' }];
  fsx.writeFileSync(file, JSON.stringify(x));
  await assert.rejects(() => service.editStoryline('nope', { title: 'x' }), /no longer in the record/);
  await service.editStoryline('rookie-race', { title: 'The rookie race', summary: '', next: 'The All-Star break.' });
  let s = (await service.getState(1)).edition.storylines[0];
  assert.equal(s.title, 'The rookie race');
  assert.equal(s.summary, 'Two rookies.'); // a blank field keeps the old text
  assert.equal(s.next, 'The All-Star break.');
  assert.equal(s.originalTitle, 'The race');
  await service.editStoryline('rookie-race', { close: true, ending: 'Friend won it.' });
  s = (await service.getState(1)).edition.storylines[0];
  assert.equal(s.status, 'resolved');
  assert.equal(s.next, 'Friend won it.');
  // The next edition's freshly built storyline gets the owner's version.
  const kept = JSON.parse(fsx.readFileSync(pathx.join(dataDir, 'storyline-edits.json'), 'utf8'));
  const later = applyStoryEdits([{ id: 'rookie-race', title: 'The race', summary: 'New numbers.', status: 'advanced' }], kept);
  assert.equal(later[0].title, 'The rookie race');
  assert.equal(later[0].summary, 'New numbers.');
  assert.equal(later[0].status, 'resolved');
});

test('service.press: the postgame questions come with the paper; answers are graded and go on the record; the mailbag goes into the lore', async () => {
  const fsx = await import('node:fs');
  const pathx = await import('node:path');
  const { pressWords, ryanWordsFacts } = await import('../src/pipeline.js');
  const { exportsDir, dataDir } = await writeFourGameExport();
  const { service } = makeService({ dataDir, exportsDir, team: 'AAA', models: { main: 'claude-sonnet-5' } });
  setClientForTests(fakeGenerator());
  await service.run();
  let st = await service.getState(1);
  const pg = st.edition.press.postgame;
  assert.equal(pg.kind, 'postgame');
  assert.equal(pg.questions.length, 6);
  assert.equal(pg.questions[0].options.length, 3);
  assert.equal(pg.answers, null);
  assert.ok(st.pressInfo);
  await assert.rejects(() => service.press(1, 'postgame', { answers: ['', ''] }), /at least one/);
  await service.press(1, 'postgame', { answers: ['We moved the ball.', '', 'I have to be better late.'] });
  st = await service.getState(1);
  assert.equal(st.edition.press.postgame.answers[0], 'We moved the ball.');
  assert.ok(st.edition.press.postgame.grade?.overall);
  const record = await service.pressRecord();
  assert.equal(record.length, 1);
  assert.equal(record[0].items[2].answer, 'I have to be better late.');
  assert.ok(Object.keys((await service.usageReport()).editions[0].byDesk).includes('press:grade'));

  // The mailbag: opened with one call, answered with none, into the lore.
  await service.press(1, 'mailbag', { setup: true });
  st = await service.getState(1);
  assert.equal(st.edition.press.mailbag.letters.length, 4);
  await service.press(1, 'mailbag', { answers: ['Thanks for writing in.'] });
  const lore = JSON.parse(fsx.readFileSync(pathx.join(dataDir, 'lore.json'), 'utf8'));
  assert.ok(lore.canon.some((f) => f.source === 'mailbag' && f.text.includes('"Thanks for writing in."')));

  // A skipped one keeps its questions and nothing goes on the record.
  await service.press(1, 'sitdown', { setup: true });
  await service.press(1, 'sitdown', { skip: true });
  assert.equal((await service.getState(1)).edition.press.sitdown.skipped, true);
  setClientForTests(null);

  // What he said is the next paper's RYAN FRIEND'S OWN WORDS.
  const words = pressWords((await service.getState(1)).edition.press);
  assert.equal(words.length, 3);
  assert.match(ryanWordsFacts(words), /RYAN: "We moved the ball\."/);
  assert.match(ryanWordsFacts(words), /Mailbag/);
});

test('service.lockerRoom and teamMeeting: a story starts from the save, Ryan decides, the meeting moves the room', async () => {
  const fsx = await import('node:fs');
  const pathx = await import('node:path');
  const { exportsDir, dataDir } = await writeFourGameExport();
  const { service } = makeService({ dataDir, exportsDir, team: 'AAA', models: { main: 'claude-sonnet-5' } });
  setClientForTests(fakeGenerator());
  await service.run();
  let st = await service.getState(1);
  assert.equal(st.sceneDue, true);
  assert.equal(st.teamMeetingDue, true);
  await service.lockerRoom(1);
  st = await service.getState(1);
  assert.equal(st.sceneDue, false);
  assert.equal(st.scenes.length, 1);
  const story = st.scenes[0];
  assert.equal(story.status, 'open');
  assert.equal(story.chapters[0].choices.length, 4);
  assert.match(story.why, /\./);
  await assert.rejects(() => service.lockerRoom(1, { storyId: story.id }), /Pick a choice/);
  await service.lockerRoom(1, { storyId: story.id, ask: 'Who told you that?' });
  await service.lockerRoom(1, { storyId: story.id, text: 'I handle it myself, privately.', public: false });
  st = await service.getState(1);
  assert.equal(st.scenes[0].chapters[0].asks.length, 1);
  assert.equal(st.scenes[0].chapters[0].answer.text, 'I handle it myself, privately.');
  await assert.rejects(() => service.lockerRoom(1, { storyId: story.id, pick: 0 }), /already decided/);
  assert.deepEqual((await service.lockerRoom(1)).checked, true); // once per paper

  await service.teamMeeting(1);
  st = await service.getState(1);
  assert.equal(st.edition.teamMeeting.points.length, 3);
  await service.teamMeeting(1, { answers: ['We stay together.', '', 'You are right.'] });
  st = await service.getState(1);
  assert.equal(st.teamMeetingDue, false);
  assert.equal(st.edition.teamMeeting.answers[0], 'We stay together.');
  assert.equal(st.room.temperature, 61); // the fake desk's +1
  assert.ok(fsx.existsSync(pathx.join(dataDir, 'room.json')));
  setClientForTests(null);
});

test('lore picks come with the paper; ticked ones go into canon with the season; the account is drafted from the career', async () => {
  const { exportsDir, dataDir } = await writeFourGameExport();
  const { service } = makeService({ dataDir, exportsDir, team: 'AAA', models: { main: 'claude-sonnet-5' } });
  setClientForTests(fakeGenerator());
  await service.run();
  let st = await service.getState(1);
  assert.equal(st.edition.loreCandidates.items.length, 1);
  assert.equal(st.edition.loreCandidates.items[0].status, null);
  const r = await service.settleLorePicks(1, { add: [{ i: 0, text: 'In edition 1, the bench started calling him Professor.', kind: 'Person' }] });
  assert.equal(r.candidates.items[0].status, 'added');
  const fact = r.lore.canon.at(-1);
  assert.equal(fact.text, 'In edition 1, the bench started calling him Professor.');
  assert.equal(fact.kind, 'Person');
  assert.match(fact.season, /^\d{4}-\d{2}$/);
  // Looking again keeps what was already settled.
  await service.findLorePicks(1);
  st = await service.getState(1);
  assert.equal(st.edition.loreCandidates.items.length, 2);
  assert.equal(st.edition.loreCandidates.items[0].status, 'added');
  const d = await service.draftLore();
  assert.ok(d.narrative.length > 10);
  setClientForTests(null);
});

test('the season in review: the report from the archive, the review, the vote, the banquet, and storylines carried into next season', async () => {
  const { exportsDir, dataDir } = await writeFourGameExport();
  const { service } = makeService({ dataDir, exportsDir, team: 'AAA', models: { main: 'claude-sonnet-5' } });
  setClientForTests(fakeGenerator());
  await service.run();
  let r = await service.seasonReview();
  assert.equal(r.record.w + r.record.l, r.played);
  assert.ok(r.played >= 3);
  assert.ok(r.leaders.length > 0);
  assert.ok(r.pbAwards.candidates.length > 0);
  assert.equal(r.written, null);
  r = await service.seasonReview(r.season, { write: true, note: 'Be harsh.' });
  assert.ok(r.written.piece.headline);
  assert.ok(r.written.piece.carryForward.length >= 1);
  const c = await service.carryStorylines(r.season, [0]);
  assert.equal(c.added.length, 1);
  r = await service.seasonReview(r.season);
  assert.deepEqual(r.written.carried, [0]);
  assert.equal(r.carriedStories.length, 1);
  assert.equal(r.carriedStories[0].openedIn, r.nextSeason);
  const st = await service.getState(1);
  assert.ok(st.edition.storylines.some((x) => x.id === r.carriedStories[0].id));
  await service.editStoryline(r.carriedStories[0].id, { title: 'A new title' });
  // The vote and the banquet.
  if (r.pbAwards.finalists) { await service.seasonAwards(r.season, { vote: true }); const v = await service.seasonReview(r.season); assert.ok(v.pbAwards.stored.national.results.length >= 1); }
  const who = r.pbAwards.candidates[0].name;
  const t = await service.seasonAwards(r.season, { picks: { mvp: { name: who, note: 'He carried us.' }, hustle: { name: 'Nobody Real' } } });
  assert.deepEqual(Object.keys(t.awards.picks), ['mvp']);
  assert.ok(t.awards.story.headline);
  const n = await service.nextSeason(r.season, { write: true });
  assert.ok(n.storylines.length >= 1);
  const o = await service.openNextSeason(r.season, [0]);
  assert.equal(o.added.length, 1);
  await assert.rejects(service.openNextSeason(r.season, [0]), /Tick at least one/);
  setClientForTests(null);
});

test('featured teams: picked by rule from the stretch, pins first; pins are kept per league', async () => {
  const { exportsDir, dataDir } = await writeFourGameExport();
  const { service } = makeService({ dataDir, exportsDir, team: 'AAA', models: { main: 'claude-sonnet-5' } });
  assert.deepEqual(service.setPins(['bbb', 'CCC', 'DDD', 'EEE', '<x>']), ['CCC', 'DDD', 'EEE']);
  service.setPins(['BBB']);
  setClientForTests(fakeGenerator());
  await service.run();
  const st = await service.getState(1);
  assert.deepEqual(st.featuredPins, ['BBB']);
  const f = st.edition.featured;
  assert.ok(f.pick.teams.length >= 1);
  assert.ok(f.pick.teams.every((p) => p.team !== 'AAA'));
  if (f.pick.teams.some((p) => p.team === 'BBB')) assert.equal(f.pick.teams[0].slot, 'pinned');
  assert.ok(f.teams.length >= 1);
  setClientForTests(null);
});

test('photos: added from a file or base64, listed in order, removed by name; nothing else is accepted', async () => {
  const { exportsDir, dataDir } = await writeFourGameExport();
  const { service } = makeService({ dataDir, exportsDir, team: 'AAA' });
  const src = path.join(dataDir, 'arena.png');
  fs.writeFileSync(src, Buffer.from('89504e470d0a1a0a', 'hex'));
  let r = service.addPhotos([{ path: src, name: 'arena.png' }, { name: 'court.jpg', data: `data:image/jpeg;base64,${Buffer.from('jpegbytes').toString('base64')}` }, { name: 'notes.txt', data: 'eA==' }]);
  assert.equal(r.photos.length, 2);
  assert.deepEqual(r.skipped, ['notes.txt']);
  assert.ok(service.photoFile(r.photos[0]));
  assert.equal(service.photoFile('../secrets.json'), null);
  assert.throws(() => service.removePhoto('../x.png'), /Unknown photo/);
  assert.equal(service.removePhoto(r.photos[0]).length, 1);
});
