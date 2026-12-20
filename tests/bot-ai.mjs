import assert from 'node:assert/strict';
import test from 'node:test';
import { BotController } from '../client/src/vehicles/BotController.js';

test('BotController reverses consistently when stuck', () => {
  const bot = new BotController(null);
  const car = {
    id: 'b1',
    alive: true,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    rotY: 0,
    speed: 0.5,
    hp: 100,
    maxHp: 100,
    nitro: 50,
    abilityCooldown: 10,
  };

  let out = null;
  for (let i = 0; i < 16; i++) {
    out = bot.computeInput(car, { x: 0, z: 100 }, [car], 0.1);
  }
  assert.equal(out.throttle, -0.9);
  const firstSteer = out.steer;
  const out2 = bot.computeInput(car, { x: 0, z: 100 }, [car], 0.1);
  assert.equal(out2.steer, firstSteer);
});

test('BotController steers away from building directly ahead', () => {
  const cityMap = {
    halfSize: 140,
    buildings: [{ x: 0, z: 12, halfW: 6, halfD: 6 }],
  };
  const bot = new BotController(cityMap);
  const car = {
    id: 'b2',
    alive: true,
    x: 0,
    z: 0,
    vx: 0,
    vz: 15,
    rotY: 0,
    speed: 15,
    hp: 100,
    maxHp: 100,
    nitro: 50,
    abilityCooldown: 10,
  };

  const out = bot.computeInput(car, { x: 0, z: 100 }, [car], 0.016);
  assert.ok(Math.abs(out.steer) > 0.2, `Expected avoidance steer, got ${out.steer}`);
});
