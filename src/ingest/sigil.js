// Reads Sigil 2K27's box-score export (two CSVs: <season>_games.csv and
// <season>_lines.csv). Sigil is Daex's free tool (NLSC forum); we only read the
// files it writes, never the game and never its code.

import { readFileSync } from 'node:fs';

/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF. Returns objects keyed by header. */
export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const int = v => (v === '' || v == null ? null : Number(v));

/** One game per row of the games file. Blank stays null (unknown), never 0. */
export function readGames(text) {
  return parseCsv(text).map(r => ({
    id: r.Game,
    season: r.Season,
    date: r.Date,
    tipoff: r['Tip-off'],
    stage: r.Stage,
    nbaCup: r['NBA Cup'] || null,
    away: { abbr: r['Away Tm'], name: r['Away Team'], pts: int(r['Away PTS']),
      quarters: ['Away Q1', 'Away Q2', 'Away Q3', 'Away Q4'].map(k => int(r[k])), ot: int(r['Away OT PTS']) },
    home: { abbr: r['Home Tm'], name: r['Home Team'], pts: int(r['Home PTS']),
      quarters: ['Home Q1', 'Home Q2', 'Home Q3', 'Home Q4'].map(k => int(r[k])), ot: int(r['Home OT PTS']) },
    overtimes: int(r.OT),
    attendance: int(r.Attendance),
    nationalTv: r['National TV'] === '1',
    teamStats: Object.fromEntries(Object.keys(r)
      .filter(k => /^(Away|Home) /.test(k) && !/ (Tm|Team|PTS|Q\d|OT PTS)$/.test(k))
      .map(k => [k, r[k]])),
  }));
}

/** One player line per row of the lines file. Players who didn't play aren't listed. */
export function readLines(text) {
  return parseCsv(text).map(r => ({
    game: r.Game, date: r.Date, team: r.Tm, opp: r.Opp, home: r['Home/Away'] === 'Home',
    result: r.Result, player: r.Player, playerId: int(r['Player Id']), key: r['Roster Key'],
    starter: r.GS === '1', min: int(r.MP),
    fgm: int(r.FG), fga: int(r.FGA), tpm: int(r['3P']), tpa: int(r['3PA']),
    ftm: int(r.FT), fta: int(r.FTA), orb: int(r.ORB), drb: int(r.DRB), reb: int(r.TRB),
    ast: int(r.AST), stl: int(r.STL), blk: int(r.BLK), tov: int(r.TOV), pf: int(r.PF),
    pts: int(r.PTS), pm: int(r['+/-']),
  }));
}

export function loadExport(gamesPath, linesPath) {
  return { games: readGames(readFileSync(gamesPath, 'utf8')), lines: readLines(readFileSync(linesPath, 'utf8')) };
}

/** Checks each game's numbers against each other. Returns a list of problems (empty = all agree). */
export function checkExport({ games, lines }) {
  const problems = [];
  const byGame = Map.groupBy(lines, l => l.game);
  for (const g of games) {
    for (const side of [g.away, g.home]) {
      const q = side.quarters.reduce((a, b) => a + b, 0) + (side.ot ?? 0);
      if (q !== side.pts) problems.push(`${g.id} ${side.abbr}: quarters add to ${q}, final ${side.pts}`);
      const ls = (byGame.get(g.id) ?? []).filter(l => l.team === side.abbr);
      if (!ls.length) { problems.push(`${g.id} ${side.abbr}: no player lines`); continue; }
      const sum = k => ls.reduce((a, l) => a + (l[k] ?? 0), 0);
      if (sum('pts') !== side.pts) problems.push(`${g.id} ${side.abbr}: players score ${sum('pts')}, final ${side.pts}`);
      const made = 2 * sum('fgm') + sum('tpm') + sum('ftm');
      if (made !== side.pts) problems.push(`${g.id} ${side.abbr}: shooting adds to ${made}, final ${side.pts}`);
      for (const l of ls) {
        if (2 * l.fgm + l.tpm + l.ftm !== l.pts) problems.push(`${g.id} ${l.player}: ${l.pts} points from ${l.fgm} FG, ${l.tpm} 3P, ${l.ftm} FT`);
        if (l.orb + l.drb !== l.reb) problems.push(`${g.id} ${l.player}: rebounds ${l.orb}+${l.drb} != ${l.reb}`);
      }
      const want = (side === g.home ? g.home.pts - g.away.pts : g.away.pts - g.home.pts);
      const r = ls[0].result.match(/^([WL]) \(([+-]\d+)\)$/);
      if (!r || Number(r[2]) !== want) problems.push(`${g.id} ${side.abbr}: result "${ls[0].result}", margin ${want}`);
    }
  }
  const ids = new Set(games.map(g => g.id));
  for (const l of lines) if (!ids.has(l.game)) problems.push(`${l.game}: player line for a game not in the games file`);
  return problems;
}

/** Standings from finals: W-L, pct, games back within the conference, home/away, streak, last 10. */
export function standings(games, conferenceOf = () => 'League') {
  const t = new Map();
  const team = (abbr, name) => t.get(abbr) ?? t.set(abbr, { abbr, name, w: 0, l: 0, hw: 0, hl: 0, aw: 0, al: 0, results: [] }).get(abbr);
  for (const g of [...games].filter(g => g.stage === 'Regular season').sort((a, b) => a.date.localeCompare(b.date))) {
    const homeWon = g.home.pts > g.away.pts;
    const h = team(g.home.abbr, g.home.name), a = team(g.away.abbr, g.away.name);
    if (homeWon) { h.w++; h.hw++; a.l++; a.al++; } else { a.w++; a.aw++; h.l++; h.hl++; }
    h.results.push(homeWon ? 'W' : 'L'); a.results.push(homeWon ? 'L' : 'W');
  }
  const groups = Map.groupBy([...t.values()], x => conferenceOf(x.abbr));
  const out = {};
  for (const [conf, list] of groups) {
    list.sort((x, y) => (y.w - y.l) - (x.w - x.l) || y.w - x.w || x.abbr.localeCompare(y.abbr));
    const lead = list[0];
    out[conf] = list.map(x => {
      const last = x.results.at(-1); let n = 0;
      for (let i = x.results.length - 1; i >= 0 && x.results[i] === last; i--) n++;
      const l10 = x.results.slice(-10);
      return { ...x, pct: x.w / (x.w + x.l), gb: ((lead.w - x.w) + (x.l - lead.l)) / 2,
        streak: `${last}${n}`, last10: `${l10.filter(r => r === 'W').length}-${l10.filter(r => r === 'L').length}` };
    });
  }
  return out;
}

export const CONFERENCE = Object.fromEntries([
  ...['ATL', 'BOS', 'BKN', 'CHA', 'CHI', 'CLE', 'DET', 'IND', 'MIA', 'MIL', 'NY', 'ORL', 'PHI', 'TOR', 'WAS'].map(a => [a, 'East']),
  ...['DAL', 'DEN', 'GS', 'HOU', 'LAC', 'LAL', 'MEM', 'MIN', 'NO', 'OKC', 'PHX', 'POR', 'SAC', 'SA', 'UTA'].map(a => [a, 'West']),
]);

// ---- Players (Sigil's "Export players..." JSON, format sigil-2k27/players) ----
// Each player: subject (player_id, name), blocks.Player.fields [{ key, value, shown }],
// pointers [{ label, names }] (team references), career.seasons [{ label, team, values }].

const money = (s) => {
  const m = /^\$?(-?[\d.]+)\s*([MK]?)$/i.exec(String(s ?? '').trim());
  if (!m) return null;
  return Math.round(Number(m[1]) * (m[2].toUpperCase() === 'M' ? 1e6 : m[2].toUpperCase() === 'K' ? 1e3 : 1));
};
const num = (s) => (s === '' || s == null || Number.isNaN(Number(s)) ? null : Number(s));
const yes = (s) => (s === 'yes' || s === true ? true : s === 'no' || s === false ? false : null);
const days = (s) => num(/^(-?\d+)/.exec(String(s ?? ''))?.[1]);
// "PHI Philadelphia 76ers" -> { abbr: 'PHI', name: 'Philadelphia 76ers' }
export const splitTeam = (s) => {
  const m = /^([A-Z]{2,4}) (.+)$/.exec(String(s ?? '').trim());
  return m ? { abbr: m[1], name: m[2] } : s ? { abbr: null, name: String(s) } : null;
};

const AWARDS = ['MVP', 'ALL_NBA', 'ALL_STAR_START', 'ALL_STAR_RES', 'ALL_DEFENSE', 'ALL_ROOKIE', 'ROY', 'SIXMOY',
  'DPOY', 'MIP', 'CLUTCH', 'FINALS_MVP', 'CHAMPION', 'NBA_CUP'];
const SEASON_STATS = ['GP', 'GS', 'MIN', 'PTS', 'FGM', 'FGA', '3PM', '3PA', 'FTM', 'FTA', 'OREB', 'DREB', 'AST', 'STL',
  'BLK', 'TOV', 'PF', 'PM', 'DD', 'TD', '40PT', '50PT', '60PT', 'OVR'];

// "Philadelphia 76ers (PHI)" (how pointers name a team) -> 'PHI'
const pointerTeam = (p, label) => {
  const ptr = (p.pointers ?? []).find((x) => x.label === label);
  if (!ptr || ptr.null || !ptr.names) return null;
  return /\(([A-Z]{2,4})\)\s*$/.exec(ptr.names)?.[1] ?? null;
};

/** The team a player is on, as an abbreviation (PHI); null for free agents and prospects.
 *  Real export (December 2026): subject.team = { abbrev: 'PHI', name: 'Philadelphia 76ers' },
 *  and the "Roster team" pointer reads "Philadelphia 76ers (PHI)". */
function rosterTeam(p) {
  const t = p.subject.team;
  if (t && typeof t === 'object') return t.abbrev ?? null;
  if (typeof t === 'string') return t || null;
  return pointerTeam(p, 'Roster team');
}

export function readPlayers(text) {
  const doc = typeof text === 'string' ? JSON.parse(text) : text;
  if (doc?.format !== 'sigil-2k27/players') throw new Error(`not a Sigil players export (format ${doc?.format ?? 'missing'})`);
  const players = doc.players.map((p) => {
    const f = Object.fromEntries((p.blocks?.Player?.fields ?? []).map((x) => [x.key.replace(/^Player\//, ''), x.shown ?? x.value]));
    const a = Object.fromEntries((p.blocks?.Appearance?.fields ?? []).map((x) => [x.key.replace(/^Appearance\//, ''), x.shown ?? x.value]));
    const salaries = [1, 2, 3, 4, 5, 6].map((y) => money(f[`Contract/Salary year ${y}`])).filter((v) => v != null && v > 0);
    const seasons = (p.career?.seasons ?? []).map((s) => ({
      label: s.label, team: splitTeam(s.team), teamId: s.team_id ?? null,
      problem: s.problem ?? null,
      stats: s.values ? Object.fromEntries(SEASON_STATS.map((k) => [k, s.values[k] ?? null])) : null,
      awards: s.values ? Object.fromEntries(AWARDS.filter((k) => s.values[k]).map((k) => [k, s.values[k]])) : {},
    }));
    return {
      id: p.subject.player_id, name: p.subject.name,
      team: rosterTeam(p),
      position: f['Vitals/Position'] ?? null, position2: f['Vitals/Secondary Position'] ?? null,
      jersey: num(f['Vitals/Jersey Number']),
      birthYear: num(f['Vitals/Birth Year']), yearsPro: num(f['Vitals/Years Pro']),
      height: a['Body/Height'] ?? null, weight: f['Vitals/Weight'] ?? null,
      draft: { year: num(f['Vitals/Draft Year']), round: num(f['Vitals/Round Drafted']), pick: num(f['Vitals/Draft Pick']), team: pointerTeam(p, 'Draft team') },
      previousTeam: pointerTeam(p, 'Previous team'),
      generated: yes(f['Vitals/Is Generated']),
      overall: num(f['Derived/Overall']), potential: num(f['Attributes/Potential']),
      contract: {
        salaries, yearsLeft: num(f['Contract/Years Left']), option: f['Contract/Option'] ?? null,
        type: f['Contract/Type'] ?? null, birdYears: num(f['Contract/Bird Years']), noTrade: yes(f['Contract/No Trade']),
      },
      jersey: num(f['Vitals/Jersey Number']),
      personality: {
        loyalty: num(f['Vitals/Loyalty']), playForWinner: num(f['Vitals/Play For Winner']), financialSecurity: num(f['Vitals/Financial Security']),
        playerType: f['Vitals/Player Type'] || null, initiator: yes(f['Vitals/Play Initiator']),
        playTypes: [1, 2, 3, 4].map((i) => f[`Vitals/Play Type ${i}`]).filter((x) => x && x !== 'None'),
      },
      injuries: [1, 2].map((i) => ({ type: f[`Vitals/Injury ${i} Type`] ?? null, days: days(f[`Vitals/Injury ${i} Duration`]) }))
        .filter((x) => x.type && x.type !== 'Healthy'),
      seasons,
    };
  });
  return { written: doc.written ?? null, source: doc.source ?? null, players };
}
