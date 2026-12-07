// Ryan Friend's own tracker: line, season averages, minutes, role, milestones
// (HANDOFF.md section 1, "Owner's player" row). Computed straight from the
// archive's own numbers - no model call, no fact gate, because there's no
// prose here to fact-check, only arithmetic over real rows.
export function playerTracker(archive, season, name, asOf) {
  const games = archive.seasonGames(season).filter((g) => !asOf || g.date <= asOf);
  const dateOf = new Map(games.map((g) => [g.id, g.date]));
  const gameIds = new Set(dateOf.keys());
  const lines = archive.all('SELECT * FROM player_game_lines WHERE name = ?', [name])
    .filter((l) => gameIds.has(l.game_id))
    .sort((a, b) => (dateOf.get(a.game_id) ?? '').localeCompare(dateOf.get(b.game_id) ?? ''));
  if (!lines.length) return null;

  const sum = (k) => lines.reduce((t, l) => t + (l[k] ?? 0), 0);
  const avg = (k) => Math.round((sum(k) / lines.length) * 10) / 10;
  const starts = lines.filter((l) => l.starter).length;
  const role = starts === lines.length ? 'starter' : starts === 0 ? 'bench' : `starter in ${starts} of ${lines.length}`;

  const tripleDoubles = lines.filter((l) => ['pts', 'reb', 'ast', 'stl', 'blk'].filter((k) => (l[k] ?? 0) >= 10).length >= 3).length;
  const high = (k) => lines.reduce((best, l) => ((l[k] ?? -Infinity) > (best?.[k] ?? -Infinity) ? l : best), null);
  const milestones = [];
  if (tripleDoubles) milestones.push(`${tripleDoubles} triple-double${tripleDoubles > 1 ? 's' : ''} this season.`);
  for (const [k, label] of [['pts', 'points'], ['reb', 'rebounds'], ['ast', 'assists']]) {
    const h = high(k);
    if (h?.[k] != null) milestones.push(`Season-high ${h[k]} ${label}, ${dateOf.get(h.game_id)} vs. ${h.opp}.`);
  }

  const latest = lines.at(-1);
  const latestParts = [`${latest.min} min`, `${latest.pts} pts`, `${latest.reb} reb`, `${latest.ast} ast`];
  if (latest.stl != null) latestParts.push(`${latest.stl} stl`);
  if (latest.blk != null) latestParts.push(`${latest.blk} blk`);
  if (latest.tov != null) latestParts.push(`${latest.tov} tov`);

  return {
    name, team: latest.team, gamesPlayed: lines.length, role,
    averages: { min: avg('min'), pts: avg('pts'), reb: avg('reb'), ast: avg('ast'), stl: avg('stl'), blk: avg('blk'), tov: avg('tov') },
    latest: { date: dateOf.get(latest.game_id), opp: latest.opp, line: latestParts.join(', ') },
    milestones,
  };
}
