// Turns archive rows into the plain-text FACTS block a desk reads - PressBox's
// gen/boxfacts.js pattern (CFB), rebuilt for our schema (src/archive.js). Plain
// human-readable lines, not JSON: the model reads prose more reliably than a
// data structure, and every number here is exactly what src/gen/verify.js later
// checks generated prose against, so the wording here doesn't matter - only
// that every number is real.
import { standings, CONFERENCE } from '../ingest/sigil.js';

const ord = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] ?? (['th', 'st', 'nd', 'rd'][n % 100] ?? 'th')}`;

/** "CHA 118, ATL 113 (OT)" / "CHA 118, ATL 113 (2OT)" / "CHA 118, ATL 113" plus quarter line. */
export function scoreLine(g) {
  const ot = g.overtimes > 1 ? ` (${g.overtimes}OT)` : g.overtimes === 1 ? ' (OT)' : '';
  const aq = JSON.parse(g.away_quarters ?? '[]'), hq = JSON.parse(g.home_quarters ?? '[]');
  const quarters = aq.length
    ? `Quarter-by-quarter: ${g.away} ${aq.join('-')}; ${g.home} ${hq.join('-')}.`
    : '';
  return `Final: ${g.away} ${g.away_pts}, ${g.home} ${g.home_pts}${ot} (${weekday(g.date)} ${g.date}, ${g.away_name} at ${g.home_name}, ${g.stage}).${quarters ? ' ' + quarters : ''}`;
}

// The day of the week, so a writer never guesses "Thursday night" (edition 1 did).
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const weekday = (date) => DAYS[new Date(`${date}T12:00:00Z`).getUTCDay()] ?? '';

/** One player's full line: minutes, points, boards, assists, steals, blocks, turnovers, splits. */
export function statLine(l) {
  const splits = [];
  if (l.fga) splits.push(`${l.fgm}-of-${l.fga} FG`);
  if (l.tpa) splits.push(`${l.tpm}-of-${l.tpa} 3P`);
  if (l.fta) splits.push(`${l.ftm}-of-${l.fta} FT`);
  const parts = [`${l.min} min`, `${l.pts} pts`, splits.length ? `(${splits.join(', ')})` : null, `${l.reb} reb`, `${l.ast} ast`];
  if (l.stl) parts.push(`${l.stl} stl`);
  if (l.blk) parts.push(`${l.blk} blk`);
  if (l.tov) parts.push(`${l.tov} tov`);
  if (l.orb || l.drb) parts.push(`(${l.orb} off / ${l.drb} def reb)`);
  parts.push(`plus-minus ${l.pm > 0 ? '+' : ''}${l.pm}`);
  const tens = ['pts', 'reb', 'ast', 'stl', 'blk'].filter((k) => l[k] >= 10).length;
  const td = tens >= 3 ? ` — a triple-double (${tens} categories at 10+).` : '';
  return `${l.name} (${l.team}${l.starter ? ', starter' : ''}): ${parts.filter(Boolean).join(', ')}.${td}`;
}

/** Every logged player on one side, starters first, bench capped at `depth` (0 = no cap). */
export function sideLines(lines, team, { depth = 0 } = {}) {
  const side = lines.filter((l) => l.team === team).sort((a, b) => (b.starter - a.starter) || b.min - a.min);
  const starters = side.filter((l) => l.starter);
  const bench = side.filter((l) => !l.starter);
  const shown = depth > 0 ? [...starters, ...bench.slice(0, depth)] : side;
  return shown.map(statLine).join('\n');
}

/** A team's game-level totals, read out of the stored team_stats JSON. */
export function teamStatsLine(g, side) {
  const stats = JSON.parse(g.team_stats ?? '{}');
  const prefix = side === 'away' ? 'Away' : 'Home';
  const abbr = side === 'away' ? g.away : g.home;
  const entries = Object.entries(stats).filter(([k]) => k.startsWith(prefix + ' ')).map(([k, v]) => `${k.slice(prefix.length + 1)}: ${v}`);
  return entries.length ? `${abbr} team stats — ${entries.join(', ')}.` : '';
}

/** One game's whole FACTS block: the score, both teams' stat lines, and the box score. */
// seasonGames (archive.seasonGames): adds each team's record and streak right
// after this game, so a story about an earlier game never borrows the streak
// the team has at the end of the edition (edition 1 did).
export function gameFacts(g, lines, { depth = 0, seasonGames = null } = {}) {
  const parts = [scoreLine(g)];
  if (seasonGames) parts.push(`Records right after this game: ${teamRecordLine(seasonGames, g.away, g.date)} ${teamRecordLine(seasonGames, g.home, g.date)}`);
  for (const side of ['away', 'home']) {
    const t = teamStatsLine(g, side);
    if (t) parts.push(t);
  }
  for (const [abbr, name] of [[g.away, g.away_name], [g.home, g.home_name]]) {
    parts.push(`${name} (${abbr}) box score:`);
    parts.push(sideLines(lines, abbr, { depth }));
  }
  return parts.join('\n');
}

/** Standings as of a date, text form, both conferences: rank, record, streak, GB. */
export function standingsLines(games, asOf) {
  const scoped = asOf ? games.filter((g) => g.date <= asOf) : games;
  const table = standings(scoped, (abbr) => CONFERENCE[abbr] ?? 'League');
  const lines = [];
  for (const conf of ['East', 'West']) {
    if (!table[conf]) continue;
    lines.push(`${conf} standings as of ${asOf ?? 'the latest game'}:`);
    table[conf].forEach((t, i) => lines.push(`  ${ord(i + 1)}. ${t.name} (${t.abbr}) ${t.w}-${t.l}, streak ${t.streak}, GB ${t.gb.toFixed(1)}, last 10: ${t.last10}, home ${t.hw}-${t.hl}, road ${t.aw}-${t.al}.`));
  }
  return lines.join('\n');
}

/** One team's row out of the standings (text), for a short "record" fact. */
export function teamRecordLine(games, team, asOf) {
  const scoped = asOf ? games.filter((g) => g.date <= asOf) : games;
  const table = standings(scoped, (abbr) => CONFERENCE[abbr] ?? 'League');
  for (const list of Object.values(table)) {
    const row = list.find((t) => t.abbr === team);
    if (row) return `${row.name} (${row.abbr}): ${row.w}-${row.l}, streak ${row.streak}, GB ${row.gb.toFixed(1)}, last 10: ${row.last10}.`;
  }
  return `${team}: no games recorded through ${asOf ?? 'now'}.`;
}

/** A team's next n scheduled games, schedule-only (date, opponent, home/away, national
 *  TV, tentative) - grounds "next up" mentions in the notebook/column in a real game
 *  instead of an invented one. Never a result: the schedule has none. */
export function upcomingLines(team, rows) {
  if (!rows.length) return `NEXT UP (schedule only, never a result)\nNo scheduled games found for ${team}.`;
  const lines = [`NEXT UP (schedule only, never a result) - ${team}'s next ${rows.length} scheduled game(s):`];
  for (const r of rows) {
    const home = r.home === team;
    const opp = home ? r.away_name : r.home_name;
    const tv = JSON.parse(r.national_tv ?? '[]');
    lines.push(`  ${r.date}: ${home ? 'vs' : 'at'} ${opp}${tv.length ? ` (${tv.join('/')})` : ''}${r.tentative ? ' - tentative' : ''}.`);
  }
  return lines.join('\n');
}

/** The league-wide slate (any team) for a set of dates - for The Ten-Day's locks,
 *  which must pick against real upcoming games, never invented matchups. */
export function slateLines(rows) {
  if (!rows.length) return 'NEXT STRETCH\'S LEAGUE SLATE (schedule only, never a result)\nNo scheduled games found.';
  const lines = ['NEXT STRETCH\'S LEAGUE SLATE (schedule only, never a result):'];
  const byDate = Map.groupBy(rows, (r) => r.date);
  for (const [date, games] of byDate) {
    lines.push(`  ${date}:`);
    for (const g of games) {
      const tv = g.nationalTv ?? [];
      lines.push(`    ${g.awayName} at ${g.homeName}${tv.length ? ` (${tv.join('/')})` : ''}${g.tentative ? ' - tentative' : ''}.`);
    }
  }
  return lines.join('\n');
}

/** Who's eligible for the Rookie Ladder: players.draft_year matching this season's
 *  draft class who've actually logged a game by asOf - so the desk knows the field
 *  without having to infer it from LEAGUE FACTS' box scores itself. */
export function rookiesLine(archive, season, asOf) {
  const [draftYear] = String(season).split('-').map(Number);
  if (!Number.isFinite(draftYear)) return 'No rookie class on record for this season.';
  const gameIds = archive.seasonGames(season).filter((g) => !asOf || g.date <= asOf).map((g) => g.id);
  if (!gameIds.length) return `No rookies (draft class ${draftYear}) have logged a game yet this season.`;
  const played = new Set(archive.all(`SELECT DISTINCT name FROM player_game_lines WHERE game_id IN (${gameIds.map(() => '?').join(',')})`, gameIds).map((r) => r.name));
  const rows = archive.all('SELECT name, team FROM players WHERE draft_year = ?', [draftYear]).filter((r) => played.has(r.name));
  if (!rows.length) return `No rookies (draft class ${draftYear}) have logged a game yet this season.`;
  return `Rookies eligible for the Rookie Ladder (draft class ${draftYear}, by games actually played): ${rows.map((r) => `${r.name} (${r.team})`).join(', ')}.`;
}
