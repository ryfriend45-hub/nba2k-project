// PressBox's playoff predictor (src/predict/bracket.js playoffPicture, and
// the api.predict what-if), rebuilt for the NBA: every remaining scheduled
// game is simulated many times, then the play-in and four best-of-seven
// rounds. Team strength is this season's point differential per game, pulled
// toward average while the sample is small (each sim also draws the team's
// true strength around it), plus home court. No model call: archive and
// schedule arithmetic only, the same seed every run so a picked result moves
// the odds by what it changes and not by chance.
import { CONFERENCE } from '../ingest/sigil.js';

export const PO = { sims: 4000, homeCourt: 2.5, sigma: 12.5, shrink: 8, spread: 4, path: 10 };

const normCdf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2); return x >= 0 ? (1 + y) / 2 : (1 - y) / 2; };
// mulberry32: a small seeded generator, so every run draws the same numbers.
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const gauss = (r) => { const u = Math.max(r(), 1e-12), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
export const gameKey = (g) => `${g.date}|${g.away}|${g.home}`;

// The inputs: records and ratings as of `asOf`, and the games still to play.
export function playoffInputs(archive, season, asOf) {
  const played = archive.seasonGames(season).filter((g) => !asOf || g.date <= asOf);
  const teams = {};
  const add = (abbr, name) => (teams[abbr] ??= { abbr, name, conference: CONFERENCE[abbr] ?? 'League', w: 0, l: 0, gp: 0, margin: 0, results: [] });
  for (const g of played) {
    const a = add(g.away.abbr, g.away.name), h = add(g.home.abbr, g.home.name);
    const hw = g.home.pts > g.away.pts;
    h.gp++; a.gp++; h.margin += g.home.pts - g.away.pts; a.margin += g.away.pts - g.home.pts;
    if (hw) { h.w++; a.l++; } else { a.w++; h.l++; }
    h.results.push({ date: g.date, w: hw }); a.results.push({ date: g.date, w: !hw });
  }
  const remaining = archive.all('SELECT date, away, home, away_name, home_name FROM schedule WHERE season = ? AND date > ? ORDER BY date, tipoff_utc', [season, asOf ?? ''])
    .map((r) => { add(r.away, r.away_name); add(r.home, r.home_name); return { key: gameKey(r), date: r.date, away: r.away, home: r.home }; });
  for (const t of Object.values(teams)) {
    t.rating = t.margin / (t.gp + PO.shrink);
    const last = t.results.slice().sort((x, y) => x.date.localeCompare(y.date));
    let n = 0; const k = last.at(-1)?.w;
    for (let i = last.length - 1; i >= 0 && last[i].w === k; i--) n++;
    t.streak = n ? `${k ? 'W' : 'L'}${n}` : null;
    delete t.results;
  }
  return { asOf, season, teams, remaining };
}

// One best-of-seven: the higher seed (better record) hosts games 1, 2, 5 and 7.
function series(hi, lo, str, r) {
  let a = 0, b = 0;
  for (let g = 0; a < 4 && b < 4; g++) {
    const home = [0, 1, 4, 6].includes(g) ? hi : lo, away = home === hi ? lo : hi;
    const p = normCdf((str[home] - str[away] + PO.homeCourt) / PO.sigma);
    const homeWins = r() < p;
    if ((homeWins ? home : away) === hi) a++; else b++;
  }
  return a === 4 ? hi : lo;
}
const one = (home, away, str, r) => (r() < normCdf((str[home] - str[away] + PO.homeCourt) / PO.sigma) ? home : away);

// forced: { [gameKey]: 'home' | 'away' } - results the owner picked.
// track: { team, keys } - more of that team's games to report win/lose odds for
// (the rivalry page's next meeting, past the path's first ten).
export function simulatePlayoffs(inputs, { forced = {}, sims = PO.sims, focus = null, track = null } = {}) {
  const abbrs = Object.keys(inputs.teams).sort();
  const T = inputs.teams;
  const confs = [...new Set(abbrs.map((a) => T[a].conference))].sort();
  const idx = new Map(abbrs.map((a, i) => [a, i]));
  const games = inputs.remaining.map((g) => ({ ...g, h: idx.get(g.home), a: idx.get(g.away), forced: forced[g.key] ?? null }));
  // The games the path panel shows: each team's next PO.path games.
  const pathOf = new Map(abbrs.map((a) => [a, games.map((g, i) => [g, i]).filter(([g]) => g.home === a || g.away === a).slice(0, PO.path).map(([, i]) => i)]));
  const trackIdx = track ? games.map((g, i) => [g, i]).filter(([g]) => track.keys.includes(g.key)).map(([, i]) => i) : [];
  const tracked = [...new Set([...pathOf.values()].flat(), ...trackIdx)];
  const slot = new Map(tracked.map((gi, i) => [gi, i]));
  const outcome = new Uint8Array(tracked.length * sims); // 1: the home team won
  const made = new Uint8Array(abbrs.length * sims);
  const n = abbrs.length;
  const tally = abbrs.map(() => ({ wins: 0, playoff: 0, top6: 0, playIn: 0, round2: 0, confFinals: 0, finals: 0, title: 0, seedSum: 0 }));
  const r = rng(0xB0C5C0E);
  const str = new Float64Array(n), wins = new Int32Array(n);
  for (let s = 0; s < sims; s++) {
    for (let i = 0; i < n; i++) {
      const t = T[abbrs[i]];
      str[i] = t.rating + gauss(r) * PO.spread * Math.sqrt(PO.shrink / (t.gp + PO.shrink));
      wins[i] = t.w;
    }
    for (let gi = 0; gi < games.length; gi++) {
      const g = games[gi];
      const draw = r();
      const homeWon = g.forced ? g.forced === 'home' : draw < normCdf((str[g.h] - str[g.a] + PO.homeCourt) / PO.sigma);
      wins[homeWon ? g.h : g.a]++;
      const k = slot.get(gi);
      if (k !== undefined) outcome[k * sims + s] = homeWon ? 1 : 0;
    }
    for (let i = 0; i < n; i++) tally[i].wins += wins[i];
    const champs = [];
    for (const c of confs) {
      // Seeds by wins; a tie goes by a coin flip (the NBA's tiebreakers need head-to-head and division records).
      const order = abbrs.map((a, i) => i).filter((i) => T[abbrs[i]].conference === c).map((i) => [i, wins[i] + r() * 0.5]).sort((x, y) => y[1] - x[1]).map(([i]) => i);
      order.forEach((i, k) => { tally[i].seedSum += k + 1; if (k < 6) tally[i].top6++; else if (k < 10) tally[i].playIn++; });
      if (order.length < 10) { champs.push(order[0]); continue; }
      // The play-in: 7 hosts 8 for the 7th seed; 9 hosts 10; the loser of 7-8 hosts that winner for the 8th.
      const w78 = one(order[6], order[7], str, r), l78 = w78 === order[6] ? order[7] : order[6];
      const w910 = one(order[8], order[9], str, r);
      const eighth = one(l78, w910, str, r);
      const seeds = [...order.slice(0, 6), w78, eighth];
      for (const i of seeds) { tally[i].playoff++; made[i * sims + s] = 1; }
      const r1 = [series(seeds[0], seeds[7], str, r), series(seeds[3], seeds[4], str, r), series(seeds[1], seeds[6], str, r), series(seeds[2], seeds[5], str, r)];
      for (const i of r1) tally[i].round2++;
      const r2 = [series(...hiLo(r1[0], r1[1], seeds), str, r), series(...hiLo(r1[2], r1[3], seeds), str, r)];
      for (const i of r2) tally[i].confFinals++;
      const cf = series(...hiLo(r2[0], r2[1], seeds), str, r);
      tally[cf].finals++;
      champs.push(cf);
    }
    if (champs.length === 2) {
      const [x, y] = champs;
      const hi = wins[x] >= wins[y] ? x : y;
      tally[series(hi, hi === x ? y : x, str, r)].title++;
    }
  }
  const pct = (k) => Math.round((k / sims) * 1000) / 10;
  // A team's odds of making the playoffs if it wins / loses one game (PressBox's playoffIfWin/IfLose).
  function cond(a, i, gi) {
    const t = T[a], g = games[gi], k = slot.get(gi), home = g.home === a;
    let winN = 0, winMade = 0, loseN = 0, loseMade = 0;
    for (let s = 0; s < sims; s++) {
      const won = (outcome[k * sims + s] === 1) === home;
      if (won) { winN++; winMade += made[i * sims + s]; } else { loseN++; loseMade += made[i * sims + s]; }
    }
    const oi = home ? g.a : g.h;
    const p = normCdf(((home ? 1 : -1) * (t.rating - T[abbrs[oi]].rating) + (home ? PO.homeCourt : -PO.homeCourt)) / PO.sigma);
    return { key: g.key, date: g.date, home, opp: home ? g.away : g.home, winProb: Math.round(p * 1000) / 10,
      forced: g.forced ? (g.forced === (home ? 'home' : 'away') ? 'W' : 'L') : null,
      ifWin: winN ? Math.round((winMade / winN) * 1000) / 10 : null, ifLose: loseN ? Math.round((loseMade / loseN) * 1000) / 10 : null };
  }
  const ratingRank = new Map(abbrs.slice().sort((a, b) => T[b].rating - T[a].rating).map((a, i) => [a, i + 1]));
  const teams = abbrs.map((a, i) => {
    const t = T[a], x = tally[i];
    const left = games.filter((g) => g.home === a || g.away === a).length;
    const path = pathOf.get(a).map((gi) => cond(a, i, gi));
    // PressBox's swing game: the one that moves the odds most among games really in
    // doubt (leverage: how much the result moves them, times how uncertain it is).
    const lev = (g) => (g.ifWin - g.ifLose) * (g.winProb / 100) * (1 - g.winProb / 100);
    const swing = path.filter((g) => g.ifWin != null && g.ifLose != null && !g.forced && g.winProb >= 10 && g.winProb <= 90).sort((p, q) => lev(q) - lev(p))[0] ?? null;
    return { abbr: a, name: t.name, conference: t.conference, w: t.w, l: t.l, streak: t.streak, rating: Math.round(t.rating * 10) / 10, ratingRank: ratingRank.get(a),
      remaining: left, projected: { w: Math.round(x.wins / sims), l: t.w + t.l + left - Math.round(x.wins / sims) }, avgSeed: Math.round((x.seedSum / sims) * 10) / 10,
      playoff: pct(x.playoff), top6: pct(x.top6), playIn: pct(x.playIn), round2: pct(x.round2), confFinals: pct(x.confFinals), finals: pct(x.finals), title: pct(x.title),
      path, swing: swing && swing.ifWin - swing.ifLose >= 5 ? swing : null };
  });
  teams.sort((a, b) => b.playoff - a.playoff || b.title - a.title || b.w - a.w);
  const field = Object.fromEntries(confs.map((c) => [c, teams.filter((t) => t.conference === c).slice().sort((a, b) => a.avgSeed - b.avgSeed)]));
  const trackedOut = track && idx.has(track.team) ? trackIdx.map((gi) => cond(track.team, idx.get(track.team), gi)) : [];
  return { asOf: inputs.asOf, season: inputs.season, sims, picked: Object.keys(forced).length, homeCourt: PO.homeCourt, teams, field, focus, tracked: trackedOut };
}
// The higher seed of two (its place in the bracket's seed list).
function hiLo(x, y, seeds) { return seeds.indexOf(x) <= seeds.indexOf(y) ? [x, y] : [y, x]; }
