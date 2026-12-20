import assert from 'node:assert/strict';
import test from 'node:test';
import { ClientModeManager } from '../client/src/modes/ClientModeManager.js';

test('point_to_point keeps racing after 1st finisher until others finish or grace expires', () => {
  const mode = new ClientModeManager();
  mode.start('point_to_point', { target: { x: 0, z: 0 }, roundTime: 150 });

  const p1 = { id: 'p1', alive: true, x: 0, z: 0, score: 0 };
  const p2 = { id: 'p2', alive: true, x: 200, z: 200, score: 0 };

  // 1st racer crosses finish line
  const r1 = mode.update(1, [p1, p2]);
  assert.equal(r1.ended, false);
  assert.equal(mode.winnerId, 'p1');
  assert.equal(p1.finishRank, 1);
  assert.equal(p1.score, 1000);
  assert.ok(mode.roundTime <= 21, `Expected 20s grace clamp, got roundTime=${mode.roundTime}`);

  // 2nd racer crosses finish line -> race ends cleanly with full order
  p2.x = 0;
  p2.z = 0;
  const r2 = mode.update(2, [p1, p2]);
  assert.equal(r2.ended, true);
  assert.equal(r2.winnerId, 'p1');
  assert.equal(p2.finishRank, 2);
  assert.equal(p2.score, 700);
  assert.equal(r2.finishOrder.length, 2);
});
