// PressBox's team card on any team name (web/index.html teamCard,
// nationalStats/rankBars, headToHead, programHistoryHtml, topTeamHtml's road
// ahead and key players), as data: every team's season so far, where its
// per-game numbers rank in the league, its games with the Hornets, the rest of
// its schedule and its franchise history, as the archive keeps them. Pure
// archive reads, no model call - built when the page asks (core/service.js
// getState), so an edition written before this existed gets team cards too.
import { standings, CONFERENCE } from '../ingest/sigil.js';

// A franchise's earlier names, so its history (champions, history_awards are
// keyed by the name it had that season) follows it. Anything not listed is
// matched by its current name only.
export const FRANCHISE = {
  ATL: ['Atlanta Hawks', 'St. Louis Hawks', 'Milwaukee Hawks', 'Tri-Cities Blackhawks'],
  BKN: ['Brooklyn Nets', 'New Jersey Nets'],
  CHA: ['Charlotte Hornets', 'Charlotte Bobcats'],
  DET: ['Detroit Pistons', 'Fort Wayne Pistons'],
  GS: ['Golden State Warriors', 'San Francisco Warriors', 'Philadelphia Warriors'],
  HOU: ['Houston Rockets', 'San Diego Rockets'],
  LAC: ['Los Angeles Clippers', 'San Diego Clippers', 'Buffalo Braves'],
  LAL: ['Los Angeles Lakers', 'Minneapolis Lakers'],
  MEM: ['Memphis Grizzlies', 'Vancouver Grizzlies'],
  NO: ['New Orleans Pelicans', 'New Orleans Hornets', 'New Orleans/Oklahoma City Hornets'],
  OKC: ['Oklahoma City Thunder', 'Seattle SuperSonics'],
  PHI: ['Philadelphia 76ers', 'Syracuse Nationals'],
  SAC: ['Sacramento Kings', 'Kansas City Kings', 'Kansas City-Omaha Kings', 'Kansas City–Omaha Kings', 'Cincinnati Royals', 'Rochester Royals'],
  UTA: ['Utah Jazz', 'New Orleans Jazz'],
  WAS: ['Washington Wizards', 'Washington Bullets', 'Capital Bullets', 'Baltimore Bullets', 'Chicago Zephyrs', 'Chicago Packers'],
};
// history_awards writes a traded player's season as both teams' names run together.
const isFranchise = (names, label) => names.some((n) => String(label ?? '').includes(n));

// PressBox's rankBars keys, the basketball ones: [key, label, higher is better].
export const RANKED = [
  ['points', 'Points', true], ['allowed', 'Points allowed', false], ['margin', 'Margin', true],
  ['fgPct', 'Field goal %', true], ['tpPct', '3-point %', true], ['tpm', '3-pointers made', true],
  ['reb', 'Rebounds', true], ['ast', 'Assists', true], ['tov', 'Turnovers', false],
  ['stl', 'Steals', true], ['blk', 'Blocks', true],
];
const AWARD_LABEL = { MVP: 'MVP', FINALS_MVP: 'Finals MVP', DPOY: 'Defensive Player of the Year', ROY: 'Rookie of the Year', SIXMOY: 'Sixth Man of the Year', MIP: 'Most Improved', COY: 'Coach of the Year' };
const round1 = (x) => Math.round(x * 10) / 10;

export function leagueTeams(archive, season, asOf, team) {
  const games = archive.seasonGames(season).filter((g) => !asOf || g.date <= asOf);
  const table = standings(games, (abbr) => CONFERENCE[abbr] ?? 'League');
  const lines = archive.all(`SELECT l.game_id, l.name, l.team, l.min, l.pts, l.reb, l.ast, l.stl, l.blk, l.tov, l.fgm, l.fga, l.tpm, l.tpa
    FROM player_game_lines l JOIN games g ON g.game_id = l.game_id WHERE g.season = ? AND g.date <= ?`, [season, asOf ?? '9999']);

  // Team totals per game, from the box scores.
  const tot = new Map();
  const T = (abbr) => tot.get(abbr) ?? tot.set(abbr, { gp: 0, pts: 0, opp: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, reb: 0, ast: 0, tov: 0, stl: 0, blk: 0 }).get(abbr);
  for (const g of games) {
    for (const [sd, od] of [['away', 'home'], ['home', 'away']]) { const t = T(g[sd].abbr); t.gp++; t.pts += g[sd].pts; t.opp += g[od].pts; }
  }
  for (const l of lines) { const t = T(l.team); for (const k of ['fgm', 'fga', 'tpm', 'tpa', 'reb', 'ast', 'tov', 'stl', 'blk']) t[k] += l[k] ?? 0; }
  const perGame = new Map([...tot].filter(([, t]) => t.gp).map(([abbr, t]) => [abbr, {
    points: t.pts / t.gp, allowed: t.opp / t.gp, margin: (t.pts - t.opp) / t.gp,
    fgPct: t.fga ? (100 * t.fgm) / t.fga : null, tpPct: t.tpa ? (100 * t.tpm) / t.tpa : null, tpm: t.tpm / t.gp,
    reb: t.reb / t.gp, ast: t.ast / t.gp, tov: t.tov / t.gp, stl: t.stl / t.gp, blk: t.blk / t.gp,
  }]));
  const ranks = (abbr) => {
    const me = perGame.get(abbr);
    if (!me) return null;
    const out = {};
    for (const [k, label, high] of RANKED) {
      if (me[k] == null) continue;
      const vals = [...perGame.values()].map((x) => x[k]).filter((v) => v != null);
      const better = vals.filter((v) => (high ? v > me[k] : v < me[k])).length;
      const v = round1(me[k]);
      out[k] = { label, value: v, text: k === 'margin' && v > 0 ? `+${v}` : k.endsWith('Pct') ? `${v}%` : String(v), rank: better + 1, of: vals.length };
    }
    return out;
  };

  // Each team's scorers this season (PressBox's key players).
  const byPlayer = new Map();
  for (const l of lines) {
    if (!l.min) continue;
    const key = `${l.team}|${l.name}`;
    const p = byPlayer.get(key) ?? byPlayer.set(key, { name: l.name, team: l.team, gp: 0, pts: 0, reb: 0, ast: 0 }).get(key);
    p.gp++; p.pts += l.pts ?? 0; p.reb += l.reb ?? 0; p.ast += l.ast ?? 0;
  }

  const schedule = archive.all('SELECT date, away, home, away_name, home_name, national_tv FROM schedule WHERE season = ? AND date > ? ORDER BY date, tipoff_utc', [season, asOf ?? '']);
  const allSeasons = archive.all('SELECT * FROM games WHERE (away = ? OR home = ?) ORDER BY date', [team, team]);
  const pastSeasons = archive.all('SELECT * FROM team_seasons WHERE season < ? ORDER BY season DESC', [season]);
  const champions = archive.all('SELECT * FROM champions ORDER BY season DESC');
  const awards = archive.all(`SELECT season, award, value, name, team FROM history_awards ORDER BY season DESC`);

  const rows = Object.entries(table).flatMap(([conf, list]) => list.map((x, i) => ({ ...x, conference: conf, seed: i + 1 })));
  const out = {};
  for (const x of rows) {
    const abbr = x.abbr;
    const names = FRANCHISE[abbr] ?? [x.name];
    const mine = games.filter((g) => g.away.abbr === abbr || g.home.abbr === abbr).map((g) => {
      const home = g.home.abbr === abbr, us = home ? g.home : g.away, them = home ? g.away : g.home;
      return { id: g.id, date: g.date, home, opp: them.abbr, oppName: them.name, pts: us.pts, oppPts: them.pts, overtimes: g.overtimes ?? 0 };
    });
    const vsUs = abbr === team ? [] : allSeasons.filter((g) => g.away === abbr || g.home === abbr).map((g) => {
      const usHome = g.home === team;
      return { id: g.game_id, season: g.season, date: g.date, usPts: usHome ? g.home_pts : g.away_pts, themPts: usHome ? g.away_pts : g.home_pts, usHome, overtimes: g.overtimes ?? 0 };
    }).filter((g) => !asOf || g.season !== season || g.date <= asOf);
    const titles = champions.filter((c) => isFranchise(names, c.champion));
    const finals = champions.filter((c) => isFranchise(names, c.champion) || isFranchise(names, c.runner_up))
      .map((c) => ({ season: c.season, won: isFranchise(names, c.champion), opponent: isFranchise(names, c.champion) ? c.runner_up : c.champion, series: c.series, finalsMvp: c.finals_mvp }));
    const mineAwards = awards.filter((a) => isFranchise(names, a.team));
    out[abbr] = {
      abbr, name: x.name, conference: x.conference, seed: x.seed, w: x.w, l: x.l, hw: x.hw, hl: x.hl, aw: x.aw, al: x.al,
      gb: x.gb, streak: x.streak, last10: x.last10,
      // Against its own conference (PressBox's confRecord).
      confW: mine.filter((g) => CONFERENCE[g.opp] === CONFERENCE[abbr] && g.pts > g.oppPts).length,
      confL: mine.filter((g) => CONFERENCE[g.opp] === CONFERENCE[abbr] && g.pts < g.oppPts).length,
      games: mine,
      ranks: ranks(abbr),
      keyPlayers: [...byPlayer.values()].filter((p) => p.team === abbr).sort((a, b) => b.pts / b.gp - a.pts / a.gp).slice(0, 5)
        .map((p) => ({ name: p.name, gp: p.gp, ppg: round1(p.pts / p.gp), rpg: round1(p.reb / p.gp), apg: round1(p.ast / p.gp) })),
      ahead: schedule.filter((g) => g.away === abbr || g.home === abbr).slice(0, 6)
        .map((g) => ({ date: g.date, home: g.home === abbr, opp: g.home === abbr ? g.away : g.home, oppName: g.home === abbr ? g.away_name : g.home_name, nationalTv: JSON.parse(g.national_tv ?? '[]') })),
      vsUs,
      history: {
        titles: titles.map((c) => c.season), finals,
        awards: Object.keys(AWARD_LABEL).map((k) => ({ award: k, label: AWARD_LABEL[k], list: mineAwards.filter((a) => a.award === k).map((a) => ({ season: a.season, name: a.name })) })).filter((a) => a.list.length),
        allNba: mineAwards.filter((a) => a.award === 'ALL_NBA').length,
        seasons: pastSeasons.filter((s) => s.team === abbr).map((s) => ({ season: s.season, w: s.w, l: s.l })),
      },
    };
  }
  return out;
}

// PressBox's teamMentions(): a team card's "In The Box Score this season" -
// every piece of every edition that wrote about the team, newest first.
export function teamMentions(editions, abbr, { name, nick }) {
  const out = [];
  const hit = (text) => {
    const s = String(text ?? '');
    return (name && s.includes(name)) || (nick && new RegExp(`(^|[^A-Za-z])${nick.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z]|$)`).test(s));
  };
  const first = (paras) => (paras ?? []).find(hit) ?? '';
  for (const { number, edition: E } of editions) {
    if (!E) continue;
    const add = (where, title, text) => title && out.push({ number, where, title, text: text ?? '' });
    const f30 = (E.fairbanks30?.teams ?? []).find((t) => t.abbr === abbr);
    if (f30) add('The Fairbanks 30', `No. ${f30.rank}: ${f30.team} (${f30.record})`, f30.blurb);
    for (const key of ['lead', 'routine']) {
      const s = E.frontPage?.[key];
      if (!s) continue;
      const m = key === 'lead' ? E.frontPage.matchup : null;
      if ((m && [m.away?.abbr, m.home?.abbr].includes(abbr)) || hit(s.headline) || hit(s.dek) || first(s.body)) add('Front page', s.headline, s.dek);
    }
    for (const s of E.storylines ?? []) if ((s.teams ?? []).includes(abbr)) add('Storylines', s.title, s.summary);
    const nb = first(E.notebook?.body);
    if (nb) add("Theo Whitfield's notebook", nb.split(/(?<=[.!?])\s/)[0], '');
    const col = E.column && (hit(E.column.headline) || first(E.column.body));
    if (col) add(`${E.column.byline ?? 'The column'}'s column`, E.column.headline, first(E.column.body));
    for (const sh of Object.values(E.shows ?? {})) {
      const said = [...(sh.lines ?? []), ...(sh.open ?? []), ...(sh.guests ?? []).flatMap((x) => x.lines ?? []), ...(sh.calls ?? []).flatMap((x) => x.lines ?? [])]
        .map((l) => (typeof l === 'string' ? { speaker: sh.host ?? '', text: l } : l)).find((l) => hit(l?.text));
      if (hit(sh.subtitle) || said) add(`On ${sh.title?.split(':')[0] ?? 'the show'}`, sh.subtitle && hit(sh.subtitle) ? sh.subtitle : `${said.speaker}: ${said.text}`, sh.subtitle && hit(sh.subtitle) && said ? `${said.speaker}: ${said.text}` : '');
    }
  }
  return out.sort((a, b) => b.number - a.number);
}
