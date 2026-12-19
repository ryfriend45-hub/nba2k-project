import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rivalryReport } from '../src/gen/rivalry.js';

// Invented teams and players: a stand-in archive with only what rivalryReport reads.
const games = [
  { game_id: 'G1', season: '2026-27', date: '2026-10-22', home: 'AAA', away: 'BBB', home_pts: 110, away_pts: 100, overtimes: 0, stage: 'Regular Season', nba_cup: null },
  { game_id: 'G2', season: '2026-27', date: '2026-11-02', home: 'BBB', away: 'AAA', home_pts: 99, away_pts: 101, overtimes: 1, stage: 'Regular Season', nba_cup: 'East Group B' },
  { game_id: 'G3', season: '2026-27', date: '2026-12-01', home: 'AAA', away: 'BBB', home_pts: 90, away_pts: 120, overtimes: 0, stage: 'Regular Season', nba_cup: null },
];
const lines = [
  { game_id: 'G1', player_id: 1, name: 'Ann Invented', team: 'AAA', pts: 30, reb: 5, ast: 4, stl: 1, blk: 0, tov: 2, fgm: 11, fga: 20 },
  { game_id: 'G2', player_id: 1, name: 'Ann Invented', team: 'AAA', pts: 20, reb: 3, ast: 8, stl: 0, blk: 0, tov: 1, fgm: 8, fga: 18 },
  { game_id: 'G1', player_id: 2, name: 'Bo Madeup', team: 'BBB', pts: 25, reb: 10, ast: 2, stl: 2, blk: 2, tov: 3, fgm: 9, fga: 19 },
];
const schedule = [{ date: '2027-01-10', away: 'AAA', home: 'BBB', national_tv: '["ESPN"]' }];
const archive = { all: (sql) => (/FROM games/.test(sql) ? games : /player_game_lines/.test(sql) ? lines : /FROM schedule/.test(sql) ? schedule : []) };

test('rivalryReport: the series, its splits and defining games, who owned it, and the next meeting', () => {
  const r = rivalryReport(archive, 'AAA', 'BBB', { season: '2026-27', asOf: '2026-12-15' });
  assert.deepEqual(r.record, { w: 2, l: 1 });
  assert.equal(r.streak, 'L1');
  assert.deepEqual(r.splits.home, { w: 1, l: 1 });
  assert.deepEqual(r.splits.away, { w: 1, l: 0 });
  assert.deepEqual(r.splits.close, { w: 1, l: 0 }); // the overtime win
  assert.equal(r.biggestWin.id, 'G1');
  assert.equal(r.worstLoss.id, 'G3');
  assert.equal(r.closest.id, 'G2');
  assert.equal(r.longestWinStreak, 2);
  assert.equal(r.meetings[0].id, 'G3'); // newest first
  assert.equal(r.meetings[1].stage, 'NBA Cup · East Group B');
  assert.equal(r.meetings[2].stars.us[0].name, 'Ann Invented');
  assert.equal(r.owners.us[0].ppg, 25);
  assert.equal(r.owners.them[0].name, 'Bo Madeup');
  assert.deepEqual(r.points, { us: 301, them: 319 });
  assert.equal(r.upcoming[0].site, 'away');
  assert.deepEqual(r.upcoming[0].nationalTv, ['ESPN']);
});
