// PressBox parity check (docs/PRESSBOX-AUDIT.md, "What went wrong" #6).
// Lists every interaction PressBox's page wires up (each data-* hook its
// click handlers look for) and says which ones The Box Score has. A hook is
// either built, or named in docs/pressbox-parity.json with the reason it
// isn't (out of scope, no NBA data, or not built yet). Anything else is a
// gap nobody decided on, and the check fails.
//
//   node scripts/pressbox-parity.mjs [path to PressBox's web/index.html]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pbFile = process.argv[2] ?? process.env.PRESSBOX_HTML ?? path.join(process.env.LOCALAPPDATA ?? '', 'Temp', 'cfb-ref', 'web', 'index.html');
if (!fs.existsSync(pbFile)) { console.error(`PressBox's web/index.html not found at ${pbFile}. Pass its path.`); process.exit(2); }

const hooks = (src) => new Set([...src.matchAll(/closest\??\.?\('\[(data-[a-z-]+)/g)].map((m) => m[1]));
const pb = hooks(fs.readFileSync(pbFile, 'utf8'));
const ours = hooks(fs.readFileSync(path.join(ROOT, 'www', 'app.js'), 'utf8'));
// Ours sometimes names a hook differently (PressBox's data-episode, The
// Take's play button, is our data-ep-play); "as" says which of ours stands in.
const decided = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'pressbox-parity.json'), 'utf8'));

const rows = { built: [], out: [], na: [], todo: [], undecided: [] };
for (const h of [...pb].sort()) {
  const d = decided[h];
  if (ours.has(h) || (d?.as && ours.has(d.as)) || d?.status === 'built') rows.built.push(h);
  else if (d?.status) rows[d.status]?.push(`${h}: ${d.why}`) ?? rows.undecided.push(h);
  else rows.undecided.push(h);
}
const n = pb.size;
console.log(`PressBox wires up ${n} interactions. The Box Score has ${rows.built.length}.`);
for (const [k, label] of [['todo', 'Not built yet'], ['na', 'No NBA equivalent'], ['out', 'Out of scope (HANDOFF.md section 0)'], ['undecided', 'MISSING WITH NO DECISION']]) {
  if (!rows[k].length) continue;
  console.log(`\n${label} (${rows[k].length}):`);
  for (const r of rows[k]) console.log(`  ${r}`);
}
if (rows.undecided.length) process.exit(1);
