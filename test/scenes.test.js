import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMeeting, lockerFacts, ROOM_LABEL } from '../src/gen/scenes.js';

test('the room: confidence and temperature move within bounds; only public decisions reach the paper', () => {
  const { room, shift } = applyMeeting({ temperature: 58, players: { 'Naz Reid': { confidence: 95 } } }, [{ player: 'Naz Reid', confidence: 12, reaction: 'He liked it.' }, { player: 'Coby White', confidence: -40, reaction: 'Not happy.' }], 20);
  assert.equal(room.players['Naz Reid'].confidence, 100);
  assert.equal(room.players['Coby White'].confidence, 45);
  assert.equal(shift, 10);
  assert.equal(room.temperature, 68);
  assert.equal(ROOM_LABEL(68), 'Steady');
  const f = lockerFacts([{ season: '2026-27', title: 'The night out', chapters: [
    { n: 1, choices: [{ label: 'Go', text: 'You go.' }], answer: { pick: 0, public: false } },
    { n: 2, choices: [], answer: { text: 'I told the coach.', public: true } },
  ] }], '2026-27');
  assert.doesNotMatch(f, /You go/);
  assert.match(f, /in his own words: "I told the coach\."/);
});
