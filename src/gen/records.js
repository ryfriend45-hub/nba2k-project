// Records and milestones - PressBox's src/gen/records.js, for basketball.
// The Hornets' marks since the archive's first season, computed from every
// archived game line: single game, single season and career, for players and
// the team; who's chasing one now; and anything broken in this edition's
// games. These are archive records, never franchise records: the archive
// doesn't hold the real franchise's history, so the paper calls them "the
// most since 2026-27", not "a franchise record" or "all-time".

export const STATS = [
  { key: 'pts', label: 'Points', marks: { season: [1000, 1500, 2000], career: [2000, 5000, 10000, 15000] } },
  { key: 'reb', label: 'Rebounds', marks: { season: [500, 800, 1000], career: [1000, 2500, 5000] } },
  { key: 'ast', label: 'Assists', marks: { season: [300, 500, 700], career: [1000, 2500, 5000] } },
  { key: 'stl', label: 'Steals', marks: { season: [100, 150], career: [250, 500, 1000] } },
  { key: 'blk', label: 'Blocks', marks: { season: [100, 150, 200], career: [250, 500, 1000] } },
  { key: 'tpm', label: '3-pointers made', marks: { season: [100, 200, 300], career: [250, 500, 1000] } },
];
export const REGULAR_SEASON_GAMES = 82;
export const SCOPE_LABEL = { game: 'Single game', season: 'Single season', career: 'Career' };

const num = (v) => (Number.isFinite(v) ? v : 0);
const round1 = (v) => Math.round(v * 10) / 10;

// archive: src/archive.js. team: 'CHA'. asOf: last date counted.
// nowIds: this edition's game ids (a record set in one of them is "broken").
export function computeRecords(archive, team, asOf, { nowIds = [], season = null } = {}) {
  const games = archive.all('SELECT * FROM games WHERE (home = ? OR away = ?) AND date <= ? ORDER BY date', [team, team, asOf]);
  if (!games.length) return null;
  const rows = archive.all(`SELECT l.*, g.season, g.date FROM player_game_lines l JOIN games g ON g.game_id = l.game_id
    WHERE l.team = ? AND g.date <= ? ORDER BY g.date`, [team, asOf]);
  const now = new Set(nowIds);
  const curSeason = season ?? games.at(-1).season;
  const since = games.map((g) => g.season).sort()[0];
  const onRoster = new Set(archive.all('SELECT player_id FROM players WHERE team = ?', [team]).map((r) => r.player_id));
  const names = new Map();
  for (const r of rows) names.set(r.player_id, r.name);
  const isNow = (r) => now.has(r.game_id);

  // Totals per player-season and per player, with or without this edition's games.
  const sums = (list) => {
    const seasonM = new Map(), career = new Map();
    for (const r of list) for (const s of STATS) {
      const v = num(r[s.key]);
      if (!v) continue;
      const ks = `${s.key}|${r.player_id}|${r.season}`, kc = `${s.key}|${r.player_id}`;
      seasonM.set(ks, (seasonM.get(ks) ?? 0) + v);
      career.set(kc, (career.get(kc) ?? 0) + v);
    }
    return { season: seasonM, career };
  };
  const all = sums(rows), before = sums(rows.filter((r) => !isNow(r)));
  const best = (map, stat) => {
    let top = null;
    for (const [k, v] of map) { if (!k.startsWith(`${stat}|`)) continue; if (!top || v > top.v) top = { k, v }; }
    return top;
  };
  const who = (id) => ({ id: Number(id), name: names.get(Number(id)) ?? String(id), current: onRoster.has(Number(id)) });

  const records = [], broken = [];
  for (const s of STATS) {
    // Single game (the first to reach a mark keeps it). Broken only when it
    // beats a mark set before this edition: PressBox counts every week-one
    // game as a record, which in basketball makes "3 steals" a record.
    let g = null, prev = null;
    for (const r of rows) {
      const v = num(r[s.key]);
      if (v && (!g || v > g.v)) g = { v, r };
      if (v && !isNow(r) && (!prev || v > prev.v)) prev = { v, r };
    }
    if (g) {
      const rec = { stat: s.key, label: s.label, scope: 'game', value: g.v, ...who(g.r.player_id), season: g.r.season, date: g.r.date, opponent: g.r.opp };
      records.push(rec);
      if (isNow(g.r) && prev) broken.push({ ...rec, previous: { value: prev.v, ...who(prev.r.player_id), season: prev.r.season } });
    }
    // Single season and career.
    for (const scope of ['season', 'career']) {
      const top = best(all[scope], s.key);
      if (!top) continue;
      const [, id, ssn] = top.k.split('|');
      const rec = { stat: s.key, label: s.label, scope, value: round1(top.v), ...who(id), season: ssn ?? null, inProgress: scope === 'career' ? onRoster.has(Number(id)) : ssn === curSeason };
      records.push(rec);
      // Broken in this edition: on top now, and someone else was on top before
      // (a record-holder adding to his own mark isn't a new record).
      const prevTop = best(before[scope], s.key);
      if (prevTop && prevTop.k !== top.k && top.v > prevTop.v) {
        const [, pid0, ps] = prevTop.k.split('|');
        broken.push({ ...rec, previous: { value: round1(prevTop.v), ...who(pid0), season: ps ?? null } });
      }
    }
  }

  // Who's chasing what: the Hornets' current players, this season and career.
  const played = games.filter((g) => g.season === curSeason && Number.isFinite(g.home_pts));
  const gp = Math.max(1, played.length), left = Math.max(0, REGULAR_SEASON_GAMES - played.length);
  const chases = [];
  for (const s of STATS) {
    const seasonRec = records.find((r) => r.stat === s.key && r.scope === 'season');
    const careerRec = records.find((r) => r.stat === s.key && r.scope === 'career');
    for (const id of onRoster) {
      const cur = all.season.get(`${s.key}|${id}|${curSeason}`) ?? 0;
      const car = all.career.get(`${s.key}|${id}`) ?? 0;
      if (!cur && !car) continue;
      const pace = round1(cur + (cur / gp) * left);
      const p = who(id);
      // The season record, when he's on pace to get there (and doesn't hold it
      // already). Only a finished season's mark: in its own season the "record"
      // is just the team lead, and in the archive's first season the career
      // record is the same number.
      if (seasonRec && seasonRec.season !== curSeason && seasonRec.id !== id && cur > 0 && pace >= seasonRec.value) chases.push({ ...p, stat: s.key, label: s.label, scope: 'season', kind: 'record', current: round1(cur), target: seasonRec.value, need: round1(seasonRec.value - cur + 1), pace, holder: seasonRec.name, holderSeason: seasonRec.season });
      // The career record, when he's within a quarter of it.
      if (careerRec && since !== curSeason && careerRec.id !== id && car >= careerRec.value * 0.75) chases.push({ ...p, stat: s.key, label: s.label, scope: 'career', kind: 'record', current: round1(car), target: careerRec.value, need: round1(careerRec.value - car + 1), holder: careerRec.name, holderSeason: careerRec.season });
      // Round-number marks: the next one within reach.
      const sm = s.marks.season.find((m) => m > cur);
      if (sm && cur > 0 && pace >= sm) chases.push({ ...p, stat: s.key, label: s.label, scope: 'season', kind: 'mark', current: round1(cur), target: sm, need: round1(sm - cur), pace });
      const cm = s.marks.career.find((m) => m > car);
      if (cm && car >= cm * 0.85) chases.push({ ...p, stat: s.key, label: s.label, scope: 'career', kind: 'mark', current: round1(car), target: cm, need: round1(cm - car) });
    }
  }
  chases.sort((a, b) => (a.kind === 'record' ? 0 : 1) - (b.kind === 'record' ? 0 : 1) || a.need / a.target - b.need / b.target);
  // One chase per player, stat and scope (a record chase beats a round number).
  const seen = new Set();
  const uniq = chases.filter((c) => { const k = `${c.id}|${c.stat}|${c.scope}`; return !seen.has(k) && seen.add(k); });

  // The team: single-game marks, the best seasons, the longest winning streak.
  const tg = games.filter((g) => Number.isFinite(g.home_pts)).map((g) => {
    const home = g.home === team;
    return { gameId: g.game_id, season: g.season, date: g.date, opponent: home ? g.away : g.home, us: home ? g.home_pts : g.away_pts, them: home ? g.away_pts : g.home_pts };
  });
  const teamRecords = [];
  const top = (list, f) => list.reduce((m, x) => (m == null || f(x) > f(m) ? x : m), null);
  // New only when it beats a mark from before this edition (see single game above).
  const tgBefore = tg.filter((x) => !now.has(x.gameId));
  const mostPts = top(tg, (x) => x.us), prevPts = top(tgBefore, (x) => x.us);
  if (mostPts) teamRecords.push({ key: 'points', label: 'Most points in a game', value: mostPts.us, season: mostPts.season, date: mostPts.date, opponent: mostPts.opponent, detail: `${mostPts.us}-${mostPts.them}`, isNew: now.has(mostPts.gameId) && !!prevPts });
  const bigWin = top(tg, (x) => x.us - x.them), prevWin = top(tgBefore.filter((x) => x.us > x.them), (x) => x.us - x.them);
  if (bigWin && bigWin.us > bigWin.them) teamRecords.push({ key: 'margin', label: 'Biggest win', value: bigWin.us - bigWin.them, season: bigWin.season, date: bigWin.date, opponent: bigWin.opponent, detail: `${bigWin.us}-${bigWin.them}`, isNew: now.has(bigWin.gameId) && !!prevWin });
  const bySeason = new Map();
  for (const x of tg) { const s = bySeason.get(x.season) ?? { season: x.season, wins: 0, losses: 0, pts: 0 }; x.us > x.them ? s.wins++ : s.losses++; s.pts += x.us; bySeason.set(x.season, s); }
  const mostWins = top([...bySeason.values()], (x) => x.wins * 100 - x.losses);
  if (mostWins) teamRecords.push({ key: 'wins', label: 'Most wins in a season', value: mostWins.wins, season: mostWins.season, detail: `${mostWins.wins}-${mostWins.losses}`, inProgress: mostWins.season === curSeason });
  const mostSeasonPts = top([...bySeason.values()], (x) => x.pts);
  if (mostSeasonPts) teamRecords.push({ key: 'seasonPoints', label: 'Most points in a season', value: mostSeasonPts.pts, season: mostSeasonPts.season, inProgress: mostSeasonPts.season === curSeason });
  let run = 0, longest = { n: 0 }, start = null;
  for (const x of tg) {
    if (x.us > x.them) { if (!run) start = x; run++; if (run > longest.n) longest = { n: run, from: start, to: x }; } else run = 0;
  }
  if (longest.n) teamRecords.push({ key: 'streak', label: 'Longest winning streak', value: longest.n, season: longest.from.season, detail: `${longest.from.date} to ${longest.to.date}`, inProgress: run === longest.n && run > 0 });
  const totals = tg.reduce((a, x) => (x.us > x.them ? { ...a, w: a.w + 1 } : { ...a, l: a.l + 1 }), { w: 0, l: 0 });

  return { since, season: curSeason, records, teamRecords, chases: uniq.slice(0, 10), broken, current: { streak: run }, totals };
}

// The records as one facts block for the desks (PressBox's recordsFacts).
export function recordsFacts(r, team) {
  if (!r) return '';
  const when = (x) => `${x.date ?? x.season ?? ''}${x.opponent ? ` vs ${x.opponent}` : ''}`;
  const out = [`ARCHIVE RECORDS (${team} since ${r.since}, from the paper's archive of every game since then; call them "the most since ${r.since}" or "a Box Score-era record", never "franchise record", "team record" or "all-time": the archive doesn't hold the franchise's real history):`];
  if (r.broken.length) out.push(`  SET THIS EDITION: ${r.broken.map((x) => `${x.name} ${x.scope === 'game' ? 'single-game' : x.scope === 'season' ? 'single-season' : 'career'} ${x.label.toLowerCase()}: ${x.value}${x.previous ? ` (passing ${x.previous.name}'s ${x.previous.value}${x.previous.season ? ` from ${x.previous.season}` : ''})` : ''}`).join('; ')}.`);
  for (const t of r.teamRecords.filter((x) => x.isNew)) out.push(`  SET THIS EDITION (team): ${t.label}: ${t.value} (${t.detail} vs ${t.opponent}).`);
  if (r.chases.length) out.push(`  CHASING: ${r.chases.slice(0, 6).map((c) => `${c.name} has ${c.current} ${c.scope} ${c.label.toLowerCase()}; ${c.kind === 'record' ? `the ${c.scope} mark since ${r.since} is ${c.target} (${c.holder}${c.holderSeason && c.scope === 'season' ? `, ${c.holderSeason}` : ''})` : `${c.target} is the next mark`}, ${c.need} to go${c.pace ? `, on pace for ${c.pace}` : ''}`).join('; ')}.`);
  // A record set earlier this season is marked, so the writers don't present it as breaking again.
  const thisEd = new Set(r.broken.map((x) => `${x.stat}|${x.scope}`));
  const old = (x, scope) => !thisEd.has(`${x.stat}|${scope}`) && (scope === 'career' ? x.current : x.season === r.season);
  const byScope = (scope) => r.records.filter((x) => x.scope === scope).map((x) => `${x.label} ${x.value} (${x.name}, ${scope === 'career' ? `${x.current ? 'active' : 'former'}` : when(x)})${old(x, scope) ? ' [already his; old news]' : ''}`).join('; ');
  out.push('  A record marked [already his; old news] was set or taken before this edition and has been reported: never write it up as set, broken or record-breaking again. Adding to his own record is not news; mention it at most in passing, and only when it matters to the story.');
  out.push(`  Single game: ${byScope('game')}.`);
  out.push(`  Single season: ${byScope('season')}.`);
  out.push(`  Career: ${byScope('career')}.`);
  out.push(`  Team: ${r.teamRecords.map((t) => `${t.label} ${t.value}${t.detail ? ` (${t.detail}${t.opponent ? ` vs ${t.opponent}` : ''}, ${t.season})` : ` (${t.season})`}`).join('; ')}. Record since ${r.since}: ${r.totals.w}-${r.totals.l}; winning streak after the edition's last game: ${r.current.streak} (for any earlier game, use that game's own "Records right after this game").`);
  return out.join('\n');
}
