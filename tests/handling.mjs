import test from 'node:test';
import assert from 'node:assert/strict';
import { CarPhysics } from '../client/src/vehicles/CarPhysics.js';

const physics = new CarPhysics();
function drive(model, steer, hz = 60) {
  const car = physics.createCarState('test', model);
  car.vz = 32;
  car.nitro = 0;
  for (let i = 0; i < hz / 2; i++) {
    physics.stepCar(car, { throttle: 1, steer, handbrake: true }, 1 / hz);
  }
  return car;
}

for (const model of ['speedster', 'bruiser', 'juggernaut']) {
  test(model + ' slides only when cornering and recovers grip', () => {
    const straight = drive(model, 0);
    const car = drive(model, 1);
    assert.equal(straight.drifting, false);
    assert.ok(car.drifting && car.lateralSpeed < -3);
    assert.ok(car.nitro > straight.nitro);
    assert.ok(Math.abs(car.rotY - drive(model, 1, 120).rotY) < 0.05);
    for (let i = 0; i < 60; i++) physics.stepCar(car, { throttle: 1 }, 1 / 60);
    assert.ok(!car.drifting && Math.abs(car.lateralSpeed) < 0.1);
  });
}

test('air steering preserves direction of travel', () => {
  const car = physics.createCarState('test', 'speedster');
  car.grounded = false;
  car.y = 10;
  car.vz = 30;
  physics.stepCar(car, { steer: 1 }, 0.05);
  assert.ok(car.rotY > 0 && Math.abs(car.vx) < 1e-8);
});
