// The claims-sidecar fact gate: checks a hand-authored piece's claims list against
// the archive before it can publish. Used for edition 001 (hand-written) and anywhere
// else a writer emits a structured claims list alongside prose. Code only, no model.
//
// The generation pipeline (src/pipeline.js) uses a different fact gate instead:
// src/gen/verify.js, which parses the model's prose directly sentence-by-sentence
// (PressBox's real design, ported for basketball) - a model can't reliably emit a
// correct claims list for its own prose, so generated pieces are checked by parsing
// what they actually say, not by trusting a sidecar.
//
// Claim types: final, statline, shootingSplit, tripleDouble, plusMinus, overtimeGame,
// record, streak, gamesBack, quarterScore, teamStat.
import { standings, CONFERENCE } from '../ingest/sigil.js';

const pass = (claim) => ({ claim, ok: true });
const fail = (claim, reason) => ({ claim, ok: false, reason });

const line = (archive, gameId, playerId) =>
  archive.one('SELECT * FROM player_game_lines WHERE game_id = ? AND player_id = ?', [gameId, playerId]);

/** Standings as of a date, reusing the same standings() the archive's own CLI uses,
 *  scoped to games through asOf so a claim never gets checked against its own future. */
function standingsAsOf(archive, season, asOf) {
  const games = archive.seasonGames(season).filter((g) => !asOf || g.date <= asOf);
  return standings(games, (abbr) => CONFERENCE[abbr] ?? 'League');
}

function findTeam(table, team) {
  for (const list of Object.values(table)) {
    const row = list.find((t) => t.abbr === team);
    if (row) return row;
  }
  return null;
}

const SPLIT_FIELDS = { fg: ['fgm', 'fga'], '3p': ['tpm', 'tpa'], ft: ['ftm', 'fta'] };

const CHECKS = {
  final(archive, c) {
    const g = archive.one('SELECT * FROM games WHERE game_id = ?', [c.gameId]);
    if (!g) return fail(c, `no game ${c.gameId} in the archive`);
    if (g.away !== c.away || g.home !== c.home) return fail(c, `archive has ${g.away} @ ${g.home}, not ${c.away} @ ${c.home}`);
    if (g.away_pts !== c.awayPts || g.home_pts !== c.homePts) return fail(c, `archive has ${g.away} ${g.away_pts} @ ${g.home} ${g.home_pts}, not ${c.away} ${c.awayPts} @ ${c.home} ${c.homePts}`);
    if (c.overtimes != null && g.overtimes !== c.overtimes) return fail(c, `archive has ${g.overtimes} overtime(s), not ${c.overtimes}`);
    return pass(c);
  },

  statline(archive, c) {
    const l = line(archive, c.gameId, c.playerId);
    if (!l) return fail(c, `no line for player ${c.playerId} in game ${c.gameId}`);
    for (const k of ['min', 'pts', 'reb', 'ast', 'stl', 'blk', 'tov']) {
      if (c[k] != null && l[k] !== c[k]) return fail(c, `${k}: archive has ${l[k]}, not ${c[k]}`);
    }
    return pass(c);
  },

  shootingSplit(archive, c) {
    const l = line(archive, c.gameId, c.playerId);
    if (!l) return fail(c, `no line for player ${c.playerId} in game ${c.gameId}`);
    const fields = SPLIT_FIELDS[c.kind];
    if (!fields) return fail(c, `unknown shooting split kind ${c.kind}`);
    const [mk, at] = fields;
    if (l[mk] !== c.makes || l[at] !== c.attempts) return fail(c, `archive has ${l[mk]}-of-${l[at]}, not ${c.makes}-of-${c.attempts}`);
    return pass(c);
  },

  tripleDouble(archive, c) {
    const l = line(archive, c.gameId, c.playerId);
    if (!l) return fail(c, `no line for player ${c.playerId} in game ${c.gameId}`);
    const keys = ['pts', 'reb', 'ast', 'stl', 'blk'];
    const tens = keys.filter((k) => l[k] >= 10).length;
    return tens >= 3 ? pass(c) : fail(c, `only ${tens} stat(s) at 10+ (${keys.map((k) => `${k} ${l[k]}`).join(', ')})`);
  },

  plusMinus(archive, c) {
    const l = line(archive, c.gameId, c.playerId);
    if (!l) return fail(c, `no line for player ${c.playerId} in game ${c.gameId}`);
    return l.pm === c.value ? pass(c) : fail(c, `archive has ${l.pm}, not ${c.value}`);
  },

  overtimeGame(archive, c) {
    const g = archive.one('SELECT overtimes FROM games WHERE game_id = ?', [c.gameId]);
    if (!g) return fail(c, `no game ${c.gameId} in the archive`);
    const need = c.overtimes ?? 1;
    return g.overtimes >= need ? pass(c) : fail(c, `archive has ${g.overtimes} overtime(s), fewer than ${need}`);
  },

  record(archive, c) {
    const row = findTeam(standingsAsOf(archive, c.season, c.asOf), c.team);
    if (!row) return fail(c, `no games for ${c.team} in ${c.season} through ${c.asOf}`);
    return row.w === c.wins && row.l === c.losses ? pass(c) : fail(c, `archive has ${row.w}-${row.l}, not ${c.wins}-${c.losses}`);
  },

  streak(archive, c) {
    const row = findTeam(standingsAsOf(archive, c.season, c.asOf), c.team);
    if (!row) return fail(c, `no games for ${c.team} in ${c.season} through ${c.asOf}`);
    const want = `${c.kind === 'win' ? 'W' : 'L'}${c.length}`;
    return row.streak === want ? pass(c) : fail(c, `archive has streak ${row.streak}, not ${want}`);
  },

  gamesBack(archive, c) {
    const row = findTeam(standingsAsOf(archive, c.season, c.asOf), c.team);
    if (!row) return fail(c, `no games for ${c.team} in ${c.season} through ${c.asOf}`);
    return Math.abs(row.gb - c.value) < 0.05 ? pass(c) : fail(c, `archive has GB ${row.gb}, not ${c.value}`);
  },

  quarterScore(archive, c) {
    const g = archive.one('SELECT away_quarters, home_quarters FROM games WHERE game_id = ?', [c.gameId]);
    if (!g) return fail(c, `no game ${c.gameId} in the archive`);
    const quarters = JSON.parse(c.side === 'away' ? g.away_quarters : g.home_quarters);
    const got = quarters[c.quarter - 1];
    return got === c.points ? pass(c) : fail(c, `archive has ${got} in Q${c.quarter} (${c.side}), not ${c.points}`);
  },

  teamStat(archive, c) {
    const g = archive.one('SELECT team_stats FROM games WHERE game_id = ?', [c.gameId]);
    if (!g) return fail(c, `no game ${c.gameId} in the archive`);
    const stats = JSON.parse(g.team_stats ?? '{}');
    const key = `${c.side === 'away' ? 'Away' : 'Home'} ${c.stat}`;
    const got = Number(stats[key]);
    return got === c.value ? pass(c) : fail(c, `archive has ${key} = ${got}, not ${c.value}`);
  },
};

/** Checks every claim against the archive. { ok, results: [{ claim, ok, reason? }] }. */
export function verifyClaims(archive, claims) {
  const results = claims.map((c) => (CHECKS[c.type] ? CHECKS[c.type](archive, c) : fail(c, `unknown claim type: ${c.type}`)));
  return { ok: results.every((r) => r.ok), results };
}
