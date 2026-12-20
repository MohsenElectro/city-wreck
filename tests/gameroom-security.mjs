import assert from 'node:assert/strict';
import test from 'node:test';
import { GameRoom } from '../server/src/rooms/GameRoom.js';
import { ROOM_STATES } from '../server/src/shared/Constants.js';

function createMockSocket() {
  return { readyState: 1, send() {} };
}

test('GameRoom clamps single-frame teleports while active', () => {
  const room = new GameRoom({ code: 'TST1', hostId: 'p1' });
  room.addPlayer('p1', createMockSocket(), { name: 'Tester', vehicleId: 'bruiser' });
  room.state = ROOM_STATES.ACTIVE;

  const p = room.players.get('p1');
  p.x = 0;
  p.z = 0;
  p.lastInputAt = Date.now() - 100;

  room.handleInputState('p1', { x: 500, z: 0, speed: 60, rotY: 0 });
  const moved = Math.hypot(p.x, p.z);
  assert.ok(moved < 50, `Expected teleport to be clamped, got distance ${moved}`);
});

test('GameRoom ignores flood packets arriving faster than 20ms', () => {
  const room = new GameRoom({ code: 'TST2', hostId: 'p1' });
  room.addPlayer('p1', createMockSocket(), { name: 'Tester', vehicleId: 'speedster' });
  room.state = ROOM_STATES.ACTIVE;

  const p = room.players.get('p1');
  p.x = 10;
  p.z = 10;
  p.lastInputAt = Date.now();

  room.handleInputState('p1', { x: 15, z: 15, speed: 40, rotY: 0 });
  assert.equal(p.x, 10);
  assert.equal(p.z, 10);
});
