// The model call every desk makes. Ported near-verbatim from PressBox's
// src/gen/claude.js (CFB project) - this part of PressBox isn't sport-specific,
// just a well-tested wrapper around the Anthropic SDK: prompt caching for the
// shared FACTS block, a JSON Schema the model must match exactly (checked by
// code, one retry on a miss), disk-based response caching, cost tracking, and
// a "warm gate" so parallel desks sharing a cache prefix don't all pay to
// write it at once.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { WRITING_STANDARD } from './style.js';

let client;
let apiKey = process.env.COURTSIDE_API_KEY || process.env.ANTHROPIC_API_KEY || null;

export function setApiKey(key) {
  apiKey = key || null;
  client = null;
}

export const hasApiKey = () => !!apiKey;

function getClient() {
  if (!apiKey) throw new Error('No Anthropic API key set (COURTSIDE_API_KEY or ANTHROPIC_API_KEY).');
  client ??= new Anthropic({ apiKey, maxRetries: 4 });
  return client;
}
// Tests swap the API for a fake: setClientForTests({ messages: { create: async () => ({...}) } }).
export function setClientForTests(fake) { client = fake; apiKey = fake ? 'test' : null; }

const HOUSE_STYLE = WRITING_STANDARD;
const sha = (x) => crypto.createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex');

// ---- What it costs ----
// Estimates in US dollars per million tokens. Check current list prices before
// trusting these for real budgeting - they drift. Cache writes cost 1.25x input
// (5-minute cache) or 2x (1-hour cache); cache reads cost a tenth of input.
export const DEFAULT_PRICING = {
  'claude-sonnet-5': { input: 3, output: 15 },
  'claude-haiku-5-5': { input: 1, output: 5 },
  'claude-opus-5-5': { input: 5, output: 25 },
  haiku: { input: 1, output: 5 },
  sonnet: { input: 3, output: 15 },
  opus: { input: 5, output: 25 },
};
export function priceOf(model, pricing = {}) {
  const table = { ...DEFAULT_PRICING, ...pricing };
  if (table[model]) return table[model];
  const family = ['haiku', 'sonnet', 'opus'].find((k) => String(model).includes(k));
  return table[family] ?? DEFAULT_PRICING.sonnet;
}
export function costOf(u, pricing) {
  if (u.hit) return 0;
  const p = priceOf(u.model, pricing);
  const write = u.ttl === '1h' ? 2 : 1.25;
  return (u.input * p.input + u.cacheWrite * p.input * write + u.cacheRead * p.input * 0.1 + u.output * p.output) / 1e6;
}
export function uncachedCostOf(u, pricing) {
  const p = priceOf(u.model, pricing);
  const tokensIn = u.hit ? u.fullInput ?? 0 : u.input + u.cacheWrite + u.cacheRead;
  return (tokensIn * p.input + u.output * p.output) / 1e6;
}
export function summarizeUsage(calls = [], pricing) {
  const byDesk = {};
  let cost = 0, uncached = 0;
  for (const u of calls) {
    const c = costOf(u, pricing);
    cost += c;
    uncached += uncachedCostOf(u, pricing);
    const d = (byDesk[u.label] ??= { calls: 0, cost: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, hits: 0 });
    d.calls++; d.cost += c; d.input += u.input; d.output += u.output; d.cacheRead += u.cacheRead; d.cacheWrite += u.cacheWrite; d.hits += u.hit ? 1 : 0;
  }
  return { calls: calls.length, cost, uncached, saved: Math.max(0, uncached - cost), byDesk };
}

// ---- Prompt caching ----
// FACTS goes out in parts (the stretch's games, then what changes during a run),
// each marked cacheable. A later call sharing the earlier parts reads them at a
// tenth of the price. Calls sharing a prefix wait for the first to finish, so
// parallel desks read the cache instead of all writing it (PressBox's own
// lesson: an edition that let the gate stay open past its TTL had six desks
// write the same cache at once).
const warm = new Map();
let clock = () => Date.now();
export function setClockForTests(fn) { clock = fn ?? (() => Date.now()); }
function gateFor(key, ttlMs) {
  if (warm.size > 64) warm.clear();
  const e = warm.get(key);
  const fresh = e && (e.pending || clock() - e.last < ttlMs - 30_000);
  if (fresh) return { wait: e.p, release: () => { e.last = Math.max(e.last, clock()); } };
  const entry = { pending: true, last: 0, p: null };
  let done;
  entry.p = new Promise((r) => { done = r; });
  warm.set(key, entry);
  return { wait: Promise.resolve(), release: () => { entry.pending = false; entry.last = clock(); done(); } };
}

// ctx carries a run's settings and collects its usage:
//   { usage: [], cacheDir, ttl: '5m' | '1h', responseCache: true, pricing }
export async function generate({ facts, task, schema, model, maxTokens = 4000, label = 'desk', ctx = null }) {
  const parts = (Array.isArray(facts) ? facts : [facts]).filter(Boolean);
  const ttl = ctx?.ttl === '1h' ? '1h' : '5m';
  const system = [
    { type: 'text', text: HOUSE_STYLE },
    ...parts.map((text, i) => ({
      type: 'text', text: i === 0 ? `FACTS\n${text}` : text,
      // At most four cache breakpoints per request; the first parts matter most.
      ...(i < 3 && { cache_control: { type: 'ephemeral', ...(ttl === '1h' && { ttl: '1h' }) } }),
    })),
  ];

  // The same request twice (a retry, a re-publish) is answered from disk.
  const key = sha({ model, system: system.map((s) => s.text), task, schema, maxTokens });
  const file = ctx?.cacheDir && ctx.responseCache !== false ? path.join(ctx.cacheDir, `${key}.json`) : null;
  if (file) {
    try {
      const hit = JSON.parse(await fs.readFile(file, 'utf8'));
      if (Date.now() - hit.at < 14 * 864e5) {
        ctx.usage?.push({ label, model, input: 0, output: hit.usage?.output ?? 0, cacheRead: 0, cacheWrite: 0, fullInput: hit.usage?.fullInput ?? 0, hit: true, ttl });
        return hit.output;
      }
    } catch { /* not cached */ }
  }

  const gate = gateFor(`${model}|${sha(system[1]?.text ?? '')}`, ttl === '1h' ? 3600_000 : 300_000);
  await gate.wait;
  // Thinking is off by default: a big prompt makes newer models think before
  // answering, and thinking counts against max_tokens - with it on, real
  // output has come back cut off. Turn it on (ctx.thinking = true) only with
  // room to spare in maxTokens.
  const think = ctx?.thinking === true;
  // The JSON shape goes in the message, after the cached FACTS, not as a
  // structured-output format (a format sits in front of the cache, so every
  // desk with its own shape would re-write all of FACTS). This way every
  // call shares one cached prefix.
  const ask = `${task}\n\nRESPOND WITH ONLY A JSON OBJECT (no prose, no code fences) that matches this JSON Schema exactly: every property is required, no extra properties, enums use one of the listed values.\n${JSON.stringify(schema)}`;
  const call = async (messages) => {
    const msg = await getClient().messages.create({
      model,
      max_tokens: think ? maxTokens + 16000 : maxTokens,
      ...(think ? {} : { thinking: { type: 'disabled' } }),
      system,
      messages,
    });
    const u = msg.usage ?? {};
    const rec = {
      label, model, ttl, hit: false,
      input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, thinking: u.output_tokens_details?.thinking_tokens ?? 0,
      cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0,
    };
    ctx?.usage?.push(rec);
    if (msg.stop_reason === 'refusal') throw new Error('The model declined this request.');
    if (msg.stop_reason === 'max_tokens') throw new Error(`The ${label} desk ran out of room before finishing (${rec.output} tokens${rec.thinking ? `, ${rec.thinking} of them thinking` : ''}).`);
    return { text: (msg.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join(''), rec };
  };
  let result;
  let record;
  try {
    const first = await call([{ role: 'user', content: ask }]);
    record = first.rec;
    try {
      result = checkJson(extractJson(first.text), schema);
    } catch (err) {
      const again = await call([{ role: 'user', content: ask }, { role: 'assistant', content: first.text }, { role: 'user', content: `That wasn't valid: ${err.message}. Reply with the complete corrected JSON object only.` }]);
      try { result = checkJson(extractJson(again.text), schema); } catch (err2) {
        if (ctx?.cacheDir) { await fs.mkdir(ctx.cacheDir, { recursive: true }); await fs.writeFile(path.join(ctx.cacheDir, `failed-${label.replace(/[^a-z0-9]+/gi, '-')}-${Date.now()}.txt`), `${err.message}\n${first.text}\n\n---RETRY---\n${err2.message}\n${again.text}`).catch(() => {}); }
        throw new Error(`The ${label} desk returned unreadable output (${err2.message}).`);
      }
    }
  } finally {
    gate.release();
  }
  if (file) {
    await fs.mkdir(ctx.cacheDir, { recursive: true });
    await fs.writeFile(file, JSON.stringify({
      at: Date.now(), output: result,
      usage: { output: record?.output ?? 0, fullInput: (record?.input ?? 0) + (record?.cacheRead ?? 0) + (record?.cacheWrite ?? 0) },
    }));
  }
  return result;
}

export async function pruneResponseCache(dir, maxAgeDays = 14) {
  let files = [];
  try { files = await fs.readdir(dir); } catch { return 0; }
  let n = 0;
  for (const f of files) {
    const p = path.join(dir, f);
    try {
      const st = await fs.stat(p);
      if (Date.now() - st.mtimeMs > maxAgeDays * 864e5) { await fs.unlink(p); n++; }
    } catch { /* gone */ }
  }
  return n;
}

export function extractJson(text) {
  const t = String(text ?? '').replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('no JSON object found');
  try { return JSON.parse(t.slice(a, b + 1)); } catch (err) { throw new Error(`JSON didn't parse (${err.message})`); }
}

// Checks a value against the subset of JSON Schema the desks use. Strict: a
// missing field or a wrong-length list is an error (the caller retries once
// with the message) rather than silently filled in - a filled-in gap once hid
// a real failure (an interview that came back with every answer empty).
const MAY_BE_EMPTY = /\bor empty\b|\botherwise empty\b|\bempty if\b|\bmay be empty\b/i;

export function checkJson(value, schema, where = 'the reply') {
  const t = schema.type;
  if (schema.enum) {
    if (!schema.enum.includes(value)) throw new Error(`${where} must be one of ${schema.enum.join(', ')}`);
    return value;
  }
  if (t === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${where} must be an object`);
    const out = {};
    for (const [k, sub] of Object.entries(schema.properties ?? {})) {
      if (value[k] === undefined || value[k] === null) {
        if (sub.type === 'string' && MAY_BE_EMPTY.test(sub.description ?? '')) { out[k] = ''; continue; }
        throw new Error(`${where} is missing "${k}"`);
      }
      out[k] = checkJson(value[k], sub, `"${k}"`);
    }
    return out;
  }
  if (t === 'array') {
    if (!Array.isArray(value)) throw new Error(`${where} must be an array`);
    if (schema.minItems != null && value.length < schema.minItems) throw new Error(`${where} needs at least ${schema.minItems} items (got ${value.length})`);
    if (schema.maxItems != null && value.length > schema.maxItems) throw new Error(`${where} allows at most ${schema.maxItems} items (got ${value.length})`);
    if (schema.lenient) {
      const kept = [];
      let firstErr = null;
      value.forEach((x, i) => { try { kept.push(checkJson(x, schema.items ?? {}, `${where}[${i}]`)); } catch (err) { firstErr ??= err; } });
      if (firstErr && kept.length < (schema.minItems ?? 0)) throw firstErr;
      return kept;
    }
    return value.map((x, i) => checkJson(x, schema.items ?? {}, `${where}[${i}]`));
  }
  if (t === 'string') { if (typeof value !== 'string') return String(value); return value; }
  if (t === 'integer') { const n = Number(value); if (!Number.isFinite(n)) throw new Error(`${where} must be a number`); return Math.round(n); }
  if (t === 'number') { const n = Number(value); if (!Number.isFinite(n)) throw new Error(`${where} must be a number`); return n; }
  if (t === 'boolean') { if (typeof value === 'boolean') return value; if (value === 'true' || value === 'false') return value === 'true'; throw new Error(`${where} must be true or false`); }
  return value;
}
