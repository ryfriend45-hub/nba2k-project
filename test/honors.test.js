import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncLeague } from '../src/sync.js';
import { openArchive } from '../src/archive.js';
import { franchiseHonors, seasonAwards, awardLabel } from '../src/gen/honors.js';
import { tmpDir, writeExport, player, season } from './helpers.js';

const GAMES = ['G1,2026-27,2026-10-20,7:00 PM,Regular season,,AAA,Alpha Owls,10,BBB,Beta Bears,12,0,2,3,2,3,0,3,3,3,3,0,15000,1'];
const LINES = ['G1,2026-27,2026-10-20,Regular season,,AAA,BBB,Away,L (-2),Ann Invented,1,ANN,1,30,3,6,.500,1,2,.500,1,2,.500,1,2,3,4,0,0,1,2,8,-2'];

async function withAwards() {
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await writeExport(ex, {
    games: GAMES, lines: LINES,
    players: [
      // Invented: a Hornets rookie season, now playing elsewhere.
      player({ id: 5, name: 'Zed Madeup', team: 'AAA', seasons: [season('2024-25', 'CHA Charlotte Hornets', { GP: 60, ROY: 1, ALL_ROOKIE: 1 })] }),
      // Real: the record book already has this one (seeds/nba-history.json); it must not double up.
      player({ id: 6, name: 'LaMelo Ball', team: 'BBB', seasons: [season('2020-21', 'CHA Charlotte Hornets', { GP: 51, ROY: 1 })] }),
      // Invented: this season's winners, once the save hands them out.
      player({ id: 7, name: 'Cy Fiction', team: 'CHA', seasons: [season('2026-27', 'CHA Charlotte Hornets', { GP: 80, MVP: 1, ALL_NBA: 1 })] }),
      player({ id: 8, name: 'Dee Elsewhere', team: 'BBB', seasons: [season('2026-27', 'BBB Beta Bears', { GP: 80, DPOY: 1, ALL_NBA: 2 })] }),
    ],
  });
  await syncLeague({ exportsDir: ex, dataDir: data });
  return openArchive(data);
}

test('awardLabel: individual awards by name, team selections by tier', () => {
  assert.equal(awardLabel('ROY', 1), 'Rookie of the Year');
  assert.equal(awardLabel('ALL_NBA', 2), 'All-NBA second team');
  assert.equal(awardLabel('ALL_DEFENSE', 1), 'All-Defensive first team');
  assert.equal(awardLabel('ALL_STAR_RES', 1), 'All-Star reserve');
});

test('franchiseHonors: record book plus the save\'s own records, Charlotte lineage only, no duplicates', async () => {
  const a = await withAwards();
  const h = franchiseHonors(a, 'CHA', { roster: ['Cy Fiction'], positions: new Map([['Zed Madeup', 'SF']]) });
  const zed = h.filter((x) => x.name === 'Zed Madeup');
  assert.deepEqual(zed.map((x) => x.label).sort(), ['All-Rookie first team', 'Rookie of the Year']);
  assert.equal(zed[0].position, 'SF');
  assert.equal(zed[0].onRoster, false);
  assert.equal(h.filter((x) => x.name === 'LaMelo Ball' && x.award === 'ROY').length, 1); // seed + save, kept once
  assert.ok(h.some((x) => x.name === 'Larry Johnson' && x.season === '1991-92' && x.label === 'Rookie of the Year')); // Charlotte Hornets, record book
  assert.ok(h.some((x) => x.name === 'Emeka Okafor' && x.season === '2004-05')); // Charlotte Bobcats count
  assert.ok(!h.some((x) => x.name === 'Chris Paul')); // New Orleans Hornets: the Pelicans' lineage
  const mvp = h.find((x) => x.name === 'Cy Fiction' && x.award === 'MVP');
  assert.equal(mvp.big, true);
  assert.equal(mvp.onRoster, true);
  assert.deepEqual(h.map((x) => x.season), h.map((x) => x.season).slice().sort().reverse()); // newest first
  a.close();
});

test('seasonAwards: this season\'s winners, the team\'s first, its All-NBA picks by tier; null before any are given', async () => {
  const a = await withAwards();
  const w = seasonAwards(a, '2026-27', 'CHA');
  assert.deepEqual(w.national.map((x) => [x.label, x.name, x.ours]).sort(), [['Defensive Player of the Year', 'Dee Elsewhere', false], ['Most Valuable Player', 'Cy Fiction', true]]);
  assert.deepEqual(w.teams, [{ label: 'All-NBA first team', players: [{ name: 'Cy Fiction', position: null }] }]); // BBB's second-teamer isn't ours
  assert.equal(seasonAwards(a, '2027-28', 'CHA'), null);
  a.close();
});
