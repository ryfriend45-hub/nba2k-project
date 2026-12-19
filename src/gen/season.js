// The season in review, the paper's own awards and the team's awards banquet
// (PressBox's seasonReport / pbAwards / team awards, web/index.html Season tab).
// Pure arithmetic over the archive: the desks write from what this returns and
// never see a number it doesn't hold.

const REGULAR = (g) => !g.stage || /regular/i.test(g.stage);
const nextSeasonOf = (season) => { const y = Number(String(season).slice(0, 4)); return `${y + 1}-${String(y + 2).slice(2)}`; };
export { nextSeasonOf };

// The paper's twelve voters: the whole cast (lore's cast ids where it has them).
export const PANEL = [
  { id: 'beat', name: 'Priya Sandoval', lens: 'the Hornets beat: who mattered night to night' },
  { id: 'notebook', name: 'Theo Whitfield', lens: 'the details: minutes, roles, the little numbers' },
  { id: 'column', name: 'Dorian Fairbanks', lens: 'the big picture: who defined the season' },
  { id: 'nadia', name: 'Nadia Brightwater', lens: 'the host: the stars and the moments' },
  { id: 'dana', name: 'Dana Whitlock', lens: 'the analytics: efficiency over volume' },
  { id: 'rodney', name: 'Rodney Albrecht', lens: 'the old-school ex-player: toughness, defense, winning' },
  { id: 'simone', name: 'Simone Batiste', lens: 'the skeptic: who did it against good teams' },
  { id: 'gil', name: 'Gil Ferraro', lens: 'the late-night host: what fans will remember' },
  { id: 'tmab', name: 'Terrance "T-Mab" Mabry', lens: 'the hype man: highlights and swagger' },
  { id: 'benny', name: 'Benny Okonkwo', lens: 'the scout: two-way play and fit' },
  { id: 'lukas', name: 'Lukas Sorensen', lens: 'the international eye: skill and craft' },
  { id: 'jace', name: 'Jace Rudd', lens: 'the gambler: who moved the needle on winning' },
];

export const TEAM_AWARDS = [
  { id: 'mvp', label: 'Team MVP' },
  { id: 'defense', label: 'Defensive Player of the Year' },
  { id: 'sixth', label: 'Sixth Man of the Year' },
  { id: 'improved', label: 'Most Improved' },
  { id: 'hustle', label: 'Hustle Award' },
];

const avg = (rows, k) => (rows.length ? Math.round((rows.reduce((s, r) => s + (r[k] ?? 0), 0) / rows.length) * 10) / 10 : 0);
const pct = (m, a) => (a ? Math.round((m / a) * 1000) / 10 : null);
const statLine = (p) => `${p.pts} pts, ${p.reb} reb, ${p.ast} ast${p.stl >= 1 ? `, ${p.stl} stl` : ''}${p.blk >= 1 ? `, ${p.blk} blk` : ''}${p.fgPct != null ? `, ${p.fgPct}% FG` : ''} in ${p.gp} games`;

// Every player's per-game line for the season (regular season only).
export function seasonLines(archive, season, games) {
  const ids = games.map((g) => g.id);
  if (!ids.length) return [];
  const rows = archive.all(`SELECT * FROM player_game_lines WHERE game_id IN (${ids.map(() => '?').join(',')})`, ids);
  const by = new Map();
  for (const r of rows) {
    if (!(r.min > 0)) continue;
    const k = `${r.player_id}|${r.team}`;
    if (!by.has(k)) by.set(k, { id: r.player_id, name: r.name, team: r.team, rows: [] });
    by.get(k).rows.push(r);
  }
  return [...by.values()].map((p) => {
    const R = p.rows, sum = (k) => R.reduce((s, r) => s + (r[k] ?? 0), 0);
    return { id: p.id, name: p.name, team: p.team, gp: R.length, starts: R.filter((r) => r.starter).length,
      min: avg(R, 'min'), pts: avg(R, 'pts'), reb: avg(R, 'reb'), ast: avg(R, 'ast'), stl: avg(R, 'stl'), blk: avg(R, 'blk'), tov: avg(R, 'tov'), tpm: avg(R, 'tpm'), pm: avg(R, 'pm'),
      fgPct: pct(sum('fgm'), sum('fga')), tpPct: pct(sum('tpm'), sum('tpa')), ftPct: pct(sum('ftm'), sum('fta')),
      best: R.slice().sort((a, b) => b.pts - a.pts)[0] };
  });
}

function teamGames(games, team) {
  return games.filter((g) => g.home.abbr === team || g.away.abbr === team).map((g) => {
    const home = g.home.abbr === team, us = home ? g.home : g.away, them = home ? g.away : g.home;
    return { id: g.id, date: g.date, stage: g.stage, site: home ? 'home' : 'away', opponent: them.abbr, opponentName: them.name, us: us.pts, them: them.pts, won: us.pts > them.pts, ot: g.overtimes ?? 0 };
  });
}

const streaks = (list) => {
  let best = { w: 0, l: 0 }, run = 0, kind = null;
  for (const g of list) { const k = g.won ? 'w' : 'l'; run = k === kind ? run + 1 : 1; kind = k; best[k] = Math.max(best[k], run); }
  return { longestWin: best.w, longestLoss: best.l, current: kind ? `${kind.toUpperCase()}${run}` : null };
};

export function seasonList(archive, team) {
  const a = archive.all('SELECT DISTINCT season FROM games').map((r) => r.season);
  const b = archive.all('SELECT DISTINCT season FROM team_seasons WHERE team = ?', [team]).map((r) => r.season);
  return [...new Set([...a, ...b])].filter(Boolean).sort().reverse();
}

// The season's report (PressBox's seasonReport): record, splits, results,
// leaders, the game's awards, the paper's finalists and the team award candidates.
export function seasonReport(archive, season, team, { focus = 'Ryan Friend', positions = new Map(), conference = () => 'League', awards = null, storylines = [], cast = [], ryanWords = [], rookieYear = null } = {}) {
  const all = archive.seasonGames(season);
  const regular = all.filter(REGULAR);
  const mine = teamGames(regular, team), post = teamGames(all.filter((g) => !REGULAR(g)), team);
  const hist = archive.one('SELECT * FROM team_seasons WHERE season = ? AND team = ?', [season, team]);
  const scheduled = archive.all('SELECT date FROM schedule WHERE season = ? AND (home = ? OR away = ?)', [season, team, team]).length;
  const played = mine.length;
  const remaining = played ? Math.max(0, (scheduled || 82) - played) : 0;
  const champ = archive.one('SELECT * FROM champions WHERE season = ?', [season]);
  const complete = !!champ || (played > 0 && remaining === 0) || (!played && !!hist);
  const w = played ? mine.filter((g) => g.won).length : hist?.w ?? 0, l = played ? played - w : hist?.l ?? 0;
  const split = (site) => { const x = mine.filter((g) => g.site === site); return x.length ? { w: x.filter((g) => g.won).length, l: x.filter((g) => !g.won).length } : hist ? { w: hist[site === 'home' ? 'hw' : 'aw'], l: hist[site === 'home' ? 'hl' : 'al'] } : null; };

  // Conference standing, from every regular-season game.
  const table = new Map();
  for (const g of regular) for (const [s, o] of [[g.home, g.away], [g.away, g.home]]) {
    const t = table.get(s.abbr) ?? { team: s.abbr, name: s.name, w: 0, l: 0 };
    s.pts > o.pts ? t.w++ : t.l++;
    table.set(s.abbr, t);
  }
  const conf = conference(team);
  const confTable = [...table.values()].filter((t) => conference(t.team) === conf).sort((a, b) => b.w / (b.w + b.l || 1) - a.w / (a.w + a.l || 1) || b.w - a.w);
  const confRank = confTable.findIndex((t) => t.team === team) + 1 || null;

  const lines = seasonLines(archive, season, regular);
  const winPct = new Map([...table.values()].map((t) => [t.team, t.w / (t.w + t.l || 1)]));
  const teamGp = new Map([...table.values()].map((t) => [t.team, t.w + t.l]));
  const enough = (p, share = 0.5) => p.gp >= Math.max(1, Math.floor((teamGp.get(p.team) ?? 0) * share));
  const ours = lines.filter((p) => p.team === team);
  const pos = (n) => positions.get(n) ?? null;
  const lead = (label, k, fmt) => { const p = ours.filter((x) => enough(x, 0.4)).sort((a, b) => b[k] - a[k])[0]; return p ? { label, name: p.name, position: pos(p.name), line: fmt(p) } : null; };
  const leaders = [
    lead('Points', 'pts', (p) => `${p.pts} a game, ${p.fgPct ?? '-'}% from the field`),
    lead('Rebounds', 'reb', (p) => `${p.reb} a game`),
    lead('Assists', 'ast', (p) => `${p.ast} a game, ${p.tov} turnovers`),
    lead('Steals', 'stl', (p) => `${p.stl} a game`),
    lead('Blocks', 'blk', (p) => `${p.blk} a game`),
    lead('3-pointers', 'tpm', (p) => `${p.tpm} a game at ${p.tpPct ?? '-'}%`),
    lead('Plus-minus', 'pm', (p) => `${p.pm > 0 ? '+' : ''}${p.pm} a game`),
  ].filter(Boolean);
  const focusLine = ours.find((p) => p.name === focus) ?? null;

  // The paper's own awards: finalists from the season's numbers and the team's record.
  const fin = (p) => ({ name: p.name, team: p.team, position: pos(p.name), stats: statLine(p), record: (() => { const t = table.get(p.team); return t ? `${t.w}-${t.l}` : null; })() });
  const pick = (list, score, n) => list.slice().sort((a, b) => score(b) - score(a)).slice(0, n).map(fin);
  const qualified = lines.filter((p) => enough(p, 0.6));
  const mvpScore = (p) => (p.pts + p.reb * 1.2 + p.ast * 1.5 + (p.stl + p.blk) * 2 - p.tov) * (0.6 + (winPct.get(p.team) ?? 0.5));
  const rookies = rookieYear ? new Set(archive.all('SELECT player_id FROM players WHERE draft_year = ?', [rookieYear]).map((r) => r.player_id)) : new Set();
  const finalists = qualified.length ? { awards: [
    { id: 'mvp', label: 'The Box Score MVP', finalists: pick(qualified, mvpScore, 5) },
    { id: 'roy', label: 'Rookie of the Year', finalists: pick(qualified.filter((p) => rookies.has(p.id) || p.name === focus), mvpScore, 3) },
    { id: 'dpoy', label: 'Defensive Player of the Year', finalists: pick(qualified, (p) => p.stl * 3 + p.blk * 3 + p.reb * 0.4 + (winPct.get(p.team) ?? 0.5) * 3, 3) },
    { id: 'sixth', label: 'Sixth Man of the Year', finalists: pick(qualified.filter((p) => p.starts < p.gp / 2), (p) => p.pts + p.reb * 0.5 + p.ast * 0.7, 3) },
  ].filter((a) => a.finalists.length) } : null;

  const candidates = ours.slice().sort((a, b) => b.min - a.min).map((p) => ({ name: p.name, position: pos(p.name), stats: statLine(p), starts: p.starts, gp: p.gp }));
  const margin = (g) => g.us - g.them;
  return {
    season, team, seasons: seasonList(archive, team), complete, remaining, played,
    record: { w, l }, home: split('home'), away: split('away'), conference: conf, confRank,
    points: played ? { us: avg(mine, 'us'), them: avg(mine, 'them') } : null,
    streaks: streaks(mine), bestWin: mine.filter((g) => g.won).sort((a, b) => margin(b) - margin(a))[0] ?? null, worstLoss: mine.filter((g) => !g.won).sort((a, b) => margin(a) - margin(b))[0] ?? null,
    overtime: { w: mine.filter((g) => g.ot && g.won).length, l: mine.filter((g) => g.ot && !g.won).length },
    close: { w: mine.filter((g) => Math.abs(margin(g)) <= 5 && g.won).length, l: mine.filter((g) => Math.abs(margin(g)) <= 5 && !g.won).length },
    games: [...mine, ...post], postseason: post, champion: champ ? { winner: champ.champion, loser: champ.runner_up, series: champ.series, finalsMvp: champ.finals_mvp } : null,
    leaders, focus, focusLine, awards: awards ?? { national: [], teams: [] },
    pbAwards: { finalists, teamAwards: TEAM_AWARDS, candidates },
    storylines: storylines.map((x) => ({ id: x.id, title: x.title, status: x.status, summary: x.summary })),
    cast, ryanWords,
  };
}

// What the desks read (the review, the vote, the banquet, next season).
export function seasonFacts(r) {
  const rec = (x) => (x ? `${x.w}-${x.l}` : '-');
  const out = [`THE ${r.season} SEASON (${r.complete ? 'complete' : `in progress, ${r.remaining} regular-season games left`})`,
    `${r.team}: ${rec(r.record)}${r.confRank ? `, ${r.confRank}${['th', 'st', 'nd', 'rd'][r.confRank % 10 > 3 || [11, 12, 13].includes(r.confRank % 100) ? 0 : r.confRank % 10]} in the ${r.conference}` : ''}. Home ${rec(r.home)}, road ${rec(r.away)}.${r.points ? ` ${r.points.us} points a game, ${r.points.them} allowed.` : ''}`,
    `Longest winning streak ${r.streaks.longestWin}, longest losing streak ${r.streaks.longestLoss}; games within 5 points ${rec(r.close)}; overtime ${rec(r.overtime)}.`];
  if (r.bestWin) out.push(`Biggest win: ${r.bestWin.us}-${r.bestWin.them} ${r.bestWin.site === 'home' ? 'vs' : 'at'} ${r.bestWin.opponentName} (${r.bestWin.date}).`);
  if (r.worstLoss) out.push(`Worst loss: ${r.worstLoss.us}-${r.worstLoss.them} ${r.worstLoss.site === 'home' ? 'vs' : 'at'} ${r.worstLoss.opponentName} (${r.worstLoss.date}).`);
  if (r.games.length) out.push('RESULTS', ...r.games.map((g) => `  ${g.date}${g.stage && !REGULAR(g) ? ` (${g.stage})` : ''}: ${g.won ? 'W' : 'L'} ${g.us}-${g.them} ${g.site === 'home' ? 'vs' : 'at'} ${g.opponentName}${g.ot ? ` (${g.ot > 1 ? `${g.ot}OT` : 'OT'})` : ''}`));
  if (r.leaders.length) out.push('TEAM LEADERS', ...r.leaders.map((x) => `  ${x.label}: ${x.name}${x.position ? ` (${x.position})` : ''}, ${x.line}`));
  if (r.focusLine) out.push(`${r.focus.toUpperCase()}: ${statLine(r.focusLine)}; best night ${r.focusLine.best.pts} points against ${r.focusLine.best.opp}.`);
  if (r.pbAwards.candidates.length) out.push('THE ROSTER (per game)', ...r.pbAwards.candidates.map((c) => `  ${c.name}${c.position ? ` (${c.position})` : ''}: ${c.stats}, ${c.starts} starts`));
  if (r.champion) out.push(`CHAMPION: ${r.champion.winner} over ${r.champion.loser}${r.champion.series ? ` (${r.champion.series})` : ''}${r.champion.finalsMvp ? `; Finals MVP ${r.champion.finalsMvp}` : ''}.`);
  if (r.awards.national?.length) out.push("THE GAME'S AWARDS", ...r.awards.national.map((a) => `  ${a.label}: ${a.name} (${a.team})`));
  if (r.storylines.length) out.push('THE STORYLINES', ...r.storylines.map((x) => `  "${x.title}" (${x.status}): ${x.summary ?? ''}`));
  if (r.cast.length) out.push(`THE CAST'S RECEIPTS: ${r.cast.map((c) => `${c.name} ${c.right}-${c.wrong}${c.open ? ` (${c.open} open)` : ''}`).join('; ')}`);
  if (r.ryanWords.length) out.push("RYAN FRIEND'S OWN WORDS (quote only these, word for word)", ...r.ryanWords.map((w) => `  Asked "${w.question}": "${w.answer}"`));
  return out.join('\n');
}

export function finalistsFacts(f) {
  return `THE BOX SCORE'S AWARDS (the finalists, numbered)\n${f.awards.map((a) => `[${a.id}] ${a.label}\n${a.finalists.map((x, i) => `  ${i + 1}. ${x.name} (${x.position ?? '-'}, ${x.team}${x.record ? `, ${x.record}` : ''}): ${x.stats}`).join('\n')}`).join('\n')}\n\nTHE PANEL (voter id: who, and the lens)\n${PANEL.map((p) => `  ${p.id}: ${p.name}, ${p.lens}`).join('\n')}`;
}

// Tally the panel's first-place picks into winners (ties go to the earlier finalist).
export function tallyVote(finalists, out) {
  return {
    intro: out?.intro ?? '',
    results: finalists.awards.map((a) => {
      const got = (out?.awards ?? []).find((x) => x.award === a.id);
      const votes = new Map();
      for (const p of got?.picks ?? []) if (PANEL.some((v) => v.id === p.voter) && p.choice >= 1 && p.choice <= a.finalists.length) votes.set(p.voter, p.choice);
      const count = (n) => [...votes.values()].filter((c) => c === n).length;
      const list = a.finalists.map((f, i) => ({ ...f, n: i + 1, votes: count(i + 1) }));
      const winner = list.slice().sort((x, y) => y.votes - x.votes || x.n - y.n)[0]?.n ?? null;
      return { id: a.id, label: a.label, finalists: list, winner, presentation: got?.presentation ?? '', voice: got?.voice ?? null };
    }),
  };
}

// Carried and next-season storylines, in the storylines' own shape.
export function carriedStory(c, { id, season, from }) {
  return { id, status: 'open', heat: 1, title: c.title, summary: c.why ?? c.summary ?? '', next: c.watch ?? null, teams: c.teams ?? [], players: c.players ?? [], openedIn: season, carriedFrom: from, fromNextSeason: id.startsWith('next-'), history: [] };
}

// The league around them, for next season's storylines: each conference's table
// and the best individual seasons.
export function leagueFacts(archive, season, conference) {
  const table = new Map();
  for (const g of archive.seasonGames(season).filter(REGULAR)) for (const [a, b] of [[g.home, g.away], [g.away, g.home]]) {
    const t = table.get(a.abbr) ?? { team: a.abbr, name: a.name, w: 0, l: 0 };
    a.pts > b.pts ? t.w++ : t.l++;
    table.set(a.abbr, t);
  }
  const confs = [...new Set([...table.keys()].map(conference))];
  const out = ['THE LEAGUE'];
  for (const c of confs) out.push(`  ${c}: ${[...table.values()].filter((t) => conference(t.team) === c).sort((a, b) => b.w / (b.w + b.l || 1) - a.w / (a.w + a.l || 1)).map((t, i) => `${i + 1}. ${t.team} ${t.w}-${t.l}`).join(', ')}`);
  const lines = seasonLines(archive, season, archive.seasonGames(season).filter(REGULAR)).filter((p) => p.gp >= 3).sort((a, b) => b.pts - a.pts).slice(0, 12);
  if (lines.length) out.push('  The top scorers: ' + lines.map((p) => `${p.name} (${p.team}) ${p.pts}`).join('; '));
  return out.join('\n');
}
