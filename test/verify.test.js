import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { syncLeague } from '../src/sync.js';
import { openArchive } from '../src/archive.js';
import { buildIndex, checkSentence, verifySection, cutSentences, houseStyle, normalizeNumbers, splitSentences } from '../src/gen/verify.js';
import { tmpDir } from './helpers.js';

const fx = path.join(import.meta.dirname, 'fixtures');

// G1 (2026-10-20): AAA 10 @ BBB 12 (AAA loses, 0-1 after). G2 (2026-10-22, OT):
// BBB 9 @ AAA 11 (AAA wins, 1-1 after; BBB 1-1 too). Ann Invented (AAA) plays
// both; Bo Madeup (AAA) plays G1 only; Cy Fiction (BBB) plays both.
async function archiveTwoGames() {
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await fs.mkdir(ex, { recursive: true });
  await fs.copyFile(path.join(fx, 'games.csv'), path.join(ex, '2026-27_games.csv'));
  await fs.copyFile(path.join(fx, 'lines.csv'), path.join(ex, '2026-27_lines.csv'));
  await fs.writeFile(path.join(ex, 'players.json'), JSON.stringify({ format: 'sigil-2k27/players', players: [] }));
  await syncLeague({ exportsDir: ex, dataDir: data });
  return openArchive(data);
}
const index = async () => buildIndex(await archiveTwoGames(), { season: '2026-27', asOf: '2026-10-22' });
const check = (idx, s) => checkSentence(s, idx);
const ok = (idx, s) => assert.deepEqual(check(idx, s), [], `expected no flags for: ${s}`);
const bad = (idx, s, re) => { const flags = check(idx, s); assert.ok(flags.length, `expected a flag for: ${s}`); if (re) assert.match(flags[0].why, re); };

test('normalizeNumbers: spells out digits but leaves "one" alone', () => {
  assert.equal(normalizeNumbers('The Hornets scored forty points and had seven rebounds.'), 'The Hornets scored 40 points and had 7 rebounds.');
  assert.equal(normalizeNumbers('No one expected that.'), 'No one expected that.');
  assert.equal(normalizeNumbers('the No. 3 seed'), 'the No. 3 seed');
});

test('splitSentences keeps "No." and initials intact', () => {
  const s = splitSentences('No. 3 Alpha Owls win. A.J. Smith had 10.');
  assert.deepEqual(s.map((x) => x.trim()), ['No. 3 Alpha Owls win.', 'A.J. Smith had 10.']);
});

test('final scores: a real final passes, a wrong one fails', async () => {
  const idx = await index();
  ok(idx, 'The Alpha Owls fell to the Beta Bears, 10-12.');
  bad(idx, 'The Alpha Owls fell to the Beta Bears, 10-13.', /no final score|no score/);
});

test('records: the real point-in-time record passes, a fabricated one fails', async () => {
  const idx = await index();
  ok(idx, 'The Alpha Owls improved to 1-1.');
  bad(idx, 'The Alpha Owls improved to 1-99.');
  // AAA's record coming into G1 (0-0) and after it (0-1) are both real.
  ok(idx, 'The Alpha Owls are now 0-1.');
});

test('shooting splits: a real split passes, an invented one fails', async () => {
  const idx = await index();
  ok(idx, 'Ann Invented shot 3-of-6 from the field.');
  bad(idx, 'Ann Invented shot 5-of-6 from the field.');
});

test('stat units: a real player stat passes, a wrong number fails', async () => {
  const idx = await index();
  ok(idx, 'Ann Invented finished with 8 points and 4 assists.');
  bad(idx, 'Ann Invented finished with 9 points.', /no 9 points|no points figure/);
  bad(idx, 'Ann Invented had 12 rebounds.');
});

test('team stat units: bench points checked against the stored team_stats', async () => {
  const head = 'Game,Season,Date,Tip-off,Stage,NBA Cup,Away Tm,Away Team,Away PTS,Home Tm,Home Team,Home PTS,OT,' +
    'Away Q1,Away Q2,Away Q3,Away Q4,Away OT PTS,Home Q1,Home Q2,Home Q3,Home Q4,Home OT PTS,Attendance,National TV,' +
    'Away Bench points,Home Bench points';
  const row = 'G1,2026-27,2026-10-20,7:00 PM,Regular season,,AAA,Alpha Owls,10,BBB,Beta Bears,12,0,2,3,2,3,0,3,3,3,3,0,15000,1,9,6';
  const ex = await tmpDir('ex'), data = await tmpDir('data');
  await fs.mkdir(ex, { recursive: true });
  await fs.writeFile(path.join(ex, '2026-27_games.csv'), `${head}\n${row}\n`);
  await fs.writeFile(path.join(ex, '2026-27_lines.csv'), await fs.readFile(path.join(fx, 'lines.csv'), 'utf8'));
  await fs.writeFile(path.join(ex, 'players.json'), JSON.stringify({ format: 'sigil-2k27/players', players: [] }));
  await syncLeague({ exportsDir: ex, dataDir: data });
  const idx = buildIndex(await openArchive(data), { season: '2026-27', asOf: '2026-10-20' });
  ok(idx, 'The Alpha Owls got 9 bench points.');
  bad(idx, 'The Alpha Owls got 11 bench points.');
});

test('who beat whom: the real result passes, the reverse fails (single-meeting scope)', async () => {
  // Through G1 only, these teams have met once: Beta Bears won.
  const idx = buildIndex(await archiveTwoGames(), { season: '2026-27', asOf: '2026-10-20' });
  ok(idx, 'The Beta Bears beat the Alpha Owls in the opener.');
  bad(idx, 'The Alpha Owls beat the Beta Bears in the opener.', /won their meeting/);
});

test('margins: a real final margin passes, an invented one fails', async () => {
  const idx = await index();
  ok(idx, 'The Beta Bears won by 2.');
  bad(idx, 'The Beta Bears won by 11.');
});

test('streaks: a real streak length passes, an invented one fails', async () => {
  const idx = await index();
  ok(idx, 'The Alpha Owls carry a 1-game winning streak into the next one.');
  bad(idx, 'The Alpha Owls carry a 5-game winning streak into the next one.');
});

test('overtime: a real OT game passes, a fabricated one fails', async () => {
  const idx = await index();
  ok(idx, 'Alpha Owls topped Beta Bears in overtime.');
  bad(idx, 'Alpha Owls topped Beta Bears in double overtime.');
});

test('triple-double: flags a claim for a player who never had one', async () => {
  const idx = await index();
  bad(idx, 'Ann Invented recorded a triple-double.', /no triple-double/);
});

test('verifySection walks a whole piece and cutSentences removes only the bad lines', async () => {
  const idx = await index();
  const piece = {
    headline: 'Alpha Owls fall short',
    body: ['The Alpha Owls fell to the Beta Bears, 10-12. Ann Invented led the way with 8 points.', 'She also added 99 rebounds, which never happened.'],
  };
  const { flagged, checked } = verifySection(piece, idx);
  assert.ok(checked > 0);
  assert.equal(flagged.length, 1);
  assert.match(flagged[0].sentence, /99 rebounds/);
  const { section } = cutSentences(piece, flagged);
  // The second paragraph was entirely the bad sentence, so it drops out of the list.
  assert.equal(section.body.length, 1);
  assert.match(section.body[0], /8 points/);
});

test('houseStyle normalizes "#3" to "No. 3" in prose and counts banned stock phrases', () => {
  const { section, fixes, stock } = houseStyle({ body: '#3 Alpha Owls deliver a statement win.', headline: '#3 Alpha Owls win' });
  assert.equal(section.body, 'No. 3 Alpha Owls deliver a statement win.');
  assert.equal(section.headline, '#3 Alpha Owls win'); // headline isn't a PROSE_KEYS field
  assert.equal(fixes, 1);
  assert.deepEqual(stock, ['statement win']);
});

// Edition 1 (December 2026) shipped a lead story that got these wrong; each
// check below is one of its mistakes, in the test league.
const checkOn = (idx, s, gameDate) => checkSentence(s, idx, '', '', gameDate ? { gameDate } : {});

test('quarters: who outscored whom must be a real period, with the outscorer scoring more', async () => {
  const idx = await index();
  ok(idx, 'The Bears outscored the Owls 3-2 in the first quarter.');
  ok(idx, 'The Owls outscored the Bears 3-1 in overtime.');
  bad(idx, 'The Owls outscored the Bears 3-2 in the first quarter.', /didn't outscore/);
  bad(idx, 'The Owls pulled away in the third, outscoring the Bears 2-3.', /outscoring means more points/);
});

test('game stories: streaks, records and .500 are as of that game, not the edition', async () => {
  const idx = await index();
  // After G1 (Oct 20) the Owls are 0-1 (L1); after G2 (Oct 22) 1-1 (W1).
  ok(idx, 'The Alpha Owls carry a 1-game winning streak into the next one.');
  assert.ok(checkOn(idx, 'The win extends the Alpha Owls winning streak to 2 games.', '2026-10-22').length);
  assert.ok(checkOn(idx, 'The Alpha Owls will look to push the winning streak to 2 next time out.', '2026-10-20').length, 'no winning streak to extend after a loss');
  assert.deepEqual(checkOn(idx, 'The Alpha Owls will look to push the winning streak to 2 next time out.', '2026-10-22'), []);
  assert.deepEqual(checkOn(idx, 'The Alpha Owls climbed back to .500.', '2026-10-22'), []);
  assert.ok(checkOn(idx, 'The Alpha Owls sit at .500.', '2026-10-20').length);
  assert.ok(checkOn(idx, 'The Alpha Owls are a game away from .500.', '2026-10-22').length);
});

test('days of the week: a game story names its own night; idioms are left alone', async () => {
  const idx = await index();
  // 2026-10-22 was a Thursday.
  assert.deepEqual(checkOn(idx, 'Ann Invented scored 11 points Thursday night.', '2026-10-22'), []);
  assert.match(checkOn(idx, 'Ann Invented scored 11 points Wednesday night.', '2026-10-22')[0]?.why ?? '', /was on Thursday/);
  assert.deepEqual(checkOn(idx, "That's just Tuesday for the Alpha Owls.", '2026-10-22'), []);
  bad(idx, 'The Alpha Owls beat the Beta Bears on Monday.', /didn't play on a Monday/);
});

test('cities: a city stands in for its team in scores and quarters', async () => {
  const idx = await index();
  assert.equal(idx.cities.get('Alpha'), 'AAA');
  ok(idx, 'Alpha beat Beta 11-9.');
  bad(idx, 'Alpha beat Beta 14-9.');
  ok(idx, 'Beta outscored Alpha 3-2 in the first quarter.');
});
