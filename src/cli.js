#!/usr/bin/env node
// Command line for development.
//   node src/cli.js sync     --exports <folder> --data <folder> [--team PHI] [--force]
//   node src/cli.js standings --data <folder>
//   node src/cli.js game <game id> --data <folder>
//   node src/cli.js next <team, e.g. PHI> --data <folder> [--n 5]
//   node src/cli.js generate --data <folder> [--out <www/content folder>] [--ryan <answers.json>] [--force]
//   node src/cli.js serve [--data <folder>] [--exports <folder>] [--team PHI] [--port 4832]
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { syncLeague, latestSnapshot } from './sync.js';
import { readLore } from './lore.js';
import { openArchive } from './archive.js';
import { loadConfig } from './config.js';
import { hasApiKey, summarizeUsage } from './gen/claude.js';
import { prepareEdition, publishEdition } from './pipeline.js';
import { startServer } from './server.js';

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const dataDir = opt('data') ?? process.env.COURTSIDE_HOME ?? path.join(os.homedir(), '.courtside', 'league');

if (cmd === 'sync') {
  const exportsDir = opt('exports');
  if (!exportsDir) { console.error('sync needs --exports <folder with Sigil exports>'); process.exit(1); }
  const r = await syncLeague({ exportsDir, dataDir, userTeam: opt('team'), force: args.includes('--force') });
  if (r.status === 'synced') {
    console.log(`Synced ${r.season} through ${r.asOf}: ${r.games} games (${r.diff.newGames.length} new), ${r.lines} player lines, ${r.players} players.`);
    const sc = r.scheduleCheck;
    if (sc?.scheduled) console.log(`Schedule: ${sc.unscheduled.length ? `${sc.unscheduled.length} played game(s) not on the real schedule: ${sc.unscheduled.slice(0, 5).join(', ')}` : 'every game played is on the real schedule'}${sc.missing.length ? `; ${sc.missing.length} scheduled game(s) passed without a final: ${sc.missing.slice(0, 5).join(', ')}` : ''}.`);
    if (r.problems.length) console.log(`${r.problems.length} problem(s) in the export:\n  ` + r.problems.slice(0, 10).join('\n  '));
    for (const m of r.diff.rosterMoves.filter((m) => m.kind !== 'new' || !r.diff.first)) console.log(`  roster: ${m.name} ${m.from ?? 'FA'} -> ${m.to ?? 'FA'} (${m.kind})`);
    for (const i of r.diff.injuries) console.log(`  injury: ${i.name} (${i.team ?? 'FA'}) ${i.now.map((x) => `${x.type} ${x.days}d`).join(', ') || 'healthy'}`);
    for (const c of r.diff.contracts) console.log(`  contract: ${c.name} (${c.team ?? 'FA'}) ${c.now.salaries.map((s) => '$' + (s / 1e6).toFixed(2) + 'M').join(' / ')}`);
  } else if (r.status === 'conflict') {
    console.log('Not synced: these games are already in the archive with a different final. Is this another league?');
    for (const c of r.conflicts.slice(0, 10)) console.log(`  ${c.id}: archive ${c.was}, export ${c.now}`);
    process.exit(2);
  } else console.log(r.status === 'unchanged' ? `No new exports since the last sync (through ${r.asOf}).` : 'No Sigil exports found in that folder.');
} else if (cmd === 'standings') {
  const a = await openArchive(dataDir);
  const season = a.one('SELECT season FROM syncs ORDER BY id DESC LIMIT 1')?.season;
  for (const conf of ['East', 'West']) {
    const rows = a.all('SELECT * FROM team_seasons WHERE season = ? AND conf = ? ORDER BY (w - l) DESC, w DESC, team', [season, conf]);
    if (!rows.length) continue;
    const lead = rows[0];
    console.log(`\n${season} ${conf}`);
    rows.forEach((t, i) => console.log(`  ${String(i + 1).padStart(2)}. ${t.name.padEnd(24)} ${t.w}-${t.l}  GB ${(((lead.w - t.w) + (t.l - lead.l)) / 2).toFixed(1)}`));
  }
  a.close();
} else if (cmd === 'next') {
  const team = args[1];
  const a = await openArchive(dataDir);
  const s = a.one('SELECT season, as_of FROM syncs ORDER BY id DESC LIMIT 1');
  for (const g of a.upcoming(s.season, team, s.as_of, Number(opt('n') ?? 5)))
    console.log(`  ${g.date}  ${g.away === team ? '@ ' + g.home_name : 'vs ' + g.away_name}${JSON.parse(g.national_tv ?? '[]').length ? '  (' + JSON.parse(g.national_tv).join(', ') + ')' : ''}${g.tentative ? '  [tentative: NBA Cup window]' : ''}`);
  a.close();
} else if (cmd === 'game') {
  const id = args[1];
  const a = await openArchive(dataDir);
  const g = a.one('SELECT * FROM games WHERE game_id = ?', [id]);
  if (!g) { console.error(`No game ${id} in the archive.`); process.exit(1); }
  console.log(`${g.away_name} ${g.away_pts} @ ${g.home_name} ${g.home_pts}  ${g.date}  ${g.stage}`);
  for (const t of [g.away, g.home]) {
    console.log(`\n  ${t}`);
    for (const l of a.all('SELECT * FROM player_game_lines WHERE game_id = ? AND team = ? ORDER BY starter DESC, min DESC', [id, t]))
      console.log(`  ${l.name.padEnd(24)} ${String(l.min).padStart(2)} min ${String(l.pts).padStart(2)} pts ${l.reb} reb ${l.ast} ast  ${l.fgm}-${l.fga} FG  ${l.tpm}-${l.tpa} 3P  ${l.ftm}-${l.fta} FT  ${l.pm > 0 ? '+' : ''}${l.pm}`);
  }
  a.close();
} else if (cmd === 'generate') {
  const config = loadConfig({});
  if (!hasApiKey()) { console.error('No Anthropic API key set. Set COURTSIDE_API_KEY or ANTHROPIC_API_KEY, or "apiKey" in courtside.config.json.'); process.exit(1); }
  const a = await openArchive(dataDir);
  const season = a.one('SELECT season FROM syncs ORDER BY id DESC LIMIT 1')?.season;
  if (!season) { console.error('Nothing synced yet - run `sync` first.'); process.exit(1); }
  const team = config.team ?? 'CHA';
  const asOfLast = args.includes('--force') ? null : a.getMeta('last_edition_asof');
  const prep = prepareEdition({ archive: a, season, team, asOfLast });
  if (!prep.ready) { console.log(`Not ready: ${prep.reason}.`); a.close(); process.exit(0); }
  console.log(`Generating from ${prep.games.length} ${team} game(s), ${prep.dateRange[0]} through ${prep.dateRange[1]}...`);
  const ryanFile = opt('ryan');
  const ryanAnswers = ryanFile ? JSON.parse(await fs.readFile(ryanFile, 'utf8')) : [];
  config.cacheDir = config.cacheDir ?? path.join(dataDir, 'gen-cache');
  const players = (await latestSnapshot(dataDir).catch(() => null))?.players ?? [];
  // The last edition this command wrote, for the ladders' rank movement (null if none, or not one of ours).
  const prevFile = path.join(opt('out') ?? path.join('www', 'content'), `edition-${String(prep.number - 1).padStart(3, '0')}.js`);
  const previous = await fs.readFile(prevFile, 'utf8').then((t) => JSON.parse(t.replace(/^window\.EDITION = /, '').replace(/;\s*$/, ''))).catch(() => null);
  const { edition, usage, reports } = await publishEdition({ archive: a, season, games: prep.games, asOf: prep.asOf, config, number: prep.number, ryanAnswers, players, previous, lore: await readLore(dataDir).catch(() => null) });
  edition.number = prep.number;
  edition.dateRange = prep.dateRange;
  const outDir = opt('out') ?? path.join('www', 'content');
  await fs.mkdir(outDir, { recursive: true });
  const file = path.join(outDir, `edition-${String(prep.number).padStart(3, '0')}.js`);
  await fs.writeFile(file, `window.EDITION = ${JSON.stringify(edition, null, 2)};\n`);
  a.setMeta('last_edition_asof', prep.asOf);
  a.setMeta('last_edition_number', prep.number);
  await a.save();
  const summary = summarizeUsage(usage, config.pricing);
  console.log(`Wrote ${file}.`);
  console.log(`Cost: $${summary.cost.toFixed(2)} (would have been $${summary.uncached.toFixed(2)} with no caching), ${summary.calls} call(s).`);
  for (const [label, r] of Object.entries(reports)) {
    if (r.flagged) console.log(`  ${label}: ${r.flagged} flagged, ${r.fixed} fixed, ${r.cut.length} cut, ${r.unverified.length} left unverified.`);
  }
  a.close();
} else if (cmd === 'serve') {
  const config = loadConfig({ dataDir: opt('data'), exportsDir: opt('exports'), team: opt('team'), port: opt('port') ? Number(opt('port')) : undefined });
  startServer({ config });
} else {
  console.log('usage: node src/cli.js sync --exports <folder> --data <folder> [--team PHI] [--force] | standings | game <id> | generate [--out <folder>] [--ryan <file>] [--force] | serve [--exports <folder>] [--port 4832]');
}
