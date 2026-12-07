import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { validateLore, loreFacts, readLore, writeLore, seedLore, loreFile } from '../src/lore.js';
import { syncLeague } from '../src/sync.js';
import { openArchive } from '../src/archive.js';
import { setClientForTests } from '../src/gen/claude.js';
import { prepareEdition, publishEdition } from '../src/pipeline.js';
import { tmpDir, writeFourGameExport, fill } from './helpers.js';

const LORE = {
  canon: [
    { kind: 'Person', season: null, text: 'Ann Invented wears #7.' },
    { kind: 'Event', season: '2026-27', text: 'Ann Invented called her shot in October.' },
    { kind: 'Event', season: '2027-28', text: 'Ann Invented signed an extension.' },
  ],
  background: 'Grew up next to the arena.',
  narrative: 'A quiet start.',
  cast: [{ name: 'Wes Invented', role: 'insider', voice: 'Sources first.' }],
  conflicts: [{ topic: 'Her hometown.', resolved: false }, { topic: 'Her number.', resolved: true, resolution: '#7.' }],
};

test('validateLore: NBA seasons, cast ids from names, empty facts and bad seasons refused, the demo flag dropped', () => {
  const l = validateLore({ ...LORE, demo: true });
  assert.equal(l.demo, undefined);
  assert.equal(l.canon[1].season, '2026-27');
  assert.equal(l.cast[0].id, 'wes-invented');
  assert.equal(l.conflicts[0].id, 'conflict-1');
  assert.throws(() => validateLore({ canon: [{ text: ' ' }] }), /Canon fact 1 is empty/);
  assert.throws(() => validateLore({ canon: [{ text: 'x', season: 2026 }] }), /isn't like 2026-27/);
  assert.throws(() => validateLore({ cast: [{ name: 'A B' }, { name: 'A-B' }] }), /share the id "a-b"/);
});

test('loreFacts: canon only up to the season, unsettled details, background, narrative and cast', () => {
  const f = loreFacts(validateLore(LORE), '2026-27');
  assert.match(f, /ESTABLISHED CANON/);
  assert.match(f, /\[Person\] Ann Invented wears #7\./);
  assert.match(f, /\[Event, 2026-27\] Ann Invented called her shot/);
  assert.doesNotMatch(f, /extension/); // 2027-28: a later season's fact stays out
  assert.match(f, /do not state the specific detail at all[^]*Her hometown\./);
  assert.doesNotMatch(f, /Her number\./); // settled
  assert.match(f, /RYAN FRIEND'S BACKGROUND[^]*Grew up next to the arena\./);
  assert.match(f, /THE OWNER'S ACCOUNT OF THE SEASON[^]*A quiet start\./);
  assert.match(f, /Wes Invented \[id: wes-invented\], insider: Sources first\./);
  assert.equal(loreFacts(null, '2026-27'), '');
});

test('readLore: the seed until the owner saves; writeLore validates and keeps it', async () => {
  const dir = await tmpDir('data');
  const seeded = await readLore(dir);
  assert.deepEqual(seeded, await seedLore());
  assert.ok(seeded.canon.some((f) => /#18/.test(f.text)));
  assert.ok(seeded.cast.some((c) => c.id === 'hype' && c.name === 'Jace Rudd'));
  const saved = await writeLore(dir, LORE);
  assert.equal(saved.cast[0].id, 'wes-invented');
  assert.deepEqual(await readLore(dir), saved);
  assert.ok(JSON.parse(await fs.readFile(loreFile(dir), 'utf8')).canon.length === 3);
  await assert.rejects(writeLore(dir, { canon: [{ text: '' }] }), /empty/);
});

test('publishEdition: every desk gets the lore, canon only up to the season', async () => {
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
  await publishEdition({ archive: a, season: '2026-27', games, asOf, number: 1, config: { models: { main: 'claude-sonnet-5' } }, lore: validateLore(LORE) });
  setClientForTests(null);
  a.close();
  assert.ok(asks.length >= 7);
  for (const ask of asks) { // the facts ride in the system prompt
    assert.match(ask, /Ann Invented called her shot/);
    assert.doesNotMatch(ask, /extension/);
  }
});
