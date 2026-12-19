import { CAR_FLAGS, NETWORK_CONFIG, VEHICLE_SPECS } from '../shared/Constants.js';

/**
 * O(1) 2D Spatial Hash Grid for Area-of-Interest (AOI) filtering
 * and server-authoritative car-vs-car impact validation.
 */
export class SpatialHashGrid {
  /**
   * @param {number} [cellSize=140]
   */
  constructor(cellSize = 140) {
    this.cellSize = cellSize;
    /** @type {Map<string, Set<Object>>} */
    this.cells = new Map();
    /** @type {Map<string, string>} */
    this.entityCellKey = new Map();
  }

  /**
   * Clear all entities from the grid.
   */
  clear() {
    this.cells.clear();
    this.entityCellKey.clear();
  }

  /**
   * Compute cell key for world coordinates (x, z).
   * @param {number} x
   * @param {number} z
   * @returns {string}
   */
  _key(x, z) {
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    return `${cx},${cz}`;
  }

  /**
   * Insert or update an entity in the grid.
   * @param {Object} entity
   */
  insert(entity) {
    const key = this._key(entity.x, entity.z);
    const prevKey = this.entityCellKey.get(entity.id);
    if (prevKey === key) return;

    if (prevKey) {
      const prevBucket = this.cells.get(prevKey);
      if (prevBucket) {
        prevBucket.delete(entity);
        if (prevBucket.size === 0) this.cells.delete(prevKey);
      }
    }

    let bucket = this.cells.get(key);
    if (!bucket) {
      bucket = new Set();
      this.cells.set(key, bucket);
    }
    bucket.add(entity);
    this.entityCellKey.set(entity.id, key);
  }

  /**
   * Remove an entity from the grid.
   * @param {Object} entity
   */
  remove(entity) {
    const key = this.entityCellKey.get(entity.id);
    if (!key) return;
    const bucket = this.cells.get(key);
    if (bucket) {
      bucket.delete(entity);
      if (bucket.size === 0) this.cells.delete(key);
    }
    this.entityCellKey.delete(entity.id);
  }

  /**
   * Rebuild the grid from an iterable of entities.
   * @param {Iterable<Object>} entities
   */
  rebuild(entities) {
    this.clear();
    for (const entity of entities) {
      this.insert(entity);
    }
  }

  /**
   * Query all entities within a given radius around (x, z).
   * @param {number} x
   * @param {number} z
   * @param {number} [radius=NETWORK_CONFIG.aoiRadius]
   * @returns {Array<Object>}
   */
  queryRadius(x, z, radius = NETWORK_CONFIG.aoiRadius) {
    const results = [];
    const rSq = radius * radius;
    const minCx = Math.floor((x - radius) / this.cellSize);
    const maxCx = Math.floor((x + radius) / this.cellSize);
    const minCz = Math.floor((z - radius) / this.cellSize);
    const maxCz = Math.floor((z + radius) / this.cellSize);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.cells.get(`${cx},${cz}`);
        if (!bucket) continue;
        for (const entity of bucket) {
          const dx = entity.x - x;
          const dz = entity.z - z;
          if (dx * dx + dz * dz <= rSq) {
            results.push(entity);
          }
        }
      }
    }
    return results;
  }

  /**
   * Validate a client-reported car-vs-car impact and compute authoritative damage.
   * @param {Object} attacker
   * @param {Object} victim
   * @param {number} reportedSpeed
   * @returns {{ valid: boolean, damage: number, wrecked: boolean }}
   */
  validateImpact(attacker, victim, reportedSpeed) {
    if (!attacker || !victim || attacker.id === victim.id) {
      return { valid: false, damage: 0, wrecked: false };
    }
    if ((attacker.flags & CAR_FLAGS.WRECKED) || (victim.flags & CAR_FLAGS.WRECKED)) {
      return { valid: false, damage: 0, wrecked: false };
    }

    const dx = attacker.x - victim.x;
    const dz = attacker.z - victim.z;
    const distSq = dx * dx + dz * dz;
    // Generous latency-tolerant collision threshold (14m)
    if (distSq > 14 * 14) {
      return { valid: false, damage: 0, wrecked: false };
    }

    const attackerSpec = VEHICLE_SPECS[attacker.vehicleId] || VEHICLE_SPECS.bruiser;
    const victimSpec = VEHICLE_SPECS[victim.vehicleId] || VEHICLE_SPECS.bruiser;

    const effectiveSpeed = Math.min(
      Math.max(Math.abs(attacker.speed || 0), Math.abs(reportedSpeed || 0)),
      attackerSpec.maxSpeed * 1.6
    );
    if (effectiveSpeed < 8) {
      return { valid: false, damage: 0, wrecked: false };
    }

    const nitroBonus = (attacker.flags & CAR_FLAGS.NITRO) ? 1.35 : 1.0;
    const abilityBonus = (attacker.flags & CAR_FLAGS.ABILITY) ? 1.25 : 1.0;
    const rawDamage = (effectiveSpeed * 0.42) * attackerSpec.damageMult * (attackerSpec.mass / victimSpec.mass) * nitroBonus * abilityBonus;
    const damage = Math.max(4, Math.min(65, Math.round(rawDamage / victimSpec.armor)));

    victim.hp = Math.max(0, victim.hp - damage);
    victim.lastHitBy = attacker.id;
    attacker.score += damage * 2;

    let wrecked = false;
    if (victim.hp <= 0) {
      victim.hp = 0;
      victim.speed = 0;
      victim.flags |= CAR_FLAGS.WRECKED;
      attacker.takedowns += 1;
      attacker.score += 250;
      wrecked = true;
    }

    return { valid: true, damage, wrecked };
  }
}
