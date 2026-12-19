import test from 'node:test';
import assert from 'node:assert/strict';
import { DriftCombo } from '../client/src/shared/DriftCombo.js';
import { GameRoom } from '../server/src/rooms/GameRoom.js';
import { ROOM_STATES } from '../server/src/shared/Constants.js';

test('combo caps and expires', () => {
  const combo = new DriftCombo();
  for (let i = 0; i < 300; i++) combo.step(true, 1/60);
  assert.equal(combo.multiplier, 5);
  combo.step(false, 0.6);
  assert.equal(combo.multiplier, 1);
});

test('online drift requires lateral motion', () => {
  const p = { x: 0, z: 0, flags: 0, score: 0, combo: new DriftCombo() };
  const room = { players: new Map([['a', p]]), state: ROOM_STATES.ACTIVE };
  for (const x of [0, 2]) {
    p.lastInputAt = Date.now() - 100;
    GameRoom.prototype.handleInputState.call(room, 'a', {x, y:0, z:2, speed:22, rotY:0, flags:4});
    assert.equal(p.score, x ? 1 : 0);
  }
});
