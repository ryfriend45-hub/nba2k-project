// The league archive: one SQLite file per league that keeps everything the exports
// ever showed, so nothing is lost if 2K or Sigil later drops it. Games are never
// deleted or overwritten with a different final. Layout follows PressBox's archive
// (ryfriend45-hub/CFB-project src/archive.js), rebuilt for basketball.
import fs from 'node:fs/promises';
import path from 'node:path';
import initSqlJs from 'sql.js';
import { replaceFile } from './fsutil.js';

let SQL = null;
const engine = async () => (SQL ??= await initSqlJs());

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS syncs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, synced_at TEXT, season TEXT, as_of TEXT, export_hash TEXT,
  games INTEGER, new_games INTEGER, players INTEGER, problems TEXT
);
CREATE TABLE IF NOT EXISTS games (
  game_id TEXT PRIMARY KEY, season TEXT, date TEXT, tipoff TEXT, stage TEXT, nba_cup TEXT,
  away TEXT, home TEXT, away_name TEXT, home_name TEXT, away_pts INTEGER, home_pts INTEGER, overtimes INTEGER,
  away_quarters TEXT, home_quarters TEXT, away_ot INTEGER, home_ot INTEGER,
  attendance INTEGER, national_tv INTEGER, team_stats TEXT, first_sync INTEGER
);
CREATE TABLE IF NOT EXISTS player_game_lines (
  game_id TEXT, player_id INTEGER, name TEXT, team TEXT, opp TEXT, home INTEGER, starter INTEGER,
  min INTEGER, pts INTEGER, reb INTEGER, ast INTEGER, stl INTEGER, blk INTEGER, tov INTEGER,
  fgm INTEGER, fga INTEGER, tpm INTEGER, tpa INTEGER, ftm INTEGER, fta INTEGER, orb INTEGER, drb INTEGER,
  pf INTEGER, pm INTEGER, PRIMARY KEY (game_id, player_id)
);
CREATE TABLE IF NOT EXISTS players (
  player_id INTEGER PRIMARY KEY, name TEXT, birth_year INTEGER, draft_year INTEGER, draft_round INTEGER,
  draft_pick INTEGER, generated INTEGER, team TEXT, first_sync INTEGER, last_sync INTEGER
);
CREATE TABLE IF NOT EXISTS roster_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sync_id INTEGER, player_id INTEGER, name TEXT,
  from_team TEXT, to_team TEXT, kind TEXT, after_date TEXT, by_date TEXT
);
CREATE TABLE IF NOT EXISTS player_seasons (
  player_id INTEGER, season TEXT, team TEXT, team_name TEXT, stats TEXT, problem TEXT,
  PRIMARY KEY (player_id, season, team)
);
CREATE TABLE IF NOT EXISTS awards (
  season TEXT, award TEXT, value INTEGER, player_id INTEGER, name TEXT, team TEXT,
  PRIMARY KEY (season, award, player_id)
);
CREATE TABLE IF NOT EXISTS team_seasons (
  season TEXT, team TEXT, name TEXT, conf TEXT, w INTEGER, l INTEGER, hw INTEGER, hl INTEGER, aw INTEGER, al INTEGER,
  PRIMARY KEY (season, team)
);
CREATE TABLE IF NOT EXISTS champions (
  season TEXT PRIMARY KEY, champion TEXT, runner_up TEXT, series TEXT, finals_mvp TEXT, source TEXT
);
CREATE TABLE IF NOT EXISTS schedule (
  season TEXT, date TEXT, away TEXT, home TEXT, away_name TEXT, home_name TEXT, tipoff_utc TEXT,
  national_tv TEXT, tentative INTEGER, source TEXT, PRIMARY KEY (season, date, away, home)
);
CREATE TABLE IF NOT EXISTS history_awards (
  season TEXT, award TEXT, value INTEGER, name TEXT, team TEXT, source TEXT,
  PRIMARY KEY (season, award, value, name)
);
CREATE INDEX IF NOT EXISTS idx_games_season ON games(season, date);
CREATE INDEX IF NOT EXISTS idx_lines_player ON player_game_lines(player_id);
`;

export async function openArchive(dir) {
  const SQL = await engine();
  const file = path.join(dir, 'archive.sqlite');
  let bytes = null;
  try { bytes = await fs.readFile(file); } catch { /* new archive */ }
  const db = bytes ? new SQL.Database(bytes) : new SQL.Database();
  db.exec(SCHEMA);
  const all = (sql, params = []) => {
    const st = db.prepare(sql); st.bind(params);
    const rows = []; while (st.step()) rows.push(st.getAsObject());
    st.free(); return rows;
  };
  const one = (sql, params) => all(sql, params)[0] ?? null;
  const run = (sql, params = []) => db.run(sql, params);
  const j = (v) => (v == null ? null : JSON.stringify(v));
  const b = (v) => (v == null ? null : v ? 1 : 0);

  return {
    all, one,
    /** Games already archived whose final differs from the export's: a different league or a changed result. */
    conflicts(games) {
      return games.flatMap((g) => {
        const o = one('SELECT away, home, away_pts, home_pts FROM games WHERE game_id = ?', [g.id]);
        return o && (o.away_pts !== g.away.pts || o.home_pts !== g.home.pts || o.home !== g.home.abbr)
          ? [{ id: g.id, was: `${o.away} ${o.away_pts} @ ${o.home} ${o.home_pts}`, now: `${g.away.abbr} ${g.away.pts} @ ${g.home.abbr} ${g.home.pts}` }] : [];
      });
    },
    /** Writes one sync: snapshot (buildSnapshot), lines (readLines) and diff (diffSnapshots). */
    record(snap, lines, diff) {
      run('BEGIN');
      try {
        run('INSERT INTO syncs (synced_at, season, as_of, export_hash, games, new_games, players, problems) VALUES (?,?,?,?,?,?,?,?)',
          [snap.syncedAt, snap.season, snap.asOf, snap.exportHash, snap.games.length, diff.newGames.length, snap.players.length, j(snap.problems)]);
        const sync = one('SELECT last_insert_rowid() AS id').id;
        for (const g of snap.games) {
          run(`INSERT OR IGNORE INTO games (game_id, season, date, tipoff, stage, nba_cup, away, home, away_name, home_name,
               away_pts, home_pts, overtimes, away_quarters, home_quarters, away_ot, home_ot, attendance, national_tv, team_stats, first_sync)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [g.id, g.season, g.date, g.tipoff, g.stage, g.nbaCup, g.away.abbr, g.home.abbr, g.away.name, g.home.name,
            g.away.pts, g.home.pts, g.overtimes, j(g.away.quarters), j(g.home.quarters), g.away.ot, g.home.ot,
            g.attendance, b(g.nationalTv), j(g.teamStats), sync]);
        }
        for (const l of lines) {
          run(`INSERT OR IGNORE INTO player_game_lines VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [l.game, l.playerId, l.player, l.team, l.opp, b(l.home), b(l.starter), l.min, l.pts, l.reb, l.ast, l.stl, l.blk,
              l.tov, l.fgm, l.fga, l.tpm, l.tpa, l.ftm, l.fta, l.orb, l.drb, l.pf, l.pm]);
        }
        for (const p of snap.players) {
          run(`INSERT INTO players (player_id, name, birth_year, draft_year, draft_round, draft_pick, generated, team, first_sync, last_sync)
               VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(player_id) DO UPDATE SET name = excluded.name, team = excluded.team, last_sync = excluded.last_sync`,
          [p.id, p.name, p.birthYear, p.draft.year, p.draft.round, p.draft.pick, b(p.generated), p.team, sync, sync]);
          for (const s of p.seasons) {
            // A season still being played is replaced each sync; finished seasons stay as first archived.
            const live = s.label === snap.season;
            run(`INSERT ${live ? 'OR REPLACE' : 'OR IGNORE'} INTO player_seasons VALUES (?,?,?,?,?,?)`,
              [p.id, s.label, s.team?.abbr ?? s.team?.name ?? '', s.team?.name ?? null, j(s.stats), s.problem]);
            for (const [award, value] of Object.entries(s.awards)) {
              run('INSERT OR IGNORE INTO awards VALUES (?,?,?,?,?,?)', [s.label, award, value, p.id, p.name, s.team?.abbr ?? null]);
            }
          }
        }
        for (const m of diff.rosterMoves) {
          if (m.kind === 'new' && diff.first) continue;
          run('INSERT INTO roster_moves (sync_id, player_id, name, from_team, to_team, kind, after_date, by_date) VALUES (?,?,?,?,?,?,?,?)',
            [sync, m.id, m.name, m.from, m.to, m.kind, diff.from, diff.to]);
        }
        // Team records are rebuilt from every archived game of the season, not just this export's.
        run('DELETE FROM team_seasons WHERE season = ?', [snap.season]);
        for (const [conf, list] of Object.entries(snap.standingsFromArchive ?? snap.standings)) {
          for (const t of list) run('INSERT INTO team_seasons VALUES (?,?,?,?,?,?,?,?,?,?)', [snap.season, t.abbr, t.name, conf, t.w, t.l, t.hw, t.hl, t.aw, t.al]);
        }
        run('COMMIT');
        return sync;
      } catch (err) { run('ROLLBACK'); throw err; }
    },
    /** Real NBA history before the league (seeds/nba-history.json). Rows the league itself
     *  records later (source 'league') are never overwritten by the seed. */
    seedHistory(seed) {
      run('BEGIN');
      for (const c of seed.champions) run('INSERT OR IGNORE INTO champions VALUES (?,?,?,?,?,?)', [c.season, c.champion, c.runnerUp, c.series, c.finalsMvp, 'seed']);
      for (const a of seed.awards) run('INSERT OR IGNORE INTO history_awards VALUES (?,?,?,?,?,?)', [a.season, a.award, a.value ?? 0, a.name, a.team, 'seed']);
      run("INSERT OR REPLACE INTO meta VALUES ('history_seed', ?)", [String(seed.awards.length + seed.champions.length)]);
      run('COMMIT');
    },
    /** The season's real schedule (seeds/schedule-<season>.json): the regular season only. */
    seedSchedule(seed) {
      run('BEGIN');
      for (const g of seed.games) {
        if (g.away.abbr === 'TBD' || g.home.abbr === 'TBD') continue;
        run('INSERT OR IGNORE INTO schedule VALUES (?,?,?,?,?,?,?,?,?,?)', [seed.season, g.date, g.away.abbr, g.home.abbr,
          g.away.name ?? null, g.home.name ?? null, g.tipoffUtc ?? null, j(g.nationalTv ?? []), b(g.tentative ?? false), 'seed']);
      }
      run("INSERT OR REPLACE INTO meta VALUES (?, ?)", [`schedule_seed_${seed.season}`, String(seed.games.length)]);
      run('COMMIT');
    },
    /** Checks a season's games against the schedule: played games the schedule doesn't have, and firm
     *  scheduled games whose date has passed without a final. Playoffs and play-in aren't scheduled. */
    scheduleCheck(season, games, asOf) {
      const sched = all('SELECT * FROM schedule WHERE season = ?', [season]);
      if (!sched.length) return { scheduled: 0, unscheduled: [], missing: [] };
      const key = (d, a, h) => `${d} ${a}@${h}`;
      const S = new Set(sched.map((g) => key(g.date, g.away, g.home)));
      const P = new Set(games.map((g) => key(g.date, g.away.abbr, g.home.abbr)));
      return {
        scheduled: sched.length,
        unscheduled: games.filter((g) => g.stage === 'Regular season' && !S.has(key(g.date, g.away.abbr, g.home.abbr))).map((g) => key(g.date, g.away.abbr, g.home.abbr)),
        missing: sched.filter((g) => !g.tentative && asOf && g.date < asOf && !P.has(key(g.date, g.away, g.home))).map((g) => key(g.date, g.away, g.home)),
      };
    },
    /** The next n games on a team's schedule after a date (tentative ones marked). */
    upcoming(season, team, after, n = 5) {
      return all(`SELECT date, away, home, away_name, home_name, tipoff_utc, national_tv, tentative FROM schedule
                  WHERE season = ? AND (away = ? OR home = ?) AND date > ? ORDER BY date LIMIT ?`, [season, team, team, after, n]);
    },
    /** A team's whole scheduled season, each game joined to its final where it's been
     *  played (by date+matchup, since the schedule has no game id). Powers the
     *  Schedule tab: every game in date order, result or upcoming. */
    teamSchedule(season, team) {
      const sched = all(`SELECT date, away, home, away_name, home_name, tipoff_utc, national_tv, tentative FROM schedule
                  WHERE season = ? AND (away = ? OR home = ?) ORDER BY date`, [season, team, team]);
      const played = all('SELECT game_id, date, away, home, away_pts, home_pts, overtimes FROM games WHERE season = ?', [season]);
      const key = (d, a, h) => `${d} ${a}@${h}`;
      const byKey = new Map(played.map((g) => [key(g.date, g.away, g.home), g]));
      return sched.map((g) => {
        const final = byKey.get(key(g.date, g.away, g.home));
        return {
          date: g.date, away: g.away, home: g.home, awayName: g.away_name, homeName: g.home_name,
          tipoffUtc: g.tipoff_utc, nationalTv: JSON.parse(g.national_tv ?? '[]'), tentative: !!g.tentative,
          result: final ? { gameId: final.game_id, awayPts: final.away_pts, homePts: final.home_pts, overtimes: final.overtimes } : null,
        };
      });
    },
    /** Every scheduled game (any team) on a set of dates - the league's slate for a
     *  team's next stretch, grounding The Ten-Day's locks in real upcoming games. */
    leagueSlate(season, dates) {
      if (!dates.length) return [];
      return all(`SELECT date, away, home, away_name, home_name, tipoff_utc, national_tv, tentative FROM schedule
                  WHERE season = ? AND date IN (${dates.map(() => '?').join(',')}) ORDER BY date, tipoff_utc`, [season, ...dates])
        .map((g) => ({ date: g.date, away: g.away, home: g.home, awayName: g.away_name, homeName: g.home_name,
          nationalTv: JSON.parse(g.national_tv ?? '[]'), tentative: !!g.tentative }));
    },
    /** Every archived game of a season, in the shape readGames gives. */
    seasonGames(season) {
      return all('SELECT * FROM games WHERE season = ? ORDER BY date, game_id', [season]).map((r) => ({
        id: r.game_id, season: r.season, date: r.date, tipoff: r.tipoff, stage: r.stage, nbaCup: r.nba_cup,
        away: { abbr: r.away, name: r.away_name, pts: r.away_pts, quarters: JSON.parse(r.away_quarters), ot: r.away_ot },
        home: { abbr: r.home, name: r.home_name, pts: r.home_pts, quarters: JSON.parse(r.home_quarters), ot: r.home_ot },
        overtimes: r.overtimes, attendance: r.attendance, nationalTv: !!r.national_tv, teamStats: JSON.parse(r.team_stats ?? '{}'),
      }));
    },
    /** A value from the meta table (e.g. the generation pipeline's last-edition bookkeeping), or null. */
    getMeta(key) { return one('SELECT value FROM meta WHERE key = ?', [key])?.value ?? null; },
    setMeta(key, value) { run('INSERT OR REPLACE INTO meta VALUES (?, ?)', [key, String(value)]); },
    async save() {
      await fs.mkdir(dir, { recursive: true });
      const tmp = file + '.tmp';
      await fs.writeFile(tmp, Buffer.from(db.export()));
      await replaceFile(tmp, file);
    },
    close() { db.close(); },
  };
}
