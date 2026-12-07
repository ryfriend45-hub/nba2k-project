import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { syncLeague } from '../src/sync.js';
import { openArchive } from '../src/archive.js';
import { setClientForTests } from '../src/gen/claude.js';
import { prepareEdition, publishEdition, applyFixes, gateSection } from '../src/pipeline.js';
import { buildIndex } from '../src/gen/verify.js';
import { tmpDir } from './helpers.js';

const fx = path.join(import.meta.dirname, 'fixtures');

// Four AAA games so an edition is ready (needs 3-4): G1/G2 are the existing
// two-game fixture (AAA vs BBB, split 1-1); G3/G4 add AAA vs CCC (a close win,
// then a blowout win), so there's both a marquee-eligible and a routine game.
const G3 = 'G3,2026-27,2026-10-24,7:00 PM,Regular season,,AAA,Alpha Owls,100,CCC,Gamma Giants,95,0,25,25,25,25,0,24,24,24,23,0,15000,0';
const G4 = 'G4,2026-27,2026-10-26,7:00 PM,Regular season,,CCC,Gamma Giants,90,AAA,Alpha Owls,130,0,20,25,20,25,0,30,35,30,35,0,15000,1';
const L3 = [
  'G3,2026-27,2026-10-24,Regular season,,AAA,CCC,Away,W (+5),Ann Invented,1,ANN,1,34,8,14,.571,2,5,.400,2,3,.667,1,4,5,6,2,0,2,2,20,10',
  'G3,2026-27,2026-10-24,Regular season,,CCC,AAA,Home,L (-5),Dee Charming,4,DEE,1,36,7,15,.467,0,3,.000,4,6,.667,3,7,10,2,0,1,3,3,18,-10',
];
const L4 = [
  'G4,2026-27,2026-10-26,Regular season,,CCC,AAA,Away,L (-40),Dee Charming,4,DEE,1,28,5,13,.385,1,4,.250,3,4,.750,2,4,6,1,0,0,4,4,14,-25',
  'G4,2026-27,2026-10-26,Regular season,,AAA,CCC,Home,W (+40),Ann Invented,1,ANN,1,32,10,18,.556,3,7,.429,2,2,1.000,0,4,4,9,1,0,2,1,25,25',
];

async function archiveFourGames() {
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await fs.mkdir(ex, { recursive: true });
  const games = (await fs.readFile(path.join(fx, 'games.csv'), 'utf8')).trim() + '\n' + G3 + '\n' + G4 + '\n';
  const lines = (await fs.readFile(path.join(fx, 'lines.csv'), 'utf8')).trim() + '\n' + L3.join('\n') + '\n' + L4.join('\n') + '\n';
  await fs.writeFile(path.join(ex, '2026-27_games.csv'), games);
  await fs.writeFile(path.join(ex, '2026-27_lines.csv'), lines);
  await fs.writeFile(path.join(ex, 'players.json'), JSON.stringify({ format: 'sigil-2k27/players', players: [] }));
  await syncLeague({ exportsDir: ex, dataDir: data });
  return openArchive(data);
}

test('prepareEdition: not ready with fewer than 3 games, ready and capped at 4 with more', async () => {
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

// Fills any of our desks' JSON Schemas with a minimal, generically true value
// (placeholder strings have no numbers in them, so they can never fail the
// fact gate) - lets one test exercise every desk's schema without hand-typing
// eight different fixture shapes.
function fill(schema) {
  if (schema.enum) return schema.enum[0];
  if (schema.type === 'object') return Object.fromEntries(Object.entries(schema.properties).map(([k, s]) => [k, fill(s)]));
  if (schema.type === 'array') return Array.from({ length: schema.minItems ?? 1 }, () => fill(schema.items));
  if (schema.type === 'integer' || schema.type === 'number') return 1;
  return 'A placeholder line with no numbers in it.';
}
function fakeGenerator() {
  return {
    messages: {
      create: async (req) => {
        const ask = req.messages[0].content;
        const schemaJson = ask.slice(ask.indexOf('{'));
        const schema = JSON.parse(schemaJson);
        return { stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 }, content: [{ type: 'text', text: JSON.stringify(fill(schema)) }] };
      },
    },
  };
}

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
  });
  setClientForTests(null);
  a.close();

  assert.equal(edition.awards.mvpLadder.entries.length, 10);
  assert.equal(edition.awards.rookieLadder.entries.length, 10);
  assert.equal(edition.playerTracker.name, 'Ann Invented');
  assert.equal(edition.playerTracker.gamesPlayed, 4);
});
