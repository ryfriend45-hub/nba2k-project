import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playoffInputs, simulatePlayoffs, gameKey } from '../src/gen/playoffs.js';

// Twelve invented teams in one invented conference, a few games played and a
// round robin left to play - a stand-in archive with only what playoffInputs reads.
const ABBRS = Array.from({ length: 12 }, (_, i) => `T${String.fromCharCode(65 + i)}${String.fromCharCode(65 + i)}`);
function fakeArchive() {
  const played = ABBRS.slice(0, 6).map((a, i) => ({ date: '2026-10-21', away: { abbr: a, name: `${a} Invented` }, home: { abbr: ABBRS[11 - i], name: `${ABBRS[11 - i]} Invented` }, }))
    .map((g, i) => ({ ...g, away: { ...g.away, pts: 100 + i * 4 }, home: { ...g.home, pts: 104 } }));
  const sched = [];
  let d = 22;
  for (let i = 0; i < ABBRS.length; i++) for (let j = 0; j < ABBRS.length; j++) if (i !== j) sched.push({ date: `2026-11-${String((d++ % 28) + 1).padStart(2, '0')}`, away: ABBRS[i], home: ABBRS[j], away_name: `${ABBRS[i]} Invented`, home_name: `${ABBRS[j]} Invented` });
  return { seasonGames: () => played, all: () => sched };
}

test('playoffs: records, ratings and the games left; every sim fills 8 spots, 6 straight in and 4 in the play-in', () => {
  const inp = playoffInputs(fakeArchive(), '2026-27', '2026-10-30');
  assert.equal(Object.keys(inp.teams).length, 12);
  assert.equal(inp.remaining.length, 132);
  const winner = inp.teams.TLL; // home 104, beat TAA's 100
  assert.equal(winner.w, 1);
  assert.ok(winner.rating > 0 && winner.rating < 4 / 1); // pulled toward average: 4 points over 1 game, shrunk
  const r = simulatePlayoffs(inp, { sims: 800 });
  const sum = (k) => Math.round(r.teams.reduce((s, t) => s + t[k], 0));
  assert.equal(sum('playoff'), 800);
  assert.equal(sum('top6'), 600);
  assert.equal(sum('playIn'), 400);
  assert.equal(sum('finals'), 100); // one conference: one conference champion
  assert.equal(sum('title'), 0); // and no Finals without a second conference
  for (const t of r.teams) assert.equal(t.projected.w + t.projected.l, 23);
  assert.deepEqual(simulatePlayoffs(inp, { sims: 800 }).teams.map((t) => t.playoff), r.teams.map((t) => t.playoff)); // seeded: the same every run
});

test('playoffs: a picked result moves the odds the way it should, and the path shows it', () => {
  const inp = playoffInputs(fakeArchive(), '2026-27', '2026-10-30');
  const base = simulatePlayoffs(inp, { sims: 800 });
  const t = base.teams.find((x) => x.abbr === 'TFF');
  assert.equal(t.path.length, 10);
  const wins = Object.fromEntries(inp.remaining.filter((g) => g.home === 'TFF' || g.away === 'TFF').map((g) => [gameKey(g), g.home === 'TFF' ? 'home' : 'away']));
  const after = simulatePlayoffs(inp, { sims: 800, forced: wins }).teams.find((x) => x.abbr === 'TFF');
  assert.equal(after.playoff, 100); // 22 straight wins: in every time
  assert.ok(after.path.every((g) => g.forced === 'W'));
  assert.ok(t.path.every((g) => g.ifWin >= g.ifLose));
});
