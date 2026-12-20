/**
 * @file CarPhysics.js
 * Arcade-sim Wreckfest-style vehicle physics, drift handling, ramp gravity,
 * nitro management, special abilities, and mass-based ramming collisions.
 */

import { VEHICLE_SPECS, computeEffectiveStats } from './VehicleSpecs.js';

const GRAVITY = 28.0;
const GROUND_DRAG = 0.92;
const AIR_DRAG = 0.35;
const NITRO_BURN_RATE = 34.0;
const NITRO_REGEN_RATE = 9.5;
const MIN_COLLISION_SPEED = 4.5;

export class CarPhysics {
  constructor() {
    this.gravity = GRAVITY;
  }

  /**
   * Create a new runtime car state object.
   * @param {string} id
   * @param {string} carId
   * @param {Object} [upgrades={}]
   * @param {{x?: number, y?: number, z?: number, rotY?: number}} [spawnTransform={}]
   * @param {Object} [profileMeta={}]
   * @returns {Object}
   */
  createCarState(id, carId, upgrades = {}, spawnTransform = {}, profileMeta = {}) {
    const safeCarId = VEHICLE_SPECS[carId] ? carId : 'bruiser';
    const spec = VEHICLE_SPECS[safeCarId];
    const stats = computeEffectiveStats(safeCarId, upgrades);

    return {
      id: String(id),
      carId: safeCarId,
      name: profileMeta.name || spec.nameEn,
      color: profileMeta.color ?? spec.defaultColor,
      isBot: Boolean(profileMeta.isBot),
      team: profileMeta.team ?? null,
      upgrades: {
        engine: upgrades.engine ?? 0,
        armor: upgrades.armor ?? 0,
        bumper: upgrades.bumper ?? 0,
        nitro: upgrades.nitro ?? 0,
        handling: upgrades.handling ?? 0,
      },
      stats,
      x: spawnTransform.x ?? 0,
      y: spawnTransform.y ?? 0,
      z: spawnTransform.z ?? 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rotY: spawnTransform.rotY ?? 0,
      angVel: 0,
      steerAngle: 0,
      speed: 0,
      forwardSpeed: 0,
      lateralSpeed: 0,
      hp: stats.armorHp,
      maxHp: stats.armorHp,
      alive: true,
      respawnTimer: 0,
      nitro: stats.nitroCapacity,
      maxNitro: stats.nitroCapacity,
      nitroActive: false,
      drifting: false,
      grounded: true,
      brakeDive: 0,
      pitch: 0,
      roll: 0,
      wheelSpin: 0,
      abilityCooldown: 0,
      abilityTimer: 0,
      abilityActive: false,
      abilityType: stats.abilityType,
      hitFlash: 0,
      wallDmgCooldown: 0,
      hitDmgCooldown: 0,
      spawnShield: 0,
      damageTilt: 0,
      kills: 0,
      wrecks: 0,
      score: 0,
      lastAttackerId: null,
      lastHitTime: 0,
    };
  }

  /**
   * Attempt to activate the vehicle's special ability (key E).
   * @param {Object} carState
   * @returns {{activated: boolean, type: string|null}}
   */
  activateAbility(carState) {
    if (!carState || !carState.alive) {
      return { activated: false, type: null };
    }
    if (carState.abilityCooldown > 0 || carState.abilityActive) {
      return { activated: false, type: null };
    }

    const stats = carState.stats;
    carState.abilityActive = true;
    carState.abilityTimer = stats.abilityDuration || 2.5;
    carState.abilityCooldown = stats.abilityCooldown || 12.0;

    if (stats.abilityType === 'overdrive') {
      const fx = Math.sin(carState.rotY);
      const fz = Math.cos(carState.rotY);
      carState.vx += fx * 14;
      carState.vz += fz * 14;
      carState.nitro = Math.min(carState.maxNitro, carState.nitro + 25);
    } else if (stats.abilityType === 'ram_charge') {
      const fx = Math.sin(carState.rotY);
      const fz = Math.cos(carState.rotY);
      carState.vx += fx * 18;
      carState.vz += fz * 18;
    } else if (stats.abilityType === 'shockwave_shield') {
      carState.shockwavePulse = true;
    }

    return { activated: true, type: stats.abilityType };
  }

  /**
   * Advance a single car's physics by dt seconds.
   * @param {Object} car
   * @param {{throttle?: number, steer?: number, brake?: boolean, handbrake?: boolean, nitro?: boolean, ability?: boolean}} input
   * @param {number} dt
   * @param {Object|null} spatialCollider
   */
  stepCar(car, input, dt, spatialCollider = null) {
    if (!car) return;
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);

    if (car.hitFlash > 0) car.hitFlash = Math.max(0, car.hitFlash - clampedDt * 4.5);
    if (car.wallDmgCooldown > 0) car.wallDmgCooldown = Math.max(0, car.wallDmgCooldown - clampedDt);
    if (car.hitDmgCooldown > 0) car.hitDmgCooldown = Math.max(0, car.hitDmgCooldown - clampedDt);
    if (car.spawnShield > 0) car.spawnShield = Math.max(0, car.spawnShield - clampedDt);
    if (car.abilityCooldown > 0) car.abilityCooldown = Math.max(0, car.abilityCooldown - clampedDt);
    if (car.abilityTimer > 0) {
      car.abilityTimer = Math.max(0, car.abilityTimer - clampedDt);
      if (car.abilityTimer <= 0) car.abilityActive = false;
    }

    if (!car.alive) {
      car.vx *= Math.max(0, 1 - 3.0 * clampedDt);
      car.vz *= Math.max(0, 1 - 3.0 * clampedDt);
      car.x += car.vx * clampedDt;
      car.z += car.vz * clampedDt;
      car.speed = Math.hypot(car.vx, car.vz);
      return;
    }

    const throttle = Math.max(-1, Math.min(1, input?.throttle ?? 0));
    const steer = Math.max(-1, Math.min(1, input?.steer ?? 0));
    const handbrake = Boolean(input?.handbrake);
    const wantsNitro = Boolean(input?.nitro);

    if (input?.ability) {
      this.activateAbility(car);
    }

    const stats = car.stats;
    const fx = Math.sin(car.rotY);
    const fz = Math.cos(car.rotY);
    const rx = Math.cos(car.rotY);
    const rz = -Math.sin(car.rotY);

    let forwardVel = car.vx * fx + car.vz * fz;
    let lateralVel = car.vx * rx + car.vz * rz;

    // Ability modifiers
    let maxSpeed = stats.maxSpeed;
    let accel = stats.accel;
    if (car.abilityActive) {
      if (car.abilityType === 'overdrive') {
        maxSpeed *= 1.38;
        accel *= 1.55;
      } else if (car.abilityType === 'ram_charge') {
        maxSpeed *= 1.24;
        accel *= 1.4;
      } else if (car.abilityType === 'shockwave_shield') {
        maxSpeed *= 1.08;
      }
    }

    // Nitro burn/regen
    const canUseNitro = wantsNitro && car.nitro > 1.5 && (throttle >= 0 || forwardVel > 2);
    if (canUseNitro) {
      car.nitroActive = true;
      car.nitro = Math.max(0, car.nitro - NITRO_BURN_RATE * clampedDt);
      maxSpeed += stats.nitroPower * 0.65;
      accel += stats.nitroPower * 1.15;
    } else {
      car.nitroActive = false;
      const isDrifting = car.grounded && car.drifting && Math.abs(lateralVel) > 4;
      const regenMult = isDrifting ? (car.carId === 'speedster' ? 2.45 : 1.85) : 1.0;
      car.nitro = Math.min(car.maxNitro, car.nitro + NITRO_REGEN_RATE * regenMult * clampedDt);
    }

    // Steering response
    const response = 11 * Math.sqrt(1600 / stats.mass);
    car.steerAngle += (steer - car.steerAngle) * (1 - Math.exp(-response * clampedDt));
    const speedFactor = Math.min(1, Math.abs(forwardVel) / 8.0);
    const dirSign = forwardVel >= -0.5 ? 1 : -1;
    const speedRatio = Math.min(1, Math.abs(forwardVel) / stats.maxSpeed);
    const steeringLimit = 1 - 0.32 * speedRatio ** 2;
    const turnRate = stats.handling * steeringLimit * (handbrake ? 1.28 : 1);
    const yaw = car.steerAngle * turnRate * speedFactor * dirSign * clampedDt * (car.grounded ? 1 : 0.3);
    car.rotY += yaw;

    // Tires redirect part of the velocity. In flight only the body rotates.
    const slipYaw = yaw * (!car.grounded ? 1 : handbrake ? 0.85 : 0.35);
    const cos = Math.cos(slipYaw);
    const sin = Math.sin(slipYaw);
    const previousForward = forwardVel;
    forwardVel = previousForward * cos + lateralVel * sin;
    lateralVel = lateralVel * cos - previousForward * sin;

    // Recompute basis after yaw update
    const nfx = Math.sin(car.rotY);
    const nfz = Math.cos(car.rotY);
    const nrx = Math.cos(car.rotY);
    const nrz = -Math.sin(car.rotY);

    if (car.grounded) {
      if (throttle > 0.01) {
        forwardVel += accel * throttle * clampedDt;
      } else if (throttle < -0.01) {
        if (forwardVel > 2.5) {
          forwardVel += accel * 1.65 * throttle * clampedDt;
        } else {
          forwardVel += accel * 0.65 * throttle * clampedDt;
        }
      } else {
        forwardVel *= Math.max(0, 1 - GROUND_DRAG * clampedDt);
      }

      if (handbrake) {
        forwardVel *= Math.max(0, 1 - 1.35 * clampedDt);
      }

      // Clamp speed
      const maxReverse = -maxSpeed * 0.42;
      forwardVel = Math.max(maxReverse, Math.min(maxSpeed, forwardVel));

      // Lateral grip vs drift slip
      const grip = handbrake ? 2.4 : 7.5;
      lateralVel *= Math.exp(-grip * clampedDt);
      const slipThreshold = handbrake ? 3 : 6.5;
      car.drifting = Math.abs(lateralVel) > slipThreshold && Math.abs(forwardVel) > 10;
    } else {
      car.drifting = false;
      forwardVel *= Math.max(0, 1 - AIR_DRAG * clampedDt);
      lateralVel *= Math.max(0, 1 - AIR_DRAG * clampedDt);
    }

    car.vx = nfx * forwardVel + nrx * lateralVel;
    car.vz = nfz * forwardVel + nrz * lateralVel;

    // Integrate position
    car.x += car.vx * clampedDt;
    car.z += car.vz * clampedDt;

    // Ramp & ground elevation
    let groundY = 0;
    let rampPitch = 0;
    if (spatialCollider && typeof spatialCollider.getGroundHeight === 'function') {
      const gh = spatialCollider.getGroundHeight(car.x, car.z);
      if (typeof gh === 'number') {
        groundY = gh;
      } else if (gh && typeof gh.y === 'number') {
        groundY = gh.y;
        rampPitch = gh.slopePitch ?? gh.pitch ?? 0;
      }
    } else if (spatialCollider && typeof spatialCollider.getRampInfo === 'function') {
      const ramp = spatialCollider.getRampInfo(car.x, car.z);
      if (ramp) {
        groundY = ramp.height || 0;
        rampPitch = ramp.pitch || 0;
      }
    }

    if (car.y > groundY + 0.08 || car.vy > 0.5) {
      car.vy -= this.gravity * clampedDt;
      car.y += car.vy * clampedDt;
      car.grounded = false;
      if (car.y <= groundY) {
        car.y = groundY;
        car.vy = 0;
        car.grounded = true;
      }
    } else {
      if (groundY > car.y + 0.05 && forwardVel > 8) {
        // Launching smoothly up a ramp
        car.vy = Math.max(car.vy, (groundY - car.y) / Math.max(clampedDt, 0.016) * 0.65);
      } else {
        car.vy = 0;
      }
      car.y = groundY;
      car.grounded = true;
    }

    // Spatial world collision (buildings & arena boundaries)
    let col = null;
    if (spatialCollider) {
      if (typeof spatialCollider.resolveCarWorldCollision === 'function') {
        col = spatialCollider.resolveCarWorldCollision(car, car.stats?.radius ?? 2.2);
      } else if (typeof spatialCollider.resolveCarCollision === 'function') {
        const legacy = spatialCollider.resolveCarCollision(car);
        if (legacy) {
          col = { ...legacy, collided: Boolean(legacy.hit || legacy.collided) };
        }
      }
    }
    if (col && (col.collided || col.hit)) {
      if (car.wallDmgCooldown <= 0 && car.spawnShield <= 0 && col.impactSpeed > 22) {
        const wallDmg = (col.impactSpeed - 22) * 0.28;
        const shieldMult = car.abilityActive && car.abilityType === 'shockwave_shield' ? 0.25 : 1.0;
        const classWallMult = car.carId === 'juggernaut' ? 0.7 : car.carId === 'bruiser' ? 0.85 : 1.0;
        car.hp = Math.max(0, car.hp - wallDmg * shieldMult * classWallMult);
        car.hitFlash = Math.min(1, car.hitFlash + 0.5);
        car.wallDmgCooldown = 0.45;
        if (car.hp <= 0) car.alive = false;
      }
    }

    // Derived motion stats for rendering & audio
    car.forwardSpeed = forwardVel;
    car.lateralSpeed = lateralVel;
    car.speed = Math.hypot(car.vx, car.vz);
    car.wheelSpin += (forwardVel / 0.45) * clampedDt;

    const targetRoll = Math.max(-0.22, Math.min(0.22, -lateralVel * 0.014 - car.steerAngle * 0.05));
    const braking = car.grounded && throttle < 0 && forwardVel > 0;
    car.brakeDive += ((braking ? Math.min(1, forwardVel / 9) : 0) - car.brakeDive)
      * (1 - Math.exp(-12 * clampedDt));
    const targetPitch = car.grounded
      ? rampPitch + (throttle > 0.1 ? -0.04 : car.brakeDive * 0.11)
      : Math.max(-0.35, Math.min(0.35, -car.vy * 0.02));
    car.roll += (targetRoll - car.roll) * Math.min(1, 10 * clampedDt);
    car.pitch += (targetPitch - car.pitch) * Math.min(1, 8 * clampedDt);

    return {
      wallHit: col?.collided && col.impactSpeed > 6 ? col.impactSpeed : 0,
    };
  }

  /**
   * Resolve mass-based momentum impulse and directional damage between two cars.
   * @param {Object} carA
   * @param {Object} carB
   * @returns {{hit: boolean, relSpeed: number, damageToA: number, damageToB: number, hitX: number, hitZ: number}}
   */
  resolveCarVsCar(carA, carB) {
    const empty = { hit: false, relSpeed: 0, damageToA: 0, damageToB: 0, hitX: 0, hitZ: 0 };
    if (!carA || !carB || carA.id === carB.id) return empty;
    if (!carA.alive && !carB.alive) return empty;

    const dx = carB.x - carA.x;
    const dz = carB.z - carA.z;
    const distSq = dx * dx + dz * dz;
    const rA = carA.stats?.radius ?? 2.3;
    const rB = carB.stats?.radius ?? 2.3;
    const minDist = rA + rB;

    if (distSq >= minDist * minDist || distSq < 1e-6) {
      return empty;
    }

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const nz = dz / dist;
    const overlap = minDist - dist;

    const mA = carA.stats?.mass ?? 1500;
    const mB = carB.stats?.mass ?? 1500;
    const invMA = 1 / mA;
    const invMB = 1 / mB;
    const invSum = invMA + invMB;

    // Positional separation proportional to inverse mass
    const sepA = overlap * (invMA / invSum) * 1.02;
    const sepB = overlap * (invMB / invSum) * 1.02;
    carA.x -= nx * sepA;
    carA.z -= nz * sepA;
    carB.x += nx * sepB;
    carB.z += nz * sepB;

    // Relative velocity along contact normal
    const rvx = carB.vx - carA.vx;
    const rvz = carB.vz - carA.vz;
    const velAlongNormal = rvx * nx + rvz * nz;
    const relSpeed = Math.abs(velAlongNormal);

    let damageToA = 0;
    let damageToB = 0;

    if (velAlongNormal < 0) {
      const restitution = 0.42;
      const impulse = (-(1 + restitution) * velAlongNormal) / invSum;

      carA.vx -= impulse * invMA * nx;
      carA.vz -= impulse * invMA * nz;
      carB.vx += impulse * invMB * nx;
      carB.vz += impulse * invMB * nz;

      if (relSpeed > MIN_COLLISION_SPEED) {
        const aFx = Math.sin(carA.rotY);
        const aFz = Math.cos(carA.rotY);
        const bFx = Math.sin(carB.rotY);
        const bFz = Math.cos(carB.rotY);

        // Front alignment: 1.0 means ramming head-on with bullbar (Wreckfest-style T-bone/head-on scaling)
        const aFrontDot = Math.max(0.2, aFx * nx + aFz * nz);
        const bFrontDot = Math.max(0.2, -(bFx * nx + bFz * nz));

        const aRamBonus = (carA.abilityActive && carA.abilityType === 'ram_charge' ? 2.0 : 1.0) * (carA.nitroActive ? 1.35 : 1.0);
        const bRamBonus = (carB.abilityActive && carB.abilityType === 'ram_charge' ? 2.0 : 1.0) * (carB.nitroActive ? 1.35 : 1.0);

        const aShieldMult = carA.abilityActive && carA.abilityType === 'shockwave_shield' ? 0.25 : 1.0;
        const bShieldMult = carB.abilityActive && carB.abilityType === 'shockwave_shield' ? 0.25 : 1.0;

        const massRatioA = Math.min(2.4, Math.max(0.5, mB / mA));
        const massRatioB = Math.min(2.4, Math.max(0.5, mA / mB));

        const baseDmg = (relSpeed - MIN_COLLISION_SPEED) * 1.25;
        damageToB = baseDmg * aFrontDot * (carA.stats?.ramPower ?? 1.0) * aRamBonus * massRatioB * bShieldMult;
        damageToA = baseDmg * bFrontDot * (carB.stats?.ramPower ?? 1.0) * bRamBonus * massRatioA * aShieldMult;

        // Extra Wreckfest-style spin/knockout kick on heavy side hits
        if (relSpeed > MIN_COLLISION_SPEED * 2.2) {
          const spinSign = aFx * nz - aFz * nx >= 0 ? 1 : -1;
          if (damageToB > 18) carB.rotY += spinSign * Math.min(0.28, damageToB * 0.0045);
          if (damageToA > 18) carA.rotY -= spinSign * Math.min(0.28, damageToA * 0.0045);
        }

        if (carA.abilityActive && carA.abilityType === 'shockwave_shield') {
          carB.vx += nx * 16;
          carB.vz += nz * 16;
        }
        if (carB.abilityActive && carB.abilityType === 'shockwave_shield') {
          carA.vx -= nx * 16;
          carA.vz -= nz * 16;
        }

        if (carA.alive && carA.hitDmgCooldown <= 0 && carA.spawnShield <= 0) {
          carA.hp = Math.max(0, carA.hp - damageToA);
          carA.hitFlash = Math.min(1, damageToA / 15);
          carA.hitDmgCooldown = 0.22;
          carA.lastAttackerId = carB.id;
          if (carA.hp <= 0) carA.alive = false;
        }
        if (carB.alive && carB.hitDmgCooldown <= 0 && carB.spawnShield <= 0) {
          carB.hp = Math.max(0, carB.hp - damageToB);
          carB.hitFlash = Math.min(1, damageToB / 15);
          carB.hitDmgCooldown = 0.22;
          carB.lastAttackerId = carA.id;
          if (carB.hp <= 0) carB.alive = false;
        }
      }
    }

    const hitX = carA.x + nx * rA;
    const hitZ = carA.z + nz * rA;

    return {
      hit: true,
      relSpeed,
      damageToA,
      damageToB,
      hitX,
      hitZ,
    };
  }
}
