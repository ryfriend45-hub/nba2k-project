// One sync: read the owner's Sigil exports (read-only), check them, compare with the last
// sync, and write the archive and a snapshot. Writes only inside the data folder.
import fs from 'node:fs/promises';
import path from 'node:path';
import { readExports } from './ingest/exportdir.js';
import { buildSnapshot, diffSnapshots } from './ingest/snapshot.js';
import { standings, CONFERENCE } from './ingest/sigil.js';
import { openArchive } from './archive.js';
import { replaceFile } from './fsutil.js';

const HISTORY_SEED = new URL('../seeds/nba-history.json', import.meta.url);

async function readJson(file) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return null; }
}
async function writeJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file + '.tmp', JSON.stringify(value));
  await replaceFile(file + '.tmp', file);
}

export const latestSnapshot = (dataDir) => readJson(path.join(dataDir, 'snapshots', 'latest.json'));

/**
 * status: 'synced' | 'unchanged' (same files as last time) | 'empty' (nothing exported yet)
 *       | 'conflict' (games already archived with a different final: probably another league; nothing written)
 */
export async function syncLeague({ exportsDir, dataDir, userTeam = null, force = false, now = new Date() }) {
  const ex = await readExports(exportsDir);
  if (!ex.games.length && !ex.players) return { status: 'empty' };
  const prev = await latestSnapshot(dataDir);
  if (prev && prev.exportHash === ex.hash && !force) return { status: 'unchanged', asOf: prev.asOf };

  const archive = await openArchive(dataDir);
  try {
    const conflicts = archive.conflicts(ex.games);
    if (conflicts.length) return { status: 'conflict', conflicts };

    const snap = buildSnapshot(ex, { userTeam: userTeam ?? prev?.userTeam ?? null, syncedAt: now.toISOString() });
    // Standings count every game the archive has kept for the season, plus this export's.
    const byId = new Map(archive.seasonGames(snap.season).map((g) => [g.id, g]));
    for (const g of snap.games) byId.set(g.id, g);
    snap.standings = standings([...byId.values()], (a) => CONFERENCE[a] ?? 'Other');
    const diff = diffSnapshots(prev, snap);
    if (!archive.one("SELECT value FROM meta WHERE key = 'history_seed'")) {
      archive.seedHistory(JSON.parse(await fs.readFile(HISTORY_SEED, 'utf8')));
    }
    if (snap.season && !archive.one('SELECT value FROM meta WHERE key = ?', [`schedule_seed_${snap.season}`])) {
      const file = new URL(`../seeds/schedule-${snap.season}.json`, import.meta.url);
      try { archive.seedSchedule(JSON.parse(await fs.readFile(file, 'utf8'))); } catch (err) { if (err.code !== 'ENOENT') throw err; }
    }
    // Games only from the season's games (the archive's plus this export's), never from the seed.
    snap.scheduleCheck = archive.scheduleCheck(snap.season, [...byId.values()], snap.asOf);
    const sync = archive.record(snap, ex.lines, diff);
    await archive.save();

    snap.sync = sync;
    snap.diff = diff;
    await writeJson(path.join(dataDir, 'snapshots', `${String(sync).padStart(4, '0')}-${snap.asOf ?? 'no-games'}.json`), snap);
    await writeJson(path.join(dataDir, 'snapshots', 'latest.json'), snap);
    return { status: 'synced', sync, season: snap.season, asOf: snap.asOf, games: snap.games.length, lines: ex.lines.length,
      players: snap.players.length, problems: snap.problems, scheduleCheck: snap.scheduleCheck, diff };
  } finally {
    archive.close();
  }
}
