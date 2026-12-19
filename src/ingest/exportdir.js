// Finds the newest Sigil export set in the owner's export folder. Only reads; never writes there.
// Box scores: <season>_games.csv + <season>_lines.csv (e.g. 2026-27_games.csv; a space
// instead of the underscore, as a saved or renamed copy often has, works too).
// Players: any .json whose format is sigil-2k27/players and that holds rostered players
// (a draft-class export also has that format; it's kept apart as the draft class).
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { readGames, readLines, readPlayers } from './sigil.js';

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

export async function findExports(dir) {
  const names = await fs.readdir(dir);
  const stat = async (n) => ({ name: n, file: path.join(dir, n), mtime: (await fs.stat(path.join(dir, n))).mtimeMs });
  const box = {};
  for (const n of names) {
    const m = /^(\d{4}-\d{2})[_ ](games|lines)\.csv$/i.exec(n);
    if (m) (box[m[1]] ??= {})[m[2].toLowerCase()] = n;
  }
  const seasons = Object.keys(box).filter((s) => box[s].games && box[s].lines).sort();
  const jsons = await Promise.all(names.filter((n) => n.toLowerCase().endsWith('.json')).map(stat));
  return { seasons, box, jsons: jsons.sort((a, b) => b.mtime - a.mtime) };
}

/** Reads the newest season's box scores and the newest players and draft-class exports. */
export async function readExports(dir) {
  const { seasons, box, jsons } = await findExports(dir);
  const out = { season: seasons.at(-1) ?? null, games: [], lines: [], players: null, draftClass: null, files: {}, hash: null };
  const h = createHash('sha256');
  if (out.season) {
    for (const kind of ['games', 'lines']) {
      const file = path.join(dir, box[out.season][kind]);
      const buf = await fs.readFile(file);
      h.update(buf); out.files[kind] = { file, sha256: sha(buf) };
      out[kind] = kind === 'games' ? readGames(buf.toString('utf8')) : readLines(buf.toString('utf8'));
    }
  }
  for (const j of jsons) {
    if (out.players && out.draftClass) break;
    let doc;
    try { doc = JSON.parse(await fs.readFile(j.file, 'utf8')); } catch { continue; }
    if (doc?.format !== 'sigil-2k27/players') continue;
    const parsed = readPlayers(doc);
    const rostered = parsed.players.some((p) => p.team);
    const slot = rostered ? 'players' : 'draftClass';
    if (out[slot]) continue;
    out[slot] = parsed;
    out.files[slot] = { file: j.file, written: doc.written ?? null };
    h.update(`${slot}:${doc.written}:${j.mtime}`);
  }
  out.hash = h.digest('hex');
  return out;
}
