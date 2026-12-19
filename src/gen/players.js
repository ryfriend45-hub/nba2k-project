// Player pages, ported from PressBox's playerCard() / leadersHtml() /
// leaderCards() (cfb-ref web/index.html). Pure arithmetic over the archive's
// own box-score lines plus the latest Sigil roster snapshot's bio fields: no
// desk, no model call, nothing for the fact gate to touch.

const STAT_KEYS = ['min', 'pts', 'reb', 'orb', 'drb', 'ast', 'stl', 'blk', 'tov', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'pf', 'pm'];
const r1 = (v) => Math.round(v * 10) / 10;
const pct = (m, a) => (a ? Math.round((m / a) * 1000) / 10 : null);

/** One player's season lines (games up to asOf), oldest first, with each game's date and result. */
function seasonLines(archive, season, asOf, where, params) {
  const games = archive.seasonGames(season).filter((g) => !asOf || g.date <= asOf);
  const byId = new Map(games.map((g) => [g.id, g]));
  return archive.all(`SELECT * FROM player_game_lines WHERE ${where}`, params)
    .filter((l) => byId.has(l.game_id))
    .map((l) => ({ ...l, game: byId.get(l.game_id) }))
    .sort((a, b) => a.game.date.localeCompare(b.game.date));
}

const sumLines = (lines) => Object.fromEntries(STAT_KEYS.map((k) => [k, lines.reduce((t, l) => t + (l[k] ?? 0), 0)]));

/** "37 min, 40 pts, 7 reb, 8 ast, 13-24 FG, 4-9 3PT, 10-11 FT" - PressBox's posLine() for a basketball line. */
export function lineText(l) {
  const parts = [`${l.min} min`, `${l.pts} pts`, `${l.reb} reb`, `${l.ast} ast`];
  if (l.stl) parts.push(`${l.stl} stl`);
  if (l.blk) parts.push(`${l.blk} blk`);
  if (l.fga != null) parts.push(`${l.fgm}-${l.fga} FG`);
  if (l.tpa) parts.push(`${l.tpm}-${l.tpa} 3PT`);
  if (l.fta) parts.push(`${l.ftm}-${l.fta} FT`);
  return parts.join(', ');
}

/** A past season's line from the game's own records (player_seasons stats JSON). */
function careerText(s) {
  const g = s.GP || 0;
  if (!g) return '-';
  const pg = (k) => r1((s[k] ?? 0) / g);
  return `${pg('PTS')} pts, ${r1(((s.OREB ?? 0) + (s.DREB ?? 0)) / g)} reb, ${pg('AST')} ast, ${pct(s.FGM ?? 0, s.FGA ?? 0) ?? '-'}% FG`;
}

// Sigil exports the created player's draft slot as 0/0; the canonical picks
// live in HANDOFF.md section 1 (pipeline.js RIVAL_ROOKIES).
const height = (h) => (typeof h === 'string' ? (h.match(/(\d+'\d+")/)?.[1] ?? h) : null);
const weight = (w) => { const n = parseFloat(w); return Number.isFinite(n) ? `${Math.round(n)} lb` : null; };

/**
 * PressBox's playerCard(key), as data: the hero (bio + overall ring), the
 * season snapshot, the per-game main stat, the game log and past seasons.
 * bio: the snapshot's player record (ingest/sigil.js readPlayers), or null.
 * draftFallback: { year, pick } when the export's own draft slot is blank.
 * jersey: the number canon gives him, over the export's.
 */
export function playerCard(archive, season, name, asOf, bio = null, { draftFallback = null, jersey = null } = {}) {
  const lines = seasonLines(archive, season, asOf, 'name = ?', [name]);
  if (!lines.length && !bio) return null;
  const team = lines.at(-1)?.team ?? bio?.team ?? null;
  const sum = sumLines(lines);
  const gp = lines.length;
  const per = (k) => (gp ? r1(sum[k] / gp) : null);
  const draft = bio?.draft?.pick > 0 ? { year: bio.draft.year, pick: bio.draft.pick, round: bio.draft.round } : draftFallback;
  const pid = lines[0]?.player_id ?? bio?.id ?? null;
  const career = pid == null ? [] : archive.all('SELECT season, team, stats FROM player_seasons WHERE player_id = ? AND season <> ? ORDER BY season', [pid, season])
    .map((r) => ({ season: r.season, team: r.team, s: JSON.parse(r.stats ?? 'null') }))
    .filter((r) => r.s?.GP)
    .map((r) => ({ season: r.season, team: r.team, games: r.s.GP, line: careerText(r.s) }));
  const g0 = lines.at(-1)?.game;
  const teamName = g0 ? (g0.home.abbr === team ? g0.home.name : g0.away.name) : null;
  return {
    name, team, teamName, year: season,
    bio: bio ? {
      position: [bio.position, bio.position2].filter((p) => p && !/^none$/i.test(p)).join(' / ') || null,
      jersey: jersey ?? bio.jersey ?? null, height: height(bio.height), weight: weight(bio.weight),
      born: bio.birthYear ?? null, experience: bio.yearsPro === 0 ? 'Rookie' : bio.yearsPro != null ? `${bio.yearsPro} ${bio.yearsPro === 1 ? 'yr' : 'yrs'} pro` : null,
      overall: bio.overall != null ? Math.round(bio.overall) : null, potential: bio.potential != null ? Math.round(bio.potential) : null, draft: draft ?? null,
      injury: bio.injuries?.[0] ?? null,
    } : null,
    gamesPlayed: gp, gamesStarted: lines.filter((l) => l.starter).length,
    season: gp ? {
      ppg: per('pts'), rpg: per('reb'), apg: per('ast'), spg: per('stl'), bpg: per('blk'), mpg: per('min'),
      fgPct: pct(sum.fgm, sum.fga), tpPct: pct(sum.tpm, sum.tpa), ftPct: pct(sum.ftm, sum.fta),
    } : null,
    log: lines.map((l) => {
      const g = l.game, home = g.home.abbr === l.team, us = home ? g.home.pts : g.away.pts, them = home ? g.away.pts : g.home.pts;
      return { date: g.date, opp: l.opp, home, result: `${us > them ? 'W' : 'L'} ${us}-${them}`, starter: !!l.starter, pts: l.pts, line: lineText(l) };
    }),
    career,
  };
}

// PressBox opens a player card on any name it shows (web/index.html
// playerCard()). Ours, keyed by name: every Hornet this season (box scores or
// the roster snapshot) plus the names given - the edition's opponents and the
// award pages. Not the whole league: by midseason that's megabytes an edition.
export function playerCards(archive, season, team, asOf, { names = [], players = [], cards = {} } = {}) {
  const ours = archive.all(`SELECT DISTINCT l.name FROM player_game_lines l JOIN games g ON g.game_id = l.game_id
    WHERE g.season = ? AND g.date <= COALESCE(?, g.date) AND l.team = ?`, [season, asOf ?? null, team]).map((r) => r.name);
  const out = {};
  for (const n of new Set([...ours, ...players.filter((p) => p.team === team).map((p) => p.name), ...names.filter(Boolean)])) {
    const c = cards[n] ?? playerCard(archive, season, n, asOf, players.find((p) => p.name === n) ?? null);
    if (c) out[n] = c;
  }
  return out;
}

// PressBox's LEADER_GROUPS, for basketball: per-game averages and shooting
// percentages, each from the season's box-score lines.
export const LEADER_GROUPS = {
  Offense: ['pts', 'ast', 'tpm', 'min'],
  Shooting: ['fgPct', 'tpPct', 'ftPct'],
  Defense: ['reb', 'stl', 'blk', 'orb'],
};
const CATEGORIES = {
  pts: { label: 'Points', unit: 'PPG' }, ast: { label: 'Assists', unit: 'APG' }, tpm: { label: '3-pointers made', unit: '3PM/G' }, min: { label: 'Minutes', unit: 'MPG' },
  fgPct: { label: 'Field goal %', unit: 'FG%', made: 'fgm', att: 'fga', minAtt: 5 },
  tpPct: { label: '3-point %', unit: '3P%', made: 'tpm', att: 'tpa', minAtt: 2 },
  ftPct: { label: 'Free throw %', unit: 'FT%', made: 'ftm', att: 'fta', minAtt: 2 },
  reb: { label: 'Rebounds', unit: 'RPG' }, stl: { label: 'Steals', unit: 'SPG' }, blk: { label: 'Blocks', unit: 'BPG' }, orb: { label: 'Offensive rebounds', unit: 'ORPG' },
};
// Qualifying: played in at least 70% of his team's games; percentages also need
// a minimum of attempts per game (CATEGORIES[k].minAtt).
const QUALIFY_SHARE = 0.7;

/**
 * PressBox's snapshot.nationalLeaders, for the league: every category's top
 * `top` (ties share a rank), how many players were ranked, and `team`'s
 * players in any category's top 25 (PressBox's "program" list).
 * positions: Map name -> 'PG' etc. (from the roster snapshot), optional.
 */
export function leagueLeaders(archive, season, asOf, team, { positions = new Map(), top = 10 } = {}) {
  const games = archive.seasonGames(season).filter((g) => !asOf || g.date <= asOf);
  if (!games.length) return null;
  const teamGames = new Map();
  for (const g of games) for (const t of [g.away.abbr, g.home.abbr]) teamGames.set(t, (teamGames.get(t) ?? 0) + 1);
  const lines = archive.all(`SELECT * FROM player_game_lines WHERE game_id IN (${games.map(() => '?').join(',')})`, games.map((g) => g.id));
  const byPlayer = Map.groupBy(lines, (l) => l.player_id);
  const rows = [...byPlayer.values()].map((ls) => {
    const last = ls.at(-1), gp = ls.length, sum = sumLines(ls);
    return { name: last.name, team: last.team, position: positions.get(last.name) ?? null, gp, sum,
      qualifies: gp >= Math.ceil(QUALIFY_SHARE * (teamGames.get(last.team) ?? gp)) };
  });
  const value = (r, k) => {
    const c = CATEGORIES[k];
    if (c.made) return r.sum[c.att] >= c.minAtt * r.gp ? pct(r.sum[c.made], r.sum[c.att]) : null;
    return r1(r.sum[k] / r.gp);
  };
  const categories = {}, ours = [];
  for (const [key, c] of Object.entries(CATEGORIES)) {
    const ranked = rows.filter((r) => r.qualifies).map((r) => ({ r, v: value(r, key) })).filter((x) => x.v != null)
      .sort((a, b) => b.v - a.v || a.r.name.localeCompare(b.r.name));
    let rank = 0;
    const list = ranked.map((x, i) => {
      if (i === 0 || x.v !== ranked[i - 1].v) rank = i + 1;
      return { rank, tied: false, name: x.r.name, team: x.r.team, position: x.r.position, value: x.v };
    });
    for (const x of list) x.tied = list.filter((y) => y.rank === x.rank).length > 1;
    categories[key] = { label: c.label, unit: c.unit, leaders: list.slice(0, top) };
    for (const x of list) if (x.team === team && x.rank <= 25) ours.push({ rank: x.rank, tied: x.tied, name: x.name, label: c.label, value: x.value });
  }
  ours.sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label));
  return { categories, players: rows.filter((r) => r.qualifies).length, ours };
}

/**
 * PressBox's leaderCards() data: the team's own players' season lines, for
 * Home's four "who leads us" cards. Per-game, like every NBA stat line.
 */
export function teamLeaders(archive, season, team, asOf, { positions = new Map() } = {}) {
  const lines = seasonLines(archive, season, asOf, 'team = ?', [team]);
  if (!lines.length) return [];
  return [...Map.groupBy(lines, (l) => l.player_id).values()].map((ls) => {
    const gp = ls.length, sum = sumLines(ls), per = (k) => r1(sum[k] / gp);
    return { name: ls.at(-1).name, position: positions.get(ls.at(-1).name) ?? null, gp,
      pts: per('pts'), reb: per('reb'), orb: per('orb'), drb: per('drb'), ast: per('ast'), tov: per('tov'), stl: per('stl'), blk: per('blk'), min: per('min'),
      fgPct: pct(sum.fgm, sum.fga), tpm: per('tpm') };
  });
}
