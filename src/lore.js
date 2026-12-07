// The paper's lore: what the save can't know. Ported from PressBox's
// src/lore.js (cfb-ref), with NBA seasons ("2026-27") in place of CFB years.
//   canon      single facts, each tagged with the season it belongs to, so a
//              piece written earlier never sees later facts
//   background Ryan Friend's story (PressBox: the head coach's background)
//   narrative  the owner's account of the season so far, in his own words
//   cast       the paper's recurring invented people
//   conflicts  details the sources disagree on, waiting for the owner to settle
import fs from 'node:fs/promises';
import path from 'node:path';

const SEED = new URL('../seeds/hornets.lore.json', import.meta.url);
export const EMPTY_LORE = { canon: [], narrative: '', background: '', cast: [], conflicts: [] };
const SEASON = /^\d{4}-\d{2}$/;

/** The lore file in the data folder; the seed (seeds/hornets.lore.json) until the owner saves his own. */
export const loreFile = (dataDir) => path.join(dataDir, 'lore.json');
export async function seedLore() { return validateLore(JSON.parse(await fs.readFile(SEED, 'utf8'))); }
export async function readLore(dataDir) {
  try { return validateLore(JSON.parse(await fs.readFile(loreFile(dataDir), 'utf8'))); }
  catch (err) { if (err.code === 'ENOENT') return seedLore(); throw err; }
}
export async function writeLore(dataDir, input) {
  const lore = validateLore(input);
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(loreFile(dataDir), JSON.stringify(lore, null, 2));
  return lore;
}

/** PressBox's loreFacts(): the lore as a facts block for every desk, canon only up to `season`. */
export function loreFacts(lore, season) {
  if (!lore) return '';
  const canon = lore.canon.filter((f) => f.season == null || f.season <= season);
  const out = [];
  if (canon.length) {
    out.push('ESTABLISHED CANON (outranks everything except the save data; never contradict it):');
    for (const f of canon) out.push(`  [${f.kind}${f.season ? `, ${f.season}` : ''}] ${f.text}`);
  }
  const open = (lore.conflicts ?? []).filter((c) => !c.resolved);
  if (open.length) {
    out.push('Unsettled details (sources disagree; do not state the specific detail at all):');
    for (const c of open) out.push(`  ${c.topic}`);
  }
  if (lore.background) out.push('', "RYAN FRIEND'S BACKGROUND (who he is; canon wins on any detail):", lore.background);
  if (lore.narrative) out.push('', "THE OWNER'S ACCOUNT OF THE SEASON (tone and backstory; canon wins on any detail):", lore.narrative);
  if (lore.cast?.length) {
    out.push('', 'THE CAST (recurring invented people; always use these, never invent replacements for these roles):');
    for (const c of lore.cast) out.push(`  ${c.name}${c.id ? ` [id: ${c.id}]` : ''}, ${c.role}${c.outlet ? ` (${c.outlet})` : ''}: ${c.voice}`);
  }
  return out.join('\n');
}

// PressBox's validateLore(): what a saved lore file must look like. Returns a
// clean copy or throws with what's wrong.
export function validateLore(input) {
  const l = typeof input === 'string' ? JSON.parse(input) : input;
  if (!l || typeof l !== 'object') throw new Error('Lore must be an object.');
  const text = (v, max = 20000) => String(v ?? '').slice(0, max);
  const canon = (Array.isArray(l.canon) ? l.canon : []).map((f, i) => {
    if (!String(f?.text ?? '').trim()) throw new Error(`Canon fact ${i + 1} is empty.`);
    const season = f.season === '' || f.season == null ? null : String(f.season).trim();
    if (season != null && !SEASON.test(season)) throw new Error(`Canon fact ${i + 1} has a season that isn't like 2026-27.`);
    return { ...f, kind: text(f.kind || 'Fact', 40), season, text: text(f.text, 2000).trim() };
  });
  const ids = new Set();
  const cast = (Array.isArray(l.cast) ? l.cast : []).map((c, i) => {
    const id = text(c?.id || c?.name, 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!id || !String(c?.name ?? '').trim()) throw new Error(`Cast member ${i + 1} needs a name.`);
    if (ids.has(id)) throw new Error(`Two cast members share the id "${id}".`);
    ids.add(id);
    return { ...c, id, name: text(c.name, 80).trim(), role: text(c.role, 120), outlet: text(c.outlet, 80) || undefined, voice: text(c.voice, 1000) };
  });
  const conflicts = (Array.isArray(l.conflicts) ? l.conflicts : []).map((c, i) => ({
    ...c, id: text(c?.id || `conflict-${i + 1}`, 80), topic: text(c?.topic, 1000), resolved: !!c?.resolved, resolution: text(c?.resolution, 2000) || undefined,
  }));
  const { demo, ...rest } = l; // the UI's demo flag never reaches the file
  return { ...rest, canon, cast, conflicts, narrative: text(l.narrative), background: text(l.background) };
}
