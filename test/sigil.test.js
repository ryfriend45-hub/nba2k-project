import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadExport, checkExport, standings, parseCsv } from '../src/ingest/sigil.js';

const fx = join(import.meta.dirname, 'fixtures');

test('parses quoted CSV fields', () => {
  assert.deepEqual(parseCsv('a,b\n"x, ""y""",2\n'), [{ a: 'x, "y"', b: '2' }]);
});

test('reads an export and its numbers agree', () => {
  const ex = loadExport(join(fx, 'games.csv'), join(fx, 'lines.csv'));
  assert.equal(ex.games.length, 2);
  assert.equal(ex.games[1].overtimes, 1);
  assert.equal(ex.lines[2].fgm, 4);
  assert.deepEqual(checkExport(ex), []);
});

test('flags a line that does not add up to the final', () => {
  const ex = loadExport(join(fx, 'games.csv'), join(fx, 'lines.csv'));
  ex.lines[0].pts = 9;
  const p = checkExport(ex);
  assert.ok(p.some(x => /players score 11, final 10/.test(x)));
  assert.ok(p.some(x => /Ann Invented: 9 points/.test(x)));
});

test('standings: record, games back, streak', () => {
  const { games } = loadExport(join(fx, 'games.csv'), join(fx, 'lines.csv'));
  const [a, b] = standings(games).League;
  assert.equal(a.w + a.l, 2);
  assert.equal(b.gb, 0);
  assert.equal(standings(games).League.find(x => x.abbr === 'AAA').streak, 'W1');
});

// The owner's real export: set COURTSIDE_TEST_EXPORTS to a folder holding
// 2026-27_games.csv and 2026-27_lines.csv. Skips without it. Never commit those files.
const real = process.env.COURTSIDE_TEST_EXPORTS;
test('real export: every game agrees with itself', { skip: !real || !existsSync(join(real ?? '', '2026-27_games.csv')) }, () => {
  const ex = loadExport(join(real, '2026-27_games.csv'), join(real, '2026-27_lines.csv'));
  assert.deepEqual(checkExport(ex), []);
});
