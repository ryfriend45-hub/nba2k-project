// The League section's three featured teams each paper (PressBox's
// gen/featured.js pickFeatured). Picked by rule, from the archive, so the owner
// can see why: the headliner (the biggest game a top-10 team played), the
// shock (a top-10 team's worst loss), and a wild card on points. Pinned teams
// take a slot first when they played. A team that didn't play can't be featured.

const won = (g, t) => (g.home.abbr === t ? g.home.pts > g.away.pts : g.away.pts > g.home.pts);
const opp = (g, t) => (g.home.abbr === t ? g.away.abbr : g.home.abbr);
const score = (g) => `${Math.max(g.home.pts, g.away.pts)}-${Math.min(g.home.pts, g.away.pts)}`;

// board: [{ abbr, rank }] for all 30 (the Fairbanks 30, or by record). games:
// every league game in this paper's stretch. history: the last papers' picks.
export function pickFeatured({ team, board, prevBoard = null, games, history = [], pins = [], nextOpponent = () => null, streakOf = () => null }) {
  const rank = new Map(board.map((t) => [t.abbr, t.rank]));
  const top = board.filter((t) => t.abbr !== team).slice(0, 10);
  const gamesOf = (t) => games.filter((g) => g.home.abbr === t || g.away.abbr === t);
  const pool = top.filter((t) => gamesOf(t.abbr).length);
  if (!pool.length) return null;
  const recent = history.slice(-2).map((h) => new Set(h ?? []));
  const timesRecent = (t) => recent.filter((s) => s.has(t)).length;
  const picks = [];
  const take = (abbr, slot, why, points = null) => { if (abbr && !picks.some((p) => p.team === abbr) && picks.length < 3) picks.push({ team: abbr, slot, why, ...(points != null ? { points } : {}) }); };
  const one = (g, t) => `${won(g, t) ? 'beat' : 'lost to'} No. ${rank.get(opp(g, t)) ?? '?'} ${opp(g, t)} ${score(g)}${g.home.abbr === t ? '' : ' on the road'}`;
  const describe = (t) => { const gs = gamesOf(t), w = gs.filter((g) => won(g, t)).length; return `went ${w}-${gs.length - w} (${gs.map((g) => one(g, t)).join('; ')})`; };

  // Pinned teams that played.
  for (const p of pins) if (pool.some((t) => t.abbr === p)) take(p, 'pinned', `Pinned by you; ${describe(p)}`);

  // The headliner: the biggest game, by both teams' ranks.
  const big = pool.flatMap((t) => gamesOf(t.abbr).map((g) => ({ t, g, sum: t.rank + (rank.get(opp(g, t.abbr)) ?? 30) }))).sort((a, b) => a.sum - b.sum || a.t.rank - b.t.rank);
  const head = big.find((x) => !picks.some((p) => p.team === x.t.abbr));
  if (head) take(head.t.abbr, 'headliner', `The biggest game a top-10 team played: ${one(head.g, head.t.abbr)}; ${describe(head.t.abbr)}`);

  // The shock: the worst loss by a top-10 team (to the lowest-ranked opponent), or a two-loss stretch.
  const shocks = pool.flatMap((t) => gamesOf(t.abbr).filter((g) => !won(g, t.abbr)).map((g) => ({ t, g, s: (rank.get(opp(g, t.abbr)) ?? 30) - t.rank + (gamesOf(t.abbr).filter((x) => !won(x, t.abbr)).length - 1) * 5 })))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  const shock = shocks.find((x) => !picks.some((p) => p.team === x.t.abbr));
  if (shock) take(shock.t.abbr, 'shock', `Lost to No. ${rank.get(opp(shock.g, shock.t.abbr)) ?? '?'} ${opp(shock.g, shock.t.abbr)}: ${describe(shock.t.abbr)}`);

  // The wild card (and any slot left): points.
  const prevRank = new Map((prevBoard ?? []).map((t) => [t.abbr, t.rank]));
  const topNames = new Set(top.map((t) => t.abbr));
  const points = pool.filter((t) => !picks.some((p) => p.team === t.abbr)).map((t) => {
    const n = t.abbr, why = [];
    let pts = 0;
    const was = prevRank.get(n);
    const mv = was ? Math.abs(was - t.rank) : 0;
    if (mv >= 3) { pts += 3; why.push(`${was > t.rank ? 'up' : 'down'} ${mv} in the Fairbanks 30`); }
    else if (was && was > 10) { pts += 3; why.push('new in the top 10'); }
    const m = /^W(\d+)$/.exec(streakOf(n) ?? '');
    if (m && Number(m[1]) >= 4) { pts += 2; why.push(`${m[1]} straight wins`); }
    const gs = gamesOf(n);
    if (gs.length && gs.every((g) => won(g, n))) { pts += 2; why.push('unbeaten in the stretch'); }
    const no = nextOpponent(n);
    if (no && no === team) { pts += 3; why.push(`plays ${team} next`); }
    else if (no && topNames.has(no)) { pts += 2; why.push(`plays top-10 ${no} next`); }
    const r = timesRecent(n);
    if (r === 0) { pts += 2; why.push('not featured lately'); } else if (r === 2) pts -= 3;
    return { t, pts, why };
  }).sort((a, b) => b.pts - a.pts || a.t.rank - b.t.rank);
  for (const w of points) take(w.t.abbr, 'wildcard', `${describe(w.t.abbr)}${w.why.length ? `; ${w.why.join(', ')}` : ''}`, w.pts);
  return { teams: picks, rest: top.filter((t) => !picks.some((p) => p.team === t.abbr)).map((t) => t.abbr) };
}

// SPOTLIGHT TEAMS: each pick's games in the stretch, box-score leaders included.
export function featuredFacts(archive, pick, games, { rank = () => null, record = () => null, nextGame = () => null } = {}) {
  const ids = games.map((g) => g.id);
  const lines = ids.length ? archive.all(`SELECT * FROM player_game_lines WHERE game_id IN (${ids.map(() => '?').join(',')})`, ids) : [];
  const out = ['THIS PAPER\'S FEATURED TEAMS (in order) and SPOTLIGHT TEAMS'];
  pick.teams.forEach((p, i) => {
    const r = record(p.team);
    out.push(`${i + 1}. ${p.team} (${p.slot}): No. ${rank(p.team) ?? '?'} in the Fairbanks 30${r ? `, ${r}` : ''}. Why: ${p.why}`);
    for (const g of games.filter((x) => x.home.abbr === p.team || x.away.abbr === p.team)) {
      const home = g.home.abbr === p.team, us = home ? g.home : g.away, them = home ? g.away : g.home;
      const best = lines.filter((l) => l.game_id === g.id && l.team === p.team).sort((a, b) => b.pts - a.pts).slice(0, 3)
        .map((l) => `${l.name} ${l.pts} pts, ${l.reb} reb, ${l.ast} ast (${l.fgm}-${l.fga} FG)`);
      out.push(`   ${g.date}: ${us.pts > them.pts ? 'W' : 'L'} ${us.pts}-${them.pts} ${home ? 'vs' : 'at'} ${them.name}${g.overtimes ? ' (OT)' : ''}${best.length ? `. Led by ${best.join('; ')}` : ''}`);
    }
    const n = nextGame(p.team);
    if (n) out.push(`   Next: ${n}`);
  });
  return out.join('\n');
}
