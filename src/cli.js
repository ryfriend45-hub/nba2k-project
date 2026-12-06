#!/usr/bin/env node
// Command line for development.
//   node src/cli.js sync     --exports <folder> --data <folder> [--team PHI] [--force]
//   node src/cli.js standings --data <folder>
//   node src/cli.js game <game id> --data <folder>
//   node src/cli.js next <team, e.g. PHI> --data <folder> [--n 5]
import os from 'node:os';
import path from 'node:path';
import { syncLeague } from './sync.js';
import { openArchive } from './archive.js';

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
} else {
  console.log('usage: node src/cli.js sync --exports <folder> --data <folder> [--team PHI] [--force] | standings | game <id>');
}
