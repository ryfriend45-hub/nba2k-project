import test from 'node:test';
import assert from 'node:assert/strict';
import { keyPlayerVoices, defaultVoice, voicesFacts } from '../src/gen/voices.js';

test('key players: voices start from the game personality, the owner can replace one, Friend has none', () => {
  const kp = [{ name: 'Ryan Friend', gp: 5, ppg: 29, rpg: 4.6, apg: 13.4 }, { name: 'Brandon Miller', gp: 6, ppg: 19.3, rpg: 4.5, apg: 3.2 }, { name: 'Naz Reid', gp: 6, ppg: 16.3, rpg: 10.5, apg: 2.5 }];
  const players = [
    { name: 'Brandon Miller', position: 'SF', jersey: 24, personality: { loyalty: 90, playForWinner: 95, financialSecurity: 50, playerType: 'Offensive', initiator: false, playTypes: ['Isolation', '3 PT'] } },
    { name: 'Naz Reid', position: 'C', personality: { loyalty: 30, playForWinner: 60, financialSecurity: 90, playerType: 'Defensive', initiator: false, playTypes: [] } },
  ];
  const list = keyPlayerVoices(kp, players, { 'Naz Reid': 'Dry, one-liners.' });
  assert.equal(list[0].ownWords, true);
  assert.equal(list[0].voice, null);
  assert.match(list[1].voice, /^Confident about his scoring/);
  assert.match(list[1].voice, /winning/);
  assert.match(list[1].voice, /team and the city/);
  assert.deepEqual(list[1].traits.slice(0, 2), ['Play for winner 95', 'Loyalty 90']);
  assert.equal(list[2].voice, 'Dry, one-liners.');
  assert.equal(list[2].custom, true);
  assert.match(defaultVoice(players[1]), /stops.*about himself.*businesslike/);
  const f = voicesFacts(list);
  assert.doesNotMatch(f, /Ryan Friend/);
  assert.match(f, /Naz Reid: Dry, one-liners\./);
});
