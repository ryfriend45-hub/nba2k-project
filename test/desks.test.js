// Every desk builds: its schema is self-consistent, a minimal reply passes the
// checker the real calls use, and its task reads without "undefined".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DESKS } from '../src/gen/desks.js';
import { checkJson } from '../src/gen/claude.js';

function lint(s, where, out) {
  if (s.enum) { if (!s.enum.length) out.push(`${where}: empty enum`); return; }
  if (s.type === 'object') {
    const props = Object.keys(s.properties ?? {});
    if (!props.length) out.push(`${where}: object with no properties`);
    for (const r of s.required ?? []) if (!props.includes(r)) out.push(`${where}: requires missing ${r}`);
    for (const [k, v] of Object.entries(s.properties ?? {})) lint(v, `${where}.${k}`, out);
  } else if (s.type === 'array') {
    if (s.minItems != null && s.maxItems != null && s.minItems > s.maxItems) out.push(`${where}: minItems > maxItems`);
    if (!s.items) out.push(`${where}: array with no items`); else lint(s.items, `${where}[]`, out);
  } else if (!['string', 'integer', 'number', 'boolean'].includes(s.type)) out.push(`${where}: odd type ${s.type}`);
}
const fill = (s) => (s.enum ? s.enum[0] : s.type === 'object' ? Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, fill(v)]))
  : s.type === 'array' ? Array.from({ length: Math.max(1, s.minItems ?? 1) }, () => fill(s.items)) : s.type === 'integer' || s.type === 'number' ? 1 : s.type === 'boolean' ? true : 'x');
const ARGS = { lockerAsk: [{ title: 'The benching', chapters: [] }, 'Did you talk to him?'], lockerRoom: [2, true], presser: ['postgame', 6], gameStory: ['marquee'], seasonReview: [true], mailbag: [4], meetingReact: ['A transcript.'] };

for (const [name, d] of Object.entries(DESKS)) {
  test(`desk ${name} builds`, () => {
    const schema = typeof d.schema === 'function' ? d.schema(3) : d.schema;
    const problems = [];
    lint(schema, name, problems);
    assert.deepEqual(problems, []);
    assert.doesNotThrow(() => checkJson(fill(schema), schema));
    const task = typeof d.task === 'function' ? d.task(...(ARGS[name] ?? [3, true])) : d.task;
    assert.equal(typeof task, 'string');
    assert.ok(task.length > 40);
    assert.doesNotMatch(task, /\bundefined\b|\[object Object\]/);
  });
}
