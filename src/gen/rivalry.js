// PressBox's rivalry pages (src/gen/rivalry.js rivalryReport and the
// archive's rivalryData), for the Hornets: every meeting in the archive with
// a rival, the series' splits and defining games, who has owned it, and the
// next meeting with what it means for the playoff picture. No model call.
// The rivals: the Hawks first (the lore's rival, seeds/hornets.lore.json),
// then the rest of the Southeast Division.
export const RIVALS = { CHA: ['ATL', 'MIA', 'ORL', 'WAS'] };
export const rivalsOf = (team) => RIVALS[team] ?? [];

const impact = (p) => (p.pts ?? 0) + 1.2 * (p.reb ?? 0) + 1.5 * (p.ast ?? 0) + 2 * ((p.stl ?? 0) + (p.blk ?? 0)) - (p.tov ?? 0);
const line = (p) => [`${p.pts ?? 0} pts`, p.reb ? `${p.reb} reb` : null, p.ast ? `${p.ast} ast` : null, p.stl >= 2 ? `${p.stl} stl` : null, p.blk >= 2 ? `${p.blk} blk` : null, p.fga ? `${p.fgm}-${p.fga} FG` : null].filter(Boolean).join(', ');

export function rivalryReport(archive, team, opp, { asOf = null, season = null } = {}) {
  const games = archive.all('SELECT * FROM games WHERE ((home = ? AND away = ?) OR (home = ? AND away = ?)) ORDER BY date', [team, opp, opp, team])
    .filter((g) => !asOf || g.season !== season || g.date <= asOf);
  const ids = games.map((g) => g.game_id);
  const lines = ids.length ? archive.all(`SELECT * FROM player_game_lines WHERE game_id IN (${ids.map(() => '?').join(',')})`, ids) : [];
  const meetings = games.map((g) => {
    const home = g.home === team;
    const us = home ? g.home_pts : g.away_pts, them = home ? g.away_pts : g.home_pts;
    const ls = lines.filter((l) => l.game_id === g.game_id);
    const best = (t) => ls.filter((p) => p.team === t).sort((a, b) => impact(b) - impact(a)).slice(0, 2).map((p) => ({ name: p.name, line: line(p) }));
    return { id: g.game_id, season: g.season, date: g.date, stage: g.nba_cup ? `NBA Cup · ${g.nba_cup}` : g.stage && !/regular/i.test(g.stage) ? g.stage : null,
      site: home ? 'home' : 'away', us, them, won: us > them, margin: us - them, overtimes: g.overtimes ?? 0, stars: { us: best(team), them: best(opp) } };
  });
  const rec = (list) => ({ w: list.filter((m) => m.won).length, l: list.filter((m) => !m.won).length });
  let streak = null;
  for (const m of [...meetings].reverse()) {
    if (!streak) streak = { won: m.won, n: 1 };
    else if (m.won === streak.won) streak.n++;
    else break;
  }
  let longest = 0, run = 0;
  for (const m of meetings) { run = m.won ? run + 1 : 0; longest = Math.max(longest, run); }
  const by = (f, list = meetings) => [...list].sort(f)[0] ?? null;
  // Who has owned the series: each player's totals across the meetings, both sides.
  const totals = new Map();
  for (const p of lines) {
    const k = `${p.team}|${p.player_id ?? p.name}`;
    const t = totals.get(k) ?? totals.set(k, { name: p.name, team: p.team, games: 0, pts: 0, reb: 0, ast: 0, score: 0 }).get(k);
    t.games++; t.pts += p.pts ?? 0; t.reb += p.reb ?? 0; t.ast += p.ast ?? 0; t.score += impact(p);
  }
  const owners = (t) => [...totals.values()].filter((x) => x.team === t).sort((a, b) => b.score - a.score).slice(0, 4)
    .map((x) => ({ name: x.name, games: x.games, ppg: Math.round((x.pts / x.games) * 10) / 10, rpg: Math.round((x.reb / x.games) * 10) / 10, apg: Math.round((x.ast / x.games) * 10) / 10 }));
  const nextRows = season ? archive.all('SELECT date, away, home, national_tv FROM schedule WHERE season = ? AND date > ? AND ((home = ? AND away = ?) OR (home = ? AND away = ?)) ORDER BY date', [season, asOf ?? '', team, opp, opp, team]) : [];
  const pts = meetings.reduce((a, m) => ({ us: a.us + m.us, them: a.them + m.them }), { us: 0, them: 0 });
  return {
    us: team, opponent: opp, meetings: meetings.slice().reverse(),
    record: rec(meetings), streak: streak ? `${streak.won ? 'W' : 'L'}${streak.n}` : '-',
    splits: { home: rec(meetings.filter((m) => m.site === 'home')), away: rec(meetings.filter((m) => m.site === 'away')),
      thisSeason: rec(meetings.filter((m) => m.season === season)), close: rec(meetings.filter((m) => Math.abs(m.margin) <= 5 || m.overtimes)) },
    points: pts, avgMargin: meetings.length ? Math.round(((pts.us - pts.them) / meetings.length) * 10) / 10 : 0,
    biggestWin: by((a, b) => b.margin - a.margin, meetings.filter((m) => m.won)), worstLoss: by((a, b) => a.margin - b.margin, meetings.filter((m) => !m.won)),
    closest: by((a, b) => Math.abs(a.margin) - Math.abs(b.margin)), longestWinStreak: longest,
    owners: { us: owners(team), them: owners(opp) },
    upcoming: nextRows.map((r) => ({ key: `${r.date}|${r.away}|${r.home}`, date: r.date, site: r.home === team ? 'home' : 'away', nationalTv: JSON.parse(r.national_tv ?? '[]') })),
  };
}
