// OpenAI voices: clips cached on disk, the older model as a fallback, a
// refused voice retried as a classic one, and plain errors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTts } from '../src/core/tts.js';

const reply = (status, body = '') => ({ ok: status < 300, status, arrayBuffer: async () => new TextEncoder().encode(`mp3:${body}`).buffer, text: async () => body });
function fakeOpenAI(script) {
  const calls = [];
  const fetchImpl = async (url, init) => { const b = JSON.parse(init.body); calls.push(b); return script(b, calls.length); };
  return { calls, fetchImpl };
}
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pb-tts-'));

test('speaks with the style direction, caches the clip, replays for free', async () => {
  const f = fakeOpenAI((b) => reply(200, `${b.model}/${b.voice}`));
  const tts = createTts({ getKey: () => 'sk-test', cacheDir: dir(), fetchImpl: f.fetchImpl });
  const a = await tts.speak({ text: '  Michigan is five and oh.  ', voice: 'ash', instructions: 'A fired-up host.' });
  assert.equal(a.cached, false);
  assert.equal(a.model, 'gpt-4o-mini-tts');
  assert.equal(f.calls[0].instructions, 'A fired-up host.');
  assert.equal(f.calls[0].input, 'Michigan is five and oh.');
  const b = await tts.speak({ text: 'Michigan is five and oh.', voice: 'ash', instructions: 'A fired-up host.' });
  assert.equal(b.cached, true);
  assert.equal(f.calls.length, 1, 'no second call');
  await tts.speak({ text: 'Michigan is five and oh.', voice: 'sage', instructions: 'A fired-up host.' });
  assert.equal(f.calls.length, 2, 'a different voice is a different clip');
});

test('falls back to tts-1 when the newer model is refused, without the style', async () => {
  const f = fakeOpenAI((b) => (b.model === 'gpt-4o-mini-tts' ? reply(404, 'The model `gpt-4o-mini-tts` does not exist') : reply(200, b.model)));
  const tts = createTts({ getKey: () => 'sk-test', cacheDir: dir(), fetchImpl: f.fetchImpl });
  const r = await tts.speak({ text: 'Hello.', voice: 'marin', instructions: 'Warm.' });
  assert.equal(r.model, 'tts-1');
  assert.equal(f.calls.at(-1).instructions, undefined);
  assert.equal(f.calls.at(-1).voice, 'alloy', 'a newer-model voice becomes a classic one');
  await tts.speak({ text: 'Again.', voice: 'ash' });
  assert.equal(f.calls.at(-1).model, 'tts-1', 'remembers the fallback');
});

test('a refused voice retries once as a classic voice', async () => {
  const f = fakeOpenAI((b) => (b.voice === 'cedar' ? reply(400, "Invalid value for 'voice'") : reply(200, b.voice)));
  const tts = createTts({ getKey: () => 'sk-test', cacheDir: dir(), fetchImpl: f.fetchImpl });
  const r = await tts.speak({ text: 'Hi.', voice: 'cedar' });
  assert.equal(r.model, 'gpt-4o-mini-tts');
  assert.deepEqual(f.calls.map((c) => c.voice), ['cedar', 'alloy']);
});

test('plain errors: no key, bad key, no credit', async () => {
  const none = createTts({ getKey: () => null, cacheDir: dir(), fetchImpl: async () => reply(200) });
  await assert.rejects(() => none.speak({ text: 'x' }), /Add your OpenAI API key/);
  const bad = createTts({ getKey: () => 'sk-bad', cacheDir: dir(), fetchImpl: async () => reply(401, 'Incorrect API key') });
  await assert.rejects(() => bad.speak({ text: 'x' }), /rejected the key/);
  const broke = createTts({ getKey: () => 'sk-x', cacheDir: dir(), fetchImpl: async () => reply(429, 'You exceeded your current quota') });
  await assert.rejects(() => broke.speak({ text: 'x' }), /out of credit/);
});

test('the voice cache stays under its size limit, oldest first', async () => {
  const d = dir();
  const f = fakeOpenAI((b) => ({ ...reply(200), arrayBuffer: async () => new Uint8Array(400 * 1024).buffer }));
  const tts = createTts({ getKey: () => 'sk-test', cacheDir: d, fetchImpl: f.fetchImpl });
  for (let i = 0; i < 5; i++) await tts.speak({ text: `clip ${i}` });
  const removed = await tts.prune(1); // 1 MB
  assert.ok(removed >= 3, `${removed} removed`);
  assert.ok(fs.readdirSync(d).length <= 2);
});
