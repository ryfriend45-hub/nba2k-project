// The Scores tab and the game popup - PressBox's RENDER.scores() and
// gameCard() (web/index.html) - for every league game in the edition's date
// range: the final, quarter by quarter, the save's team stats and the full box
// score. Pure lookups over the archive, no model call.

const STAT_KEYS = ['min', 'pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'orb', 'drb', 'pf', 'pm'];

// The save's team stats come as {"Away Bench points": "14", ...}; split them by side.
function teamStats(json) {
  let raw = {};
  try { raw = JSON.parse(json ?? '{}') ?? {}; } catch { /* none */ }
  const out = { away: {}, home: {} };
  for (const [k, v] of Object.entries(raw)) {
    const m = /^(Away|Home) (.+)$/.exec(k);
    if (m) out[m[1].toLowerCase()][m[2]] = v;
  }
  return out;
}

// from: the last date the previous edition covered (exclusive); through: asOf.
export function scoreboard(archive, season, { from = null, through, team }) {
  const games = archive.all(`SELECT * FROM games WHERE season = ? AND date > COALESCE(?, '') AND date <= ? ORDER BY date, game_id`, [season, from, through]);
  if (!games.length) return null;
  const ids = games.map((g) => g.game_id);
  const lines = archive.all(`SELECT * FROM player_game_lines WHERE game_id IN (${ids.map(() => '?').join(',')})`, ids);
  const side = (g, sd, stats) => {
    const quarters = JSON.parse(g[`${sd}_quarters`] ?? '[]');
    if (g[`${sd}_ot`]) quarters.push(g[`${sd}_ot`]);
    return { abbr: g[sd], name: g[`${sd}_name`], pts: g[`${sd}_pts`], quarters, stats: stats[sd] };
  };
  return {
    from: games[0].date,
    through: games.at(-1).date,
    games: games.map((g) => {
      const stats = teamStats(g.team_stats);
      return {
        id: g.game_id, date: g.date, tipoff: g.tipoff ?? null, stage: g.stage ?? null, nbaCup: g.nba_cup ?? null,
        attendance: g.attendance ?? null, nationalTv: !!g.national_tv, overtimes: g.overtimes ?? 0,
        mine: g.away === team || g.home === team,
        away: side(g, 'away', stats), home: side(g, 'home', stats),
        players: lines.filter((l) => l.game_id === g.game_id)
          .map((l) => ({ name: l.name, team: l.team, starter: !!l.starter, ...Object.fromEntries(STAT_KEYS.map((k) => [k, l[k] ?? 0])) })),
      };
    }),
  };
}
