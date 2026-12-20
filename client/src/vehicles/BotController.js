/**
 * @file BotController.js
 * AI driver controller that steers bots toward targets/checkpoints,
 * avoids buildings, and opportunistically rams nearby rivals.
 */

function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class BotController {
  /**
   * @param {Object|null} cityMap
   */
  constructor(cityMap = null) {
    this.cityMap = cityMap;
    this.stuckTimers = new Map();
    this.reverseDirs = new Map();
    this.wanderTargets = new Map();
  }

  /**
   * Compute driving input for a bot vehicle.
   * @param {Object} botCar
   * @param {{x: number, z: number}|null} targetPos
   * @param {Iterable<Object>} allCars
   * @param {number} dt
   * @returns {{throttle: number, steer: number, brake: boolean, handbrake: boolean, nitro: boolean, ability: boolean}}
   */
  computeInput(botCar, targetPos, allCars, dt = 0.016) {
    if (!botCar || !botCar.alive) {
      return { throttle: 0, steer: 0, brake: false, handbrake: false, nitro: false, ability: false };
    }

    // Track stuck state so bots reverse out of corners
    let stuckTime = this.stuckTimers.get(botCar.id) || 0;
    if (botCar.speed < 2.2) {
      stuckTime += dt;
    } else {
      stuckTime = Math.max(0, stuckTime - dt * 2.0);
    }
    this.stuckTimers.set(botCar.id, stuckTime);

    if (stuckTime > 1.35) {
      let revSteer = this.reverseDirs.get(botCar.id);
      if (revSteer == null) {
        revSteer = Math.random() < 0.5 ? -1 : 1;
        this.reverseDirs.set(botCar.id, revSteer);
      }
      if (stuckTime > 2.4) {
        this.stuckTimers.set(botCar.id, 0);
        this.reverseDirs.delete(botCar.id);
      }
      return {
        throttle: -0.9,
        steer: revSteer,
        brake: false,
        handbrake: false,
        nitro: false,
        ability: false,
      };
    } else if (stuckTime < 0.2) {
      this.reverseDirs.delete(botCar.id);
    }

    // Pick destination: explicit target, nearest rival within ram range, or wander point
    let goalX = targetPos?.x;
    let goalZ = targetPos?.z;
    let rammingRival = false;
    let nearestRivalDist = Infinity;

    if (allCars) {
      for (const other of allCars) {
        if (!other || other.id === botCar.id || !other.alive) continue;
        const d = Math.hypot(other.x - botCar.x, other.z - botCar.z);
        if (d < nearestRivalDist) {
          nearestRivalDist = d;
          if ((goalX == null || d < 32) && Math.abs(botCar.hp / botCar.maxHp) > 0.25) {
            goalX = other.x + other.vx * 0.25;
            goalZ = other.z + other.vz * 0.25;
            rammingRival = true;
          }
        }
      }
    }

    if (goalX == null || goalZ == null) {
      let wt = this.wanderTargets.get(botCar.id);
      if (!wt || Math.hypot(wt.x - botCar.x, wt.z - botCar.z) < 20) {
        const range = (this.cityMap?.halfSize ?? 140) * 0.72;
        wt = {
          x: (Math.random() * 2 - 1) * range,
          z: (Math.random() * 2 - 1) * range,
        };
        this.wanderTargets.set(botCar.id, wt);
      }
      goalX = wt.x;
      goalZ = wt.z;
    }

    let desiredAngle = Math.atan2(goalX - botCar.x, goalZ - botCar.z);

    // 3-ray building avoidance via cityMap buildings array
    const buildings = this.cityMap?.buildings;
    if (Array.isArray(buildings) && buildings.length > 0) {
      const probeDist = 11 + botCar.speed * 0.24;
      const hitBuilding = (angle) => {
        const px = botCar.x + Math.sin(angle) * probeDist;
        const pz = botCar.z + Math.cos(angle) * probeDist;
        for (let i = 0; i < buildings.length; i++) {
          const b = buildings[i];
          const hx = (b.halfW ?? b.w * 0.5 ?? 8) + 4.5;
          const hz = (b.halfD ?? b.d * 0.5 ?? 8) + 4.5;
          if (Math.abs(px - b.x) < hx && Math.abs(pz - b.z) < hz) return b;
        }
        return null;
      };

      const centerHit = hitBuilding(botCar.rotY);
      if (centerHit) {
        const leftAngle = botCar.rotY + 0.65;
        const rightAngle = botCar.rotY - 0.65;
        const leftBlocked = Boolean(hitBuilding(leftAngle));
        const rightBlocked = Boolean(hitBuilding(rightAngle));
        if (!leftBlocked && rightBlocked) {
          desiredAngle = leftAngle;
        } else if (!rightBlocked && leftBlocked) {
          desiredAngle = rightAngle;
        } else {
          desiredAngle = Math.atan2(botCar.x - centerHit.x, botCar.z - centerHit.z);
        }
      }
    }

    const angleDiff = normalizeAngle(desiredAngle - botCar.rotY);
    const steer = Math.max(-1, Math.min(1, angleDiff * 2.1));
    const handbrake = Math.abs(angleDiff) > 1.25 && botCar.speed > 18;
    const throttle = Math.abs(angleDiff) > 1.9 ? 0.45 : 1.0;
    const nitro =
      rammingRival &&
      nearestRivalDist < 28 &&
      Math.abs(angleDiff) < 0.35 &&
      botCar.nitro > 25;
    const ability =
      rammingRival &&
      nearestRivalDist < 18 &&
      Math.abs(angleDiff) < 0.5 &&
      botCar.abilityCooldown <= 0;

    return { throttle, steer, brake: false, handbrake, nitro, ability };
  }
}
