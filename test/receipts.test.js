import test from 'node:test';
import assert from 'node:assert/strict';
import { stancesOf, settle, castRecord, receiptsFacts, parseLocks } from '../src/gen/receipts.js';

const g = (id, date, away, ap, home, hp) => ({ id, date, away: { abbr: away, pts: ap }, home: { abbr: home, pts: hp } });
const archive = {
  seasonGames: () => [g('1', '2026-11-01', 'OKC', 118, 'HOU', 109), g('2', '2026-11-02', 'MIL', 110, 'BOS', 101), g('3', '2026-11-03', 'CHA', 120, 'ATL', 110), g('4', '2026-11-05', 'MIA', 99, 'CHA', 104)],
  all: (sql, [name, ...ids]) => [{ game_id: '3', name, pts: 30 }, { game_id: '4', name, pts: 24 }].filter((l) => ids.includes(l.game_id) && name === 'Ryan Friend'),
};
const teamOf = (n) => ({ thunder: 'OKC', rockets: 'HOU', celtics: 'BOS', bucks: 'MIL', hornets: 'CHA' })[String(n ?? '').toLowerCase()] ?? (/^[A-Z]{3}$/.test(n ?? '') ? n : null);

test('receipts: the locks and the takes are settled by the numbers', () => {
  assert.equal(parseLocks('Thunder 118, Rockets 109 — OKC defends; Celtics 112, Bucks 101 — steady.', teamOf).length, 2);
  const ed = {
    shows: {
      tenDay: { host: 'Jace Rudd', locks: { note: 'Thunder 118, Rockets 109 — OKC defends; Celtics 112, Bucks 101 — steady.' } },
      rebuttal: { cast: 'Dana Whitlock, Rodney Albrecht', userVerdict: 'Rodney Albrecht', takes: [
        { by: 'Rodney Albrecht', claim: 'Charlotte wins its next two.', kind: 'team_wins', team: 'CHA', value: 2, games: 2 },
        { by: 'Dana Whitlock', claim: 'Friend averages 30 the next two.', kind: 'player_avg', player: 'Ryan Friend', stat: 'pts', value: 30, games: 2 },
        { by: 'Dana Whitlock', claim: 'Nothing checkable.', kind: 'game_winner', team: '', opponent: '' },
      ] },
    },
  };
  const all = settle(stancesOf(ed, 1, '2026-10-31', teamOf), archive, '2026-27');
  assert.equal(all.length, 4); // the uncheckable one is dropped
  const by = Object.fromEntries(all.map((s) => [s.claim.slice(0, 12), s]));
  assert.equal(by['Thunder 118,'].status, 'right');
  assert.match(by['Thunder 118,'].ruling.why, /OKC 118, HOU 109/);
  assert.equal(by['Celtics 112,'].status, 'wrong');
  assert.equal(by['Charlotte wi'].status, 'right');
  assert.equal(by['Friend avera'].status, 'wrong'); // 27 a game
  assert.match(by['Friend avera'].ruling.why, /averaged 27 points/);
  const cast = castRecord(all, ['Rodney Albrecht']);
  assert.deepEqual(cast.find((p) => p.name === 'Rodney Albrecht'), { name: 'Rodney Albrecht', right: 1, wrong: 0, open: 0, viewerWins: 1, rate: 100 });
  assert.equal(cast.find((p) => p.name === 'Jace Rudd').rate, 50);
  const f = receiptsFacts(all, 'Rodney Albrecht');
  assert.match(f, /CALLED IT/);
  assert.match(f, /he said Rodney Albrecht won it/);
});

test('a take whose sentence was cut still reads from its own call', async () => {
  const { fillTakes, stancesOf } = await import('../src/gen/receipts.js');
  const show = { takes: [{ by: 'T', claim: '', kind: 'player_avg', player: 'Naz Reid', stat: 'reb', value: 10, games: 5 }, { by: 'U', claim: ' ', kind: 'game_winner', team: '', opponent: '' }] };
  fillTakes(show);
  assert.equal(show.takes.length, 1);
  assert.equal(show.takes[0].claim, 'Naz Reid averages 10 rebounds a game over the next 5 games.');
  const st = stancesOf({ shows: { nightShift: { takes: [{ by: 'T', claim: '', kind: 'player_avg', player: 'Naz Reid', stat: 'reb', value: 10, games: 5 }] } } }, 1, '2026-10-30', () => null);
  assert.equal(st.length, 1);
});

test('locks split by sentences each count', () => {
  const t = (n) => ({ Thunder: 'OKC', Rockets: 'HOU', Timberwolves: 'MIN', Spurs: 'SA' }[n.trim()] ?? null);
  const l = parseLocks("Thunder 118, Rockets 112 — OKC's defense travels. Timberwolves 109, Spurs 101 — Minnesota's length bothers Wembanyama.", t);
  assert.deepEqual(l.map((x) => [x.wa, x.la, x.why]), [['OKC', 'HOU', "OKC's defense travels"], ['MIN', 'SA', "Minnesota's length bothers Wembanyama"]]);
  assert.equal(parseLocks('Lakers 114, Kings 110 — a track meet; Hornets 120, Pistons 108 — the heater.', () => 'X').length, 2);
});
