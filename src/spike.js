// Step 0 reader: prints one game's box score and the standings from a Sigil export.
// Usage: node src/spike.js <games.csv> <lines.csv> [game id]
import { loadExport, checkExport, standings, CONFERENCE } from './ingest/sigil.js';

const [gamesPath, linesPath, gameId] = process.argv.slice(2);
if (!gamesPath || !linesPath) { console.error('usage: node src/spike.js <games.csv> <lines.csv> [game id]'); process.exit(1); }
const ex = loadExport(gamesPath, linesPath);
const problems = checkExport(ex);
console.log(`${ex.games.length} games, ${ex.lines.length} player lines, ${problems.length} problems`);
for (const p of problems.slice(0, 20)) console.log('  ! ' + p);

const g = gameId ? ex.games.find(x => x.id === gameId) : ex.games.at(-1);
if (g) {
  const ot = g.overtimes ? ` (${g.overtimes > 1 ? g.overtimes : ''}OT)` : '';
  console.log(`\n${g.away.name} ${g.away.pts} @ ${g.home.name} ${g.home.pts}${ot}  ${g.date} ${g.tipoff}  ${g.stage}  att ${g.attendance}${g.nationalTv ? '  national TV' : ''}`);
  for (const s of [g.away, g.home]) console.log(`  ${s.abbr.padEnd(4)} ${s.quarters.map(q => String(q).padStart(3)).join(' ')}${s.ot ? ' ' + String(s.ot).padStart(3) : ''}  ${s.pts}`);
  for (const s of [g.away, g.home]) {
    console.log(`\n  ${s.name}\n  ${'Player'.padEnd(24)} MIN PTS REB AST STL BLK TO   FG     3P     FT    +/-`);
    for (const l of ex.lines.filter(l => l.game === g.id && l.team === s.abbr))
      console.log(`  ${(l.player + (l.starter ? '*' : '')).padEnd(24)} ${[l.min, l.pts, l.reb, l.ast, l.stl, l.blk, l.tov].map(v => String(v).padStart(3)).join(' ')}  ${`${l.fgm}-${l.fga}`.padEnd(6)} ${`${l.tpm}-${l.tpa}`.padEnd(6)} ${`${l.ftm}-${l.fta}`.padEnd(6)} ${String(l.pm).padStart(3)}`);
  }
}
for (const [conf, list] of Object.entries(standings(ex.games, a => CONFERENCE[a] ?? 'Other'))) {
  console.log(`\n${conf}\n  ${'Team'.padEnd(26)}  W  L   PCT   GB  HOME  ROAD  STRK  L10`);
  list.forEach((x, i) => console.log(`  ${String(i + 1).padStart(2)}. ${x.name.padEnd(22)} ${String(x.w).padStart(2)} ${String(x.l).padStart(2)}  ${x.pct.toFixed(3).replace(/^0/, '')}  ${x.gb ? x.gb.toFixed(1) : '  -'}  ${x.hw}-${x.hl}   ${x.aw}-${x.al}   ${x.streak.padEnd(4)}  ${x.last10}`));
}
