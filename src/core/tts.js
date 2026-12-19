// OpenAI voices for read-aloud, ported from PressBox (cfb-ref/src/core/tts.js). Runs in the desktop app's main process (the key
// never reaches the window). Each clip is cached on disk by its exact text,
// voice, style and model, so hearing something twice costs nothing.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export const OPENAI_VOICES = ['alloy', 'ash', 'coral', 'echo', 'fable', 'onyx', 'nova', 'sage', 'shimmer'];
// Extra voices the newer model offers; a refused one retries as a classic voice.
export const NEW_VOICES = ['ballad', 'verse', 'marin', 'cedar'];
// The newer model follows a style direction ("a fired-up sports-talk host");
// the older one doesn't, and is the fallback if the newer one is refused.
export const TTS_MODELS = ['gpt-4o-mini-tts', 'tts-1'];
const MAX_CHARS = 4000; // the API takes up to 4,096 characters a request

export function ttsError(status, body = '') {
  if (status === 401) return 'OpenAI rejected the key. Check it in Settings > Read aloud.';
  if (status === 429) return /quota|billing/i.test(body) ? 'Your OpenAI account is out of credit or over its limit.' : 'OpenAI is busy (rate limit). Try again in a moment.';
  if (status >= 500) return 'OpenAI had a problem. Try again in a moment.';
  return `OpenAI couldn't read that (${status}${body ? `: ${body.slice(0, 160)}` : ''}).`;
}

export function createTts({ getKey, cacheDir, fetchImpl = globalThis.fetch, models = TTS_MODELS }) {
  let modelIndex = 0;
  const key = (model, voice, instructions, text) => crypto.createHash('sha256').update(JSON.stringify([model, voice, instructions ?? '', text])).digest('hex');

  async function speak({ text, voice = 'alloy', instructions = '', speed = 1 }) {
    const apiKey = getKey();
    if (!apiKey) throw new Error('Add your OpenAI API key in Settings > Read aloud to use OpenAI voices.');
    const input = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS);
    if (!input) throw new Error('Nothing to read.');
    if (![...OPENAI_VOICES, ...NEW_VOICES].includes(voice)) voice = 'alloy';
    for (; modelIndex < models.length; modelIndex++) {
      const model = models[modelIndex];
      if (model === 'tts-1' && NEW_VOICES.includes(voice)) voice = 'alloy';
      const style = model === 'tts-1' ? '' : instructions;
      const file = path.join(cacheDir, `${key(model, voice, style, input)}.mp3`);
      try { return { audio: await fs.readFile(file), cached: true, model }; } catch { /* not cached yet */ }
      const res = await fetchImpl('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model, voice, input, response_format: 'mp3', speed, ...(style ? { instructions: style } : {}) }),
        // A request that hangs would stall the reading; give up and let the app read on.
        signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) {
        const audio = Buffer.from(await res.arrayBuffer());
        await fs.mkdir(cacheDir, { recursive: true });
        await fs.writeFile(file, audio).catch(() => {});
        return { audio, cached: false, model };
      }
      const body = await res.text().catch(() => '');
      // A voice this model won't take: retry once with a classic voice.
      if (res.status === 400 && /voice/i.test(body) && voice !== 'alloy') { voice = 'alloy'; modelIndex--; continue; }
      // A model this account can't use: fall back to the next one for good.
      if ((res.status === 404 || res.status === 400) && /model/i.test(body) && modelIndex < models.length - 1) continue;
      throw new Error(ttsError(res.status, body));
    }
    throw new Error('None of the OpenAI voice models are available to this account.');
  }

  // Keep the cache from growing without end: drop the oldest past the limit.
  async function prune(maxMb = 300) {
    let files = [];
    try { files = await fs.readdir(cacheDir); } catch { return 0; }
    const stats = (await Promise.all(files.map(async (n) => { try { const s = await fs.stat(path.join(cacheDir, n)); return { n, size: s.size, at: s.mtimeMs }; } catch { return null; } }))).filter(Boolean);
    let total = stats.reduce((a, x) => a + x.size, 0), removed = 0;
    for (const x of stats.sort((a, b) => a.at - b.at)) {
      if (total <= maxMb * 1024 * 1024) break;
      await fs.rm(path.join(cacheDir, x.n), { force: true });
      total -= x.size; removed++;
    }
    return removed;
  }

  return { speak, prune };
}
